import { Pool } from 'pg';

interface TestUser {
  email: string;
  role: 'pasajero' | 'chofer' | 'comercio' | 'repartidor' | 'soporte';
  region: 'Jonacatepec' | 'Tepoztlán';
}

export const TEST_USERS_DIRECT: Record<string, TestUser> = {
  pasajero_a: { email: 'pasajero.a@nemi.test', role: 'pasajero', region: 'Jonacatepec' },
  pasajero_b: { email: 'pasajero.b@nemi.test', role: 'pasajero', region: 'Tepoztlán' },
  chofer_a: { email: 'chofer.a@nemi.test', role: 'chofer', region: 'Jonacatepec' },
  chofer_b: { email: 'chofer.b@nemi.test', role: 'chofer', region: 'Jonacatepec' },
  comercio_a: { email: 'comercio.a@nemi.test', role: 'comercio', region: 'Jonacatepec' },
  comercio_b: { email: 'comercio.b@nemi.test', role: 'comercio', region: 'Jonacatepec' },
  repartidor_a: { email: 'repartidor.a@nemi.test', role: 'repartidor', region: 'Jonacatepec' },
  soporte_jonacatepec: { email: 'soporte.jonacatepec@nemi.test', role: 'soporte', region: 'Jonacatepec' },
  soporte_tepoztlan: { email: 'soporte.tepoztlan@nemi.test', role: 'soporte', region: 'Tepoztlán' },
};

const pool = new Pool({
  host: process.env.SUPABASE_DB_HOST || 'localhost',
  port: Number.parseInt(process.env.SUPABASE_DB_PORT || '54332', 10),
  database: process.env.SUPABASE_DB_NAME || 'postgres',
  user: process.env.SUPABASE_DB_USER || 'postgres',
  password: process.env.SUPABASE_DB_PASSWORD || 'postgres',
});

pool.on('error', (error) => {
  console.error('Error en pool PostgreSQL:', error.message);
});

export async function getTestProfile(userKey: keyof typeof TEST_USERS_DIRECT) {
  const user = TEST_USERS_DIRECT[userKey];
  const result = await pool.query(
    `SELECT id, email, tipo_usuario, region_id
     FROM public.perfiles WHERE email = $1`,
    [user.email],
  );
  if (result.rows.length !== 1) {
    throw new Error(`Perfil Auth de fixture ausente o duplicado: ${user.email}`);
  }
  return result.rows[0] as { id: string; email: string; tipo_usuario: string; region_id: string };
}

export async function queryAsUser(
  userKey: keyof typeof TEST_USERS_DIRECT,
  sql: string,
  values?: unknown[],
) {
  const user = TEST_USERS_DIRECT[userKey];
  const profile = await getTestProfile(userKey);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query("SELECT set_config('request.jwt.claim.sub', $1, true)", [profile.id]);
    await client.query("SELECT set_config('request.jwt.claim.role', 'authenticated', true)");
    await client.query("SELECT set_config('request.jwt.claim.email', $1, true)", [user.email]);
    await client.query('SET LOCAL ROLE authenticated');
    return await client.query(sql, values);
  } finally {
    await client.query('ROLLBACK').catch(() => undefined);
    client.release();
  }
}

export async function queryAsServiceRole(sql: string, values?: unknown[]) {
  return pool.query(sql, values);
}

export async function closePool() {
  await pool.end();
}

export default pool;
