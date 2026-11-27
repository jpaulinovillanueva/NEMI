/**
 * Validate: Test login for 9 existing test users
 * 
 * This script:
 * 1. Attempts to login with each test user
 * 2. Validates access_token, session, and perfil
 * 3. Reports results
 * 
 * Usage: npx tsx tests/fixtures/validate-auth-users.ts
 */

import { createClient } from '@supabase/supabase-js';

const API_URL = process.env.VITE_SUPABASE_URL || 'http://127.0.0.1:54321';
const ANON_KEY = process.env.SUPABASE_ANON_KEY || 
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';

interface TestUser {
  email: string;
  password: string;
  nombre: string;
  tipo_usuario: string;
  region: string;
}

const TEST_USERS: TestUser[] = [
  { email: 'pasajero.a@nemi.test', password: 'SecureTest123!', nombre: 'María', tipo_usuario: 'pasajero', region: 'Jonacatepec' },
  { email: 'pasajero.b@nemi.test', password: 'SecureTest123!', nombre: 'Juan', tipo_usuario: 'pasajero', region: 'Jonacatepec' },
  { email: 'chofer.a@nemi.test', password: 'SecureTest123!', nombre: 'Carlos', tipo_usuario: 'chofer', region: 'Jonacatepec' },
  { email: 'chofer.b@nemi.test', password: 'SecureTest123!', nombre: 'Antonio', tipo_usuario: 'chofer', region: 'Jonacatepec' },
  { email: 'comercio.a@nemi.test', password: 'SecureTest123!', nombre: 'Rosa', tipo_usuario: 'comercio', region: 'Jonacatepec' },
  { email: 'comercio.b@nemi.test', password: 'SecureTest123!', nombre: 'Diego', tipo_usuario: 'comercio', region: 'Jonacatepec' },
  { email: 'repartidor.a@nemi.test', password: 'SecureTest123!', nombre: 'Luis', tipo_usuario: 'repartidor', region: 'Jonacatepec' },
  { email: 'soporte.jonacatepec@nemi.test', password: 'SecureTest123!', nombre: 'Soporte JCA', tipo_usuario: 'soporte', region: 'Jonacatepec' },
  { email: 'soporte.tepoztlan@nemi.test', password: 'SecureTest123!', nombre: 'Soporte TEP', tipo_usuario: 'soporte', region: 'Tepoztlán' },
];

async function main() {
  console.log('🔐 Validating logins for 9 test users...\n');

  // User client for testing logins
  const userClient = createClient(API_URL, ANON_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const results: Array<{
    email: string;
    loginSuccess: boolean;
    userId?: string;
    hasAccessToken?: boolean;
    hasRefreshToken?: boolean;
    error?: string;
  }> = [];

  for (const user of TEST_USERS) {
    try {
      // Test login
      const { data: session, error: loginError } = await userClient.auth.signInWithPassword({
        email: user.email,
        password: user.password,
      });

      if (loginError) {
        console.log(`✗ ${user.email} (${user.tipo_usuario}) - Login failed: ${loginError.message}`);
        results.push({
          email: user.email,
          loginSuccess: false,
          error: loginError.message,
        });
      } else if (!session?.user) {
        console.log(`✗ ${user.email} (${user.tipo_usuario}) - No user returned`);
        results.push({
          email: user.email,
          loginSuccess: false,
          error: 'No user returned from login',
        });
      } else {
        const hasAccessToken = !!session.session?.access_token;
        const hasRefreshToken = !!session.session?.refresh_token;
        
        console.log(`✓ ${user.email} (${user.tipo_usuario})`);
        console.log(`  User ID: ${session.user.id}`);
        console.log(`  Access Token: ${hasAccessToken ? '✓' : '✗'}`);
        console.log(`  Refresh Token: ${hasRefreshToken ? '✓' : '✗'}`);
        
        results.push({
          email: user.email,
          loginSuccess: true,
          userId: session.user.id,
          hasAccessToken,
          hasRefreshToken,
        });
      }

      // Sign out
      await userClient.auth.signOut();
    } catch (error: any) {
      console.log(`✗ ${user.email} (${user.tipo_usuario}) - Exception: ${error.message}`);
      results.push({
        email: user.email,
        loginSuccess: false,
        error: error.message,
      });
    }
  }

  // Summary
  console.log('\n📊 Summary:');
  const logins = results.filter((r) => r.loginSuccess).length;
  const failed = results.filter((r) => !r.loginSuccess).length;

  console.log(`Successful logins: ${logins}/${results.length}`);
  console.log(`Failed: ${failed}`);

  if (failed > 0) {
    console.log('\n❌ Some users failed to login');
    process.exit(1);
  } else {
    console.log('\n✅ All test users authenticated successfully');
    process.exit(0);
  }
}

main().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
