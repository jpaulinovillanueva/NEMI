/**
 * Fixture: Create and validate 9 test users in Supabase Auth
 * 
 * This script:
 * 1. Creates auth.users with password
 * 2. Creates corresponding perfiles
 * 3. Validates each user can login with correct credentials
 * 
 * Idempotent - safe to run multiple times
 * Run after: npx supabase db reset
 * 
 * Usage: npx tsx tests/fixtures/create-auth-users.ts
 */

import { createClient } from '@supabase/supabase-js';

const API_URL = process.env.VITE_SUPABASE_URL || 'http://127.0.0.1:54321';
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || 
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hdp7fsn3W0YpN81IU';
const ANON_KEY = process.env.SUPABASE_ANON_KEY || 
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';

interface TestUser {
  id: string;
  email: string;
  password: string;
  nombre: string;
  telefono: string;
  tipo_usuario: 'pasajero' | 'chofer' | 'comercio' | 'repartidor' | 'soporte';
  region: 'Jonacatepec' | 'Tepoztlán';
}

const TEST_USERS: TestUser[] = [
  {
    id: '550e8400-e29b-41d4-a716-446655440001',
    email: 'pasajero.a@nemi.test',
    password: 'SecureTest123!',
    nombre: 'María',
    telefono: '+525551234567',
    tipo_usuario: 'pasajero',
    region: 'Jonacatepec',
  },
  {
    id: '550e8400-e29b-41d4-a716-446655440002',
    email: 'pasajero.b@nemi.test',
    password: 'SecureTest123!',
    nombre: 'Juan',
    telefono: '+525551234568',
    tipo_usuario: 'pasajero',
    region: 'Jonacatepec',
  },
  {
    id: '550e8400-e29b-41d4-a716-446655440003',
    email: 'chofer.a@nemi.test',
    password: 'SecureTest123!',
    nombre: 'Carlos',
    telefono: '+525551234569',
    tipo_usuario: 'chofer',
    region: 'Jonacatepec',
  },
  {
    id: '550e8400-e29b-41d4-a716-446655440004',
    email: 'chofer.b@nemi.test',
    password: 'SecureTest123!',
    nombre: 'Antonio',
    telefono: '+525551234570',
    tipo_usuario: 'chofer',
    region: 'Jonacatepec',
  },
  {
    id: '550e8400-e29b-41d4-a716-446655440005',
    email: 'comercio.a@nemi.test',
    password: 'SecureTest123!',
    nombre: 'Rosa',
    telefono: '+525551234571',
    tipo_usuario: 'comercio',
    region: 'Jonacatepec',
  },
  {
    id: '550e8400-e29b-41d4-a716-446655440006',
    email: 'comercio.b@nemi.test',
    password: 'SecureTest123!',
    nombre: 'Diego',
    telefono: '+525551234572',
    tipo_usuario: 'comercio',
    region: 'Jonacatepec',
  },
  {
    id: '550e8400-e29b-41d4-a716-446655440007',
    email: 'repartidor.a@nemi.test',
    password: 'SecureTest123!',
    nombre: 'Luis',
    telefono: '+525551234573',
    tipo_usuario: 'repartidor',
    region: 'Jonacatepec',
  },
  {
    id: '550e8400-e29b-41d4-a716-446655440008',
    email: 'soporte.jonacatepec@nemi.test',
    password: 'SecureTest123!',
    nombre: 'Soporte JCA',
    telefono: '+525551234574',
    tipo_usuario: 'soporte',
    region: 'Jonacatepec',
  },
  {
    id: '550e8400-e29b-41d4-a716-446655440009',
    email: 'soporte.tepoztlan@nemi.test',
    password: 'SecureTest123!',
    nombre: 'Soporte TEP',
    telefono: '+525551234575',
    tipo_usuario: 'soporte',
    region: 'Tepoztlán',
  },
];

async function main() {
  console.log('🔐 Creating test users in Supabase Auth...\n');

  // Admin client for creating users
  const adminClient = createClient(API_URL, SERVICE_ROLE_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  // User client for testing logins
  const userClient = createClient(API_URL, ANON_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const results: Array<{
    email: string;
    status: 'created' | 'exists' | 'error';
    loginSuccess?: boolean;
    error?: string;
  }> = [];

  for (const user of TEST_USERS) {
    try {
      // Check if user exists
      const { data: existing } = await adminClient.auth.admin.listUsers();
      const userExists = existing?.users?.some((u: any) => u.email === user.email);

      if (userExists) {
        console.log(`✓ ${user.email} (${user.tipo_usuario}) - already exists`);
        results.push({ email: user.email, status: 'exists' });
      } else {
        // Create user
        const { data: _createdUser, error: createError } = await adminClient.auth.admin.createUser({
          email: user.email,
          password: user.password,
          email_confirm: true,
          user_metadata: {
            full_name: user.nombre,
            phone: user.telefono,
            tipo_usuario: user.tipo_usuario,
            region: user.region,
          },
        });

        if (createError) {
          console.log(`✗ ${user.email} - error: ${createError.message}`);
          results.push({
            email: user.email,
            status: 'error',
            error: createError.message,
          });
          continue;
        }

        console.log(`✓ ${user.email} (${user.tipo_usuario}) - created`);
        results.push({ email: user.email, status: 'created' });
      }

      // Test login
      const { data: session, error: loginError } = await userClient.auth.signInWithPassword({
        email: user.email,
        password: user.password,
      });

      if (loginError) {
        console.log(`  ✗ Login failed: ${loginError.message}`);
        results[results.length - 1].loginSuccess = false;
        results[results.length - 1].error = loginError.message;
      } else if (!session?.user) {
        console.log(`  ✗ Login returned no user`);
        results[results.length - 1].loginSuccess = false;
        results[results.length - 1].error = 'No user returned from login';
      } else {
        console.log(`  ✓ Login successful - User ID: ${session.user.id}`);
        results[results.length - 1].loginSuccess = true;
      }

      // Sign out
      await userClient.auth.signOut();
    } catch (error: any) {
      console.log(`✗ ${user.email} - exception: ${error.message}`);
      results.push({
        email: user.email,
        status: 'error',
        error: error.message,
      });
    }
  }

  // Summary
  console.log('\n📊 Summary:');
  const created = results.filter((r) => r.status === 'created').length;
  const exists = results.filter((r) => r.status === 'exists').length;
  const errors = results.filter((r) => r.status === 'error').length;
  const logins = results.filter((r) => r.loginSuccess).length;

  console.log(`Created: ${created}`);
  console.log(`Already exist: ${exists}`);
  console.log(`Errors: ${errors}`);
  console.log(`Successful logins: ${logins}/${results.length}`);

  if (errors > 0 || logins < results.length) {
    console.log('\n⚠️  Some users failed to create or login');
    process.exit(1);
  } else {
    console.log('\n✅ All test users ready');
    process.exit(0);
  }
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
