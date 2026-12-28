import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { queryAsUser } from './pg-direct';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;
const TEST_PASSWORD = process.env.NEMI_TEST_PASSWORD;

export interface AuthTestUser {
  email: string;
  role: 'pasajero' | 'chofer' | 'comercio' | 'repartidor' | 'soporte' | 'admin';
  region: string;
}

export const TEST_USERS: Record<string, AuthTestUser> = {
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

export async function getTestClient(userKey: keyof typeof TEST_USERS) {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !TEST_PASSWORD) {
    throw new Error('Falta configuración Auth local; ejecutar npm run test:setup:local.');
  }

  const user = TEST_USERS[userKey];
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      storageKey: `nemi-test-${userKey}-${randomUUID()}`,
    },
  });
  const { error } = await client.auth.signInWithPassword({
    email: user.email,
    password: TEST_PASSWORD,
  });
  if (error) throw new Error(`No inició sesión ${user.email}: ${error.message}`);
  return client;
}

export function getAnonTestClient() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error('Falta configuración de Supabase local.');
  }

  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      storageKey: `nemi-test-anon-${randomUUID()}`,
    },
  });
}

export async function getTestClientAsUser(userKey: keyof typeof TEST_USERS) {
  return getTestClient(userKey);
}

export interface RLSTestResult {
  usuario: string;
  rol: string;
  region?: string;
  tabla: string;
  operacion: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE' | 'RPC';
  esperado: 'permitido' | 'rechazado';
  exitoso: boolean;
  status?: number | null;
  error?: string;
}

export function logRLSResult(result: RLSTestResult) {
  console.log(JSON.stringify({
    actor: result.usuario,
    rol: result.rol,
    region: result.region,
    tablaRpc: result.tabla,
    operacion: result.operacion,
    esperado: result.esperado,
    real: result.exitoso ? 'correcto' : 'incorrecto',
    statusHttp: result.status ?? null,
    errorPostgres: result.error ?? null,
  }));
}

export { queryAsServiceRole } from './pg-direct';
export const pgDirectQueryAsUserExport = queryAsUser;
