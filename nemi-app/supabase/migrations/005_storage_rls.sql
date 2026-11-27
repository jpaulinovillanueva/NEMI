-- NEMI - MIGRATION 005: STORAGE PRIVADO CON RLS COMPLETO
-- Implementa políticas de acceso explícitas en storage.objects
-- RLS ya viene ENABLED en Supabase por defecto

-- =====================================================
-- NOTAS SOBRE BUCKETS
-- =====================================================

-- Los buckets se crean o ya existen en Supabase:
-- - fotos-perfil: Privado - fotos de perfil de usuarios
-- - fotos-vehiculo: Privado - fotos de vehículos
-- - fotos-incidencia: Privado - fotos adjuntas a incidencias
-- - comprobantes: Privado - comprobantes de pago/entrega

-- storage.objects y storage.buckets ya tienen RLS habilitado en Supabase

-- =====================================================
-- LIMPIAR POLÍTICAS ANTERIORES EN STORAGE.OBJECTS
-- =====================================================

DROP POLICY IF EXISTS "fotos-perfil_select_owner" ON storage.objects;
DROP POLICY IF EXISTS "fotos-perfil_insert_owner" ON storage.objects;
DROP POLICY IF EXISTS "fotos-perfil_update_owner" ON storage.objects;
DROP POLICY IF EXISTS "fotos-perfil_delete_owner" ON storage.objects;

DROP POLICY IF EXISTS "fotos-vehiculo_select_related" ON storage.objects;
DROP POLICY IF EXISTS "fotos-vehiculo_insert_chofer" ON storage.objects;
DROP POLICY IF EXISTS "fotos-vehiculo_update_owner" ON storage.objects;
DROP POLICY IF EXISTS "fotos-vehiculo_delete_owner" ON storage.objects;

DROP POLICY IF EXISTS "fotos-incidencia_select_reporter_or_support" ON storage.objects;
DROP POLICY IF EXISTS "fotos-incidencia_insert_reporter" ON storage.objects;
DROP POLICY IF EXISTS "fotos-incidencia_delete_owner" ON storage.objects;

DROP POLICY IF EXISTS "comprobantes_select_related_or_support" ON storage.objects;
DROP POLICY IF EXISTS "comprobantes_insert_owner" ON storage.objects;
DROP POLICY IF EXISTS "comprobantes_delete_owner" ON storage.objects;

DROP POLICY IF EXISTS "buckets_select_public" ON storage.buckets;

-- =====================================================
-- FOTOS-PERFIL: OWNER puede R/W, SOPORTE puede R
-- =====================================================

CREATE POLICY "fotos-perfil_select_owner" ON storage.objects
  FOR SELECT
  USING (
    bucket_id = 'fotos-perfil'
    AND (
      owner = auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.perfiles p
        WHERE p.id = auth.uid()
        AND p.tipo_usuario IN ('soporte', 'admin')
      )
    )
  );

CREATE POLICY "fotos-perfil_insert_owner" ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'fotos-perfil'
    AND owner = auth.uid()
  );

CREATE POLICY "fotos-perfil_update_owner" ON storage.objects
  FOR UPDATE
  USING (
    bucket_id = 'fotos-perfil'
    AND owner = auth.uid()
  )
  WITH CHECK (
    bucket_id = 'fotos-perfil'
    AND owner = auth.uid()
  );

CREATE POLICY "fotos-perfil_delete_owner" ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'fotos-perfil'
    AND owner = auth.uid()
  );

-- =====================================================
-- FOTOS-VEHICULO: CHOFER OWNER o RELACIONADO, SOPORTE R
-- =====================================================

CREATE POLICY "fotos-vehiculo_select_related" ON storage.objects
  FOR SELECT
  USING (
    bucket_id = 'fotos-vehiculo'
    AND (
      owner = auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.choferes c
        WHERE c.perfil_id = auth.uid()
      )
      OR EXISTS (
        SELECT 1 FROM public.perfiles p
        WHERE p.id = auth.uid()
        AND p.tipo_usuario IN ('soporte', 'admin')
      )
    )
  );

CREATE POLICY "fotos-vehiculo_insert_chofer" ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'fotos-vehiculo'
    AND owner = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.choferes c
      WHERE c.perfil_id = auth.uid()
    )
  );

CREATE POLICY "fotos-vehiculo_update_owner" ON storage.objects
  FOR UPDATE
  USING (
    bucket_id = 'fotos-vehiculo'
    AND owner = auth.uid()
  )
  WITH CHECK (
    bucket_id = 'fotos-vehiculo'
    AND owner = auth.uid()
  );

CREATE POLICY "fotos-vehiculo_delete_owner" ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'fotos-vehiculo'
    AND owner = auth.uid()
  );

-- =====================================================
-- FOTOS-INCIDENCIA: REPORTER OWNER, SOPORTE R
-- =====================================================

CREATE POLICY "fotos-incidencia_select_reporter_or_support" ON storage.objects
  FOR SELECT
  USING (
    bucket_id = 'fotos-incidencia'
    AND (
      owner = auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.perfiles p
        WHERE p.id = auth.uid()
        AND p.tipo_usuario IN ('soporte', 'admin')
      )
    )
  );

CREATE POLICY "fotos-incidencia_insert_reporter" ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'fotos-incidencia'
    AND owner = auth.uid()
  );

CREATE POLICY "fotos-incidencia_delete_owner" ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'fotos-incidencia'
    AND owner = auth.uid()
  );

-- =====================================================
-- COMPROBANTES: REPARTIDOR/COMERCIO OWNER, SOPORTE R
-- =====================================================

CREATE POLICY "comprobantes_select_related_or_support" ON storage.objects
  FOR SELECT
  USING (
    bucket_id = 'comprobantes'
    AND (
      owner = auth.uid()
      OR EXISTS (
        SELECT 1 FROM public.repartidores r
        WHERE r.perfil_id = auth.uid()
      )
      OR EXISTS (
        SELECT 1 FROM public.comercios c
        WHERE c.perfil_id = auth.uid()
      )
      OR EXISTS (
        SELECT 1 FROM public.perfiles p
        WHERE p.id = auth.uid()
        AND p.tipo_usuario IN ('soporte', 'admin')
      )
    )
  );

CREATE POLICY "comprobantes_insert_owner" ON storage.objects
  FOR INSERT
  WITH CHECK (
    bucket_id = 'comprobantes'
    AND owner = auth.uid()
  );

CREATE POLICY "comprobantes_delete_owner" ON storage.objects
  FOR DELETE
  USING (
    bucket_id = 'comprobantes'
    AND owner = auth.uid()
  );

-- =====================================================
-- BUCKETS: SOLO LECTURA PÚBLICA DE METADATOS
-- =====================================================

CREATE POLICY "buckets_select_public" ON storage.buckets
  FOR SELECT
  USING (true);

-- =====================================================
-- FIN DE MIGRACIÓN 005
-- =====================================================
