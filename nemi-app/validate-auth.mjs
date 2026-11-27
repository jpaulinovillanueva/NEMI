/**
 * Test Script - Validar autenticación de usuarios de test
 * 
 * Ejecutar: node validate-auth.mjs
 */

import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

// Load .env.local
dotenv.config({ path: '.env.local' });

const supabaseUrl = process.env.VITE_SUPABASE_URL;
const anonKey = process.env.VITE_SUPABASE_ANON_KEY;

console.log('\n🔍 Validando Autenticación Local\n');
console.log(`URL: ${supabaseUrl}`);
console.log(`Anon Key presente: ${anonKey ? 'Sí' : 'No'}\n`);

const testUsers = [
  { email: 'pasajero.a@nemi.test', password: 'SecureTest123!', role: 'pasajero' },
  { email: 'pasajero.b@nemi.test', password: 'SecureTest123!', role: 'pasajero' },
  { email: 'chofer.a@nemi.test', password: 'SecureTest123!', role: 'chofer' },
  { email: 'chofer.b@nemi.test', password: 'SecureTest123!', role: 'chofer' },
  { email: 'comercio.a@nemi.test', password: 'SecureTest123!', role: 'comercio' },
  { email: 'comercio.b@nemi.test', password: 'SecureTest123!', role: 'comercio' },
  { email: 'repartidor.a@nemi.test', password: 'SecureTest123!', role: 'repartidor' },
  { email: 'soporte.jonacatepec@nemi.test', password: 'SecureTest123!', role: 'soporte' },
  { email: 'soporte.tepoztlan@nemi.test', password: 'SecureTest123!', role: 'soporte' },
];

async function validateAuth() {
  const client = createClient(supabaseUrl, anonKey);
  
  console.log('═'.repeat(70));
  console.log('RESULTADOS DE AUTENTICACIÓN');
  console.log('═'.repeat(70));
  
  let passed = 0;
  let failed = 0;
  
  for (const user of testUsers) {
    try {
      const { data, error } = await client.auth.signInWithPassword({
        email: user.email,
        password: user.password,
      });
      
      if (error) {
        console.log(`❌ ${user.email} (${user.role})`);
        console.log(`   Error: ${error.message}\n`);
        failed++;
        continue;
      }
      
      if (!data.user || !data.session) {
        console.log(`❌ ${user.email} (${user.role})`);
        console.log(`   No session returned\n`);
        failed++;
        continue;
      }
      
      // Verify profile
      const { data: profile, error: profileError } = await client
        .from('perfiles')
        .select('id, email, tipo_usuario, region_id')
        .eq('id', data.user.id)
        .single();
      
      if (profileError || !profile) {
        console.log(`⚠️  ${user.email} (${user.role})`);
        console.log(`   Auth OK | Perfil no encontrado\n`);
        failed++;
        continue;
      }
      
      console.log(`✅ ${user.email} (${user.role})`);
      console.log(`   User ID: ${data.user.id.substring(0, 8)}...`);
      console.log(`   JWT: ${data.session.access_token.substring(0, 20)}...`);
      console.log(`   Rol BD: ${profile.tipo_usuario}`);
      console.log(`   Región: ${profile.region_id}\n`);
      
      passed++;
    } catch (err) {
      console.log(`❌ ${user.email} (${user.role})`);
      console.log(`   Error: ${err.message}\n`);
      failed++;
    }
  }
  
  console.log('═'.repeat(70));
  console.log(`RESUMEN: ${passed} aprobados, ${failed} fallidos\n`);
  
  if (failed === 0) {
    console.log('✅ TODAS LAS CUENTAS FUNCIONAN CORRECTAMENTE\n');
    process.exit(0);
  } else {
    console.log('❌ ALGUNAS CUENTAS FALLARON - Revisar migraciones\n');
    process.exit(1);
  }
}

validateAuth();
