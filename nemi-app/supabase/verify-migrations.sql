-- ========================================================================
-- MIGRATION VALIDATION SCRIPT
-- ========================================================================
-- This script verifies that all migrations were applied correctly
-- Run this in Supabase SQL Editor after: npx supabase db reset

-- Verify 1: Check if all tables exist
SELECT 
  'MIGRATION_CHECK' as check_type,
  COUNT(*) as tables_found
FROM information_schema.tables 
WHERE table_schema = 'public'
AND table_type = 'BASE TABLE'
ORDER BY table_name;

-- Expected: 23 tables
-- If less than 23, some migrations failed

-- Verify 2: Check specific tables
SELECT
  string_agg(table_name, ', ') as tables_present
FROM information_schema.tables
WHERE table_schema = 'public'
AND table_type = 'BASE TABLE'
ORDER BY table_name;

-- Verify 3: Check if RLS is enabled
SELECT
  schemaname,
  tablename,
  CASE WHEN rowsecurity THEN 'ENABLED' ELSE 'DISABLED' END as rls_status
FROM pg_tables
WHERE schemaname = 'public'
AND tablename IN ('viajes', 'pedidos', 'turnos_chofer', 'turnos_reparto', 'perfiles')
ORDER BY tablename;

-- Verify 4: Count RLS policies
SELECT
  COUNT(*) as rls_policies_count
FROM pg_policies
WHERE schemaname = 'public';

-- Expected: 50+

-- Verify 5: Check if regions table has data
SELECT
  COUNT(*) as regions_count,
  string_agg(nombre, ', ') as region_names
FROM regiones;

-- Expected: At least 2 (Jonacatepec, Tepoztlán)

-- Verify 6: Check if tarifas_por_region has data
SELECT
  COUNT(*) as tariff_records,
  string_agg(region_id::text, ', ') as region_ids
FROM tarifas_por_region;

-- Expected: At least 2 (one per region)

-- Verify 7: Check if catalogo_vehiculos_region has data
SELECT
  COUNT(*) as vehicle_catalog_count,
  string_agg(DISTINCT region_id::text, ', ') as regions_with_vehicles
FROM catalogo_vehiculos_region;

-- Expected: At least 2 regions with vehicles

-- Verify 8: Check storage buckets
SELECT
  id,
  name,
  CASE WHEN public THEN 'PUBLIC' ELSE 'PRIVATE' END as accessibility
FROM storage.buckets
ORDER BY name;

-- Expected: 4 private buckets
-- - fotos-perfil
-- - fotos-vehiculo
-- - fotos-incidencia
-- - comprobantes

-- Verify 9: Check if functions exist
SELECT
  routine_name,
  routine_type
FROM information_schema.routines
WHERE routine_schema = 'public'
AND routine_name IN ('crear_notificacion', 'actualizar_pausa_cancelacion', 'crear_auditoría')
ORDER BY routine_name;

-- Verify 10: Check if triggers exist
SELECT
  trigger_name,
  event_object_table,
  trigger_timing,
  event_manipulation
FROM information_schema.triggers
WHERE trigger_schema = 'public'
ORDER BY event_object_table, trigger_name;

-- ========================================================================
-- SUMMARY
-- ========================================================================
-- If all verifies return expected counts, migrations are OK
-- If any verification fails, check the specific error in the failed migration
