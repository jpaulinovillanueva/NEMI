CREATE TABLE public.lugares_guardados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  perfil_id uuid NOT NULL DEFAULT auth.uid()
    REFERENCES public.perfiles(id) ON DELETE CASCADE,
  nombre text NOT NULL
    CHECK (length(trim(nombre)) BETWEEN 1 AND 80),
  referencia_local text NOT NULL
    CHECK (length(trim(referencia_local)) BETWEEN 2 AND 500),
  lat numeric(10, 8) NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng numeric(11, 8) NOT NULL CHECK (lng BETWEEN -180 AND 180),
  region_id uuid REFERENCES public.regiones(id) ON DELETE RESTRICT,
  zona_id uuid,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT lugares_guardados_zona_region_check
    CHECK (zona_id IS NULL OR region_id IS NOT NULL),
  CONSTRAINT lugares_guardados_zona_region_fk
    FOREIGN KEY (zona_id, region_id)
    REFERENCES public.zonas(id, region_id)
    ON DELETE RESTRICT
);

CREATE INDEX lugares_guardados_perfil_fecha_idx
  ON public.lugares_guardados (perfil_id, creado_en DESC);

ALTER TABLE public.lugares_guardados ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.lugares_guardados FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.lugares_guardados TO authenticated;
GRANT ALL ON public.lugares_guardados TO service_role;

CREATE POLICY lugares_guardados_select_owner
  ON public.lugares_guardados
  FOR SELECT TO authenticated
  USING (perfil_id = auth.uid());

CREATE POLICY lugares_guardados_insert_owner
  ON public.lugares_guardados
  FOR INSERT TO authenticated
  WITH CHECK (perfil_id = auth.uid());

CREATE POLICY lugares_guardados_update_owner
  ON public.lugares_guardados
  FOR UPDATE TO authenticated
  USING (perfil_id = auth.uid())
  WITH CHECK (perfil_id = auth.uid());

CREATE POLICY lugares_guardados_delete_owner
  ON public.lugares_guardados
  FOR DELETE TO authenticated
  USING (perfil_id = auth.uid());

CREATE OR REPLACE FUNCTION public.actualizar_lugar_guardado_en()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  NEW.actualizado_en := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER lugares_guardados_actualizado_en
  BEFORE UPDATE ON public.lugares_guardados
  FOR EACH ROW
  EXECUTE FUNCTION public.actualizar_lugar_guardado_en();

REVOKE ALL ON FUNCTION public.actualizar_lugar_guardado_en() FROM PUBLIC, anon, authenticated;
