import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const localEnvPath = path.join(projectRoot, '.env.test.local');

export const TEST_USERS = [
  { email: 'pasajero.a@nemi.test', nombre: 'María', telefono: '+525551234567', role: 'pasajero', region: 'Jonacatepec' },
  { email: 'pasajero.b@nemi.test', nombre: 'Juan', telefono: '+525551234568', role: 'pasajero', region: 'Tepoztlán' },
  { email: 'chofer.a@nemi.test', nombre: 'Carlos', telefono: '+525551234569', role: 'chofer', region: 'Jonacatepec' },
  { email: 'chofer.b@nemi.test', nombre: 'Antonio', telefono: '+525551234570', role: 'chofer', region: 'Jonacatepec' },
  { email: 'comercio.a@nemi.test', nombre: 'Rosa', telefono: '+525551234571', role: 'comercio', region: 'Jonacatepec' },
  { email: 'comercio.b@nemi.test', nombre: 'Diego', telefono: '+525551234572', role: 'comercio', region: 'Jonacatepec' },
  { email: 'repartidor.a@nemi.test', nombre: 'Luis', telefono: '+525551234573', role: 'repartidor', region: 'Jonacatepec' },
  { email: 'soporte.jonacatepec@nemi.test', nombre: 'Soporte JCA', telefono: '+525551234574', role: 'soporte', region: 'Jonacatepec' },
  { email: 'soporte.tepoztlan@nemi.test', nombre: 'Soporte TEP', telefono: '+525551234575', role: 'soporte', region: 'Tepoztlán' },
];

function runSupabaseStatus() {
  try {
    const output = execFileSync(
      process.platform === 'win32' ? 'cmd.exe' : 'npx',
      process.platform === 'win32'
        ? ['/d', '/s', '/c', 'npx supabase status -o env']
        : ['supabase', 'status', '-o', 'env'],
      { cwd: projectRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
    );
    return output;
  } catch {
    throw new Error('Supabase local no está disponible. Inicia el stack con `npx supabase start`.');
  }
}

export function getLocalSupabaseConfig({ requireServiceRole = false } = {}) {
  const values = new Map();
  for (const line of runSupabaseStatus().split(/\r?\n/)) {
    const match = line.match(/^([A-Z_]+)=(?:"([^"]*)"|'([^']*)'|(.*))$/);
    if (match) values.set(match[1], match[2] ?? match[3] ?? match[4]);
  }

  const apiUrl = values.get('API_URL');
  const anonKey = values.get('ANON_KEY');
  const serviceRoleKey = requireServiceRole ? values.get('SERVICE_ROLE_KEY') : undefined;
  if (!apiUrl || !anonKey || (requireServiceRole && !serviceRoleKey)) {
    throw new Error('El estado local de Supabase no contiene las claves locales requeridas.');
  }

  const hostname = new URL(apiUrl).hostname;
  if (!['127.0.0.1', 'localhost', '::1'].includes(hostname)) {
    throw new Error('Se rechazó un endpoint de Supabase que no es local.');
  }

  return { apiUrl, anonKey, serviceRoleKey };
}

export function getTestPassword() {
  let password = process.env.NEMI_TEST_PASSWORD;
  const existing = existsSync(localEnvPath) ? readFileSync(localEnvPath, 'utf8') : '';
  if (!password) {
    const stored = existing.match(/^NEMI_TEST_PASSWORD=(.*)$/m);
    password = stored?.[1];
  }
  if (!password) {
    const generated = `NEMI_TEST_PASSWORD=${randomBytes(24).toString('hex')}Nemi!`;
    appendFileSync(localEnvPath, `${existing && !existing.endsWith('\n') ? '\n' : ''}${generated}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    });
    password = generated.slice('NEMI_TEST_PASSWORD='.length);
  }
  if (!password || password.length < 12) {
    throw new Error('NEMI_TEST_PASSWORD debe tener al menos 12 caracteres en .env.test.local.');
  }
  return password;
}

export function createLocalClients({ admin = false } = {}) {
  const config = getLocalSupabaseConfig({ requireServiceRole: admin });
  const password = getTestPassword();
  const anonClient = createClient(config.apiUrl, config.anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const adminClient = admin
    ? createClient(config.apiUrl, config.serviceRoleKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      })
    : undefined;

  return { anonClient, adminClient, password };
}

export async function listTestUsers(adminClient) {
  const results = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await adminClient.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`No se pudieron consultar cuentas locales: ${error.message}`);
    results.push(...data.users);
    if (data.users.length < 1000) break;
  }
  return results;
}

export async function ensureProfile(adminClient, user, fixture) {
  const { data: region, error: regionError } = await adminClient
    .from('regiones')
    .select('id')
    .eq('nombre', fixture.region)
    .maybeSingle();
  if (regionError) throw new Error(`No se pudo consultar la región ${fixture.region}: ${regionError.message}`);
  if (!region) throw new Error(`No existe la región local requerida: ${fixture.region}`);

  const { error: profileError } = await adminClient.from('perfiles').upsert({
    id: user.id,
    email: fixture.email,
    nombre: fixture.nombre,
    telefono: fixture.telefono,
    tipo_usuario: fixture.role,
    region_id: region.id,
  }, { onConflict: 'id' });
  if (profileError) throw new Error(`No se pudo vincular el perfil ${fixture.email}: ${profileError.message}`);

  const roleRow = { perfil_id: user.id };
  if (fixture.role === 'comercio') {
    Object.assign(roleRow, {
      nombre_establecimiento: fixture.nombre,
      lat: 18.7881,
      lng: -98.9032,
      direccion_local: 'Local de pruebas',
      telefono_negocio: fixture.telefono,
      horario_apertura: '07:00',
      horario_cierre: '23:00',
    });
  }
  const table = {
    pasajero: 'pasajeros',
    chofer: 'choferes',
    comercio: 'comercios',
    repartidor: 'repartidores',
  }[fixture.role];
  if (table) {
    const { error } = await adminClient.from(table).upsert(roleRow, { onConflict: 'perfil_id' });
    if (error) throw new Error(`No se pudo vincular el rol ${fixture.role} de ${fixture.email}: ${error.message}`);
  }

  if (fixture.role === 'chofer') {
    const { data: driver, error: driverError } = await adminClient
      .from('choferes')
      .select('id')
      .eq('perfil_id', user.id)
      .single();
    if (driverError) throw new Error(`No se pudo consultar el chofer ${fixture.email}: ${driverError.message}`);

    const { data: vehicle, error: vehicleError } = await adminClient
      .from('vehiculos')
      .select('id, tipo, capacidad_plazas')
      .eq('region_id', region.id)
      .eq('activo', true)
      .order('placa')
      .limit(1)
      .maybeSingle();
    if (vehicleError) throw new Error(`No se pudo consultar vehículos locales: ${vehicleError.message}`);
    if (!vehicle) throw new Error(`No existe un vehículo local activo para ${fixture.region}.`);

    const [{ data: regionalConfig, error: regionalConfigError }, { data: typeCapacity, error: capacityError }] = await Promise.all([
      adminClient.from('configuracion_regional')
        .select('max_pasajeros_cobrables')
        .eq('region_id', region.id)
        .single(),
      adminClient.from('configuracion_capacidad_regional')
        .select('capacidad_maxima_plazas')
        .eq('region_id', region.id)
        .eq('tipo_vehiculo', vehicle.tipo)
        .is('vigente_hasta', null)
        .order('vigente_desde', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
    if (regionalConfigError) throw new Error(`No se pudo consultar capacidad regional: ${regionalConfigError.message}`);
    if (capacityError) throw new Error(`No se pudo consultar capacidad vehicular: ${capacityError.message}`);
    const effectiveCapacity = Math.min(
      regionalConfig?.max_pasajeros_cobrables ?? 0,
      typeCapacity?.capacidad_maxima_plazas ?? 0,
    );
    if (effectiveCapacity < 1) throw new Error(`No hay capacidad de prueba vigente para ${fixture.region}.`);
    if (vehicle.capacidad_plazas !== effectiveCapacity) {
      const { error } = await adminClient.from('vehiculos')
        .update({ capacidad_plazas: effectiveCapacity })
        .eq('id', vehicle.id);
      if (error) throw new Error(`No se pudo preparar la capacidad del vehículo local: ${error.message}`);
    }

    const { data: assignment, error: assignmentLookupError } = await adminClient
      .from('asignaciones_vehiculo')
      .select('id, activo')
      .eq('chofer_id', driver.id)
      .eq('vehiculo_id', vehicle.id)
      .maybeSingle();
    if (assignmentLookupError) throw new Error(`No se pudo consultar el vehículo asignado a ${fixture.email}: ${assignmentLookupError.message}`);
    if (!assignment) {
      const { error } = await adminClient.from('asignaciones_vehiculo').insert({
        chofer_id: driver.id,
        vehiculo_id: vehicle.id,
        tipo_relacion: 'compartida',
        activo: true,
      });
      if (error) throw new Error(`No se pudo asignar vehículo local a ${fixture.email}: ${error.message}`);
    } else if (!assignment.activo) {
      const { error } = await adminClient.from('asignaciones_vehiculo')
        .update({ activo: true })
        .eq('id', assignment.id);
      if (error) throw new Error(`No se pudo reactivar el vehículo local de ${fixture.email}: ${error.message}`);
    }
  }

  if (fixture.role === 'comercio') {
    const { data: commerce, error: commerceError } = await adminClient
      .from('comercios')
      .select('id')
      .eq('perfil_id', user.id)
      .single();
    if (commerceError) throw new Error(`No se pudo consultar el comercio ${fixture.email}: ${commerceError.message}`);

    const { data: existingOrder, error: orderLookupError } = await adminClient
      .from('pedidos')
      .select('id')
      .eq('comercio_id', commerce.id)
      .eq('cliente_nombre', 'NEMI Auth fixture')
      .limit(1)
      .maybeSingle();
    if (orderLookupError) throw new Error(`No se pudo consultar pedidos de prueba: ${orderLookupError.message}`);
    if (!existingOrder) {
      const { error: orderError } = await adminClient.from('pedidos').insert({
        comercio_id: commerce.id,
        cliente_nombre: 'NEMI Auth fixture',
        cliente_telefono: '+525550000000',
        cliente_lat: 18.7881,
        cliente_lng: -98.9032,
        cliente_referencia: 'Registro sintético para pruebas RLS',
        articulos: [{ nombre: 'Fixture', cantidad: 1 }],
        total_pedido: 1,
      });
      if (orderError) throw new Error(`No se pudo crear pedido sintético: ${orderError.message}`);
    }
  }

  if (fixture.role === 'pasajero') {
    const incidentDescription = `NEMI Auth regional fixture ${fixture.region}`;
    const { data: existingIncident, error: incidentLookupError } = await adminClient
      .from('incidencias')
      .select('id')
      .eq('origen_id', user.id)
      .eq('descripcion', incidentDescription)
      .limit(1)
      .maybeSingle();
    if (incidentLookupError) throw new Error(`No se pudo consultar la incidencia fixture: ${incidentLookupError.message}`);
    if (!existingIncident) {
      const { error: incidentError } = await adminClient.from('incidencias').insert({
        tipo: 'otro',
        origen_id: user.id,
        origen_tipo: 'pasajero',
        descripcion: incidentDescription,
        urgencia: 'media',
        estado: 'abierta',
      });
      if (incidentError) throw new Error(`No se pudo crear incidencia fixture: ${incidentError.message}`);
    }
  }
}

export async function findEmailIdentity(adminClient, userId) {
  const { data, error } = await adminClient.auth.admin.getUserById(userId);
  if (error) throw new Error(`No se pudo comprobar la identidad de una cuenta local: ${error.message}`);
  return data.user.identities?.some((identity) => identity.provider === 'email') ?? false;
}

export function errorStatus(error) {
  return error?.status ?? error?.statusCode ?? null;
}
