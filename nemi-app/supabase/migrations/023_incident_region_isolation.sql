ALTER TABLE public.incidencias
  ADD COLUMN IF NOT EXISTS region_id uuid REFERENCES public.regiones(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS viaje_id uuid REFERENCES public.viajes(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS pedido_id uuid REFERENCES public.pedidos(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS fotos text[] NOT NULL DEFAULT '{}';

UPDATE public.incidencias incidencia
SET region_id = perfil.region_id
FROM public.perfiles perfil
WHERE perfil.id = incidencia.origen_id
  AND incidencia.region_id IS NULL;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.incidencias WHERE region_id IS NULL) THEN
    RAISE EXCEPTION 'No se pudo determinar la región de todas las incidencias existentes.';
  END IF;
END;
$$;

ALTER TABLE public.incidencias
  ALTER COLUMN region_id SET NOT NULL;

CREATE INDEX IF NOT EXISTS idx_incidencias_region_creado
  ON public.incidencias (region_id, creado_en DESC);

CREATE OR REPLACE FUNCTION public.set_incidencia_region()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  SELECT perfil.region_id
  INTO NEW.region_id
  FROM public.perfiles perfil
  WHERE perfil.id = NEW.origen_id;

  IF NEW.region_id IS NULL THEN
    RAISE EXCEPTION 'No se pudo determinar la región del reportador.'
      USING ERRCODE = '23503';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_incidencia_region_before_write ON public.incidencias;
CREATE TRIGGER set_incidencia_region_before_write
  BEFORE INSERT OR UPDATE OF origen_id, region_id
  ON public.incidencias
  FOR EACH ROW
  EXECUTE FUNCTION public.set_incidencia_region();

DROP POLICY IF EXISTS "incidencias_select_reporter_or_support" ON public.incidencias;
CREATE POLICY "incidencias_select_reporter_or_support" ON public.incidencias
  FOR SELECT
  USING (
    origen_id = auth.uid()
    OR EXISTS (
      SELECT 1
      FROM public.perfiles perfil
      WHERE perfil.id = auth.uid()
        AND (
          perfil.tipo_usuario = 'admin'
          OR (
            perfil.tipo_usuario = 'soporte'
            AND perfil.region_id = incidencias.region_id
          )
        )
    )
  );

DROP POLICY IF EXISTS "incidencias_insert_own" ON public.incidencias;
CREATE POLICY "incidencias_insert_own" ON public.incidencias
  FOR INSERT
  WITH CHECK (
    origen_id = auth.uid()
    AND region_id = (
      SELECT perfil.region_id
      FROM public.perfiles perfil
      WHERE perfil.id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "incidencias_update_support_only" ON public.incidencias;
CREATE POLICY "incidencias_update_support_only" ON public.incidencias
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1
      FROM public.perfiles perfil
      WHERE perfil.id = auth.uid()
        AND (
          perfil.tipo_usuario = 'admin'
          OR (
            perfil.tipo_usuario = 'soporte'
            AND perfil.region_id = incidencias.region_id
          )
        )
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.perfiles perfil
      WHERE perfil.id = auth.uid()
        AND (
          perfil.tipo_usuario = 'admin'
          OR (
            perfil.tipo_usuario = 'soporte'
            AND perfil.region_id = incidencias.region_id
          )
        )
    )
  );
