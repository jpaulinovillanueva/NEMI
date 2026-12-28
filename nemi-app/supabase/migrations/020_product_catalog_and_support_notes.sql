CREATE TABLE IF NOT EXISTS public.productos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  comercio_id uuid NOT NULL REFERENCES public.comercios(id) ON DELETE CASCADE,
  nombre varchar(255) NOT NULL CHECK (length(trim(nombre)) > 0),
  descripcion text,
  precio numeric(10, 2) NOT NULL CHECK (precio > 0),
  categoria varchar(100) NOT NULL DEFAULT 'general',
  disponible boolean NOT NULL DEFAULT true,
  foto_url varchar(500),
  fecha_registro timestamptz NOT NULL DEFAULT now(),
  fecha_actualizacion timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_productos_comercio_nombre
  ON public.productos (comercio_id, nombre);

ALTER TABLE public.productos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "productos_select_active_or_owner" ON public.productos;
CREATE POLICY "productos_select_active_or_owner" ON public.productos
  FOR SELECT TO authenticated
  USING (
    disponible
    OR EXISTS (
      SELECT 1
      FROM public.comercios comercio
      WHERE comercio.id = productos.comercio_id
        AND comercio.perfil_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "productos_insert_comercio_owner" ON public.productos;
CREATE POLICY "productos_insert_comercio_owner" ON public.productos
  FOR INSERT TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.comercios comercio
      WHERE comercio.id = productos.comercio_id
        AND comercio.perfil_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "productos_update_comercio_owner" ON public.productos;
CREATE POLICY "productos_update_comercio_owner" ON public.productos
  FOR UPDATE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.comercios comercio
      WHERE comercio.id = productos.comercio_id
        AND comercio.perfil_id = auth.uid()
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.comercios comercio
      WHERE comercio.id = productos.comercio_id
        AND comercio.perfil_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "productos_delete_comercio_owner" ON public.productos;
CREATE POLICY "productos_delete_comercio_owner" ON public.productos
  FOR DELETE TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.comercios comercio
      WHERE comercio.id = productos.comercio_id
        AND comercio.perfil_id = auth.uid()
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.productos TO authenticated;

DROP POLICY IF EXISTS "comercios_insert_own_role" ON public.comercios;
CREATE POLICY "comercios_insert_own_role" ON public.comercios
  FOR INSERT TO authenticated
  WITH CHECK (
    perfil_id = auth.uid()
    AND EXISTS (
      SELECT 1
      FROM public.perfiles perfil
      WHERE perfil.id = auth.uid()
        AND perfil.tipo_usuario = 'comercio'
    )
  );

ALTER TABLE public.incidencias
  ADD COLUMN IF NOT EXISTS notas_soporte jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS resolucion text;

CREATE OR REPLACE FUNCTION public.agregar_nota_incidencia(
  p_incidencia_id uuid,
  p_contenido text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_notas jsonb;
  v_usuario text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;
  IF p_contenido IS NULL OR length(trim(p_contenido)) = 0 THEN
    RAISE EXCEPTION 'La nota no puede estar vacía'
      USING ERRCODE = '22023';
  END IF;

  SELECT nombre INTO v_usuario
  FROM public.perfiles
  WHERE id = auth.uid();

  UPDATE public.incidencias
  SET notas_soporte = notas_soporte || jsonb_build_array(jsonb_build_object(
    'usuario_id', auth.uid(),
    'usuario', COALESCE(v_usuario, 'Soporte'),
    'fecha', now(),
    'contenido', trim(p_contenido)
  ))
  WHERE id = p_incidencia_id
  RETURNING notas_soporte INTO v_notas;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Incidencia no encontrada'
      USING ERRCODE = 'P0002';
  END IF;
  RETURN v_notas;
END;
$$;

REVOKE ALL ON FUNCTION public.agregar_nota_incidencia(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agregar_nota_incidencia(uuid, text) TO authenticated;
