/**
 * Test Script - Validar autenticación de usuarios de test (vía Postgres directo)
 * 
 * Ejecutar: node validate-auth-direct.mjs
 */

import { _createClient } from '@supabase/supabase-js';
import { Client as PgClient } from 'pg';
import dotenv from 'dotenv';

// Load .env.local
dotenv.config({ path: '.env.local' });

const dbConfig = {
  host: process.env.SUPABASE_DB_HOST,
  port: parseInt(process.env.SUPABASE_DB_PORT),
  database: process.env.SUPABASE_DB_NAME,
  user: process.env.SUPABASE_DB_USER,
  password: process.env.SUPABASE_DB_PASSWORD,
};

console.log('\n🔍 Validando Usuarios de Test vía PostgreSQL\n');
console.log(`Conectando a: ${dbConfig.host}:${dbConfig.port}/${dbConfig.database}\n`);

const testUsers = [
  { email: 'pasajero.a@nemi.test', role: 'pasajero', region_id: 'jonacatepec' },
  { email: 'pasajero.b@nemi.test', role: 'pasajero', region_id: 'jonacatepec' },
  { email: 'chofer.a@nemi.test', role: 'chofer', region_id: 'jonacatepec' },
  { email: 'chofer.b@nemi.test', role: 'chofer', region_id: 'jonacatepec' },
  { email: 'comercio.a@nemi.test', role: 'comercio', region_id: 'jonacatepec' },
  { email: 'comercio.b@nemi.test', role: 'comercio', region_id: 'jonacatepec' },
  { email: 'repartidor.a@nemi.test', role: 'repartidor', region_id: 'jonacatepec' },
  { email: 'soporte.jonacatepec@nemi.test', role: 'soporte', region_id: 'jonacatepec' },
  { email: 'soporte.tepoztlan@nemi.test', role: 'soporte', region_id: 'tepoztlan' },
];

async function validateUsersInDB() {
  const client = new PgClient(dbConfig);
  
  try {
    await client.connect();
    console.log('✅ Conexión a PostgreSQL exitosa\n');
  } catch (err) {
    console.log(`❌ Error de conexión: ${err.message}\n`);
    process.exit(1);
  }

  console.log('═'.repeat(70));
  console.log('USUARIOS EN BASE DE DATOS');
  console.log('═'.repeat(70));

  let found = 0;
  let missing = 0;

  for (const user of testUsers) {
    try {
      const result = await client.query(
        `SELECT id, email, tipo_usuario, region_id, created_at 
         FROM perfiles 
         WHERE email = $1`,
        [user.email]
      );

      if (result.rows.length === 0) {
        console.log(`❌ ${user.email} (${user.role})`);
        console.log(`   No encontrado en tabla perfiles\n`);
        missing++;
        continue;
      }

      const profile = result.rows[0];
      console.log(`✅ ${user.email} (${user.role})`);
      console.log(`   ID: ${profile.id.substring(0, 8)}...`);
      console.log(`   Rol BD: ${profile.tipo_usuario}`);
      console.log(`   Región: ${profile.region_id}`);
      console.log(`   Creado: ${new Date(profile.created_at).toISOString()}\n`);
      found++;
    } catch (err) {
      console.log(`❌ ${user.email} (${user.role})`);
      console.log(`   Error: ${err.message}\n`);
      missing++;
    }
  }

  await client.end();

  console.log('═'.repeat(70));
  console.log(`RESUMEN: ${found} encontrados, ${missing} faltantes\n`);

  if (missing === 0) {
    console.log('✅ TODOS LOS USUARIOS EXISTEN EN LA BD\n');
    process.exit(0);
  } else {
    console.log('❌ FALTAN USUARIOS EN LA BD\n');
    process.exit(1);
  }
}

validateUsersInDB();
