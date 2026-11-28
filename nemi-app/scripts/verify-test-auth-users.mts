// scripts/verify-test-auth-users.mts
// Verificación LOCAL de login real de las 9 cuentas de prueba de Nemi.
// Camino de usuario: anon key + signInWithPassword + JWT real (supabase-js).
// Comprobación complementaria: conteo de auth.identities vía Admin API local.
// No se imprime ninguna clave, contraseña ni token.

import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

interface Expected {
  email: string;
  rol: string;
  regionNombre: string;
}

const EXPECTED: Expected[] = [
  { email: 'pasajero.a@nemi.test', rol: 'pasajero', regionNombre: 'Jonacatepec' },
  { email: 'pasajero.b@nemi.test', rol: 'pasajero', regionNombre: 'Tepoztlán' },
  { email: 'chofer.a@nemi.test', rol: 'chofer', regionNombre: 'Jonacatepec' },
  { email: 'chofer.b@nemi.test', rol: 'chofer', regionNombre: 'Tepoztlán' },
  { email: 'comercio.a@nemi.test', rol: 'comercio', regionNombre: 'Jonacatepec' },
  { email: 'comercio.b@nemi.test', rol: 'comercio', regionNombre: 'Tepoztlán' },
  { email: 'repartidor.a@nemi.test', rol: 'repartidor', regionNombre: 'Jonacatepec' },
  { email: 'soporte.jonacatepec@nemi.test', rol: 'soporte', regionNombre: 'Jonacatepec' },
  { email: 'soporte.tepoztlan@nemi.test', rol: 'soporte', regionNombre: 'Tepoztlán' },
];

function fail(message: string): never {
  console.error(`[verify] ERROR: ${message}`);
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
    fail('`npx supabase status -o env` falló. Levanta Supabase local primero.');
  }
  const vars = new Map<string, string>();
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/);
    if (m) vars.set(m[1], m[2]);
  }
  const apiUrl = vars.get('API_URL') ?? '';
  const anonKey = vars.get('ANON_KEY') ?? '';
  const serviceRoleKey = vars.get('SERVICE_ROLE_KEY') ?? '';
  if (!apiUrl || !anonKey || !serviceRoleKey) fail('Faltan valores locales de supabase status.');
  const host = new URL(apiUrl).hostname;
  if (host !== '127.0.0.1' && host !== 'localhost' && host !== '::1') {
    fail(`La API URL no es local (${host}). Detenido por seguridad.`);
  }
  return { apiUrl, anonKey, serviceRoleKey };
}

function testPassword(): string {
  if (process.env.NEMI_TEST_PASSWORD) return process.env.NEMI_TEST_PASSWORD;
  const here = dirname(fileURLToPath(import.meta.url));
  const file = join(here, 'test-accounts.local.json');
  if (!existsSync(file)) fail('Falta scripts/test-accounts.local.json (guía, paso 5.2).');
  const parsed = JSON.parse(readFileSync(file, 'utf8')) as { password?: string };
  if (!parsed.password) fail('El archivo local no trae "password".');
  return parsed.password;
}

async function main(): Promise<void> {
  const { apiUrl, anonKey, serviceRoleKey } = localEnv();
  const password = testPassword();
  const admin = createClient(apiUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Mapa correo -> { id, identities } solo para comprobación complementaria.
  const byEmail = new Map<string, { id: string; identities: number }>();
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) fail(`listUsers: ${error.message}`);
    for (const u of data.users) {
      if (u.email) byEmail.set(u.email.toLowerCase(), { id: u.id, identities: u.identities?.length ?? 0 });
    }
    if (data.users.length < 200) break;
  }

  // Nombre de región por UUID, leído una sola vez con el cliente admin local.
  const { data: regiones, error: regErr } = await admin.from('regiones').select('id, nombre');
  if (regErr) fail(`Leyendo regiones: ${regErr.message}`);
  const regionName = new Map((regiones ?? []).map((r) => [r.id as string, r.nombre as string]));

  let failures = 0;
  for (const exp of EXPECTED) {
    const problems: string[] = [];
    // Cliente NUEVO por cuenta: sesión aislada, como un usuario real.
    const client = createClient(apiUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data, error } = await client.auth.signInWithPassword({ email: exp.email, password });
    if (error) problems.push(`login: ${error.message}`);
    if (!data.user) problems.push('sin user');
    if (!data.session?.access_token) problems.push('sin access_token');
    if (!data.session?.refresh_token) problems.push('sin refresh_token');

    const known = byEmail.get(exp.email.toLowerCase());
    if (!known) problems.push('cuenta no existe en Auth');
    else {
      if (data.user && data.user.id !== known.id) problems.push('UUID de sesión distinto al de Auth');
      if (known.identities < 1) problems.push('sin filas en auth.identities');
    }

    if (data.user) {
      const { data: perfil, error: perfilErr } = await client
        .from('perfiles')
        .select('id, email, tipo_usuario, region_id')
        .eq('id', data.user.id)
        .single();
      if (perfilErr) problems.push(`perfil: ${perfilErr.message}`);
      else if (perfil) {
        if (perfil.tipo_usuario !== exp.rol) problems.push(`rol real=${perfil.tipo_usuario}, esperado=${exp.rol}`);
        const realRegion = perfil.region_id ? regionName.get(perfil.region_id) : undefined;
        if (realRegion !== exp.regionNombre) {
          problems.push(`región real=${realRegion ?? 'sin región'}, esperada=${exp.regionNombre}`);
        }
      }
    }
    await client.auth.signOut();

    if (problems.length > 0) {
      failures++;
      console.log(`[verify] FAIL ${exp.email} -> ${problems.join(' | ')}`);
    } else {
      console.log(`[verify] OK   ${exp.email} login=sí tokens=sí(ocultos) perfil=sí rol=${exp.rol} región=${exp.regionNombre} identities>=1`);
    }
  }

  if (failures > 0) fail(`${failures} de ${EXPECTED.length} cuentas no pasaron. Corrige el seed antes de seguir.`);
  console.log(`[verify] Las ${EXPECTED.length} cuentas inician sesión y su perfil, rol y región coinciden.`);
}

main().catch((e: unknown) => {
  fail(e instanceof Error ? e.message : String(e));
});