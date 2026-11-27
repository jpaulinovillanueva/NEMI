-- CONFIGURACIÓN DE STORAGE PRIVADO EN SUPABASE
-- Ejecuta en Supabase SQL Editor después de las migraciones

-- Estos buckets deben crearse primero en Supabase UI:
-- 1. fotos-perfil (privado)
-- 2. fotos-vehiculo (privado)
-- 3. fotos-incidencia (privado)
-- 4. comprobantes (privado)

-- RLS POLICIES PARA FOTOS-PERFIL
DROP POLICY IF EXISTS "Solo propietario puede leer foto-perfil" ON storage.objects;
CREATE POLICY "Solo propietario puede leer foto-perfil"
  ON storage.objects
  FOR SELECT
  USING (bucket_id = 'fotos-perfil' AND auth.uid()::text = owner);

DROP POLICY IF EXISTS "Solo propietario puede subir foto-perfil" ON storage.objects;
CREATE POLICY "Solo propietario puede subir foto-perfil"
  ON storage.objects
  FOR INSERT
  WITH CHECK (bucket_id = 'fotos-perfil' AND auth.uid()::text = owner);

DROP POLICY IF EXISTS "Solo propietario puede actualizar foto-perfil" ON storage.objects;
CREATE POLICY "Solo propietario puede actualizar foto-perfil"
  ON storage.objects
  FOR UPDATE
  USING (bucket_id = 'fotos-perfil' AND auth.uid()::text = owner);

DROP POLICY IF EXISTS "Solo propietario puede eliminar foto-perfil" ON storage.objects;
CREATE POLICY "Solo propietario puede eliminar foto-perfil"
  ON storage.objects
  FOR DELETE
  USING (bucket_id = 'fotos-perfil' AND auth.uid()::text = owner);

-- RLS POLICIES PARA FOTOS-VEHICULO
DROP POLICY IF EXISTS "Chofer puede leer/escribir fotos-vehiculo" ON storage.objects;
CREATE POLICY "Chofer puede leer/escribir fotos-vehiculo"
  ON storage.objects
  FOR ALL
  USING (
    bucket_id = 'fotos-vehiculo' 
    AND (auth.uid()::text = owner OR 
         auth.uid()::text IN (
           SELECT chofer_id::text FROM asignaciones_vehiculo 
           WHERE vehiculo_id::text = split_part(name, '/', 1)
         ))
  );

-- RLS POLICIES PARA FOTOS-INCIDENCIA
DROP POLICY IF EXISTS "Reporter puede leer/escribir incidencia" ON storage.objects;
CREATE POLICY "Reporter puede leer/escribir incidencia"
  ON storage.objects
  FOR ALL
  USING (
    bucket_id = 'fotos-incidencia' 
    AND (auth.uid()::text = owner OR 
         auth.uid()::text IN (SELECT usuario_id::text FROM incidencias))
  );

DROP POLICY IF EXISTS "Soporte puede leer incidencia" ON storage.objects;
CREATE POLICY "Soporte puede leer incidencia"
  ON storage.objects
  FOR SELECT
  USING (
    bucket_id = 'fotos-incidencia' 
    AND (SELECT tipo_usuario FROM perfiles WHERE id = auth.uid()) IN ('soporte', 'admin')
  );

-- RLS POLICIES PARA COMPROBANTES
DROP POLICY IF EXISTS "Repartidor puede leer/escribir comprobante" ON storage.objects;
CREATE POLICY "Repartidor puede leer/escribir comprobante"
  ON storage.objects
  FOR ALL
  USING (
    bucket_id = 'comprobantes' 
    AND auth.uid()::text = owner
  );

DROP POLICY IF EXISTS "Comercio puede leer comprobante" ON storage.objects;
CREATE POLICY "Comercio puede leer comprobante"
  ON storage.objects
  FOR SELECT
  USING (
    bucket_id = 'comprobantes' 
    AND auth.uid()::text IN (
      SELECT perfil_id::text FROM comercios WHERE id::text = split_part(name, '/', 1)
    )
  );
