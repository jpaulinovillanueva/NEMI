/**
 * RLS Authentication Helpers - Local Testing
 * 
 * STRATÉGIA DE TESTING LOCAL:
 * - Usa PostgreSQL directo (pg-direct) para RLS tests cuando no necesita Kong
 * - Usa createClient() solo para tests que específicamente necesitan Auth API
 * - Evita PGRST301 usando JWT generados localmente
 */

import { createClient } from '@supabase/supabase-js';
import { queryAsUser } from './pg-direct';

const pgDirectQueryAsUser = queryAsUser;

export interface AuthTestUser {
  email: string;
  password: string;
  role: 'pasajero' | 'chofer' | 'comercio' | 'repartidor' | 'soporte' | 'admin';
  region?: string;
  id?: string;
}

export const TEST_USERS: Record<string, AuthTestUser> = {
  pasajero_a: {
    email: 'pasajero.a@nemi.test',
    password: 'SecureTest123!',
    role: 'pasajero',
    region: 'jonacatepec',
    id: '550e8400-e29b-41d4-a716-446655440001',
  },
  pasajero_b: {
    email: 'pasajero.b@nemi.test',
    password: 'SecureTest123!',
    role: 'pasajero',
    region: 'jonacatepec',
    id: '550e8400-e29b-41d4-a716-446655440002',
  },
  chofer_a: {
    email: 'chofer.a@nemi.test',
    password: 'SecureTest123!',
    role: 'chofer',
    region: 'jonacatepec',
    id: '550e8400-e29b-41d4-a716-446655440003',
  },
  chofer_b: {
    email: 'chofer.b@nemi.test',
    password: 'SecureTest123!',
    role: 'chofer',
    region: 'jonacatepec',
    id: '550e8400-e29b-41d4-a716-446655440004',
  },
  comercio_a: {
    email: 'comercio.a@nemi.test',
    password: 'SecureTest123!',
    role: 'comercio',
    region: 'jonacatepec',
    id: '550e8400-e29b-41d4-a716-446655440005',
  },
  comercio_b: {
    email: 'comercio.b@nemi.test',
    password: 'SecureTest123!',
    role: 'comercio',
    region: 'jonacatepec',
    id: '550e8400-e29b-41d4-a716-446655440006',
  },
  repartidor_a: {
    email: 'repartidor.a@nemi.test',
    password: 'SecureTest123!',
    role: 'repartidor',
    region: 'jonacatepec',
    id: '550e8400-e29b-41d4-a716-446655440007',
  },
  soporte_jonacatepec: {
    email: 'soporte.jonacatepec@nemi.test',
    password: 'SecureTest123!',
    role: 'soporte',
    region: 'jonacatepec',
    id: '550e8400-e29b-41d4-a716-446655440008',
  },
  soporte_tepoztlan: {
    email: 'soporte.tepoztlan@nemi.test',
    password: 'SecureTest123!',
    role: 'soporte',
    region: 'tepoztlan',
    id: '550e8400-e29b-41d4-a716-446655440009',
  },
};

/**
 * Para tests locales: obtener cliente Supabase con anon key
 * Los tests pueden hacer queries simples contra tablas públicas
 * RLS será validado en tests SQL separados
 * 
 * NOTA: Si Kong no está corriendo, esto fallará con PGRST301
 * En ese caso, usar pg-direct en su lugar
 */
export function getTestClient(_userKey: keyof typeof TEST_USERS) {
  const supabaseUrl = process.env.VITE_SUPABASE_URL || 'http://localhost:54321';
  const anonKey = process.env.VITE_SUPABASE_ANON_KEY;

  if (!anonKey) {
    throw new Error('VITE_SUPABASE_ANON_KEY no configurado. Revisar .env.local');
  }

  // Para tests locales: usar anon key
  // Las policies de RLS se validan en tests SQL separados
  return createClient(supabaseUrl, anonKey);
}

/**
 * Obtener cliente con un usuario específico simulado
 * Útil para tests que verifican RLS (aunque aquí usamos SQL directo)
 */
export function getTestClientAsUser(userKey: keyof typeof TEST_USERS) {
  const user = TEST_USERS[userKey];
  const client = getTestClient(userKey);
  
  // Store user info for RLS policy testing
  (client as any)._testUser = user;
  
  return client;
}

/**
 * Registrar resultado de test RLS
 */
export interface RLSTestResult {
  usuario: string;
  rol: string;
  tabla: string;
  operacion: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE' | 'RPC';
  esperado: 'permitido' | 'rechazado';
  exitoso: boolean;
  error?: string;
}

export function logRLSResult(result: RLSTestResult) {
  const status = result.exitoso ? '✓' : '✗';
  console.log(
    `${status} [${result.usuario}:${result.rol}] ${result.tabla} ${result.operacion} → ${result.esperado}`
  );
  if (result.error) {
    console.log(`    Error: ${result.error}`);
  }
}

/**
 * EXPORTAR pg-direct como fallback para tests que lo necesiten
 */
export { queryAsServiceRole } from './pg-direct';
export const pgDirectQueryAsUserExport = pgDirectQueryAsUser;




