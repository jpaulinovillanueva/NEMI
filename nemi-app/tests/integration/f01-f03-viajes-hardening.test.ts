import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { getAnonTestClient, getTestClient, TEST_USERS } from '../helpers/rls-auth';
import { closePool, queryAsServiceRole } from '../helpers/pg-direct';

type UserKey = keyof typeof TEST_USERS;

const tripIds: string[] = [];
const turnIds: string[] = [];

async function profileOf(userKey: UserKey) {
  const result = await queryAsServiceRole(
    'SELECT id, region_id FROM public.perfiles WHERE email = $1',
    [TEST_USERS[userKey].email],
  );
  if (result.rows.length !== 1) throw new Error(`Perfil local ausente: ${userKey}`);
  return result.rows[0] as { id: string; region_id: string };
}

async function driverOf(userKey: UserKey) {
  const result = await queryAsServiceRole(
    `SELECT c.id, (SELECT a.vehiculo_id FROM public.asignaciones_vehiculo a
                   WHERE a.chofer_id = c.id AND a.activo LIMIT 1) AS vehiculo_id
     FROM public.choferes c JOIN public.perfiles p ON p.id = c.perfil_id WHERE p.email = $1`,
    [TEST_USERS[userKey].email],
  );
  if (result.rows.length !== 1 || !result.rows[0].vehiculo_id) throw new Error(`Chofer local sin vehículo: ${userKey}`);
  return result.rows[0] as { id: string; vehiculo_id: string };
}

async function createTurn(userKey: UserKey, estado: 'activo' | 'finalizado') {
  const driver = await driverOf(userKey);
  const turn = await queryAsServiceRole(
    `INSERT INTO public.turnos_chofer (chofer_id, vehiculo_id, estado, inicio, fin)
     VALUES ($1, $2, $3::varchar, now() - interval '2 hours', CASE WHEN $4 THEN now() - interval '1 hour' END)
     RETURNING id`,
    [driver.id, driver.vehiculo_id, estado, estado === 'finalizado'],
  );
  turnIds.push(turn.rows[0].id);
  return turn.rows[0].id as string;
}

interface TripOptions {
  driver?: UserKey | null;
  turnId?: string | null;
  vehicleId?: string | null;
  regionId?: string | null;
  estado?: string;
  version?: string | null;
}

async function createTrip(options: TripOptions = {}) {
  const passenger = await queryAsServiceRole(
    `SELECT pas.id, p.region_id FROM public.pasajeros pas JOIN public.perfiles p ON p.id = pas.perfil_id WHERE p.email = $1`,
    [TEST_USERS.pasajero_a.email],
  );
  const driverId = options.driver ? (await driverOf(options.driver)).id : null;
  const regionId = options.regionId === undefined ? passenger.rows[0].region_id : options.regionId;
  const trip = await queryAsServiceRole(
    `INSERT INTO public.viajes (
       pasajero_id, chofer_id, turno_chofer_id, region_id, origen_lat, origen_lng, origen_referencia,
       destino_lat, destino_lng, destino_referencia, distancia_km,
       tarifa_base, tarifa_por_km, tarifa_total, tarifa_chofer, tarifa_plataforma, estado, regla_precio_version,
       plazas_ocupadas, precio_por_pasajero, total_acordado, incremento_nocturno_total, vehiculo_id
     ) VALUES ($1, $2, $3, $4, 18.7881, -98.9032, 'Fixture F01-F03', 18.7891, -98.9042, 'Destino fixture',
       1, 15, 6, 21, 18, 3, $5, $6::varchar,
       CASE WHEN $6::varchar IS NULL THEN NULL ELSE 1 END,
       CASE WHEN $6::varchar IS NULL THEN NULL ELSE 40 END,
       CASE WHEN $6::varchar IS NULL THEN NULL ELSE 40 END,
       CASE WHEN $6::varchar IS NULL THEN NULL ELSE 0 END, $7)
     RETURNING id`,
    [passenger.rows[0].id, driverId, options.turnId ?? null, regionId, options.estado ?? 'asignado',
      options.version === undefined ? null : options.version, options.vehicleId ?? null],
  );
  tripIds.push(trip.rows[0].id);
  return trip.rows[0].id as string;
}

async function readTrip(id: string) {
  const result = await queryAsServiceRole(
    `SELECT estado, razon_cancelacion, quien_cancelo, tarifa_total, tarifa_chofer, tarifa_plataforma,
            pago_confirmado_pasajero_en, pago_confirmado_chofer_en, chofer_id, turno_chofer_id
     FROM public.viajes WHERE id = $1`,
    [id],
  );
  return result.rows[0];
}

async function seedCancellations(userKey: UserKey, count: number) {
  const profile = await profileOf(userKey);
  await queryAsServiceRole('DELETE FROM public.cancelaciones WHERE usuario_id = $1', [profile.id]);
  for (let index = 0; index < count; index += 1) {
    await queryAsServiceRole(
      `INSERT INTO public.cancelaciones (usuario_id, region_id, tipo_servicio, id_servicio, motivo,
         atribuible, revertida, numero_en_30d, nivel, creado_en, actualizado_en)
       VALUES ($1, $2, 'viaje', $3, 'Fixture previo', true, false, $4, 'aviso',
         now() - ($5 || ' minutes')::interval, now())`,
      [profile.id, profile.region_id, randomUUID(), index + 1, String(index + 10)],
    );
  }
  return profile;
}

async function cancelAsPassenger(tripId: string, extra: Record<string, unknown> = {}) {
  const client = await getTestClient('pasajero_a');
  return client.rpc('cancel_service', {
    p_id_servicio: tripId,
    p_tipo_servicio: 'viaje',
    p_motivo: 'Prueba F-01',
    p_idempotency_key: randomUUID(),
    ...extra,
  });
}

async function auditRows(action: string, table: string, recordId: string) {
  const result = await queryAsServiceRole(
    'SELECT perfil_id, detalles FROM public.auditoria WHERE accion = $1 AND tabla = $2 AND registro_id = $3',
    [action, table, recordId],
  );
  return result.rows as Array<{ perfil_id: string; detalles: Record<string, any> }>;
}

afterEach(async () => {
  await queryAsServiceRole(
    "UPDATE public.turnos_chofer SET estado = 'finalizado', fin = coalesce(fin, now()) WHERE id = ANY($1::uuid[]) AND estado <> 'finalizado'",
    [turnIds],
  );
  const profile = await profileOf('pasajero_a');
  await queryAsServiceRole('DELETE FROM public.cancelaciones WHERE usuario_id = $1', [profile.id]);
});

afterAll(async () => {
  await queryAsServiceRole(
    "UPDATE public.turnos_chofer SET estado = 'finalizado', fin = coalesce(fin, now()) WHERE id = ANY($1::uuid[])",
    [turnIds],
  );
  await queryAsServiceRole('DELETE FROM public.viajes WHERE id = ANY($1::uuid[])', [tripIds]);
  await closePool();
});

describe('F-01: la atribución de cancelaciones la decide PostgreSQL', () => {
  it('ignora p_atribuible=false, aplica la regla 3/4/5 y activa la pausa de 24 h', async () => {
    const profile = await seedCancellations('pasajero_a', 4);
    const tripId = await createTrip();
    const result = await cancelAsPassenger(tripId, { p_atribuible: false });
    expect(result.error).toBeNull();
    expect(result.data[0]).toMatchObject({ exito: true, numero_cancelacion: 5, nivel: 'pausa', pausa_activa: true });
    const stored = await queryAsServiceRole(
      'SELECT atribuible, revertida, nivel, pausa_hasta > now() + interval \'23 hours\' AS pausa_24h FROM public.cancelaciones WHERE usuario_id = $1 AND id_servicio = $2',
      [profile.id, tripId],
    );
    expect(stored.rows).toEqual([{ atribuible: true, revertida: false, nivel: 'pausa', pausa_24h: true }]);
    expect((await readTrip(tripId)).estado).toBe('cancelado');
  });

  it('con la cuenta en pausa rechaza una nueva cancelación y el viaje no cambia', async () => {
    await seedCancellations('pasajero_a', 4);
    const first = await cancelAsPassenger(await createTrip());
    expect(first.data[0].pausa_activa).toBe(true);
    const secondTrip = await createTrip();
    const second = await cancelAsPassenger(secondTrip, { p_atribuible: false });
    expect(second.data[0]).toMatchObject({ exito: false, pausa_activa: true });
    expect((await readTrip(secondTrip)).estado).toBe('asignado');
  });

  it('un tercer y cuarto aviso siguen la escala sin importar el valor enviado por el cliente', async () => {
    await seedCancellations('pasajero_a', 2);
    const third = await cancelAsPassenger(await createTrip(), { p_atribuible: false });
    expect(third.data[0]).toMatchObject({ numero_cancelacion: 3, nivel: 'aviso' });
    const fourth = await cancelAsPassenger(await createTrip(), { p_atribuible: false });
    expect(fourth.data[0]).toMatchObject({ numero_cancelacion: 4, nivel: 'advertencia' });
  });

  it('dos cancelaciones simultáneas en el límite producen una sola pausa y un solo viaje cancelado', async () => {
    await seedCancellations('pasajero_a', 4);
    const tripA = await createTrip();
    const tripB = await createTrip();
    const results = await Promise.all([cancelAsPassenger(tripA), cancelAsPassenger(tripB)]);
    const successes = results.filter(result => result.data?.[0]?.exito === true);
    expect(successes).toHaveLength(1);
    expect(successes[0].data[0].numero_cancelacion).toBe(5);
    const states = [(await readTrip(tripA)).estado, (await readTrip(tripB)).estado].sort();
    expect(states).toEqual(['asignado', 'cancelado']);
    const profile = await profileOf('pasajero_a');
    const count = await queryAsServiceRole('SELECT count(*)::int AS total FROM public.cancelaciones WHERE usuario_id = $1', [profile.id]);
    expect(count.rows[0].total).toBe(5);
  });

  it('un cliente no puede insertar, actualizar ni borrar cancelaciones directamente', async () => {
    const profile = await seedCancellations('pasajero_a', 1);
    const client = await getTestClient('pasajero_a');
    const update = await client.from('cancelaciones').update({ revertida: true, atribuible: false }).eq('usuario_id', profile.id).select('id');
    expect(Boolean(update.error) || update.data?.length === 0).toBe(true);
    const removed = await client.from('cancelaciones').delete().eq('usuario_id', profile.id).select('id');
    expect(Boolean(removed.error) || removed.data?.length === 0).toBe(true);
    const row = await queryAsServiceRole('SELECT atribuible, revertida FROM public.cancelaciones WHERE usuario_id = $1', [profile.id]);
    expect(row.rows).toEqual([{ atribuible: true, revertida: false }]);
  });

  it('soporte regional revierte una cancelación con auditoría, levanta la pausa y es idempotente', async () => {
    const profile = await seedCancellations('pasajero_a', 4);
    const tripId = await createTrip();
    await cancelAsPassenger(tripId);
    const stored = await queryAsServiceRole('SELECT id FROM public.cancelaciones WHERE usuario_id = $1 AND id_servicio = $2', [profile.id, tripId]);
    const cancellationId = stored.rows[0].id as string;
    const support = await getTestClient('soporte_jonacatepec');
    const supportProfile = await profileOf('soporte_jonacatepec');

    const [first, second] = await Promise.all([
      support.rpc('revertir_cancelacion_atribuible', { p_cancelacion_id: cancellationId, p_motivo: 'Cancelación por causa del servicio' }),
      support.rpc('revertir_cancelacion_atribuible', { p_cancelacion_id: cancellationId, p_motivo: 'Cancelación por causa del servicio' }),
    ]);
    expect(first.error).toBeNull();
    expect(second.error).toBeNull();
    expect(first.data.revertida).toBe(true);
    const audit = await auditRows('cancelacion_revertida', 'cancelaciones', cancellationId);
    expect(audit).toHaveLength(1);
    expect(audit[0].perfil_id).toBe(supportProfile.id);
    expect(audit[0].detalles).toMatchObject({
      region_id: profile.region_id,
      usuario_afectado: profile.id,
      motivo: 'Cancelación por causa del servicio',
      clasificacion_anterior: { atribuible: true, revertida: false, numero_en_30d: 5, nivel: 'pausa' },
    });

    const next = await cancelAsPassenger(await createTrip());
    expect(next.data[0]).toMatchObject({ exito: true, numero_cancelacion: 5 });
  });

  it('rechaza la reversión de soporte de otra región, de no soporte, anónimos y sin motivo', async () => {
    const profile = await seedCancellations('pasajero_a', 1);
    const row = await queryAsServiceRole('SELECT id FROM public.cancelaciones WHERE usuario_id = $1', [profile.id]);
    const id = row.rows[0].id as string;
    const args = { p_cancelacion_id: id, p_motivo: 'Intento no autorizado' };

    expect((await (await getTestClient('soporte_tepoztlan')).rpc('revertir_cancelacion_atribuible', args)).error?.code).toBe('P0002');
    for (const key of ['pasajero_a', 'chofer_a', 'comercio_a'] as UserKey[]) {
      expect((await (await getTestClient(key)).rpc('revertir_cancelacion_atribuible', args)).error?.code, key).toBe('42501');
    }
    expect((await getAnonTestClient().rpc('revertir_cancelacion_atribuible', args)).error).not.toBeNull();
    const support = await getTestClient('soporte_jonacatepec');
    expect((await support.rpc('revertir_cancelacion_atribuible', { p_cancelacion_id: id, p_motivo: '   ' })).error?.code).toBe('22023');
    expect((await support.rpc('revertir_cancelacion_atribuible', { p_cancelacion_id: randomUUID(), p_motivo: 'Inexistente' })).error?.code).toBe('P0002');

    const unchanged = await queryAsServiceRole('SELECT revertida FROM public.cancelaciones WHERE id = $1', [id]);
    expect(unchanged.rows[0].revertida).toBe(false);
    expect(await auditRows('cancelacion_revertida', 'cancelaciones', id)).toHaveLength(0);
  });
});

describe('F-02: recuperación excepcional de viajes bloqueados', () => {
  const blockedCases: Array<[string, () => Promise<string>, string]> = [
    ['turno nulo', async () => createTrip({ driver: 'chofer_a', estado: 'en_camino' }), 'turno_nulo'],
    ['turno finalizado', async () => createTrip({ driver: 'chofer_a', estado: 'llegue', turnId: await createTurn('chofer_a', 'finalizado') }), 'turno_finalizado'],
    ['turno de otro chofer', async () => createTrip({ driver: 'chofer_a', estado: 'iniciado', turnId: await createTurn('chofer_b', 'activo') }), 'turno_inconsistente'],
  ];

  it.each(blockedCases)('el chofer queda bloqueado con %s y soporte lo cancela con auditoría', async (_name, build, reason) => {
    const tripId = await build();
    const before = await readTrip(tripId);
    const driver = await getTestClient('chofer_a');
    const blocked = await driver.rpc('transicionar_estado_viaje', { p_viaje_id: tripId, p_nuevo_estado: 'completado' });
    expect(blocked.error).not.toBeNull();
    expect((await readTrip(tripId)).estado).toBe(before.estado);

    const support = await getTestClient('soporte_jonacatepec');
    const supportProfile = await profileOf('soporte_jonacatepec');
    const resolved = await support.rpc('resolver_viaje_bloqueado', { p_viaje_id: tripId, p_razon: 'Turno inválido verificado' });
    expect(resolved.error).toBeNull();
    const after = await readTrip(tripId);
    expect(after.estado).toBe('cancelado');
    expect(after.razon_cancelacion).toContain('Turno inválido verificado');
    expect(after.tarifa_total).toBe(before.tarifa_total);
    expect(after.pago_confirmado_pasajero_en).toBeNull();
    expect(after.chofer_id).toBe(before.chofer_id);
    const audit = await auditRows('viaje_resuelto_bloqueado', 'viajes', tripId);
    expect(audit).toHaveLength(1);
    expect(audit[0].perfil_id).toBe(supportProfile.id);
    expect(audit[0].detalles).toMatchObject({ estado_anterior: before.estado, estado_nuevo: 'cancelado', motivo_bloqueo: reason });

    const repeat = await support.rpc('resolver_viaje_bloqueado', { p_viaje_id: tripId, p_razon: 'Turno inválido verificado' });
    expect(repeat.error).toBeNull();
    expect(await auditRows('viaje_resuelto_bloqueado', 'viajes', tripId)).toHaveLength(1);

    const reopen = await driver.rpc('transicionar_estado_viaje', { p_viaje_id: tripId, p_nuevo_estado: 'en_camino' });
    expect(reopen.error?.code).toBe('22023');
    expect((await readTrip(tripId)).estado).toBe('cancelado');
  });

  it('no resuelve viajes no bloqueados, terminales ni de otra región, sin región o con actores no autorizados', async () => {
    const support = await getTestClient('soporte_jonacatepec');
    const healthy = await createTrip({ driver: 'chofer_a', estado: 'en_camino', turnId: await createTurn('chofer_a', 'activo') });
    expect((await support.rpc('resolver_viaje_bloqueado', { p_viaje_id: healthy, p_razon: 'No debería' })).error?.code).toBe('22023');
    expect((await readTrip(healthy)).estado).toBe('en_camino');

    for (const estado of ['completado', 'cancelado']) {
      const terminal = await createTrip({ driver: 'chofer_a', estado });
      expect((await support.rpc('resolver_viaje_bloqueado', { p_viaje_id: terminal, p_razon: 'Terminal' })).error?.code).toBe('22023');
      expect((await readTrip(terminal)).estado).toBe(estado);
    }

    const blocked = await createTrip({ driver: 'chofer_a', estado: 'en_camino' });
    const args = { p_viaje_id: blocked, p_razon: 'Intento no autorizado' };
    expect((await (await getTestClient('soporte_tepoztlan')).rpc('resolver_viaje_bloqueado', args)).error?.code).toBe('P0002');
    for (const key of ['pasajero_a', 'chofer_a', 'chofer_b', 'comercio_a'] as UserKey[]) {
      expect((await (await getTestClient(key)).rpc('resolver_viaje_bloqueado', args)).error?.code, key).toBe('42501');
    }
    expect((await getAnonTestClient().rpc('resolver_viaje_bloqueado', args)).error).not.toBeNull();
    expect((await support.rpc('resolver_viaje_bloqueado', { p_viaje_id: blocked, p_razon: '  ' })).error?.code).toBe('22023');
    const noRegion = await createTrip({ driver: 'chofer_a', estado: 'en_camino', regionId: null });
    expect((await support.rpc('resolver_viaje_bloqueado', { p_viaje_id: noRegion, p_razon: 'Sin región' })).error?.code).toBe('P0002');
    expect((await readTrip(blocked)).estado).toBe('en_camino');
    expect((await readTrip(noRegion)).estado).toBe('en_camino');
  });

  it('dos resoluciones simultáneas dejan un solo cambio y una sola auditoría', async () => {
    const tripId = await createTrip({ driver: 'chofer_a', estado: 'llegue' });
    const support = await getTestClient('soporte_jonacatepec');
    const results = await Promise.all([
      support.rpc('resolver_viaje_bloqueado', { p_viaje_id: tripId, p_razon: 'Concurrente' }),
      support.rpc('resolver_viaje_bloqueado', { p_viaje_id: tripId, p_razon: 'Concurrente' }),
    ]);
    expect(results.map(result => result.error)).toEqual([null, null]);
    expect((await readTrip(tripId)).estado).toBe('cancelado');
    expect(await auditRows('viaje_resuelto_bloqueado', 'viajes', tripId)).toHaveLength(1);
  });

  it('un cliente autenticado sigue sin poder actualizar ni borrar viajes directamente', async () => {
    const tripId = await createTrip({ driver: 'chofer_a', estado: 'en_camino' });
    for (const key of ['pasajero_a', 'chofer_a', 'soporte_jonacatepec'] as UserKey[]) {
      const client = await getTestClient(key);
      const update = await client.from('viajes').update({ estado: 'cancelado' }).eq('id', tripId).select('id');
      expect(Boolean(update.error) || update.data?.length === 0, key).toBe(true);
      const removed = await client.from('viajes').delete().eq('id', tripId).select('id');
      expect(Boolean(removed.error) || removed.data?.length === 0, key).toBe(true);
    }
    expect((await readTrip(tripId)).estado).toBe('en_camino');
  });
});

describe('F-03: transiciones y pago de viajes con actores no autorizados', () => {
  it('rechaza chofer sin turno, con turno finalizado, de otra región, ajeno y pasajero', async () => {
    const noTurn = await createTrip({ driver: 'chofer_a', estado: 'asignado' });
    const finalized = await createTrip({ driver: 'chofer_a', estado: 'asignado', turnId: await createTurn('chofer_a', 'finalizado') });
    const foreignRegion = await createTrip({
      driver: 'chofer_a', estado: 'asignado', turnId: await createTurn('chofer_a', 'finalizado'),
      regionId: (await profileOf('pasajero_b')).region_id,
    });
    const driver = await getTestClient('chofer_a');
    for (const tripId of [noTurn, finalized]) {
      expect((await driver.rpc('transicionar_estado_viaje', { p_viaje_id: tripId, p_nuevo_estado: 'en_camino' })).error?.code).toBe('42501');
    }
    expect((await driver.rpc('transicionar_estado_viaje', { p_viaje_id: foreignRegion, p_nuevo_estado: 'en_camino' })).error?.code).toBe('42501');
    expect((await (await getTestClient('chofer_b')).rpc('transicionar_estado_viaje', { p_viaje_id: noTurn, p_nuevo_estado: 'en_camino' })).error?.code).toBe('42501');
    expect((await (await getTestClient('pasajero_a')).rpc('transicionar_estado_viaje', { p_viaje_id: noTurn, p_nuevo_estado: 'en_camino' })).error?.code).toBe('42501');
    for (const tripId of [noTurn, finalized, foreignRegion]) {
      expect((await readTrip(tripId)).estado).toBe('asignado');
    }
  });

  it('cancelación del pasajero y avance del chofer simultáneos terminan cancelados sin reabrir ni duplicar', async () => {
    const turnId = await createTurn('chofer_a', 'activo');
    const tripId = await createTrip({ driver: 'chofer_a', estado: 'asignado', turnId });
    const driver = await getTestClient('chofer_a');
    const [cancel, advance] = await Promise.all([
      cancelAsPassenger(tripId),
      driver.rpc('transicionar_estado_viaje', { p_viaje_id: tripId, p_nuevo_estado: 'en_camino' }),
    ]);
    expect(cancel.data[0].exito).toBe(true);
    expect(advance.error === null || advance.error.code === '22023').toBe(true);
    expect((await readTrip(tripId)).estado).toBe('cancelado');
    const profile = await profileOf('pasajero_a');
    const count = await queryAsServiceRole('SELECT count(*)::int AS total FROM public.cancelaciones WHERE usuario_id = $1 AND id_servicio = $2', [profile.id, tripId]);
    expect(count.rows[0].total).toBe(1);
    const reopen = await driver.rpc('transicionar_estado_viaje', { p_viaje_id: tripId, p_nuevo_estado: 'en_camino' });
    expect(reopen.error?.code).toBe('22023');
  });

  it('confirmar pago exige viaje nuevo completado y participante; conserva el snapshot económico', async () => {
    const completed = await createTrip({ driver: 'chofer_a', estado: 'completado', version: 'pasajero_v1' });
    const before = await readTrip(completed);
    for (const key of ['pasajero_b', 'chofer_b', 'comercio_a'] as UserKey[]) {
      expect((await (await getTestClient(key)).rpc('confirmar_pago_viaje', { p_viaje_id: completed })).error?.code, key).toBe('42501');
    }
    expect((await getAnonTestClient().rpc('confirmar_pago_viaje', { p_viaje_id: completed })).error).not.toBeNull();
    expect((await readTrip(completed)).pago_confirmado_pasajero_en).toBeNull();

    const passenger = await getTestClient('pasajero_a');
    const first = await passenger.rpc('confirmar_pago_viaje', { p_viaje_id: completed });
    const second = await passenger.rpc('confirmar_pago_viaje', { p_viaje_id: completed });
    expect(first.error).toBeNull();
    expect(second.data.pago_confirmado_pasajero_en).toBe(first.data.pago_confirmado_pasajero_en);
    const driverPayment = await (await getTestClient('chofer_a')).rpc('confirmar_pago_viaje', { p_viaje_id: completed });
    expect(driverPayment.error).toBeNull();
    const after = await readTrip(completed);
    expect(after.pago_confirmado_chofer_en).not.toBeNull();
    expect([after.tarifa_total, after.tarifa_chofer, after.tarifa_plataforma, after.estado])
      .toEqual([before.tarifa_total, before.tarifa_chofer, before.tarifa_plataforma, 'completado']);

    const legacy = await createTrip({ driver: 'chofer_a', estado: 'completado', version: null });
    expect((await passenger.rpc('confirmar_pago_viaje', { p_viaje_id: legacy })).error?.code).toBe('22023');
    const active = await createTrip({ driver: 'chofer_a', estado: 'iniciado', version: 'pasajero_v1' });
    expect((await passenger.rpc('confirmar_pago_viaje', { p_viaje_id: active })).error?.code).toBe('22023');
    expect((await readTrip(legacy)).pago_confirmado_pasajero_en).toBeNull();
    expect((await readTrip(active)).pago_confirmado_pasajero_en).toBeNull();
  });

  it('solo el pasajero dueño del viaje puede consultar los datos mínimos del chofer asignado', async () => {
    const turnId = await createTurn('chofer_a', 'activo');
    const driverDetails = await driverOf('chofer_a');
    const tripId = await createTrip({
      driver: 'chofer_a',
      estado: 'asignado',
      turnId,
      vehicleId: driverDetails.vehiculo_id,
    });

    const passenger = await getTestClient('pasajero_a');
    const identity = await passenger.rpc('obtener_identidad_chofer_viaje', {
      p_viaje_id: tripId,
    });
    expect(identity.error).toBeNull();
    expect(identity.data).toHaveLength(1);
    expect(identity.data[0]).toMatchObject({
      nombre: expect.any(String),
      cantidad_calificaciones: expect.any(Number),
    });
    expect(Object.keys(identity.data[0]).sort()).toEqual([
      'calificacion_promedio',
      'cantidad_calificaciones',
      'color',
      'foto_perfil',
      'nombre',
      'numero_economico',
      'placa',
    ]);

    for (const key of ['pasajero_b', 'chofer_a', 'comercio_a'] as UserKey[]) {
      const denied = await (await getTestClient(key)).rpc('obtener_identidad_chofer_viaje', {
        p_viaje_id: tripId,
      });
      expect(denied.error?.code, key).toBe('42501');
      expect(denied.data).toBeNull();
    }
    const anonymous = await getAnonTestClient().rpc('obtener_identidad_chofer_viaje', {
      p_viaje_id: tripId,
    });
    expect(anonymous.error).not.toBeNull();
    expect(anonymous.data).toBeNull();
  });
});
