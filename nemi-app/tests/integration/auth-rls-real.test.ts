import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import { logRLSResult, pgDirectQueryAsUserExport, TEST_USERS } from '../helpers/rls-auth';

const API_URL = process.env.SUPABASE_URL;
const ANON_KEY = process.env.SUPABASE_ANON_KEY;
const PASSWORD = process.env.NEMI_TEST_PASSWORD;

type UserKey = keyof typeof TEST_USERS;
type AuthSession = { client: SupabaseClient; user: User };
const sessions = new Map<UserKey, AuthSession>();
const uploadedFiles: Array<{ owner: UserKey; bucket: string; path: string }> = [];
const httpStatuses = new Map<string, number>();

function assertEnvironment() {
  if (!API_URL || !ANON_KEY || !PASSWORD) {
    throw new Error('Las pruebas requieren configuración local de Supabase y NEMI_TEST_PASSWORD.');
  }
}

function audit(
  actor: UserKey | 'anon',
  table: string,
  operation: 'SELECT' | 'INSERT' | 'UPDATE' | 'DELETE' | 'RPC',
  expected: 'permitido' | 'rechazado',
  passed: boolean,
  error?: { message?: string; code?: string; status?: number | null; statusCode?: number | null } | null,
  status?: number | null,
) {
  const responseStatus = takeStatus(actor);
  const identity = actor === 'anon'
    ? { role: 'anon', region: undefined }
    : { role: TEST_USERS[actor].role, region: TEST_USERS[actor].region };
  logRLSResult({
    usuario: actor,
    rol: identity.role,
    region: identity.region,
    tabla: table,
    operacion: operation,
    esperado: expected,
    exitoso: passed,
    status: status ?? error?.status ?? error?.statusCode ?? responseStatus,
    error: error?.message ? `${error.code ?? 'error'}: ${error.message}` : undefined,
  });
  expect(passed).toBe(true);
}

function session(userKey: UserKey) {
  const value = sessions.get(userKey);
  if (!value) throw new Error(`No hay sesión validada para ${TEST_USERS[userKey].email}.`);
  return value;
}

function filePath(userKey: UserKey, bucket: string) {
  return `${session(userKey).user.id}/auth-rls-${bucket}-${randomUUID()}.txt`;
}

function createActorClient(actor: string) {
  return createClient(API_URL!, ANON_KEY!, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      storageKey: `nemi-test-${actor}-${randomUUID()}`,
    },
    global: {
      fetch: async (input, init) => {
        const response = await fetch(input, init);
        httpStatuses.set(actor, response.status);
        return response;
      },
    },
  });
}

function takeStatus(actor: string) {
  const status = httpStatuses.get(actor) ?? null;
  httpStatuses.delete(actor);
  return status;
}

describe('Auth y seguridad mediante Supabase local, JWT reales y supabase-js', () => {
  beforeAll(async () => {
    assertEnvironment();
    for (const userKey of Object.keys(TEST_USERS) as UserKey[]) {
      const client = createActorClient(userKey);
      const { data, error } = await client.auth.signInWithPassword({
        email: TEST_USERS[userKey].email,
        password: PASSWORD!,
      });
      if (error || !data.user || !data.session?.access_token || !data.session.refresh_token) {
        throw new Error(`Falló el login ${TEST_USERS[userKey].email}: ${error?.message ?? 'faltan usuario o tokens'}`);
      }
      sessions.set(userKey, { client, user: data.user });
    }
  });

  afterAll(async () => {
    for (const uploaded of uploadedFiles) {
      const client = sessions.get(uploaded.owner)?.client;
      if (client) await client.storage.from(uploaded.bucket).remove([uploaded.path]);
    }
    for (const value of sessions.values()) {
      await value.client.auth.signOut();
    }
  });

  describe('Login de cada cuenta local', () => {
    for (const userKey of Object.keys(TEST_USERS) as UserKey[]) {
      it(`${TEST_USERS[userKey].email} obtiene sesión Auth`, () => {
        const authenticated = session(userKey);
        const passed = Boolean(authenticated.user.id);
        audit(userKey, 'auth.signInWithPassword', 'RPC', 'permitido', passed);
        expect(authenticated.user.email).toBe(TEST_USERS[userKey].email);
      });
    }
  });

  it('anon no obtiene filas de perfiles privados', async () => {
    assertEnvironment();
    const anonClient = createActorClient('anon');
    const result = await anonClient.from('perfiles').select('id').limit(1);
    audit('anon', 'perfiles', 'SELECT', 'rechazado', Boolean(result.error) || result.data?.length === 0, result.error);
  });

  it('pasajero A solo lee su propio perfil y no lee ni modifica al pasajero B', async () => {
    const a = session('pasajero_a');
    const b = session('pasajero_b');
    const own = await a.client.from('perfiles').select('id').eq('id', a.user.id).maybeSingle();
    audit('pasajero_a', 'perfiles', 'SELECT', 'permitido', !own.error && own.data?.id === a.user.id, own.error);

    const other = await a.client.from('perfiles').select('id').eq('id', b.user.id).maybeSingle();
    audit('pasajero_a', 'perfiles', 'SELECT', 'rechazado', Boolean(other.error) || other.data === null, other.error);

    const update = await a.client.from('perfiles').update({ nombre: 'No autorizado' })
      .eq('id', b.user.id).select('id');
    const updated = await b.client.from('perfiles').select('nombre').eq('id', b.user.id).single();
    audit(
      'pasajero_a',
      'perfiles',
      'UPDATE',
      'rechazado',
      (Boolean(update.error) || update.data?.length === 0) && updated.data?.nombre !== 'No autorizado',
      update.error,
    );
  });

  it('chofer A no puede modificar el perfil del chofer B', async () => {
    const a = session('chofer_a');
    const b = session('chofer_b');
    const update = await a.client.from('perfiles').update({ nombre: 'No autorizado' })
      .eq('id', b.user.id).select('id');
    const current = await b.client.from('perfiles').select('nombre').eq('id', b.user.id).single();
    audit(
      'chofer_a',
      'perfiles',
      'UPDATE',
      'rechazado',
      (Boolean(update.error) || update.data?.length === 0) && current.data?.nombre !== 'No autorizado',
      update.error,
    );
  });

  it('comercio A no ve pedidos de comercio B', async () => {
    const a = session('comercio_a');
    const b = session('comercio_b');
    const otherCommerce = await b.client.from('comercios').select('id').eq('perfil_id', b.user.id).single();
    expect(otherCommerce.error).toBeNull();
    const result = await a.client.from('pedidos').select('id').eq('comercio_id', otherCommerce.data.id);
    audit('comercio_a', 'pedidos', 'SELECT', 'rechazado', Boolean(result.error) || result.data?.length === 0, result.error);
  });

  it('repartidor A no puede aceptar un pedido de otro comercio', async () => {
    const driver = session('repartidor_a');
    const merchant = session('comercio_b');
    const deliveryProfile = await driver.client.from('repartidores').select('id')
      .eq('perfil_id', driver.user.id).single();
    expect(deliveryProfile.error).toBeNull();
    const commerce = await merchant.client.from('comercios').select('id').eq('perfil_id', merchant.user.id).single();
    expect(commerce.error).toBeNull();
    const order = await merchant.client.from('pedidos').select('id').eq('comercio_id', commerce.data.id).limit(1).single();
    expect(order.error).toBeNull();

    const update = await driver.client.from('pedidos')
      .update({ repartidor_id: deliveryProfile.data.id, estado: 'asignado' })
      .eq('id', order.data.id).select('id');
    const unchanged = await merchant.client.from('pedidos')
      .select('repartidor_id, estado').eq('id', order.data.id).single();
    audit(
      'repartidor_a',
      'pedidos',
      'UPDATE',
      'rechazado',
      (Boolean(update.error) || update.data?.length === 0)
        && unchanged.data?.repartidor_id !== deliveryProfile.data.id,
      update.error,
    );
  });

  it('soporte de cada región ve perfiles de su región y no de la otra', async () => {
    const jona = session('soporte_jonacatepec');
    const tepoztlan = session('soporte_tepoztlan');
    const passenger = session('pasajero_a');

    const jonaOwn = await jona.client.from('perfiles').select('id').eq('id', passenger.user.id).maybeSingle();
    audit('soporte_jonacatepec', 'perfiles', 'SELECT', 'permitido', !jonaOwn.error && Boolean(jonaOwn.data), jonaOwn.error);
    const jonaOther = await jona.client.from('perfiles').select('id').eq('id', tepoztlan.user.id).maybeSingle();
    audit('soporte_jonacatepec', 'perfiles', 'SELECT', 'rechazado', Boolean(jonaOther.error) || jonaOther.data === null, jonaOther.error);

    const tepoztlanOwn = await tepoztlan.client.from('perfiles').select('id')
      .eq('id', session('pasajero_b').user.id).maybeSingle();
    audit('soporte_tepoztlan', 'perfiles', 'SELECT', 'permitido', !tepoztlanOwn.error && Boolean(tepoztlanOwn.data), tepoztlanOwn.error);
    const tepoztlanOther = await tepoztlan.client.from('perfiles').select('id')
      .eq('id', jona.user.id).maybeSingle();
    audit('soporte_tepoztlan', 'perfiles', 'SELECT', 'rechazado', Boolean(tepoztlanOther.error) || tepoztlanOther.data === null, tepoztlanOther.error);

    const jonaIncident = await jona.client.from('incidencias').select('id')
      .eq('origen_id', passenger.user.id).limit(1).maybeSingle();
    audit('soporte_jonacatepec', 'incidencias', 'SELECT', 'permitido', !jonaIncident.error && Boolean(jonaIncident.data), jonaIncident.error);
    const tepoztlanPassenger = session('pasajero_b');
    const jonaForeignIncident = await jona.client.from('incidencias').select('id')
      .eq('origen_id', tepoztlanPassenger.user.id).limit(1).maybeSingle();
    audit('soporte_jonacatepec', 'incidencias', 'SELECT', 'rechazado', Boolean(jonaForeignIncident.error) || jonaForeignIncident.data === null, jonaForeignIncident.error);

    const tepoztlanIncident = await tepoztlan.client.from('incidencias').select('id')
      .eq('origen_id', tepoztlanPassenger.user.id).limit(1).maybeSingle();
    audit('soporte_tepoztlan', 'incidencias', 'SELECT', 'permitido', !tepoztlanIncident.error && Boolean(tepoztlanIncident.data), tepoztlanIncident.error);
    const tepoztlanForeignIncident = await tepoztlan.client.from('incidencias').select('id')
      .eq('origen_id', passenger.user.id).limit(1).maybeSingle();
    audit('soporte_tepoztlan', 'incidencias', 'SELECT', 'rechazado', Boolean(tepoztlanForeignIncident.error) || tepoztlanForeignIncident.data === null, tepoztlanForeignIncident.error);
  });

  it('pasajero no puede insertar admin ni cambiar su rol o región; sí puede editar nombre y teléfono', async () => {
    const passenger = session('pasajero_a');
    const region = await passenger.client.from('perfiles').select('region_id')
      .eq('id', passenger.user.id).single();
    expect(region.error).toBeNull();

    const insert = await passenger.client.from('perfiles').insert({
      id: randomUUID(),
      email: 'escalation@nemi.test',
      nombre: 'Intento',
      telefono: '+525550000001',
      tipo_usuario: 'admin',
      region_id: region.data.region_id,
    }).select('id');
    audit('pasajero_a', 'perfiles', 'INSERT', 'rechazado', Boolean(insert.error) || insert.data?.length === 0, insert.error);

    for (const role of ['admin', 'soporte'] as const) {
      const update = await passenger.client.from('perfiles').update({ tipo_usuario: role })
        .eq('id', passenger.user.id).select('tipo_usuario');
      const updateStatus = takeStatus('pasajero_a');
      const current = await passenger.client.from('perfiles').select('tipo_usuario')
        .eq('id', passenger.user.id).single();
      audit(
        'pasajero_a',
        'perfiles',
        'UPDATE',
        'rechazado',
        (Boolean(update.error) || update.data?.[0]?.tipo_usuario !== role) && current.data?.tipo_usuario === 'pasajero',
        update.error,
        updateStatus,
      );
    }

    const support = session('soporte_jonacatepec');
    const supportPromotion = await support.client.from('perfiles').update({ tipo_usuario: 'admin' })
      .eq('id', support.user.id).select('tipo_usuario');
    const supportUpdateStatus = takeStatus('soporte_jonacatepec');
    const supportCurrent = await support.client.from('perfiles').select('tipo_usuario')
      .eq('id', support.user.id).single();
    audit(
      'soporte_jonacatepec',
      'perfiles',
      'UPDATE',
      'rechazado',
      (Boolean(supportPromotion.error) || supportPromotion.data?.[0]?.tipo_usuario !== 'admin')
        && supportCurrent.data?.tipo_usuario === 'soporte',
      supportPromotion.error,
      supportUpdateStatus,
    );

    const otherPassenger = session('pasajero_b');
    const otherProfile = await otherPassenger.client.from('perfiles').select('region_id')
      .eq('id', otherPassenger.user.id).single();
    expect(otherProfile.error).toBeNull();
    const regionUpdate = await passenger.client.from('perfiles').update({ region_id: otherProfile.data.region_id })
      .eq('id', passenger.user.id).select('region_id');
    const regionUpdateStatus = takeStatus('pasajero_a');
    const regionCurrent = await passenger.client.from('perfiles').select('region_id')
      .eq('id', passenger.user.id).single();
    audit(
      'pasajero_a',
      'perfiles',
      'UPDATE',
      'rechazado',
      (Boolean(regionUpdate.error) || regionUpdate.data?.[0]?.region_id !== otherProfile.data.region_id)
        && regionCurrent.data?.region_id === region.data.region_id,
      regionUpdate.error,
      regionUpdateStatus,
    );

    const legitimate = await passenger.client.from('perfiles')
      .update({ nombre: 'María validada', telefono: '+525551230000' })
      .eq('id', passenger.user.id).select('nombre, telefono');
    audit(
      'pasajero_a',
      'perfiles',
      'UPDATE',
      'permitido',
      !legitimate.error
        && legitimate.data?.[0]?.nombre === 'María validada'
        && legitimate.data?.[0]?.telefono === '+525551230000',
      legitimate.error,
    );
  });

  it('pasajero crea solicitud por RPC y chofer oferta precio; el pasajero confirma con JWT real', async () => {
    const passengerA = session('pasajero_a');
    const passengerB = session('pasajero_b');
    const driver = session('chofer_a');
    const driverRole = await driver.client.from('choferes').select('id')
      .eq('perfil_id', driver.user.id).single();
    expect(driverRole.error).toBeNull();

    const assignment = await driver.client.from('asignaciones_vehiculo').select('vehiculo_id')
      .eq('chofer_id', driverRole.data.id).eq('activo', true).limit(1).single();
    audit(
      'chofer_a',
      'asignaciones_vehiculo',
      'SELECT',
      'permitido',
      !assignment.error && Boolean(assignment.data?.vehiculo_id),
      assignment.error,
    );
    if (assignment.error) throw assignment.error;

    const reference = `Auth workflow ${randomUUID()}`;
    let requestId: string | null = null;
    let turnId: string | null = null;
    let tripId: string | null = null;
    try {
      const { data: passengerProfile, error: passengerProfileError } = await passengerA.client
        .from('perfiles').select('region_id').eq('id', passengerA.user.id).single();
      expect(passengerProfileError).toBeNull();
      const { data: zones, error: zonesError } = await passengerA.client
        .from('zonas').select('id').eq('region_id', passengerProfile.region_id)
        .eq('activa', true).eq('operativa', true).order('nombre');
      expect(zonesError).toBeNull();
      expect(zones?.length).toBeGreaterThanOrEqual(2);

      const directInsert = await passengerA.client.from('solicitudes_viaje').insert({
        origen_lat: 18.7881,
        origen_lng: -98.9032,
        origen_referencia: reference,
        destino_lat: 18.7891,
        destino_lng: -98.9042,
        destino_referencia: 'Destino auth workflow',
        distancia_estimada: 1,
      }).select('id');
      audit('pasajero_a', 'solicitudes_viaje direct insert', 'INSERT', 'rechazado',
        Boolean(directInsert.error) || directInsert.data?.length === 0, directInsert.error);

      const request = await passengerA.client.rpc('crear_solicitud_viaje', {
        p_region_id: passengerProfile.region_id,
        p_zona_origen_id: zones![0].id,
        p_zona_destino_id: zones![1].id,
        p_origen_lat: 18.7881,
        p_origen_lng: -98.9032,
        p_origen_referencia: reference,
        p_destino_lat: 18.7891,
        p_destino_lng: -98.9042,
        p_destino_referencia: 'Destino auth workflow',
        p_distancia_estimada: 1,
        p_plazas_ocupadas: 2,
        p_bebes_sin_plaza: 1,
        p_idempotency_key: `auth-workflow-${randomUUID()}`,
      });
      const createdRequest = Array.isArray(request.data) ? request.data[0] : request.data;
      audit('pasajero_a', 'rpc.crear_solicitud_viaje', 'RPC', 'permitido',
        !request.error && Boolean(createdRequest?.id), request.error);
      if (request.error) throw request.error;
      requestId = createdRequest.id;
      expect(createdRequest.tarifa_estimada).toBeNull();

      const { data: otherProfile, error: otherProfileError } = await passengerB.client
        .from('perfiles').select('region_id').eq('id', passengerB.user.id).single();
      expect(otherProfileError).toBeNull();
      const testRegionRequest = await passengerB.client.rpc('crear_solicitud_viaje', {
        p_region_id: otherProfile.region_id,
        p_zona_origen_id: randomUUID(),
        p_zona_destino_id: null,
        p_origen_lat: 18.976,
        p_origen_lng: -99.096,
        p_origen_referencia: `Test region ${reference}`,
        p_destino_lat: 18.977,
        p_destino_lng: -99.097,
        p_destino_referencia: 'Tepoztlan destino',
        p_distancia_estimada: 1,
        p_plazas_ocupadas: 1,
        p_bebes_sin_plaza: 0,
        p_idempotency_key: `test-region-${randomUUID()}`,
      });
      audit('pasajero_b', 'rpc.crear_solicitud_viaje test region', 'RPC', 'rechazado',
        Boolean(testRegionRequest.error), testRegionRequest.error);

      const visible = await driver.client.from('solicitudes_viaje').select('id')
        .eq('id', requestId).maybeSingle();
      audit('chofer_a', 'solicitudes_viaje', 'SELECT', 'permitido', !visible.error && Boolean(visible.data), visible.error);

      const turn = await driver.client.from('turnos_chofer').insert({
        chofer_id: driverRole.data.id,
        vehiculo_id: assignment.data.vehiculo_id,
        estado: 'activo',
        inicio: new Date().toISOString(),
      }).select('id').single();
      audit('chofer_a', 'turnos_chofer', 'INSERT', 'permitido', !turn.error, turn.error);
      if (turn.error) throw turn.error;
      turnId = turn.data.id;

      const offer = await driver.client.rpc('proponer_precio_solicitud', {
        p_solicitud_id: requestId,
        p_turno_chofer_id: turnId,
        p_precio_por_pasajero: 40,
        p_guardar_precio_habitual: false,
      });
      const offeredRequest = Array.isArray(offer.data) ? offer.data[0] : offer.data;
      audit('chofer_a', 'rpc.proponer_precio_solicitud', 'RPC', 'permitido',
        !offer.error && offeredRequest?.estado === 'ofertada', offer.error);
      if (offer.error) throw offer.error;
      expect(offeredRequest.precio_por_pasajero_propuesto).toBe(40);

      const confirmation = await passengerA.client.rpc('confirmar_oferta_viaje', {
        p_solicitud_id: requestId,
      });
      const confirmedTrip = Array.isArray(confirmation.data) ? confirmation.data[0] : confirmation.data;
      audit('pasajero_a', 'rpc.confirmar_oferta_viaje', 'RPC', 'permitido',
        !confirmation.error && Boolean(confirmedTrip?.id), confirmation.error);
      if (confirmation.error) throw confirmation.error;
      tripId = confirmedTrip.id;
      expect(confirmedTrip.solicitud_id).toBe(requestId);
      expect(confirmedTrip.chofer_id).toBe(driverRole.data.id);
      expect(confirmedTrip.precio_por_pasajero).toBe(40);
      expect(confirmedTrip.plazas_ocupadas).toBe(2);
      expect(confirmedTrip.bebes_sin_plaza).toBe(1);
      expect(confirmedTrip.total_acordado).toBe(80);
      expect(confirmedTrip.tarifa_plataforma).toBe(0);
    } finally {
      if (tripId) {
        const cleanupTrip = await driver.client.rpc('transicionar_estado_viaje', {
          p_viaje_id: tripId,
          p_nuevo_estado: 'cancelado',
          p_razon: 'Fixture de integración',
        });
        expect(cleanupTrip.error).toBeNull();
      }
      if (turnId) {
        const cleanupTurn = await driver.client.from('turnos_chofer')
          .update({ estado: 'finalizado', fin: new Date().toISOString() })
          .eq('id', turnId);
        expect(cleanupTurn.error).toBeNull();
      }
      if (requestId) {
        const cleanupRequest = await passengerA.client.from('solicitudes_viaje')
          .update({ estado: 'cancelada' }).eq('id', requestId);
        expect(cleanupRequest.error).toBeNull();
      }
    }
  });

  it('R1: ningún actor autenticado altera viajes por UPDATE/DELETE directo y las RPC aplican la máquina de estados', async () => {
    const passengerA = session('pasajero_a');
    const passengerB = session('pasajero_b');
    const driver = session('chofer_a');
    const otherDriver = session('chofer_b');
    const support = session('soporte_jonacatepec');
    const foreignSupport = session('soporte_tepoztlan');
    const driverRole = await driver.client.from('choferes').select('id').eq('perfil_id', driver.user.id).single();
    expect(driverRole.error).toBeNull();
    const assignment = await driver.client.from('asignaciones_vehiculo').select('vehiculo_id')
      .eq('chofer_id', driverRole.data!.id).eq('activo', true).limit(1).single();
    expect(assignment.error).toBeNull();
    const profile = await passengerA.client.from('perfiles').select('region_id').eq('id', passengerA.user.id).single();
    expect(profile.error).toBeNull();
    const zones = await passengerA.client.from('zonas').select('id').eq('region_id', profile.data!.region_id)
      .eq('activa', true).eq('operativa', true).order('nombre');
    expect(zones.error).toBeNull();

    const requestIds: string[] = [];
    const tripIds: string[] = [];
    let turnId: string | null = null;

    const createTrip = async () => {
      const request = await passengerA.client.rpc('crear_solicitud_viaje', {
        p_region_id: profile.data!.region_id,
        p_zona_origen_id: zones.data![0].id,
        p_zona_destino_id: zones.data![1].id,
        p_origen_lat: 18.7881,
        p_origen_lng: -98.9032,
        p_origen_referencia: `R1 fixture ${randomUUID()}`,
        p_destino_lat: 18.7891,
        p_destino_lng: -98.9042,
        p_destino_referencia: 'Destino R1',
        p_distancia_estimada: 1,
        p_plazas_ocupadas: 1,
        p_bebes_sin_plaza: 0,
        p_idempotency_key: `r1-${randomUUID()}`,
      });
      expect(request.error).toBeNull();
      const requestRow = Array.isArray(request.data) ? request.data[0] : request.data;
      requestIds.push(requestRow.id);
      const offer = await driver.client.rpc('proponer_precio_solicitud', {
        p_solicitud_id: requestRow.id,
        p_turno_chofer_id: turnId,
        p_precio_por_pasajero: 40,
        p_guardar_precio_habitual: false,
      });
      expect(offer.error).toBeNull();
      const confirmation = await passengerA.client.rpc('confirmar_oferta_viaje', { p_solicitud_id: requestRow.id });
      expect(confirmation.error).toBeNull();
      const trip = Array.isArray(confirmation.data) ? confirmation.data[0] : confirmation.data;
      tripIds.push(trip.id);
      return trip.id as string;
    };
    const readTrip = async (id: string) => {
      const row = await passengerA.client.from('viajes')
        .select('id, estado, pasajero_id, chofer_id, turno_chofer_id, total_acordado, pago_confirmado_pasajero_en')
        .eq('id', id).single();
      expect(row.error).toBeNull();
      return row.data!;
    };

    try {
      const turn = await driver.client.from('turnos_chofer').insert({
        chofer_id: driverRole.data!.id,
        vehiculo_id: assignment.data!.vehiculo_id,
        estado: 'activo',
        inicio: new Date().toISOString(),
      }).select('id').single();
      expect(turn.error).toBeNull();
      turnId = turn.data!.id;

      const tripId = await createTrip();
      const before = await readTrip(tripId);
      expect(before.estado).toBe('asignado');

      const otherPassengerRole = await passengerB.client.from('pasajeros').select('id')
        .eq('perfil_id', passengerB.user.id).single();
      const attacks = [
        ['pasajero_a', passengerA.client, { estado: 'completado' }],
        ['pasajero_a', passengerA.client, { chofer_id: driverRole.data!.id }],
        ['pasajero_a', passengerA.client, { turno_chofer_id: turnId }],
        ['pasajero_a', passengerA.client, { total_acordado: 1 }],
        ['pasajero_a', passengerA.client, { pago_confirmado_pasajero_en: new Date().toISOString() }],
        ['chofer_a', driver.client, { pasajero_id: otherPassengerRole.data?.id }],
        ['chofer_a', driver.client, { estado: 'en_camino' }],
        ['pasajero_b', passengerB.client, { estado: 'en_camino' }],
        ['chofer_b', otherDriver.client, { chofer_id: driverRole.data!.id }],
      ] as const;
      for (const [actor, client, patch] of attacks) {
        const result = await client.from('viajes').update(patch).eq('id', tripId).select('id');
        expect(Boolean(result.error) || result.data?.length === 0, `${actor} ${JSON.stringify(patch)}`).toBe(true);
      }
      for (const client of [passengerA.client, driver.client, passengerB.client]) {
        const removed = await client.from('viajes').delete().eq('id', tripId).select('id');
        expect(Boolean(removed.error) || removed.data?.length === 0).toBe(true);
      }
      expect(await readTrip(tripId)).toEqual(before);

      const asPassenger = await passengerA.client.rpc('transicionar_estado_viaje', { p_viaje_id: tripId, p_nuevo_estado: 'en_camino' });
      expect(asPassenger.error?.code).toBe('42501');
      const asForeignRegion = await passengerB.client.rpc('transicionar_estado_viaje', { p_viaje_id: tripId, p_nuevo_estado: 'en_camino' });
      expect(asForeignRegion.error?.code).toBe('42501');
      const asOtherDriver = await otherDriver.client.rpc('transicionar_estado_viaje', { p_viaje_id: tripId, p_nuevo_estado: 'en_camino' });
      expect(asOtherDriver.error?.code).toBe('42501');
      const skipped = await driver.client.rpc('transicionar_estado_viaje', { p_viaje_id: tripId, p_nuevo_estado: 'completado' });
      expect(skipped.error?.code).toBe('22023');
      const invalid = await driver.client.rpc('transicionar_estado_viaje', { p_viaje_id: tripId, p_nuevo_estado: 'asignado' });
      expect(invalid.error?.code).toBe('22023');
      const anon = createActorClient('anon');
      const asAnon = await anon.rpc('transicionar_estado_viaje', { p_viaje_id: tripId, p_nuevo_estado: 'en_camino' });
      expect(asAnon.error).not.toBeNull();
      expect(await readTrip(tripId)).toEqual(before);

      const concurrent = await Promise.all([
        driver.client.rpc('transicionar_estado_viaje', { p_viaje_id: tripId, p_nuevo_estado: 'en_camino' }),
        driver.client.rpc('transicionar_estado_viaje', { p_viaje_id: tripId, p_nuevo_estado: 'en_camino' }),
      ]);
      expect(concurrent.map(result => result.error)).toEqual([null, null]);
      const repeated = await driver.client.rpc('transicionar_estado_viaje', { p_viaje_id: tripId, p_nuevo_estado: 'en_camino' });
      expect(repeated.error).toBeNull();
      const transitionAudit = await support.client.from('auditoria').select('detalles')
        .eq('tabla', 'viajes').eq('accion', 'viaje_transicion').eq('registro_id', tripId);
      expect(transitionAudit.error).toBeNull();
      expect(transitionAudit.data).toHaveLength(1);

      for (const state of ['llegue', 'iniciado', 'completado']) {
        const step = await driver.client.rpc('transicionar_estado_viaje', { p_viaje_id: tripId, p_nuevo_estado: state });
        expect(step.error).toBeNull();
        expect(step.data.estado).toBe(state);
      }
      const completed = await readTrip(tripId);
      expect(completed.estado).toBe('completado');

      const reopen = await passengerA.client.from('viajes').update({ estado: 'asignado' }).eq('id', tripId).select('id');
      expect(Boolean(reopen.error) || reopen.data?.length === 0).toBe(true);
      const cancelCompleted = await driver.client.rpc('transicionar_estado_viaje', {
        p_viaje_id: tripId, p_nuevo_estado: 'cancelado', p_razon: 'tardía',
      });
      expect(cancelCompleted.error?.code).toBe('22023');
      const passengerCancelCompleted = await passengerA.client.rpc('cancel_service', {
        p_id_servicio: tripId, p_tipo_servicio: 'viaje', p_motivo: 'tardía', p_atribuible: true,
      });
      expect(passengerCancelCompleted.data?.[0]?.exito).toBe(false);

      const payment = await passengerA.client.rpc('confirmar_pago_viaje', { p_viaje_id: tripId });
      expect(payment.error).toBeNull();
      const paymentRepeat = await passengerA.client.rpc('confirmar_pago_viaje', { p_viaje_id: tripId });
      expect(paymentRepeat.data.pago_confirmado_pasajero_en).toBe(payment.data.pago_confirmado_pasajero_en);
      expect((await readTrip(tripId)).total_acordado).toBe(completed.total_acordado);

      const supportView = await support.client.from('viajes').select('id').eq('id', tripId);
      expect(supportView.data).toHaveLength(1);
      const foreignSupportView = await foreignSupport.client.from('viajes').select('id').eq('id', tripId);
      expect(foreignSupportView.data ?? []).toHaveLength(0);

      const cancellableId = await createTrip();
      const noReason = await driver.client.rpc('transicionar_estado_viaje', { p_viaje_id: cancellableId, p_nuevo_estado: 'cancelado' });
      expect(noReason.error?.code).toBe('22023');
      const passengerCancel = await passengerA.client.rpc('cancel_service', {
        p_id_servicio: cancellableId, p_tipo_servicio: 'viaje', p_motivo: 'Prueba R1', p_atribuible: false,
        p_idempotency_key: `r1-cancel-${randomUUID()}`,
      });
      expect(passengerCancel.error).toBeNull();
      expect(passengerCancel.data[0].exito).toBe(true);
      expect((await readTrip(cancellableId)).estado).toBe('cancelado');
      const reopenCancelled = await driver.client.rpc('transicionar_estado_viaje', { p_viaje_id: cancellableId, p_nuevo_estado: 'en_camino' });
      expect(reopenCancelled.error?.code).toBe('22023');
      const reopenDirect = await passengerA.client.from('viajes').update({ estado: 'asignado' }).eq('id', cancellableId).select('id');
      expect(Boolean(reopenDirect.error) || reopenDirect.data?.length === 0).toBe(true);
      expect((await readTrip(cancellableId)).estado).toBe('cancelado');
    } finally {
      if (turnId) {
        await driver.client.from('turnos_chofer').update({ estado: 'finalizado', fin: new Date().toISOString() }).eq('id', turnId);
      }
      for (const requestId of requestIds) {
        await passengerA.client.from('solicitudes_viaje').update({ estado: 'cancelada' }).eq('id', requestId);
      }
    }
  });
  describe('Ciclo de vida de compartir viaje y SOS con JWT real', () => {
    it('solo expone el viaje mediante token vigente y revocable; conserva auditoría', async () => {
      const passenger = session('pasajero_a');
      const otherPassenger = session('pasajero_b');
      const driver = session('chofer_a');
      const support = session('soporte_jonacatepec');
      const anon = createActorClient('anon');
      const driverRole = await driver.client.from('choferes').select('id')
        .eq('perfil_id', driver.user.id).single();
      expect(driverRole.error).toBeNull();

      const assignment = await driver.client.from('asignaciones_vehiculo').select('vehiculo_id')
        .eq('chofer_id', driverRole.data.id).eq('activo', true).limit(1).single();
      if (assignment.error) throw assignment.error;

      const reference = `Share lifecycle ${randomUUID()}`;
      let requestId: string | null = null;
      let turnId: string | null = null;
      let tripId: string | null = null;
      let shareId: string | null = null;

      try {
        const { data: passengerProfile, error: passengerProfileError } = await passenger.client
          .from('perfiles').select('region_id').eq('id', passenger.user.id).single();
        if (passengerProfileError) throw passengerProfileError;
        const { data: zones, error: zonesError } = await passenger.client.from('zonas')
          .select('id').eq('region_id', passengerProfile.region_id)
          .eq('activa', true).eq('operativa', true).order('nombre').limit(2);
        if (zonesError) throw zonesError;
        if (!zones || zones.length < 2) throw new Error('Faltan zonas operativas locales para compartir un viaje.');
        const request = await passenger.client.rpc('crear_solicitud_viaje', {
          p_region_id: passengerProfile.region_id,
          p_zona_origen_id: zones[0].id,
          p_zona_destino_id: zones[1].id,
          p_origen_lat: 18.7881,
          p_origen_lng: -98.9032,
          p_origen_referencia: reference,
          p_destino_lat: 18.7891,
          p_destino_lng: -98.9042,
          p_destino_referencia: 'Destino de enlace sintético',
          p_distancia_estimada: 1,
          p_plazas_ocupadas: 1,
          p_bebes_sin_plaza: 0,
          p_idempotency_key: `share-${randomUUID()}`,
        });
        const createdRequest = Array.isArray(request.data) ? request.data[0] : request.data;
        if (request.error) throw request.error;
        if (!createdRequest?.id) throw new Error('No se creó la solicitud para compartir el viaje.');
        requestId = createdRequest.id;

        const turn = await driver.client.from('turnos_chofer').insert({
          chofer_id: driverRole.data.id,
          vehiculo_id: assignment.data.vehiculo_id,
          estado: 'activo',
          inicio: new Date().toISOString(),
        }).select('id').single();
        if (turn.error) throw turn.error;
        turnId = turn.data.id;

        const offer = await driver.client.rpc('proponer_precio_solicitud', {
          p_solicitud_id: requestId,
          p_turno_chofer_id: turnId,
          p_precio_por_pasajero: 25,
          p_guardar_precio_habitual: false,
        });
        const offered = Array.isArray(offer.data) ? offer.data[0] : offer.data;
        audit(
          'chofer_a',
          'rpc.proponer_precio_solicitud',
          'RPC',
          'permitido',
          !offer.error && offered?.estado === 'ofertada',
          offer.error,
        );
        if (offer.error) throw offer.error;

        const confirmation = await passenger.client.rpc('confirmar_oferta_viaje', {
          p_solicitud_id: requestId,
        });
        const trip = Array.isArray(confirmation.data) ? confirmation.data[0] : confirmation.data;
        audit(
          'pasajero_a',
          'rpc.confirmar_oferta_viaje',
          'RPC',
          'permitido',
          !confirmation.error && Boolean(trip?.id),
          confirmation.error,
        );
        if (confirmation.error) throw confirmation.error;
        tripId = trip.id;

        const created = await passenger.client.rpc('crear_compartir_viaje', { p_viaje_id: tripId });
        const share = Array.isArray(created.data) ? created.data[0] : created.data;
        audit(
          'pasajero_a',
          'rpc.crear_compartir_viaje',
          'RPC',
          'permitido',
          !created.error && Boolean(share?.id && share?.token_acceso),
          created.error,
        );
        if (created.error) throw created.error;
        shareId = share.id;

        const publicRead = await anon.rpc('obtener_viaje_compartido', { p_token: share.token_acceso });
        const publicTrip = Array.isArray(publicRead.data) ? publicRead.data[0] : publicRead.data;
        const publicFields = [
          'viaje_id',
          'estado',
          'origen_lat',
          'origen_lng',
          'origen_referencia',
          'destino_lat',
          'destino_lng',
          'destino_referencia',
          'compartido_hasta',
        ];
        audit(
          'anon',
          'rpc.obtener_viaje_compartido',
          'RPC',
          'permitido',
          !publicRead.error && publicFields.every(field => field in (publicTrip ?? {})),
          publicRead.error,
        );
        expect(Object.keys(publicTrip ?? {}).sort()).toEqual(publicFields.sort());

        const anonymousTableRead = await anon.from('compartir_viaje')
          .select('token_acceso').eq('id', shareId);
        audit(
          'anon',
          'compartir_viaje',
          'SELECT',
          'rechazado',
          Boolean(anonymousTableRead.error) || anonymousTableRead.data?.length === 0,
          anonymousTableRead.error,
        );
        const accessCount = await passenger.client.from('compartir_viaje')
          .select('accesos').eq('id', shareId).single();
        expect(accessCount.error).toBeNull();
        expect(accessCount.data?.accesos).toBe(1);

        const wrongOwnerRevoke = await otherPassenger.client.rpc('revocar_compartir_viaje', {
          p_compartir_viaje_id: shareId,
          p_motivo: 'No soy propietario',
        });
        audit(
          'pasajero_b',
          'rpc.revocar_compartir_viaje',
          'RPC',
          'rechazado',
          wrongOwnerRevoke.error?.code === '42501',
          wrongOwnerRevoke.error,
        );

        const directUpdate = await passenger.client.from('compartir_viaje')
          .update({ revoked_at: new Date().toISOString(), revoked_by: passenger.user.id })
          .eq('id', shareId);
        audit(
          'pasajero_a',
          'compartir_viaje',
          'UPDATE',
          'rechazado',
          Boolean(directUpdate.error),
          directUpdate.error,
        );

        const revoked = await passenger.client.rpc('revocar_compartir_viaje', {
          p_compartir_viaje_id: shareId,
          p_motivo: 'Prueba de revocación local',
        });
        audit(
          'pasajero_a',
          'rpc.revocar_compartir_viaje',
          'RPC',
          'permitido',
          !revoked.error && revoked.data === shareId,
          revoked.error,
        );
        const repeatedRevoke = await passenger.client.rpc('revocar_compartir_viaje', {
          p_compartir_viaje_id: shareId,
          p_motivo: 'Reintento idempotente',
        });
        expect(repeatedRevoke.error).toBeNull();
        expect(repeatedRevoke.data).toBe(shareId);

        const expiredAccess = await anon.rpc('obtener_viaje_compartido', { p_token: share.token_acceso });
        audit(
          'anon',
          'rpc.obtener_viaje_compartido',
          'RPC',
          'rechazado',
          expiredAccess.error?.code === 'P0002',
          expiredAccess.error,
        );

        const retainedShare = await passenger.client.from('compartir_viaje')
          .select('id, revoked_at').eq('id', shareId).single();
        expect(retainedShare.error).toBeNull();
        expect(retainedShare.data?.revoked_at).toBeTruthy();

        const shareAudit = await support.client.from('auditoria')
          .select('accion, perfil_id, detalles')
          .eq('tabla', 'compartir_viaje')
          .eq('registro_id', shareId);
        expect(shareAudit.error).toBeNull();
        expect(shareAudit.data?.map(row => row.accion).sort()).toEqual([
          'compartir_viaje_creado',
          'compartir_viaje_revocado',
        ]);
        expect(shareAudit.data?.every(row => row.perfil_id === passenger.user.id)).toBe(true);
        expect(shareAudit.data?.find(row => row.accion === 'compartir_viaje_revocado')?.detalles)
          .toMatchObject({ motivo: 'Prueba de revocación local', viaje_id: tripId });
      } finally {
        if (shareId) {
          await passenger.client.rpc('revocar_compartir_viaje', {
            p_compartir_viaje_id: shareId,
            p_motivo: 'Limpieza de fixture',
          });
        }
        if (tripId) {
          await driver.client.rpc('transicionar_estado_viaje', {
            p_viaje_id: tripId,
            p_nuevo_estado: 'cancelado',
            p_razon: 'Fixture de integración',
          });
        }
        if (turnId) {
          await driver.client.from('turnos_chofer')
            .update({ estado: 'finalizado', fin: new Date().toISOString() })
            .eq('id', turnId);
        }
        if (requestId) {
          await passenger.client.from('solicitudes_viaje').update({ estado: 'cancelada' }).eq('id', requestId);
        }
      }
    });

    it('aplica autorización regional, transiciones SOS auditadas e idempotencia', async () => {
      const passenger = session('pasajero_a');
      const otherPassenger = session('pasajero_b');
      const support = session('soporte_jonacatepec');
      const foreignSupport = session('soporte_tepoztlan');

      const created = await passenger.client.from('sos_eventos').insert({
        origen_id: passenger.user.id,
        origen_tipo: 'pasajero',
        lat: 18.7881,
        lng: -98.9032,
        descripcion: `SOS lifecycle ${randomUUID()}`,
      }).select('id, estado').single();
      audit(
        'pasajero_a',
        'sos_eventos',
        'INSERT',
        'permitido',
        !created.error && created.data?.estado === 'abierto',
        created.error,
      );
      if (created.error) throw created.error;
      const sosId = created.data.id;

      const wrongOwner = await otherPassenger.client.rpc('transicionar_sos', {
        p_sos_id: sosId,
        p_accion: 'cancelar',
        p_motivo: 'No soy el origen',
      });
      audit(
        'pasajero_b',
        'rpc.transicionar_sos',
        'RPC',
        'rechazado',
        wrongOwner.error?.code === '42501',
        wrongOwner.error,
      );

      const foreignRegion = await foreignSupport.client.rpc('transicionar_sos', {
        p_sos_id: sosId,
        p_accion: 'atender',
      });
      audit(
        'soporte_tepoztlan',
        'rpc.transicionar_sos',
        'RPC',
        'rechazado',
        foreignRegion.error?.code === '42501',
        foreignRegion.error,
      );

      const hidden = await foreignSupport.client.from('sos_eventos').select('id').eq('id', sosId);
      audit(
        'soporte_tepoztlan',
        'sos_eventos',
        'SELECT',
        'rechazado',
        !hidden.error && hidden.data?.length === 0,
        hidden.error,
      );

      const attended = await support.client.rpc('transicionar_sos', {
        p_sos_id: sosId,
        p_accion: 'atender',
      });
      const attendedRow = Array.isArray(attended.data) ? attended.data[0] : attended.data;
      audit(
        'soporte_jonacatepec',
        'rpc.transicionar_sos',
        'RPC',
        'permitido',
        !attended.error && attendedRow?.estado === 'en_proceso',
        attended.error,
      );
      expect(attended.error).toBeNull();

      const requested = await passenger.client.rpc('transicionar_sos', {
        p_sos_id: sosId,
        p_accion: 'cancelar',
        p_motivo: 'Situación controlada',
      });
      const requestedRow = Array.isArray(requested.data) ? requested.data[0] : requested.data;
      audit(
        'pasajero_a',
        'rpc.transicionar_sos',
        'RPC',
        'permitido',
        !requested.error && requestedRow?.estado === 'cancelacion_solicitada',
        requested.error,
      );

      const repeatedRequest = await passenger.client.rpc('transicionar_sos', {
        p_sos_id: sosId,
        p_accion: 'cancelar',
        p_motivo: 'Reintento idempotente',
      });
      expect(repeatedRequest.error).toBeNull();
      const repeatedRow = Array.isArray(repeatedRequest.data) ? repeatedRequest.data[0] : repeatedRequest.data;
      expect(repeatedRow?.estado).toBe('cancelacion_solicitada');

      const directUpdate = await passenger.client.from('sos_eventos')
        .update({ estado: 'resuelto' }).eq('id', sosId);
      audit(
        'pasajero_a',
        'sos_eventos',
        'UPDATE',
        'rechazado',
        Boolean(directUpdate.error),
        directUpdate.error,
      );

      const resolved = await support.client.rpc('transicionar_sos', {
        p_sos_id: sosId,
        p_accion: 'resolver',
        p_motivo: 'Prueba local concluida',
      });
      const resolvedRow = Array.isArray(resolved.data) ? resolved.data[0] : resolved.data;
      audit(
        'soporte_jonacatepec',
        'rpc.transicionar_sos',
        'RPC',
        'permitido',
        !resolved.error && resolvedRow?.estado === 'resuelto',
        resolved.error,
      );
      expect(resolved.error).toBeNull();

      const repeatedResolve = await support.client.rpc('transicionar_sos', {
        p_sos_id: sosId,
        p_accion: 'resolver',
      });
      expect(repeatedResolve.error).toBeNull();

      const retainedEvent = await passenger.client.from('sos_eventos')
        .select('id, estado').eq('id', sosId).single();
      expect(retainedEvent.error).toBeNull();
      expect(retainedEvent.data?.estado).toBe('resuelto');

      const eventAudit = await support.client.from('auditoria')
        .select('accion, perfil_id, detalles')
        .eq('tabla', 'sos_eventos')
        .eq('registro_id', sosId);
      expect(eventAudit.error).toBeNull();
      expect(eventAudit.data).toHaveLength(3);
      expect(eventAudit.data?.map(row => row.accion).sort()).toEqual([
        'sos_atender',
        'sos_cancelar',
        'sos_resolver',
      ]);
      expect(eventAudit.data?.every(row => row.perfil_id === (
        row.accion === 'sos_cancelar' ? passenger.user.id : support.user.id
      ))).toBe(true);
      expect(eventAudit.data?.find(row => row.accion === 'sos_cancelar')?.detalles)
        .toMatchObject({
          estado_anterior: 'en_proceso',
          estado_nuevo: 'cancelacion_solicitada',
          motivo: 'Situación controlada',
        });

      const openEvent = await passenger.client.from('sos_eventos').insert({
        origen_id: passenger.user.id,
        origen_tipo: 'pasajero',
        lat: 18.7881,
        lng: -98.9032,
        descripcion: `SOS open cancellation ${randomUUID()}`,
      }).select('id').single();
      if (openEvent.error) throw openEvent.error;
      if (!openEvent.data) throw new Error('No se creó el evento SOS sintético');

      const cancelled = await passenger.client.rpc('transicionar_sos', {
        p_sos_id: openEvent.data.id,
        p_accion: 'cancelar',
        p_motivo: 'La emergencia terminó antes de atención',
      });
      const cancelledRow = Array.isArray(cancelled.data) ? cancelled.data[0] : cancelled.data;
      audit(
        'pasajero_a',
        'rpc.transicionar_sos',
        'RPC',
        'permitido',
        !cancelled.error && cancelledRow?.estado === 'cancelado',
        cancelled.error,
      );

      const repeatedCancellation = await passenger.client.rpc('transicionar_sos', {
        p_sos_id: openEvent.data.id,
        p_accion: 'cancelar',
      });
      expect(repeatedCancellation.error).toBeNull();
      const repeatedCancellationRow = Array.isArray(repeatedCancellation.data)
        ? repeatedCancellation.data[0]
        : repeatedCancellation.data;
      expect(repeatedCancellationRow?.estado).toBe('cancelado');
    });
  });

  describe('Storage con JWT real y cuatro buckets privados', () => {
    const buckets = ['fotos-perfil', 'fotos-vehiculo', 'fotos-incidencia', 'comprobantes'];

    for (const bucket of buckets) {
      it(`${bucket}: anon, propietario, cruce y signed URL temporal`, async () => {
        const ownerKey: UserKey = bucket === 'fotos-vehiculo' ? 'chofer_a' : 'pasajero_a';
        const owner = session(ownerKey);
        const path = filePath(ownerKey, bucket);
        const originalContent = 'local storage fixture';
        const file = new TextEncoder().encode(originalContent);
        const anon = createActorClient('anon');
        const otherKey = ownerKey === 'chofer_a' ? 'chofer_b' : 'pasajero_b';
        const other = session(otherKey);
        const [ownerFolder, fileName] = path.split('/');
        const ownerBucket = owner.client.storage.from(bucket);

        const readOwnerState = async () => {
          const [listing, download] = await Promise.all([
            ownerBucket.list(ownerFolder, { search: fileName, limit: 10 }),
            ownerBucket.download(path),
          ]);
          const metadata = listing.data?.find(entry => entry.name === fileName) ?? null;
          return {
            metadata,
            content: download.data ? await download.data.text() : null,
            error: listing.error ?? download.error,
          };
        };

        const anonUpload = await anon.storage.from(bucket).upload(`anon-${randomUUID()}.txt`, file);
        audit('anon', `storage.objects:${bucket}`, 'INSERT', 'rechazado', Boolean(anonUpload.error), anonUpload.error);

        const upload = await owner.client.storage.from(bucket).upload(path, file, {
          upsert: true,
          contentType: 'text/plain',
        });
        audit(ownerKey, `storage.objects:${bucket}`, 'INSERT', 'permitido', !upload.error, upload.error);
        if (upload.error) return;
        uploadedFiles.push({ owner: ownerKey, bucket, path });

        const original = await readOwnerState();
        const ownerMetadataValid = !original.error
          && original.content === originalContent
          && original.metadata?.name === fileName
          && original.metadata.metadata?.size === file.byteLength;
        audit(
          ownerKey,
          `storage.objects:${bucket}:metadata`,
          'SELECT',
          'permitido',
          ownerMetadataValid,
          ownerMetadataValid ? null : original.error ?? {
            message: JSON.stringify({
              expectedName: fileName,
              actualName: original.metadata?.name,
              metadata: original.metadata?.metadata,
              content: original.content,
              contentMatches: original.content === originalContent,
              expectedSize: file.byteLength,
            }),
          },
        );

        const ownerRecord = await pgDirectQueryAsUserExport(
          ownerKey,
          `SELECT owner_id FROM storage.objects
           WHERE bucket_id = (SELECT id FROM storage.buckets WHERE name = $1)
             AND name = $2`,
          [bucket, path],
        );
        const storageOwnerMatches = ownerRecord.rows.length === 1
          && ownerRecord.rows[0].owner_id === owner.user.id;
        audit(
          ownerKey,
          `storage.objects:${bucket}:owner`,
          'SELECT',
          'permitido',
          storageOwnerMatches,
          storageOwnerMatches ? null : {
            message: JSON.stringify({
              expectedOwner: owner.user.id,
              actualOwner: ownerRecord.rows[0]?.owner_id,
              rows: ownerRecord.rows.length,
            }),
          },
        );

        const signed = await ownerBucket.createSignedUrl(path, 60);
        const signedResponse = signed.data?.signedUrl ? await fetch(signed.data.signedUrl) : undefined;
        audit(
          ownerKey,
          `storage.objects:${bucket}:signed-url`,
          'SELECT',
          'permitido',
          !signed.error && signedResponse?.ok === true,
          signed.error ?? (signedResponse && !signedResponse.ok
            ? { status: signedResponse.status, message: 'signed URL could not retrieve the object' }
            : null),
          signedResponse?.status,
        );
        if (bucket === 'comprobantes') {
          const shortLived = await ownerBucket.createSignedUrl(path, 10);
          await new Promise(resolve => setTimeout(resolve, 10_200));
          const expiredResponse = shortLived.data?.signedUrl ? await fetch(shortLived.data.signedUrl) : undefined;
          audit(
            ownerKey,
            `storage.objects:${bucket}:signed-url-expired`,
            'SELECT',
            'rechazado',
            Boolean(expiredResponse && !expiredResponse.ok),
            shortLived.error ?? (expiredResponse
              ? { status: expiredResponse.status, message: 'signed URL expired' }
              : { message: 'signed URL was not created' }),
            expiredResponse?.status,
          );
        }

        const download = await other.client.storage.from(bucket).download(path);
        const otherMetadata = await other.client.storage.from(bucket).list(ownerFolder, {
          search: fileName,
          limit: 10,
        });
        const metadataLeaked = otherMetadata.data?.some(entry => entry.name === fileName) ?? false;
        audit(
          otherKey,
          `storage.objects:${bucket}`,
          'SELECT',
          'rechazado',
          Boolean(download.error) && !download.data && !metadataLeaked,
          download.error ?? otherMetadata.error,
        );

        const crossUpdate = await other.client.storage.from(bucket).update(
          path,
          new TextEncoder().encode('overwrite'),
          { contentType: 'text/plain' },
        );
        const afterUpdate = await readOwnerState();
        const updatePreservedOriginal = !afterUpdate.error
          && afterUpdate.content === originalContent
          && JSON.stringify(afterUpdate.metadata) === JSON.stringify(original.metadata);
        audit(
          otherKey,
          `storage.objects:${bucket}`,
          'UPDATE',
          'rechazado',
          Boolean(crossUpdate.error) || updatePreservedOriginal,
          crossUpdate.error ?? afterUpdate.error,
        );

        const crossDelete = await other.client.storage.from(bucket).remove([path]);
        const afterDelete = await readOwnerState();
        const stillExistsForOwner = !afterDelete.error
          && afterDelete.content === originalContent
          && JSON.stringify(afterDelete.metadata) === JSON.stringify(original.metadata);
        const foreignDownloadAfterDelete = await other.client.storage.from(bucket).download(path);
        audit(
          otherKey,
          `storage.objects:${bucket}`,
          'DELETE',
          'rechazado',
          (Boolean(crossDelete.error) || crossDelete.data?.length === 0)
            && stillExistsForOwner
            && Boolean(foreignDownloadAfterDelete.error)
            && !foreignDownloadAfterDelete.data,
          crossDelete.error ?? afterDelete.error ?? foreignDownloadAfterDelete.error,
        );

        const publicUrl = ownerBucket.getPublicUrl(path).data.publicUrl;
        const publicResponse = await fetch(publicUrl);
        audit(ownerKey, `storage.public:${bucket}`, 'SELECT', 'rechazado', [400, 404].includes(publicResponse.status), {
          status: publicResponse.status,
          message: 'private bucket object must not be publicly accessible',
        });
      }, 15000);
    }

    it('soporte accede a archivo de incidencia de su región y no a otra región', async () => {
      const owner = session('pasajero_a');
      const regionalSupport = session('soporte_jonacatepec');
      const foreignSupport = session('soporte_tepoztlan');
      const path = filePath('pasajero_a', 'fotos-incidencia');
      const { error: uploadError } = await owner.client.storage.from('fotos-incidencia')
        .upload(path, new Blob(['regional fixture'], { type: 'text/plain' }), { upsert: true });
      audit('pasajero_a', 'storage.objects:fotos-incidencia', 'INSERT', 'permitido', !uploadError, uploadError);
      if (uploadError) return;
      uploadedFiles.push({ owner: 'pasajero_a', bucket: 'fotos-incidencia', path });

      const regional = await regionalSupport.client.storage.from('fotos-incidencia').download(path);
      audit('soporte_jonacatepec', 'storage.objects:fotos-incidencia', 'SELECT', 'permitido', !regional.error, regional.error);
      const foreign = await foreignSupport.client.storage.from('fotos-incidencia').download(path);
      audit('soporte_tepoztlan', 'storage.objects:fotos-incidencia', 'SELECT', 'rechazado', Boolean(foreign.error), foreign.error);

      const tepoztlanOwner = session('pasajero_b');
      const tepoztlanPath = filePath('pasajero_b', 'fotos-incidencia');
      const tepoztlanFile = new TextEncoder().encode('Tepoztlán fixture');
      const { error: tepoztlanUploadError } = await tepoztlanOwner.client.storage
        .from('fotos-incidencia')
        .upload(tepoztlanPath, tepoztlanFile, { contentType: 'text/plain' });
      audit('pasajero_b', 'storage.objects:fotos-incidencia', 'INSERT', 'permitido', !tepoztlanUploadError, tepoztlanUploadError);
      if (tepoztlanUploadError) return;
      uploadedFiles.push({ owner: 'pasajero_b', bucket: 'fotos-incidencia', path: tepoztlanPath });
      const tepoztlanRead = await foreignSupport.client.storage.from('fotos-incidencia').download(tepoztlanPath);
      audit('soporte_tepoztlan', 'storage.objects:fotos-incidencia', 'SELECT', 'permitido', !tepoztlanRead.error, tepoztlanRead.error);
      const jonaDenied = await regionalSupport.client.storage.from('fotos-incidencia').download(tepoztlanPath);
      audit('soporte_jonacatepec', 'storage.objects:fotos-incidencia', 'SELECT', 'rechazado', Boolean(jonaDenied.error), jonaDenied.error);
    });
  });
});
