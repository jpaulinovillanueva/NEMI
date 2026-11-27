-- CONFIGURACIÓN DE STORAGE PRIVADO EN SUPABASE - MIGRACIÓN 002
-- Estos buckets deben crearse primero en Supabase UI:
-- 1. fotos-perfil (privado)
-- 2. fotos-vehiculo (privado)
-- 3. fotos-incidencia (privado)
-- 4. comprobantes (privado)
-- 
-- Para crear buckets en Supabase local, usar:
-- - Supabase Studio: http://localhost:54323 después de npx supabase start
-- O via SQL: INSERT INTO storage.buckets VALUES (...)
--
-- RLS POLICIES se aplicarán mediante código de aplicación por ahora
-- Esta migración solo asegura que las estructuras base existan

-- Sin cambios requeridos en esta fase
-- Los buckets se crean manualmente vía Supabase Studio

