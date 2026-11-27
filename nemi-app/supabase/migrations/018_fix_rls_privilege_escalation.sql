-- Fix: Correct RLS privilege escalation and regional isolation
-- This migration:
-- 1. Restricts soporte visibility to their own region only
-- 2. Prevents unauthorized tipo_usuario and region_id changes
-- 3. Implements proper role validation on INSERT/UPDATE

-- =====================================================
-- FIX #1: PERFILES - Restrict soporte to own region
-- =====================================================

DROP POLICY IF EXISTS "perfiles_select_own_or_support" ON perfiles;
CREATE POLICY "perfiles_select_own_or_support" ON perfiles
  FOR SELECT
  USING (
    auth.uid() = id
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
      AND (
        p.tipo_usuario = 'admin'
        OR p.region_id = perfiles.region_id
      )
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
  WITH CHECK (
    auth.uid() = id
    -- Cannot change tipo_usuario (admin/RPC only)
    AND tipo_usuario = (SELECT tipo_usuario FROM perfiles WHERE id = auth.uid())
    -- Cannot change region_id (admin/RPC only)
    AND region_id = (SELECT region_id FROM perfiles WHERE id = auth.uid())
  );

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

-- =====================================================
-- FIX #8: Prevent unauthorized role transitions
-- via RPC (future protection)
-- =====================================================

-- Note: Actual role assignments should go through
-- a separate admin-only table like "asignaciones_rol"
-- and never be directly updatable from client
