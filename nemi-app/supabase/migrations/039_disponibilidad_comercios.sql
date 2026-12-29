ALTER TABLE public.comercios
  ADD COLUMN IF NOT EXISTS abierto boolean NOT NULL DEFAULT true;

DROP FUNCTION IF EXISTS public.listar_comercios_mandados(uuid);

CREATE FUNCTION public.listar_comercios_mandados(p_region_id uuid)
RETURNS TABLE (
  id uuid,
  nombre text,
  direccion text,
  abierto boolean,
  horario_apertura text,
  horario_cierre text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.perfiles AS profile
    WHERE profile.id = auth.uid()
      AND profile.region_id = p_region_id
      AND profile.tipo_usuario = 'pasajero'
  ) THEN
    RAISE EXCEPTION 'No tienes acceso a comercios de esta región'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    commerce.id,
    commerce.nombre_establecimiento::text,
    commerce.direccion_local::text,
    commerce.abierto,
    commerce.horario_apertura::text,
    commerce.horario_cierre::text
  FROM public.comercios AS commerce
  JOIN public.perfiles AS profile ON profile.id = commerce.perfil_id
  WHERE profile.region_id = p_region_id
    AND profile.activo
    AND commerce.activo
  ORDER BY commerce.nombre_establecimiento;
END;
$$;

CREATE OR REPLACE FUNCTION public.rechazar_pedido_comercio_cerrado()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_abierto boolean;
BEGIN
  SELECT commerce.abierto INTO v_abierto
  FROM public.comercios AS commerce
  WHERE commerce.id = NEW.comercio_id
  FOR UPDATE;

  IF FOUND AND NOT v_abierto THEN
    RAISE EXCEPTION 'El comercio está cerrado y no puede recibir pedidos nuevos.'
      USING ERRCODE = 'P0001';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pedidos_comercio_abierto_before_insert ON public.pedidos;
CREATE TRIGGER pedidos_comercio_abierto_before_insert
  BEFORE INSERT ON public.pedidos
  FOR EACH ROW
  EXECUTE FUNCTION public.rechazar_pedido_comercio_cerrado();

CREATE OR REPLACE FUNCTION public.rechazar_mandado_comercio_cerrado()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_comercio public.comercios%ROWTYPE;
BEGIN
  IF NEW.tipo_mandado = 'solo_llevar' THEN
    RETURN NEW;
  END IF;

  IF NEW.comercio_id IS NOT NULL THEN
    SELECT commerce.* INTO v_comercio
    FROM public.comercios AS commerce
    WHERE commerce.id = NEW.comercio_id
    FOR UPDATE;

    IF FOUND AND NOT v_comercio.abierto THEN
      RAISE EXCEPTION 'El comercio está cerrado y no puede recibir pedidos nuevos.'
        USING ERRCODE = 'P0001';
    END IF;

    RETURN NEW;
  END IF;

  IF nullif(trim(NEW.comercio_nombre), '') IS NULL THEN
    RETURN NEW;
  END IF;

  FOR v_comercio IN
    SELECT commerce.*
    FROM public.comercios AS commerce
    JOIN public.perfiles AS profile ON profile.id = commerce.perfil_id
    WHERE profile.region_id = NEW.region_id
      AND profile.activo
      AND commerce.activo
      AND lower(trim(commerce.nombre_establecimiento)) =
        lower(trim(NEW.comercio_nombre))
    ORDER BY commerce.id
    FOR UPDATE OF commerce
  LOOP
    IF NOT v_comercio.abierto THEN
      RAISE EXCEPTION 'El comercio está cerrado y no puede recibir pedidos nuevos.'
        USING ERRCODE = 'P0001';
    END IF;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS mandados_comercio_abierto_before_insert ON public.mandados;
CREATE TRIGGER mandados_comercio_abierto_before_insert
  BEFORE INSERT ON public.mandados
  FOR EACH ROW
  EXECUTE FUNCTION public.rechazar_mandado_comercio_cerrado();

REVOKE ALL ON FUNCTION public.listar_comercios_mandados(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rechazar_pedido_comercio_cerrado() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rechazar_mandado_comercio_cerrado() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.listar_comercios_mandados(uuid) TO authenticated;
