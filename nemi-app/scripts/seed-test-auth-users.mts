// scripts/seed-test-auth-users.mts
// Seed LOCAL de usuarios de prueba de Nemi usando SOLO la Admin API
// de Supabase Auth. Nunca insertes filas a mano en auth.users:
// eso deja cuentas sin auth.identities y signInWithPassword falla.
//
// - Las claves locales se leen de `npx supabase status -o env`.
// - La service_role SOLO vive dentro de este proceso local.
// - La contraseña sintética se lee de scripts/test-accounts.local.json
//   (archivo NO versionado) o de la variable NEMI_TEST_PASSWORD.
// - No se imprime ninguna clave, contraseña ni token.

import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

type Rol = 'pasajero' | 'chofer' | 'comercio' | 'repartidor' | 'soporte';

interface AccountDef {
  email: string;
  rol: Rol;
  nombre: string;
  telefono: string;
  regionNombre: string;
}

const REGIONES = [
  { nombre: 'Jonacatepec', estado: 'Morelos', lat_centro: 18.7881, lng_centro: -98.9032 },
  { nombre: 'Tepoztlán', estado: 'Morelos', lat_centro: 18.9858, lng_centro: -99.0997 },
] as const;

const ACCOUNTS: AccountDef[] = [
  { email: 'pasajero.a@nemi.test', rol: 'pasajero', nombre: 'Pasajero A Prueba', telefono: '+527775550101', regionNombre: 'Jonacatepec' },
  { email: 'pasajero.b@nemi.test', rol: 'pasajero', nombre: 'Pasajero B Prueba', telefono: '+527775550102', regionNombre: 'Tepoztlán' },
  { email: 'chofer.a@nemi.test', rol: 'chofer', nombre: 'Chofer A Prueba', telefono: '+527775550201', regionNombre: 'Jonacatepec' },
  { email: 'chofer.b@nemi.test', rol: 'chofer', nombre: 'Chofer B Prueba', telefono: '+527775550202', regionNombre: 'Tepoztlán' },
  { email: 'comercio.a@nemi.test', rol: 'comercio', nombre: 'Comercio A Prueba', telefono: '+527775550301', regionNombre: 'Jonacatepec' },
  { email: 'comercio.b@nemi.test', rol: 'comercio', nombre: 'Comercio B Prueba', telefono: '+527775550302', regionNombre: 'Tepoztlán' },
  { email: 'repartidor.a@nemi.test', rol: 'repartidor', nombre: 'Repartidor A Prueba', telefono: '+527775550401', regionNombre: 'Jonacatepec' },
  { email: 'soporte.jonacatepec@nemi.test', rol: 'soporte', nombre: 'Soporte Jonacatepec Prueba', telefono: '+527775550501', regionNombre: 'Jonacatepec' },
  { email: 'soporte.tepoztlan@nemi.test', rol: 'soporte', nombre: 'Soporte Tepoztlán Prueba', telefono: '+527775550502', regionNombre: 'Tepoztlán' },
];

function fail(message: string): never {
  console.error(`[seed] ERROR: ${message}`);
  process.exit(1);
}

function localEnv(): { apiUrl: string; anonKey: string; serviceRoleKey: string } {
  let raw = '';
  try {
    raw = execFileSync('npx', ['supabase', 'status', '-o', 'env'], {
      encoding: 'utf8',
      shell: process.platform === 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch {
    fail('`npx supabase status -o env` falló. Levanta Supabase local con `npm run supabase:start`.');
  }
  const vars = new Map<string, string>();
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/);
    if (m) vars.set(m[1], m[2]);
  }
  const apiUrl = vars.get('API_URL') ?? '';
  const anonKey = vars.get('ANON_KEY') ?? '';
  const serviceRoleKey = vars.get('SERVICE_ROLE_KEY') ?? '';
  if (!apiUrl || !anonKey || !serviceRoleKey) {
    fail('supabase status no devolvió API_URL, ANON_KEY y SERVICE_ROLE_KEY locales.');
  }
  const host = new URL(apiUrl).hostname;
  if (host !== '127.0.0.1' && host !== 'localhost' && host !== '::1') {
    fail(`La API URL no es local (${host}). Este script SOLO trabaja contra Supabase local.`);
  }
  if (apiUrl.includes('supabase.co')) {
    fail('La API URL apunta a un proyecto remoto. Detenido por seguridad.');
  }
  return { apiUrl, anonKey, serviceRoleKey };
}

function testPassword(): string {
  if (process.env.NEMI_TEST_PASSWORD) return process.env.NEMI_TEST_PASSWORD;
  const here = dirname(fileURLToPath(import.meta.url));
  const file = join(here, 'test-accounts.local.json');
  if (!existsSync(file)) {
    fail('Falta scripts/test-accounts.local.json (ver guía, paso 5.2) o la variable NEMI_TEST_PASSWORD.');
  }
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as { password?: string };
  if (!parsed.password || parsed.password.length < 12) {
    fail('La contraseña sintética local debe tener al menos 12 caracteres.');
  }
  return parsed.password;
}

async function ensureRegiones(admin: SupabaseClient): Promise<Map<string, string>> {
  const ids = new Map<string, string>();
  for (const r of REGIONES) {
    const { data: existing, error: selErr } = await admin
      .from('regiones')
      .select('id')
      .eq('nombre', r.nombre)
      .eq('estado', r.estado)
      .limit(1);
    if (selErr) fail(`Leyendo regiones: ${selErr.message}`);
    if (existing && existing.length > 0) {
      ids.set(r.nombre, existing[0].id as string);
      continue;
    }
    const { data: inserted, error: insErr } = await admin
      .from('regiones')
      .insert({ nombre: r.nombre, estado: r.estado, lat_centro: r.lat_centro, lng_centro: r.lng_centro })
      .select('id')
      .single();
    if (insErr) fail(`Creando región ${r.nombre}: ${insErr.message}`);
    ids.set(r.nombre, inserted.id as string);
    // configuracion_regional mínima para que la región sea usable en pruebas.
    await admin
      .from('configuracion_regional')
      .upsert({ region_id: inserted.id, tarifa_base: 25, tarifa_por_km: 8 }, { onConflict: 'region_id' });
  }
  return ids;
}

async function findUserByEmail(admin: SupabaseClient, email: string) {
  // listUsers es paginado; las cuentas de prueba son pocas páginas.
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail(`listUsers: ${error.message}`);
    const found = data.users.find((u) => u.email?.toLowerCase() === email.toLowerCase());
    if (found) return found;
    if (data.users.length < 200) return null;
  }
  return null;
}

async function ensureRoleRow(
  admin: SupabaseClient,
  def: AccountDef,
  perfilId: string,
  region: { lat_centro: number; lng_centro: number },
): Promise<void> {
  const check = async (table: string) => {
    const { data, error } = await admin.from(table).select('perfil_id').eq('perfil_id', perfilId).limit(1);
    if (error) fail(`Leyendo ${table}: ${error.message}`);
    return (data?.length ?? 0) > 0;
  };
  const insert = async (table: string, row: Record<string, unknown>) => {
    const { error } = await admin.from(table).insert(row);
    if (error) fail(`Creando fila en ${table} para ${def.email}: ${error.message}`);
  };

  switch (def.rol) {
    case 'pasajero':
      if (!(await check('pasajeros'))) await insert('pasajeros', { perfil_id: perfilId });
      break;
    case 'chofer':
      if (!(await check('choferes'))) await insert('choferes', { perfil_id: perfilId });
      break;
    case 'repartidor':
      if (!(await check('repartidores'))) await insert('repartidores', { perfil_id: perfilId });
      break;
    case 'comercio':
      if (!(await check('comercios'))) {
        await insert('comercios', {
          perfil_id: perfilId,
          nombre_establecimiento: `${def.nombre} - Tienda`,
          lat: region.lat_centro,
          lng: region.lng_centro,
          direccion_local: 'Frente a la plaza principal (dato de prueba)',
          telefono_negocio: def.telefono,
          horario_apertura: '08:00',
          horario_cierre: '20:00',
        });
      }
      break;
    case 'soporte':
      // Soporte solo vive en perfiles; no hay tabla de rol en el esquema.
      break;
  }
}

async function main(): Promise<void> {
  const { apiUrl, serviceRoleKey } = localEnv();
  const password = testPassword();
  const admin = createClient(apiUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const regionIds = await ensureRegiones(admin);
  const regionByName = new Map(REGIONES.map((r) => [r.nombre, r]));

  let created = 0;
  let updated = 0;
  for (const def of ACCOUNTS) {
    const regionId = regionIds.get(def.regionNombre);
    if (!regionId) fail(`Sin UUID para la región ${def.regionNombre}.`);
    const metadata = { tipo_usuario: def.rol, nombre: def.nombre, telefono: def.telefono, region_id: regionId };

    const existing = await findUserByEmail(admin, def.email);
    let userId: string;
    if (existing) {
      const { data, error } = await admin.auth.admin.updateUserById(existing.id, {
        password,
        email_confirm: true,
        user_metadata: metadata,
      });
      if (error) fail(`Actualizando ${def.email}: ${error.message}`);
      userId = data.user.id;
      updated++;
    } else {
      const { data, error } = await admin.auth.admin.createUser({
        email: def.email,
        password,
        email_confirm: true,
        user_metadata: metadata,
      });
      if (error) fail(`Creando ${def.email}: ${error.message}`);
      userId = data.user.id;
      created++;
    }

    // Perfil con id = auth.uid() y region_id como UUID. Upsert idempotente.
    const { error: perfilErr } = await admin.from('perfiles').upsert(
      {
        id: userId,
        email: def.email,
        tipo_usuario: def.rol,
        nombre: def.nombre,
        telefono: def.telefono,
        region_id: regionId,
      },
      { onConflict: 'id' },
    );
    if (perfilErr) fail(`Perfil de ${def.email}: ${perfilErr.message}`);

    const region = regionByName.get(def.regionNombre)!;
    await ensureRoleRow(admin, def, userId, region);
    console.log(`[seed] OK ${def.email} rol=${def.rol} region=${def.regionNombre} id=${userId}`);
  }

  console.log(`[seed] Listo. Creadas: ${created}. Actualizadas: ${updated}. Total: ${ACCOUNTS.length}.`);
  console.log('[seed] Siguiente paso: npm run test:auth:verify');
}

main().catch((e: unknown) => {
  fail(e instanceof Error ? e.message : String(e));
});