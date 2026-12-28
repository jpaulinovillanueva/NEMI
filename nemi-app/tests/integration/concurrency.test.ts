import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { getTestClient, logRLSResult, TEST_USERS } from '../helpers/rls-auth';
import { closePool, getTestProfile, queryAsServiceRole } from '../helpers/pg-direct';

type UserKey = keyof typeof TEST_USERS;
type QueryError = Error & { code?: string };

async function roleId(userKey: UserKey, table: 'pasajeros' | 'choferes' | 'comercios' | 'repartidores') {
  const profile = await getTestProfile(userKey);
  const result = await queryAsServiceRole(
    `SELECT id FROM public.${table} WHERE perfil_id = $1`,
    [profile.id],
  );
  if (result.rows.length !== 1) throw new Error(`Fixture ${userKey} no tiene fila en ${table}.`);
  return result.rows[0].id as string;
}

function expectOneConflict(results: PromiseSettledResult<unknown>[]) {
  const successes = results.filter((result) => result.status === 'fulfilled');
  const failures = results.filter((result) => result.status === 'rejected');
  expect(successes).toHaveLength(1);
  expect(failures).toHaveLength(1);
  const code = (failures[0] as PromiseRejectedResult).reason?.code;
  expect(['23505', 'P0001']).toContain(code);
  return successes;
}

function logDatabaseResult(actor: UserKey, table: string, operation: 'INSERT' | 'UPDATE' | 'RPC', passed: boolean, error?: unknown) {
  const reason = error as QueryError | undefined;
  logRLSResult({
    usuario: actor,
    rol: TEST_USERS[actor].role,
    region: TEST_USERS[actor].region,
    tabla: table,
    operacion: operation,
    esperado: 'permitido',
    exitoso: passed,
    error: reason ? `${reason.code ?? 'error'}: ${reason.message}` : undefined,
  });
  expect(passed).toBe(true);
}

async function insertDriverTurn(id: string, driverId: string, vehicleId: string | null) {
  return queryAsServiceRole(
    `INSERT INTO public.turnos_chofer (id, chofer_id, vehiculo_id, estado, inicio)
     VALUES ($1, $2, $3, 'activo', now()) RETURNING id`,
    [id, driverId, vehicleId],
  );
}

async function createOrder(options: { riderId?: string; state?: string } = {}) {
  const commerceId = await roleId('comercio_a', 'comercios');
  const id = randomUUID();
  await queryAsServiceRole(
    `INSERT INTO public.pedidos (
       id, comercio_id, cliente_nombre, cliente_telefono, cliente_lat, cliente_lng,
       cliente_referencia, articulos, total_pedido, estado, repartidor_id
     ) VALUES ($1, $2, 'Fixture de concurrencia', '+525550000001', 18.7881, -98.9032,
       'Destino de prueba', '[{"nombre":"Fixture","cantidad":1}]'::jsonb, 25, $3, $4)`,
    [id, commerceId, options.state ?? 'listo', options.riderId ?? null],
  );
  return id;
}

async function createTemporaryRider() {
  const profileId = randomUUID();
  const profile = await getTestProfile('repartidor_a');
  await queryAsServiceRole(
    `INSERT INTO public.perfiles (id, email, tipo_usuario, nombre, telefono, region_id)
     VALUES ($1, $2, 'repartidor', 'Fixture concurrente', '+525550000002', $3)`,
    [profileId, `concurrency.${profileId}@nemi.test`, profile.region_id],
  );
  const rider = await queryAsServiceRole(
    'INSERT INTO public.repartidores (perfil_id) VALUES ($1) RETURNING id',
    [profileId],
  );
  return { profileId, riderId: rider.rows[0].id as string };
}

afterAll(async () => {
  await closePool();
});

describe('Concurrencia real en PostgreSQL local', () => {
  it('rechaza dos turnos activos concurrentes del mismo chofer', async () => {
    const driverId = await roleId('chofer_a', 'choferes');
    const ids = [randomUUID(), randomUUID()];
    const results = await Promise.allSettled(ids.map((id) => insertDriverTurn(id, driverId, null)));
    const success = expectOneConflict(results);
    logDatabaseResult('chofer_a', 'turnos_chofer', 'INSERT', true, (results.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason);
    const insertedId = (success[0] as PromiseFulfilledResult<{ rows: Array<{ id: string }> }>).value.rows[0].id;
    expect(ids).toContain(insertedId);
    await queryAsServiceRole('DELETE FROM public.turnos_chofer WHERE id = $1', [insertedId]);
  });

  it('rechaza dos choferes que toman concurrentemente el mismo vehículo', async () => {
    const driverA = await roleId('chofer_a', 'choferes');
    const driverB = await roleId('chofer_b', 'choferes');
    const region = await getTestProfile('chofer_a');
    const vehicleId = randomUUID();
    const turnIds = [randomUUID(), randomUUID()];
    await queryAsServiceRole(
      `INSERT INTO public.vehiculos (id, region_id, tipo, placa, chasis, capacidad_plazas)
       VALUES ($1, $2, 'mototaxi', $3, $4, 2)`,
      [vehicleId, region.region_id, `TST-${vehicleId.slice(0, 8)}`, `CH-${vehicleId}`],
    );
    try {
      const results = await Promise.allSettled([
        insertDriverTurn(turnIds[0], driverA, vehicleId),
        insertDriverTurn(turnIds[1], driverB, vehicleId),
      ]);
      const success = expectOneConflict(results);
      logDatabaseResult('chofer_b', 'turnos_chofer.vehiculo_id', 'INSERT', true, (results.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason);
      const insertedId = (success[0] as PromiseFulfilledResult<{ rows: Array<{ id: string }> }>).value.rows[0].id;
      await queryAsServiceRole('DELETE FROM public.turnos_chofer WHERE id = $1', [insertedId]);
    } finally {
      await queryAsServiceRole('DELETE FROM public.vehiculos WHERE id = $1', [vehicleId]);
    }
  });

  it('rechaza dos turnos concurrentes del mismo repartidor', async () => {
    const riderId = await roleId('repartidor_a', 'repartidores');
    const ids = [randomUUID(), randomUUID()];
    const results = await Promise.allSettled(ids.map((id) => queryAsServiceRole(
      `INSERT INTO public.turnos_reparto (id, repartidor_id, estado, inicio)
       VALUES ($1, $2, 'activo', now()) RETURNING id`,
      [id, riderId],
    )));
    const success = expectOneConflict(results);
    logDatabaseResult('repartidor_a', 'turnos_reparto', 'INSERT', true, (results.find((r) => r.status === 'rejected') as PromiseRejectedResult).reason);
    const insertedId = (success[0] as PromiseFulfilledResult<{ rows: Array<{ id: string }> }>).value.rows[0].id;
    await queryAsServiceRole('DELETE FROM public.turnos_reparto WHERE id = $1', [insertedId]);
  });

  it('solo un chofer puede ofertar concurrentemente sobre la misma solicitud', async () => {
    const driverA = await roleId('chofer_a', 'choferes');
    const driverB = await roleId('chofer_b', 'choferes');
    const passenger = await getTestClient('pasajero_a');
    const clientA = await getTestClient('chofer_a');
    const clientB = await getTestClient('chofer_b');
    const profile = await getTestProfile('pasajero_a');
    const { data: zones, error: zonesError } = await passenger.from('zonas')
      .select('id').eq('region_id', profile.region_id).eq('activa', true)
      .eq('operativa', true).order('nombre').limit(2);
    expect(zonesError).toBeNull();
    expect(zones).toHaveLength(2);

    let requestId: string | null = null;
    const key = `concurrent-offer-${randomUUID()}`;
    const created = await passenger.rpc('crear_solicitud_viaje', {
      p_region_id: profile.region_id,
      p_zona_origen_id: zones![0].id,
      p_zona_destino_id: zones![1].id,
      p_origen_lat: 18.7881,
      p_origen_lng: -98.9032,
      p_origen_referencia: `Origen ${key}`,
      p_destino_lat: 18.7891,
      p_destino_lng: -98.9042,
      p_destino_referencia: `Destino ${key}`,
      p_distancia_estimada: 1,
      p_plazas_ocupadas: 1,
      p_bebes_sin_plaza: 0,
      p_idempotency_key: key,
    });
    const request = Array.isArray(created.data) ? created.data[0] : created.data;
    expect(created.error).toBeNull();
    expect(request.id).toBeTruthy();
    requestId = request.id;

    const region = await getTestProfile('chofer_a');
    const vehicleIds = [randomUUID(), randomUUID()];
    const turnIds = [randomUUID(), randomUUID()];
    const plateSuffix = randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase();
    await Promise.all(vehicleIds.map((vehicleId, index) => queryAsServiceRole(
      `INSERT INTO public.vehiculos (
         id, region_id, tipo, placa, chasis, capacidad_plazas
       ) VALUES ($1, $2, 'mototaxi', $3, $4, 2)`,
      [vehicleId, region.region_id, `CO-${plateSuffix}-${index}`, `CH-${vehicleId}`],
    )));
    await Promise.all([
      queryAsServiceRole(
        `INSERT INTO public.turnos_chofer (id, chofer_id, vehiculo_id, estado, inicio)
         VALUES ($1, $2, $3, 'activo', now())`,
        [turnIds[0], driverA, vehicleIds[0]],
      ),
      queryAsServiceRole(
        `INSERT INTO public.turnos_chofer (id, chofer_id, vehiculo_id, estado, inicio)
         VALUES ($1, $2, $3, 'activo', now())`,
        [turnIds[1], driverB, vehicleIds[1]],
      ),
    ]);

    try {
      const results = await Promise.all([
        clientA.rpc('proponer_precio_solicitud', {
          p_solicitud_id: requestId!,
          p_turno_chofer_id: turnIds[0],
          p_precio_por_pasajero: 35,
          p_guardar_precio_habitual: false,
        }),
        clientB.rpc('proponer_precio_solicitud', {
          p_solicitud_id: requestId!,
          p_turno_chofer_id: turnIds[1],
          p_precio_por_pasajero: 40,
          p_guardar_precio_habitual: false,
        }),
      ]);
      const successfulOffers = results.filter(result => !result.error);
      const failedOffers = results.filter(result => Boolean(result.error));
      expect(successfulOffers).toHaveLength(1);
      expect(failedOffers).toHaveLength(1);
      expect(failedOffers[0].error?.code).toBe('P0001');
      const winningResult = successfulOffers[0];
      const winningOffer = Array.isArray(winningResult.data) ? winningResult.data[0] : winningResult.data;
      logDatabaseResult(
        'chofer_a',
        'rpc.proponer_precio_solicitud',
        'RPC',
        !winningResult.error && winningOffer?.estado === 'ofertada',
        failedOffers[0].error,
      );
      const offers = await queryAsServiceRole(
        'SELECT count(*)::int AS count FROM public.solicitudes_viaje WHERE id = $1 AND estado = $2',
        [requestId!, 'ofertada'],
      );
      expect(offers.rows[0].count).toBe(1);
      const requestCount = await queryAsServiceRole(
        'SELECT count(*)::int AS count FROM public.viajes WHERE solicitud_id = $1',
        [requestId!],
      );
      expect(requestCount.rows[0].count).toBe(0);
    } finally {
      if (requestId) {
        await queryAsServiceRole('DELETE FROM public.solicitudes_viaje WHERE id = $1', [requestId]);
      }
      await Promise.all([
        queryAsServiceRole('DELETE FROM public.turnos_chofer WHERE id = $1', [turnIds[0]]),
        queryAsServiceRole('DELETE FROM public.turnos_chofer WHERE id = $1', [turnIds[1]]),
      ]);
      await Promise.all(vehicleIds.map(vehicleId =>
        queryAsServiceRole('DELETE FROM public.vehiculos WHERE id = $1', [vehicleId])));
      await Promise.all([passenger.auth.signOut(), clientA.auth.signOut(), clientB.auth.signOut()]);
    }
  });

  it('solo un repartidor puede asignarse mediante actualización concurrente del pedido', async () => {
    const riderA = await roleId('repartidor_a', 'repartidores');
    const temporaryRider = await createTemporaryRider();
    const orderId = await createOrder();
    try {
      const assign = (riderId: string) => queryAsServiceRole(
        `UPDATE public.pedidos
         SET repartidor_id = $1, estado = 'asignado'
         WHERE id = $2 AND repartidor_id IS NULL AND estado = 'listo'
         RETURNING id`,
        [riderId, orderId],
      );
      const results = await Promise.all([assign(riderA), assign(temporaryRider.riderId)]);
      const assignments = results.reduce((count, result) => count + (result.rowCount ?? 0), 0);
      const winner = results.find((result) => result.rowCount === 1);
      logDatabaseResult('repartidor_a', 'pedidos.repartidor_id', 'UPDATE', assignments === 1);
      expect(assignments).toBe(1);
      expect(winner?.rows[0].id).toBe(orderId);
    } finally {
      await queryAsServiceRole('DELETE FROM public.pedidos WHERE id = $1', [orderId]);
      await queryAsServiceRole('DELETE FROM public.perfiles WHERE id = $1', [temporaryRider.profileId]);
    }
  });

  it('dos cobros concurrentes con la misma idempotency_key crean un solo registro', async () => {
    const riderId = await roleId('repartidor_a', 'repartidores');
    const orderId = await createOrder({ riderId, state: 'entregado' });
    const key = `concurrency-${randomUUID()}`;
    const client = await getTestClient('repartidor_a');
    try {
      const requests = await Promise.all([
        client.rpc('registrar_cobro', {
          p_pedido_id: orderId,
          p_monto: 25,
          p_idempotency_key: key,
        }),
        client.rpc('registrar_cobro', {
          p_pedido_id: orderId,
          p_monto: 25,
          p_idempotency_key: key,
        }),
      ]);
      const passed = requests.every((result) => !result.error)
        && requests[0].data?.[0]?.cobro_id === requests[1].data?.[0]?.cobro_id;
      logDatabaseResult('repartidor_a', 'rpc.registrar_cobro', 'RPC', passed, requests.find((result) => result.error)?.error);
      expect(passed).toBe(true);
      const count = await queryAsServiceRole(
        'SELECT count(*)::int AS count FROM public.cobros WHERE idempotency_key = $1',
        [key],
      );
      expect(count.rows[0].count).toBe(1);
    } finally {
      await client.auth.signOut();
      await queryAsServiceRole('DELETE FROM public.pedidos WHERE id = $1', [orderId]);
    }
  });
});
