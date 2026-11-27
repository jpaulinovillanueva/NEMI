-- Insert test users into auth.users
INSERT INTO auth.users (
  id, email, encrypted_password, email_confirmed_at, 
  created_at, updated_at, raw_app_meta_data, raw_user_meta_data, is_sso_user
) VALUES
  ('550e8400-e29b-41d4-a716-446655440001', 'pasajero.a@nemi.test', crypt('SecureTest123!', gen_salt('bf', 12)), NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, false),
  ('550e8400-e29b-41d4-a716-446655440002', 'pasajero.b@nemi.test', crypt('SecureTest123!', gen_salt('bf', 12)), NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, false),
  ('550e8400-e29b-41d4-a716-446655440003', 'chofer.a@nemi.test', crypt('SecureTest123!', gen_salt('bf', 12)), NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, false),
  ('550e8400-e29b-41d4-a716-446655440004', 'chofer.b@nemi.test', crypt('SecureTest123!', gen_salt('bf', 12)), NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, false),
  ('550e8400-e29b-41d4-a716-446655440005', 'comercio.a@nemi.test', crypt('SecureTest123!', gen_salt('bf', 12)), NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, false),
  ('550e8400-e29b-41d4-a716-446655440006', 'comercio.b@nemi.test', crypt('SecureTest123!', gen_salt('bf', 12)), NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, false),
  ('550e8400-e29b-41d4-a716-446655440007', 'repartidor.a@nemi.test', crypt('SecureTest123!', gen_salt('bf', 12)), NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, false),
  ('550e8400-e29b-41d4-a716-446655440008', 'soporte.jonacatepec@nemi.test', crypt('SecureTest123!', gen_salt('bf', 12)), NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, false),
  ('550e8400-e29b-41d4-a716-446655440009', 'soporte.tepoztlan@nemi.test', crypt('SecureTest123!', gen_salt('bf', 12)), NOW(), NOW(), NOW(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, false)
ON CONFLICT (id) DO NOTHING;

-- Create identities
INSERT INTO auth.identities (id, user_id, identity_data, provider, created_at, updated_at)
SELECT 
  gen_random_uuid(),
  id,
  jsonb_build_object('sub', id::text, 'email', email),
  'email',
  NOW(),
  NOW()
FROM auth.users
WHERE email LIKE '%.nemi.test'
  AND NOT EXISTS (
    SELECT 1 FROM auth.identities 
    WHERE auth.identities.user_id = auth.users.id 
    AND auth.identities.provider = 'email'
  )
ON CONFLICT DO NOTHING;

SELECT COUNT(*) FROM auth.users WHERE email LIKE '%.nemi.test';
SELECT COUNT(*) FROM auth.identities WHERE identity_data->>'email' LIKE '%.nemi.test';
