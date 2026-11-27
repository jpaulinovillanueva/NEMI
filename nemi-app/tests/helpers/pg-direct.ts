/**
 * Direct PostgreSQL Testing Helper - Local Development
 * 
 * Conecta directamente a PostgreSQL sin pasar por Kong REST API.
 * Genera JWTs manualmente para simular usuarios autenticados.
 * 
 * SOLO PARA TESTS LOCALES - Nunca en producción.
 */

import { Pool, Client as _PgClient } from 'pg';
import jwt from 'jsonwebtoken';

// JWT secret debe coincidir con JWT_SECRET en docker-compose
// Por defecto Supabase local usa: "super-secret-jwt-token-with-at-least-32-characters-long"
const JWT_SECRET = process.env.SUPABASE_JWT_SECRET || 'super-secret-jwt-token-with-at-least-32-characters-long';

interface TestUser {
  id: string;
  email: string;
  role: string;
  region_id: string;
}

// Pool de conexiones PostgreSQL directo
const pool = new Pool({
  host: process.env.SUPABASE_DB_HOST || 'localhost',
  port: parseInt(process.env.SUPABASE_DB_PORT || '54332'),
  database: process.env.SUPABASE_DB_NAME || 'postgres',
  user: process.env.SUPABASE_DB_USER || 'postgres',
  password: process.env.SUPABASE_DB_PASSWORD || 'postgres',
});

pool.on('error', (err) => {
  console.error('Error en pool PostgreSQL:', err);
});

export const TEST_USERS_DIRECT: Record<string, TestUser> = {
  pasajero_a: {
    id: '550e8400-e29b-41d4-a716-446655440001',
    email: 'pasajero.a@nemi.test',
    role: 'pasajero',
    region_id: 'jonacatepec',
  },
  pasajero_b: {
    id: '550e8400-e29b-41d4-a716-446655440002',
    email: 'pasajero.b@nemi.test',
    role: 'pasajero',
    region_id: 'jonacatepec',
  },
  chofer_a: {
    id: '550e8400-e29b-41d4-a716-446655440003',
    email: 'chofer.a@nemi.test',
    role: 'chofer',
    region_id: 'jonacatepec',
  },
  chofer_b: {
    id: '550e8400-e29b-41d4-a716-446655440004',
    email: 'chofer.b@nemi.test',
    role: 'chofer',
    region_id: 'jonacatepec',
  },
  comercio_a: {
    id: '550e8400-e29b-41d4-a716-446655440005',
    email: 'comercio.a@nemi.test',
    role: 'comercio',
    region_id: 'jonacatepec',
  },
  comercio_b: {
    id: '550e8400-e29b-41d4-a716-446655440006',
    email: 'comercio.b@nemi.test',
    role: 'comercio',
    region_id: 'jonacatepec',
  },
  repartidor_a: {
    id: '550e8400-e29b-41d4-a716-446655440007',
    email: 'repartidor.a@nemi.test',
    role: 'repartidor',
    region_id: 'jonacatepec',
  },
  soporte_jonacatepec: {
    id: '550e8400-e29b-41d4-a716-446655440008',
    email: 'soporte.jonacatepec@nemi.test',
    role: 'soporte',
    region_id: 'jonacatepec',
  },
  soporte_tepoztlan: {
    id: '550e8400-e29b-41d4-a716-446655440009',
    email: 'soporte.tepoztlan@nemi.test',
    role: 'soporte',
    region_id: 'tepoztlan',
  },
};

/**
 * Generar JWT válido para un usuario de test
 */
export function generateTestJWT(userKey: keyof typeof TEST_USERS_DIRECT): string {
  const user = TEST_USERS_DIRECT[userKey];
  
  const token = jwt.sign(
    {
      sub: user.id,
      email: user.email,
      aud: 'authenticated',
      role: 'authenticated',
    },
    JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: '1h',
    }
  );
  
  return token;
}

/**
 * Ejecutar query SQL con contexto de usuario (simula RLS)
 */
export async function queryAsUser(
  userKey: keyof typeof TEST_USERS_DIRECT,
  sql: string,
  values?: any[]
): Promise<any> {
  const user = TEST_USERS_DIRECT[userKey];
  const _jwt_token = generateTestJWT(userKey);
  
  const client = await pool.connect();
  try {
    // Set JWT token en la sesión para que RLS lo pueda usar
    await client.query('SELECT set_config($1, $2, false)', [
      'request.jwt.claim.sub',
      user.id,
    ]);
    await client.query('SELECT set_config($1, $2, false)', [
      'request.jwt.claim.role',
      user.role,
    ]);
    await client.query('SELECT set_config($1, $2, false)', [
      'request.jwt.claim.email',
      user.email,
    ]);
    
    // Ejecutar query
    const result = await client.query(sql, values);
    return result;
  } finally {
    client.release();
  }
}

/**
 * Ejecutar query con service role (bypass RLS para setup/cleanup)
 */
export async function queryAsServiceRole(
  sql: string,
  values?: any[]
): Promise<any> {
  const result = await pool.query(sql, values);
  return result;
}

/**
 * Limpiar todos los datos de test (usar con cuidado)
 */
export async function cleanupTestData(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    
    // Limpiar en orden inverso de dependencias
    await client.query('DELETE FROM notificaciones WHERE usuario_id IN (SELECT id FROM perfiles WHERE email LIKE $1)', ['%.nemi.test%']);
    await client.query('DELETE FROM tokens_dispositivo WHERE usuario_id IN (SELECT id FROM perfiles WHERE email LIKE $1)', ['%.nemi.test%']);
    await client.query('DELETE FROM calificaciones WHERE calificador_id IN (SELECT id FROM perfiles WHERE email LIKE $1) OR calificado_id IN (SELECT id FROM perfiles WHERE email LIKE $1)', ['%.nemi.test%']);
    await client.query('DELETE FROM incidencias WHERE usuario_id IN (SELECT id FROM perfiles WHERE email LIKE $1)', ['%.nemi.test%']);
    await client.query('DELETE FROM viajes WHERE pasajero_id IN (SELECT id FROM perfiles WHERE email LIKE $1) OR chofer_id IN (SELECT id FROM perfiles WHERE email LIKE $1)', ['%.nemi.test%']);
    await client.query('DELETE FROM solicitudes_viaje WHERE pasajero_id IN (SELECT id FROM perfiles WHERE email LIKE $1)', ['%.nemi.test%']);
    await client.query('DELETE FROM turnos_chofer WHERE chofer_id IN (SELECT id FROM perfiles WHERE email LIKE $1)', ['%.nemi.test%']);
    await client.query('DELETE FROM turnos_reparto WHERE repartidor_id IN (SELECT id FROM perfiles WHERE email LIKE $1)', ['%.nemi.test%']);
    await client.query('DELETE FROM relaciones_persona_vehiculo WHERE persona_id IN (SELECT id FROM perfiles WHERE email LIKE $1)', ['%.nemi.test%']);
    await client.query('DELETE FROM perfiles WHERE email LIKE $1', ['%.nemi.test%']);
    
    await client.query('COMMIT');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Cerrar pool de conexiones
 */
export async function closePool(): Promise<void> {
  await pool.end();
}

export default pool;
