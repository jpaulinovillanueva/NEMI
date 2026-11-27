/**
 * Setup: Create test users in Supabase Auth using direct SQL
 */

import { Pool } from 'pg';
import crypto from 'crypto';

const pool = new Pool({
  host: '127.0.0.1',
  port: 54332,
  user: 'postgres',
  password: 'postgres',
  database: 'postgres',
});

const TEST_USERS = [
  { id: '550e8400-e29b-41d4-a716-446655440001', email: 'pasajero.a@nemi.test', password: 'SecureTest123!', nombre: 'María', telefono: '+525551234567', tipo_usuario: 'pasajero', region: 'Jonacatepec' },
  { id: '550e8400-e29b-41d4-a716-446655440002', email: 'pasajero.b@nemi.test', password: 'SecureTest123!', nombre: 'Juan', telefono: '+525551234568', tipo_usuario: 'pasajero', region: 'Jonacatepec' },
  { id: '550e8400-e29b-41d4-a716-446655440003', email: 'chofer.a@nemi.test', password: 'SecureTest123!', nombre: 'Carlos', telefono: '+525551234569', tipo_usuario: 'chofer', region: 'Jonacatepec' },
  { id: '550e8400-e29b-41d4-a716-446655440004', email: 'chofer.b@nemi.test', password: 'SecureTest123!', nombre: 'Antonio', telefono: '+525551234570', tipo_usuario: 'chofer', region: 'Jonacatepec' },
  { id: '550e8400-e29b-41d4-a716-446655440005', email: 'comercio.a@nemi.test', password: 'SecureTest123!', nombre: 'Rosa', telefono: '+525551234571', tipo_usuario: 'comercio', region: 'Jonacatepec' },
  { id: '550e8400-e29b-41d4-a716-446655440006', email: 'comercio.b@nemi.test', password: 'SecureTest123!', nombre: 'Diego', telefono: '+525551234572', tipo_usuario: 'comercio', region: 'Jonacatepec' },
  { id: '550e8400-e29b-41d4-a716-446655440007', email: 'repartidor.a@nemi.test', password: 'SecureTest123!', nombre: 'Luis', telefono: '+525551234573', tipo_usuario: 'repartidor', region: 'Jonacatepec' },
  { id: '550e8400-e29b-41d4-a716-446655440008', email: 'soporte.jonacatepec@nemi.test', password: 'SecureTest123!', nombre: 'Soporte JCA', telefono: '+525551234574', tipo_usuario: 'soporte', region: 'Jonacatepec' },
  { id: '550e8400-e29b-41d4-a716-446655440009', email: 'soporte.tepoztlan@nemi.test', password: 'SecureTest123!', nombre: 'Soporte TEP', telefono: '+525551234575', tipo_usuario: 'soporte', region: 'Tepoztlán' },
];

async function createTestUsers() {
  try {
    console.log('🔧 Creating test users in PostgreSQL auth.users...\n');

    for (const user of TEST_USERS) {
      // Check if user exists
      const existCheck = await pool.query(
        'SELECT id FROM auth.users WHERE id = $1',
        [user.id]
      );

      if (existCheck.rows.length > 0) {
        console.log(`⚠️  ${user.email} - already exists, skipping`);
        continue;
      }

      // Create auth.user with password
      const _userResult = await pool.query(
        `INSERT INTO auth.users (
          id, email, encrypted_password, email_confirmed_at, 
          created_at, updated_at, raw_app_meta_data, raw_user_meta_data, is_sso_user
        ) VALUES ($1, $2, crypt($3, gen_salt('bf', 12)), NOW(), NOW(), NOW(), 
          '{"provider":"email","providers":["email"]}'::jsonb, 
          '{}'::jsonb, false)
        RETURNING id`,
        [user.id, user.email, user.password]
      );

      console.log(`✓ ${user.email} - auth.user created`);

      // Create identity for email/password auth
      const identityId = crypto.randomUUID();
      const _identityResult = await pool.query(
        `INSERT INTO auth.identities (id, user_id, identity_data, provider, created_at, updated_at)
        VALUES ($1, $2, 
          jsonb_build_object('sub', $2::text, 'email', $3), 
          'email', NOW(), NOW())
        RETURNING id`,
        [identityId, user.id, user.email]
      );

      console.log(`  → identity created for ${user.email}`);

      // Create perfil record (linked to auth.user)
      const regionResult = await pool.query(
        `SELECT id FROM regiones WHERE nombre = $1 LIMIT 1`,
        [user.region]
      );

      if (regionResult.rows.length === 0) {
        console.log(`  ⚠️  Region ${user.region} not found, skipping perfil`);
        continue;
      }

      const regionId = regionResult.rows[0].id;

      await pool.query(
        `INSERT INTO perfiles (id, email, nombre, telefono, tipo_usuario, region_id, creado_en, actualizado_en)
        VALUES ($1, $2, $3, $4, $5, $6, NOW(), NOW())
        ON CONFLICT (id) DO NOTHING`,
        [user.id, user.email, user.nombre, user.telefono, user.tipo_usuario, regionId]
      );

      console.log(`  → perfil created with tipo_usuario=${user.tipo_usuario}`);
    }

    console.log('\n✅ Test users setup complete\n');

    // Verify
    const userCount = await pool.query(
      `SELECT COUNT(*) as count FROM auth.users WHERE email LIKE '%.nemi.test'`
    );
    console.log(`📊 Total test users in auth.users: ${userCount.rows[0].count}`);

    const identityCount = await pool.query(
      `SELECT COUNT(*) as count FROM auth.identities 
       WHERE identity_data->>'email' LIKE '%.nemi.test'`
    );
    console.log(`📊 Total identities: ${identityCount.rows[0].count}`);

  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

createTestUsers();
