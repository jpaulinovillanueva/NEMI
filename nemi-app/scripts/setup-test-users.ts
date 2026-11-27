#!/usr/bin/env node

/**
 * Setup Test Users for Local Supabase Auth
 * 
 * Creates auth users for testing RLS policies
 * Usage: npx ts-node scripts/setup-test-users.ts
 * 
 * Requires:
 * - SUPABASE_SERVICE_ROLE_KEY set
 * - Local Supabase running on localhost:54321
 */

import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'http://localhost:54321';
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

const TEST_USERS = [
  { email: 'pasajero.a@nemi.test', password: 'SecureTest123!' },
  { email: 'pasajero.b@nemi.test', password: 'SecureTest123!' },
  { email: 'chofer.a@nemi.test', password: 'SecureTest123!' },
  { email: 'chofer.b@nemi.test', password: 'SecureTest123!' },
  { email: 'comercio.a@nemi.test', password: 'SecureTest123!' },
  { email: 'comercio.b@nemi.test', password: 'SecureTest123!' },
  { email: 'repartidor.a@nemi.test', password: 'SecureTest123!' },
  { email: 'soporte.jonacatepec@nemi.test', password: 'SecureTest123!' },
  { email: 'soporte.tepoztlan@nemi.test', password: 'SecureTest123!' },
];

async function setupTestUsers() {
  if (!SERVICE_ROLE_KEY) {
    console.error('❌ SUPABASE_SERVICE_ROLE_KEY no configurado');
    console.error('Obtén la clave de: supabase/config.toml [auth] - service_role_key');
    process.exit(1);
  }

  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY);

  console.log(`📋 Creando usuarios de prueba en ${SUPABASE_URL}`);
  console.log('');

  for (const user of TEST_USERS) {
    try {
      const { data, error } = await admin.auth.admin.createUser({
        email: user.email,
        password: user.password,
        email_confirm: true,
      });

      if (error) {
        if (error.message?.includes('already registered')) {
          console.log(`✓ ${user.email} ya existe`);
        } else {
          console.error(`✗ ${user.email}: ${error.message}`);
        }
      } else {
        console.log(`✓ ${user.email} creado (ID: ${data.user?.id})`);
      }
    } catch (err) {
      console.error(`✗ Error creando ${user.email}:`, err);
    }
  }

  console.log('');
  console.log('✅ Setup de usuarios de prueba completado');
  console.log('Próximo paso: npm run test:integration');
}

setupTestUsers().catch(console.error);
