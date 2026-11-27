-- Create test users in Supabase Auth
-- Run this after `npm run supabase:reset`

-- Note: Supabase Auth users must have matching IDs with perfiles table
-- IDs: 550e8400-e29b-41d4-a716-446655440001 to 009

-- Insert users into auth.users (Supabase Auth schema)
INSERT INTO auth.users (
  id, email, encrypted_password, email_confirmed_at, created_at, updated_at, 
  raw_app_meta_data, raw_user_meta_data, is_sso_user
) VALUES
  ('550e8400-e29b-41d4-a716-446655440001', 'pasajero.a@nemi.test', crypt('SecureTest123!', gen_salt('bf')), NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}'::jsonb, false),
  ('550e8400-e29b-41d4-a716-446655440002', 'pasajero.b@nemi.test', crypt('SecureTest123!', gen_salt('bf')), NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}'::jsonb, false),
  ('550e8400-e29b-41d4-a716-446655440003', 'chofer.a@nemi.test', crypt('SecureTest123!', gen_salt('bf')), NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}'::jsonb, false),
  ('550e8400-e29b-41d4-a716-446655440004', 'chofer.b@nemi.test', crypt('SecureTest123!', gen_salt('bf')), NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}'::jsonb, false),
  ('550e8400-e29b-41d4-a716-446655440005', 'comercio.a@nemi.test', crypt('SecureTest123!', gen_salt('bf')), NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}'::jsonb, false),
  ('550e8400-e29b-41d4-a716-446655440006', 'comercio.b@nemi.test', crypt('SecureTest123!', gen_salt('bf')), NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}'::jsonb, false),
  ('550e8400-e29b-41d4-a716-446655440007', 'repartidor.a@nemi.test', crypt('SecureTest123!', gen_salt('bf')), NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}'::jsonb, false),
  ('550e8400-e29b-41d4-a716-446655440008', 'soporte.jonacatepec@nemi.test', crypt('SecureTest123!', gen_salt('bf')), NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}'::jsonb, false),
  ('550e8400-e29b-41d4-a716-446655440009', 'soporte.tepoztlan@nemi.test', crypt('SecureTest123!', gen_salt('bf')), NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}', '{}'::jsonb, false)
ON CONFLICT DO NOTHING;

-- Link auth users to perfiles with appropriate roles
-- Perfiles ID debe coincidir con auth.users.id para que RLS funcione

INSERT INTO perfiles (id, email, nombre, telefono, tipo_usuario, region_id, creado_en, actualizado_en)
VALUES
  ('550e8400-e29b-41d4-a716-446655440001', 'pasajero.a@nemi.test', 'María', '+525551234567', 'pasajero', (SELECT id FROM regiones WHERE nombre = 'Jonacatepec' LIMIT 1), NOW(), NOW()),
  ('550e8400-e29b-41d4-a716-446655440002', 'pasajero.b@nemi.test', 'Juan', '+525551234568', 'pasajero', (SELECT id FROM regiones WHERE nombre = 'Jonacatepec' LIMIT 1), NOW(), NOW()),
  ('550e8400-e29b-41d4-a716-446655440003', 'chofer.a@nemi.test', 'Carlos', '+525551234569', 'chofer', (SELECT id FROM regiones WHERE nombre = 'Jonacatepec' LIMIT 1), NOW(), NOW()),
  ('550e8400-e29b-41d4-a716-446655440004', 'chofer.b@nemi.test', 'Antonio', '+525551234570', 'chofer', (SELECT id FROM regiones WHERE nombre = 'Jonacatepec' LIMIT 1), NOW(), NOW()),
  ('550e8400-e29b-41d4-a716-446655440005', 'comercio.a@nemi.test', 'Rosa', '+525551234571', 'comercio', (SELECT id FROM regiones WHERE nombre = 'Jonacatepec' LIMIT 1), NOW(), NOW()),
  ('550e8400-e29b-41d4-a716-446655440006', 'comercio.b@nemi.test', 'Diego', '+525551234572', 'comercio', (SELECT id FROM regiones WHERE nombre = 'Jonacatepec' LIMIT 1), NOW(), NOW()),
  ('550e8400-e29b-41d4-a716-446655440007', 'repartidor.a@nemi.test', 'Luis', '+525551234573', 'repartidor', (SELECT id FROM regiones WHERE nombre = 'Jonacatepec' LIMIT 1), NOW(), NOW()),
  ('550e8400-e29b-41d4-a716-446655440008', 'soporte.jonacatepec@nemi.test', 'Soporte JCA', '+525551234574', 'soporte', (SELECT id FROM regiones WHERE nombre = 'Jonacatepec' LIMIT 1), NOW(), NOW()),
  ('550e8400-e29b-41d4-a716-446655440009', 'soporte.tepoztlan@nemi.test', 'Soporte TEP', '+525551234575', 'soporte', (SELECT id FROM regiones WHERE nombre = 'Tepoztlán' LIMIT 1), NOW(), NOW());
