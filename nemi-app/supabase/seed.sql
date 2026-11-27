-- ========================================================================
-- SEED DATA FOR LOCAL TESTING
-- ========================================================================
-- This file creates test users and minimal data for local Supabase testing
-- Executed by: npx supabase db reset

-- ========================================================================
-- CREATE TEST USERS (using Supabase Auth)
-- ========================================================================
-- Note: These are created in the auth.users table
-- For local testing, use the credentials below

-- TEST USERS:
-- Email: pasajero@test.local | Password: Test123!
-- Email: chofer@test.local | Password: Test123!
-- Email: comercio@test.local | Password: Test123!
-- Email: repartidor@test.local | Password: Test123!
-- Email: soporte@test.local | Password: Test123!

-- ========================================================================
-- INSERT TEST USERS INTO PROFILES
-- ========================================================================
-- Note: Replace UUIDs with actual auth.users IDs after running migrations
-- The correct way is:
-- 1. Run: npx supabase db reset
-- 2. Create users in Supabase Studio UI
-- 3. Copy their UUIDs from auth.users
-- 4. Run these INSERTs with correct UUIDs

-- For now, we'll use placeholder UUIDs that must be replaced
-- You can get the correct UUIDs from: SELECT id FROM auth.users;

-- TEST USER IDs (placeholder - MUST BE REPLACED)
-- \set pasajero_id '11111111-1111-1111-1111-111111111111'
-- \set chofer_id '22222222-2222-2222-2222-222222222222'
-- \set comercio_id '33333333-3333-3333-3333-333333333333'
-- \set repartidor_id '44444444-4444-4444-4444-444444444444'
-- \set soporte_id '55555555-5555-5555-5555-555555555555'

-- Since we can't use dynamic UUIDs in seed, we'll use a fixed test dataset
-- To use this seed:
-- 1. Run: npx supabase db reset
-- 2. Get user IDs from: SELECT id, email FROM auth.users WHERE email LIKE '%@test.local'
-- 3. Replace the UUIDs below with actual IDs
-- 4. Run this seed again

-- ========================================================================
-- INSERT REGION (JONACATEPEC - REQUIRED FOR ALL RECORDS)
-- ========================================================================
-- Assumes region 1 already exists from migrations
-- Verify with: SELECT * FROM regiones WHERE id = 1;

-- ========================================================================
-- INSERT TEST DATA (STRUCTURAL ONLY)
-- ========================================================================
-- These INSERTs will fail if user UUIDs are not replaced
-- But the schema is now ready for manual insertion

-- Example for Pasajero (after getting correct UUID):
-- INSERT INTO perfiles (usuario_id, tipo, tipo_documento, numero_documento, nombre, apellido, telefono, estado)
-- VALUES ('ACTUAL_PASAJERO_UUID', 'pasajero', 'INE', '12345678', 'Juan', 'Pasajero', '5551234567', 'activo');

-- ========================================================================
-- INSERT CONFIGURATION DATA
-- ========================================================================
-- Tariff for Jonacatepec region (should already exist from migration 002)
-- But we can verify/update it here

-- INSERT INTO tarifas_por_region (region_id, tarifa_base_pesos, tarifa_por_km, moneda, estado)
-- VALUES (1, 15.00, 6.00, 'MXN', 'activa')
-- ON CONFLICT (region_id) DO UPDATE SET tarifa_base_pesos = 15.00, tarifa_por_km = 6.00;

-- ========================================================================
-- MANUAL SETUP INSTRUCTIONS
-- ========================================================================
-- After running migrations, follow these steps in Supabase:
--
-- 1. Go to: https://localhost:54323/project/default/auth/users (Supabase Studio)
--
-- 2. Create 5 test users:
--    - Email: pasajero@test.local, Password: Test123!
--    - Email: chofer@test.local, Password: Test123!
--    - Email: comercio@test.local, Password: Test123!
--    - Email: repartidor@test.local, Password: Test123!
--    - Email: soporte@test.local, Password: Test123!
--
-- 3. Copy the UUID of each user (visible in users list)
--
-- 4. Go to: SQL Editor > New Query
--
-- 5. For EACH user, run:
--    INSERT INTO perfiles (usuario_id, tipo, nombre, apellido, telefono, estado)
--    VALUES ('UUID_FROM_STEP_3', 'tipo_role', 'First', 'Last', '555123456', 'activo');
--
--    Replace tipo_role with: pasajero | chofer | comercio | repartidor | soporte
--
-- 6. Create a vehicle for chofer:
--    INSERT INTO vehiculos (region_id, tipo, modelo, color, capacidad_personas, chasis, placa)
--    VALUES (1, 'moto', 'Honda Wave', 'Negra', 1, 'ABC123XYZ', 'JCO1234');
--
-- 7. Link vehicle to chofer:
--    INSERT INTO persona_vehiculo (usuario_id, vehiculo_id, relacion, estado)
--    VALUES ('CHOFER_UUID', 'VEHICLE_UUID', 'solo_yo', 'activo');
--
-- Then you can run tests!

-- ========================================================================
-- VERIFY SETUP
-- ========================================================================
-- After completing the manual steps, run these queries to verify:

-- Check users created:
-- SELECT id, email FROM auth.users WHERE email LIKE '%@test.local' ORDER BY email;

-- Check profiles created:
-- SELECT usuario_id, tipo, nombre FROM perfiles WHERE tipo IN ('pasajero', 'chofer', 'comercio', 'repartidor', 'soporte');

-- Check vehicles:
-- SELECT id, placa, tipo FROM vehiculos;

-- Check vehicle-person links:
-- SELECT usuario_id, vehiculo_id, relacion FROM persona_vehiculo;

-- Check tariffs:
-- SELECT region_id, tarifa_base_pesos, tarifa_por_km FROM tarifas_por_region WHERE region_id = 1;
