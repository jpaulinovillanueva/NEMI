ALTER TABLE public.sos_eventos
  ADD COLUMN IF NOT EXISTS estado text NOT NULL DEFAULT 'abierto'
    CHECK (estado IN ('abierto', 'en_proceso', 'resuelto')),
  ADD COLUMN IF NOT EXISTS resuelto_por uuid REFERENCES public.perfiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS fecha_resolucion timestamptz,
  ADD COLUMN IF NOT EXISTS notas_soporte text;

DROP POLICY IF EXISTS "sos_eventos_update_support_region" ON public.sos_eventos;
CREATE POLICY "sos_eventos_update_support_region" ON public.sos_eventos
  FOR UPDATE TO authenticated
  USING (
    public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'soporte'
      AND EXISTS (
        SELECT 1
        FROM public.perfiles origen
        WHERE origen.id = sos_eventos.origen_id
          AND origen.region_id = public.current_user_region_id()
      )
    )
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'soporte'
      AND EXISTS (
        SELECT 1
        FROM public.perfiles origen
        WHERE origen.id = sos_eventos.origen_id
          AND origen.region_id = public.current_user_region_id()
      )
    )
  );

GRANT UPDATE ON public.sos_eventos TO authenticated;

CREATE TABLE IF NOT EXISTS public.notas_incidencia_internas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  incidencia_id uuid NOT NULL REFERENCES public.incidencias(id) ON DELETE CASCADE,
  usuario_id uuid NOT NULL REFERENCES public.perfiles(id) ON DELETE RESTRICT,
  region_id uuid NOT NULL REFERENCES public.regiones(id) ON DELETE RESTRICT,
  contenido text NOT NULL CHECK (length(trim(contenido)) > 0),
  creado_en timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notas_incidencia_internas_incidente
  ON public.notas_incidencia_internas(incidencia_id, creado_en);

ALTER TABLE public.notas_incidencia_internas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "notas_incidencia_internas_select_support_region"
  ON public.notas_incidencia_internas;
CREATE POLICY "notas_incidencia_internas_select_support_region"
  ON public.notas_incidencia_internas
  FOR SELECT TO authenticated
  USING (
    public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'soporte'
      AND region_id = public.current_user_region_id()
    )
  );

DROP POLICY IF EXISTS "notas_incidencia_internas_insert_support_region"
  ON public.notas_incidencia_internas;
CREATE POLICY "notas_incidencia_internas_insert_support_region"
  ON public.notas_incidencia_internas
  FOR INSERT TO authenticated
  WITH CHECK (
    usuario_id = auth.uid()
    AND (
      public.current_user_role() = 'admin'
      OR (
        public.current_user_role() = 'soporte'
        AND region_id = public.current_user_region_id()
        AND EXISTS (
          SELECT 1
          FROM public.incidencias incidencia
          WHERE incidencia.id = notas_incidencia_internas.incidencia_id
            AND incidencia.region_id = notas_incidencia_internas.region_id
        )
      )
    )
  );

GRANT SELECT, INSERT ON public.notas_incidencia_internas TO authenticated;

CREATE OR REPLACE FUNCTION public.agregar_nota_incidencia_interna(
  p_incidencia_id uuid,
  p_contenido text
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_region_id uuid;
  v_nota_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;
  IF p_contenido IS NULL OR length(trim(p_contenido)) = 0 THEN
    RAISE EXCEPTION 'La nota no puede estar vacía'
      USING ERRCODE = '22023';
  END IF;
  IF public.current_user_role() NOT IN ('soporte', 'admin') THEN
    RAISE EXCEPTION 'Solo soporte puede registrar notas internas'
      USING ERRCODE = '42501';
  END IF;

  SELECT region_id
  INTO v_region_id
  FROM public.incidencias
  WHERE id = p_incidencia_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Incidencia no encontrada'
      USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.notas_incidencia_internas (
    incidencia_id,
    usuario_id,
    region_id,
    contenido
  )
  VALUES (
    p_incidencia_id,
    auth.uid(),
    v_region_id,
    trim(p_contenido)
  )
  RETURNING id INTO v_nota_id;

  RETURN v_nota_id;
END;
$$;

REVOKE ALL ON FUNCTION public.agregar_nota_incidencia_interna(uuid, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.agregar_nota_incidencia_interna(uuid, text)
  TO authenticated;
