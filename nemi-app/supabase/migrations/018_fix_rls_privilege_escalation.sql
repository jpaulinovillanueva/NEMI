-- Fix: Correct RLS privilege escalation and regional isolation
-- This migration:
-- 1. Restricts soporte visibility to their own region only
-- 2. Prevents unauthorized tipo_usuario and region_id changes
-- 3. Implements proper role validation on INSERT/UPDATE

-- =====================================================
-- FIX #1: PERFILES - Restrict soporte to own region
-- =====================================================

CREATE OR REPLACE FUNCTION public.current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT tipo_usuario FROM public.perfiles WHERE id = auth.uid()
$$;

CREATE OR REPLACE FUNCTION public.current_user_region_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT region_id FROM public.perfiles WHERE id = auth.uid()
$$;

REVOKE ALL ON FUNCTION public.current_user_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.current_user_region_id() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_user_role() TO authenticated;
GRANT EXECUTE ON FUNCTION public.current_user_region_id() TO authenticated;

DROP POLICY IF EXISTS "perfiles_select_own_or_support" ON perfiles;
CREATE POLICY "perfiles_select_own_or_support" ON perfiles
  FOR SELECT
  USING (
    auth.uid() = id
    OR public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'soporte'
      AND public.current_user_region_id() = perfiles.region_id
    )
  );

-- =====================================================
-- FIX #2: PERFILES - Prevent escalation on INSERT
-- =====================================================

DROP POLICY IF EXISTS "perfiles_insert_own" ON perfiles;
CREATE POLICY "perfiles_insert_own" ON perfiles
  FOR INSERT
  WITH CHECK (
    -- Can only insert own profile
    id = auth.uid()
    -- tipo_usuario must be 'pasajero' for new users
    -- (other roles require admin/RPC)
    AND tipo_usuario = 'pasajero'
  );

-- =====================================================
-- FIX #3: PERFILES - Prevent escalation on UPDATE
-- =====================================================

DROP POLICY IF EXISTS "perfiles_update_own" ON perfiles;
CREATE POLICY "perfiles_update_own" ON perfiles
  FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;
  IF NEW.tipo_usuario IS DISTINCT FROM OLD.tipo_usuario
    OR NEW.region_id IS DISTINCT FROM OLD.region_id THEN
    RAISE EXCEPTION 'Profile role and region are immutable to the profile owner'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS prevent_profile_privilege_changes ON public.perfiles;
CREATE TRIGGER prevent_profile_privilege_changes
  BEFORE UPDATE OF tipo_usuario, region_id ON public.perfiles
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_profile_privilege_changes();

-- =====================================================
-- FIX #4: PASAJEROS - Soporte by region only
-- =====================================================

DROP POLICY IF EXISTS "pasajeros_select_own_or_support" ON pasajeros;
CREATE POLICY "pasajeros_select_own_or_support" ON pasajeros
  FOR SELECT
  USING (
    perfil_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM perfiles support_profile
      WHERE support_profile.id = auth.uid()
      AND support_profile.tipo_usuario IN ('soporte', 'admin')
      AND (
        support_profile.tipo_usuario = 'admin'
        OR support_profile.region_id = (
          SELECT region_id FROM perfiles WHERE id = perfil_id
        )
      )
    )
  );

-- =====================================================
-- FIX #5: CHOFERES - Soporte by region only
-- =====================================================

DROP POLICY IF EXISTS "choferes_select_own_or_support" ON choferes;
CREATE POLICY "choferes_select_own_or_support" ON choferes
  FOR SELECT
  USING (
    perfil_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM perfiles support_profile
      WHERE support_profile.id = auth.uid()
      AND support_profile.tipo_usuario IN ('soporte', 'admin')
      AND (
        support_profile.tipo_usuario = 'admin'
        OR support_profile.region_id = (
          SELECT region_id FROM perfiles WHERE id = perfil_id
        )
      )
    )
  );

-- =====================================================
-- FIX #6: COMERCIOS - Soporte by region only
-- =====================================================

DROP POLICY IF EXISTS "comercios_select_own_or_support" ON comercios;
CREATE POLICY "comercios_select_own_or_support" ON comercios
  FOR SELECT
  USING (
    perfil_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM perfiles support_profile
      WHERE support_profile.id = auth.uid()
      AND support_profile.tipo_usuario IN ('soporte', 'admin')
      AND (
        support_profile.tipo_usuario = 'admin'
        OR support_profile.region_id = (
          SELECT region_id FROM perfiles WHERE id = perfil_id
        )
      )
    )
  );

-- =====================================================
-- FIX #7: REPARTIDORES - Soporte by region only
-- =====================================================

DROP POLICY IF EXISTS "repartidores_select_own_or_support" ON repartidores;
CREATE POLICY "repartidores_select_own_or_support" ON repartidores
  FOR SELECT
  USING (
    perfil_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM perfiles support_profile
      WHERE support_profile.id = auth.uid()
      AND support_profile.tipo_usuario IN ('soporte', 'admin')
      AND (
        support_profile.tipo_usuario = 'admin'
        OR support_profile.region_id = (
          SELECT region_id FROM perfiles WHERE id = perfil_id
        )
      )
    )
  );

-- Storage support access follows the region embedded in the object's profile path.
DROP POLICY IF EXISTS "fotos-perfil_select_owner" ON storage.objects;
CREATE POLICY "fotos-perfil_select_owner" ON storage.objects
  FOR SELECT
  USING (
    bucket_id = 'fotos-perfil'
    AND (
      owner = auth.uid()
      OR public.current_user_role() = 'admin'
      OR (
        public.current_user_role() = 'soporte'
        AND EXISTS (
          SELECT 1
          FROM public.perfiles target
          WHERE target.id::text = split_part(storage.objects.name, '/', 1)
            AND target.region_id = public.current_user_region_id()
        )
      )
    )
  );

DROP POLICY IF EXISTS "fotos-vehiculo_select_related" ON storage.objects;
CREATE POLICY "fotos-vehiculo_select_related" ON storage.objects
  FOR SELECT
  USING (
    bucket_id = 'fotos-vehiculo'
    AND (
      owner = auth.uid()
      OR public.current_user_role() = 'admin'
      OR (
        public.current_user_role() = 'soporte'
        AND EXISTS (
          SELECT 1
          FROM public.perfiles target
          WHERE target.id::text = split_part(storage.objects.name, '/', 1)
            AND target.region_id = public.current_user_region_id()
        )
      )
    )
  );

DROP POLICY IF EXISTS "fotos-incidencia_select_reporter_or_support" ON storage.objects;
CREATE POLICY "fotos-incidencia_select_reporter_or_support" ON storage.objects
  FOR SELECT
  USING (
    bucket_id = 'fotos-incidencia'
    AND (
      owner = auth.uid()
      OR public.current_user_role() = 'admin'
      OR (
        public.current_user_role() = 'soporte'
        AND EXISTS (
          SELECT 1
          FROM public.perfiles target
          WHERE target.id::text = split_part(storage.objects.name, '/', 1)
            AND target.region_id = public.current_user_region_id()
        )
      )
    )
  );

DROP POLICY IF EXISTS "comprobantes_select_related_or_support" ON storage.objects;
CREATE POLICY "comprobantes_select_related_or_support" ON storage.objects
  FOR SELECT
  USING (
    bucket_id = 'comprobantes'
    AND (
      owner = auth.uid()
      OR public.current_user_role() = 'admin'
      OR (
        public.current_user_role() = 'soporte'
        AND EXISTS (
          SELECT 1
          FROM public.perfiles target
          WHERE target.id::text = split_part(storage.objects.name, '/', 1)
            AND target.region_id = public.current_user_region_id()
        )
      )
    )
  );

DROP POLICY IF EXISTS "incidencias_select_reporter_or_support" ON public.incidencias;
CREATE POLICY "incidencias_select_reporter_or_support" ON public.incidencias
  FOR SELECT
  USING (
    origen_id = auth.uid()
    OR public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'soporte'
      AND EXISTS (
        SELECT 1
        FROM public.perfiles target
        WHERE target.id = incidencias.origen_id
          AND target.region_id = public.current_user_region_id()
      )
    )
  );

DROP POLICY IF EXISTS "incidencias_update_support_only" ON public.incidencias;
CREATE POLICY "incidencias_update_support_only" ON public.incidencias
  FOR UPDATE
  USING (
    public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'soporte'
      AND EXISTS (
        SELECT 1
        FROM public.perfiles target
        WHERE target.id = incidencias.origen_id
          AND target.region_id = public.current_user_region_id()
      )
    )
  )
  WITH CHECK (
    public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'soporte'
      AND EXISTS (
        SELECT 1
        FROM public.perfiles target
        WHERE target.id = incidencias.origen_id
          AND target.region_id = public.current_user_region_id()
      )
    )
  );

DROP POLICY IF EXISTS "sos_eventos_select_own_or_support" ON public.sos_eventos;
CREATE POLICY "sos_eventos_select_own_or_support" ON public.sos_eventos
  FOR SELECT
  USING (
    origen_id = auth.uid()
    OR public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'soporte'
      AND EXISTS (
        SELECT 1
        FROM public.perfiles target
        WHERE target.id = sos_eventos.origen_id
          AND target.region_id = public.current_user_region_id()
      )
    )
  );

DROP POLICY IF EXISTS "auditoria_select_support_or_admin" ON public.auditoria;
CREATE POLICY "auditoria_select_support_or_admin" ON public.auditoria
  FOR SELECT
  USING (
    public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'soporte'
      AND EXISTS (
        SELECT 1
        FROM public.perfiles target
        WHERE target.id = auditoria.perfil_id
          AND target.region_id = public.current_user_region_id()
      )
    )
  );

-- =====================================================
-- FIX #8: Prevent unauthorized role transitions
-- via RPC (future protection)
-- =====================================================

-- Note: Actual role assignments should go through
-- a separate admin-only table like "asignaciones_rol"
-- and never be directly updatable from client
