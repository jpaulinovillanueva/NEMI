import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { getAnonTestClient, getTestClient, TEST_USERS } from '../helpers/rls-auth';
import { closePool, queryAsServiceRole } from '../helpers/pg-direct';

type UserKey = keyof typeof TEST_USERS;

const tripIds: string[] = [];

async function profileOf(userKey: UserKey) {
  const result = await queryAsServiceRole('SELECT id, region_id FROM public.perfiles WHERE email = $1', [TEST_USERS[userKey].email]);
  return result.rows[0] as { id: string; region_id: string };
}

// El último registro de la serie lleva la pausa de 24 h cuando la serie llega a cinco o más.
async function seed(userKey: UserKey, daysAgo: number[]) {
  const profile = await profileOf(userKey);
  const ids: string[] = [];
  for (let index = 0; index < daysAgo.length; index += 1) {
    const numero = index + 1;
    const row = await queryAsServiceRole(
      `INSERT INTO public.cancelaciones (usuario_id, region_id, tipo_servicio, id_servicio, motivo, atribuible, revertida,
         numero_en_30d, nivel, pausa_desde, pausa_hasta, creado_en, actualizado_en)
       VALUES ($1, $2, 'viaje', $3, 'Fixture pausa', true, false, $4, $5,
         CASE WHEN $6 THEN now() END, CASE WHEN $6 THEN now() + interval '24 hours' END,
         now() - ($7 || ' days')::interval - ($8 || ' minutes')::interval, now())
       RETURNING id`,
      [profile.id, profile.region_id, randomUUID(), numero, numero <= 3 ? 'aviso' : numero === 4 ? 'advertencia' : 'pausa',
        numero >= 5 && index === daysAgo.length - 1, String(daysAgo[index]), String(daysAgo.length - index)],
    );
    ids.push(row.rows[0].id);
  }
  return ids;
}

async function revert(id: string, as: UserKey = 'soporte_jonacatepec', motivo = 'Revisión de caso') {
  return (await getTestClient(as)).rpc('revertir_cancelacion_atribuible', { p_cancelacion_id: id, p_motivo: motivo });
}

async function summaryOf(userKey: UserKey) {
  const result = await (await getTestClient(userKey)).rpc('obtener_resumen_cancelaciones', {});
  return result.data[0];
}

async function pauseRows(userKey: UserKey) {
  const profile = await profileOf(userKey);
  const result = await queryAsServiceRole(
    'SELECT id, pausa_hasta, numero_en_30d, nivel FROM public.cancelaciones WHERE usuario_id = $1 AND pausa_desde IS NOT NULL ORDER BY creado_en',
    [profile.id],
  );
  return result.rows as Array<{ id: string; pausa_hasta: Date; numero_en_30d: number; nivel: string }>;
}

async function auditCount(id: string) {
  const result = await queryAsServiceRole("SELECT count(*)::int AS total FROM public.auditoria WHERE accion = 'cancelacion_revertida' AND registro_id = $1", [id]);
  return result.rows[0].total as number;
}

async function newTrip() {
  const passenger = await queryAsServiceRole(
    'SELECT pas.id, p.region_id FROM public.pasajeros pas JOIN public.perfiles p ON p.id = pas.perfil_id WHERE p.email = $1',
    [TEST_USERS.pasajero_a.email],
  );
  const trip = await queryAsServiceRole(
    `INSERT INTO public.viajes (pasajero_id, chofer_id, region_id, origen_lat, origen_lng, origen_referencia,
       destino_lat, destino_lng, destino_referencia, distancia_km, tarifa_base, tarifa_por_km, tarifa_total,
       tarifa_chofer, tarifa_plataforma, estado)
     VALUES ($1, NULL, $2, 18.7881, -98.9032, 'Fixture pausa', 18.7891, -98.9042, 'Destino', 1, 15, 6, 21, 18, 3, 'asignado')
     RETURNING id`,
    [passenger.rows[0].id, passenger.rows[0].region_id],
  );
  tripIds.push(trip.rows[0].id);
  return trip.rows[0].id as string;
}

async function requestCancel() {
  const result = await (await getTestClient('pasajero_a')).rpc('cancel_service', {
    p_id_servicio: await newTrip(), p_tipo_servicio: 'viaje', p_motivo: 'Nueva solicitud', p_idempotency_key: randomUUID(),
  });
  return result.data[0];
}

async function requestTrip(reference: string, key: string, userKey: UserKey = 'pasajero_a') {
  const profile = await profileOf(userKey);
  const zones = await queryAsServiceRole(
    'SELECT id FROM public.zonas WHERE region_id = $1 AND activa = true AND operativa = true ORDER BY nombre LIMIT 2',
    [profile.region_id],
  );
  expect(zones.rows.length).toBeGreaterThanOrEqual(2);
  return (await getTestClient(userKey)).rpc('crear_solicitud_viaje', {
    p_region_id: profile.region_id,
    p_zona_origen_id: zones.rows[0].id,
    p_zona_destino_id: zones.rows[1].id,
    p_origen_lat: 18.7881,
    p_origen_lng: -98.9032,
    p_origen_referencia: reference,
    p_destino_lat: 18.7891,
    p_destino_lng: -98.9042,
    p_destino_referencia: 'Destino con pausa',
    p_distancia_estimada: 1,
    p_plazas_ocupadas: 1,
    p_bebes_sin_plaza: 0,
    p_idempotency_key: key,
  });
}

async function requestTripDuringPause(reference: string, key = `pause-trip-${randomUUID()}`) {
  return requestTrip(reference, key);
}

afterEach(async () => {
  for (const key of ['pasajero_a', 'pasajero_b'] as UserKey[]) {
    const profile = await profileOf(key);
    await queryAsServiceRole(
      'DELETE FROM public.solicitudes_viaje WHERE pasajero_id = (SELECT id FROM public.pasajeros WHERE perfil_id = $1)',
      [profile.id],
    );
    await queryAsServiceRole('DELETE FROM public.cancelaciones WHERE usuario_id = $1', [profile.id]);
  }
});

afterAll(async () => {
  await queryAsServiceRole('DELETE FROM public.viajes WHERE id = ANY($1::uuid[])', [tripIds]);
  await closePool();
});

describe('Recálculo de pausa al revertir una cancelación', () => {
  it('P01-P03/P13 cinco cancelaciones pausan; revertir la segunda baja a cuatro, levanta la pausa y conserva el histórico', async () => {
    const profile = await profileOf('pasajero_a');
    await queryAsServiceRole('DELETE FROM public.cancelaciones WHERE usuario_id = $1', [profile.id]);
    const ids = await seed('pasajero_a', [4, 3, 2, 1, 0]);
    expect(await summaryOf('pasajero_a')).toMatchObject({ contador_vigente: 5, pausa_activa: true });
    const [original] = (await pauseRows('pasajero_a'));

    const result = await revert(ids[1]);
    expect(result.error).toBeNull();
    expect(await summaryOf('pasajero_a')).toMatchObject({ contador_vigente: 4, nivel_vigente: 'advertencia', pausa_activa: false });

    const [after] = await pauseRows('pasajero_a');
    expect(after.numero_en_30d).toBe(5);
    expect(after.nivel).toBe('pausa');
    expect(new Date(after.pausa_hasta).getTime()).toBeLessThanOrEqual(Date.now());
    expect(new Date(after.pausa_hasta).getTime()).toBeLessThan(new Date(original.pausa_hasta).getTime());
    const audit = await queryAsServiceRole("SELECT detalles FROM public.auditoria WHERE accion = 'cancelacion_revertida' AND registro_id = $1", [ids[1]]);
    expect(audit.rows[0].detalles).toMatchObject({ contador_vigente: 4, pausa_levantada: true });
  });

  it('P04 revertir la quinta también recalcula y levanta la pausa', async () => {
    const ids = await seed('pasajero_a', [4, 3, 2, 1, 0]);
    expect((await revert(ids[4])).error).toBeNull();
    expect(await summaryOf('pasajero_a')).toMatchObject({ contador_vigente: 4, pausa_activa: false });
  });

  it('P05/P06 si quedan cinco o más la pausa permanece sin extenderse ni reiniciarse', async () => {
    const ids = await seed('pasajero_a', [5, 4, 3, 2, 1, 0]);
    const [original] = await pauseRows('pasajero_a');
    expect((await revert(ids[1])).error).toBeNull();
    expect(await summaryOf('pasajero_a')).toMatchObject({ contador_vigente: 5, pausa_activa: true });
    const [after] = await pauseRows('pasajero_a');
    expect(new Date(after.pausa_hasta).getTime()).toBe(new Date(original.pausa_hasta).getTime());
    const audit = await queryAsServiceRole("SELECT detalles FROM public.auditoria WHERE accion = 'cancelacion_revertida' AND registro_id = $1", [ids[1]]);
    expect(audit.rows[0].detalles).toMatchObject({ contador_vigente: 5, pausa_levantada: false });
  });

  it('P07 revertir una cancelación fuera de la ventana no altera el contador ni la pausa', async () => {
    const ids = await seed('pasajero_a', [40, 3, 2, 1, 0]);
    const profile = await profileOf('pasajero_a');
    await queryAsServiceRole(
      "UPDATE public.cancelaciones SET pausa_desde = now(), pausa_hasta = now() + interval '24 hours' WHERE id = $1", [ids[4]],
    );
    expect((await revert(ids[0])).error).toBeNull();
    const summary = await summaryOf('pasajero_a');
    expect(summary).toMatchObject({ contador_vigente: 4, pausa_activa: true });
    expect(profile.id).toBeTruthy();
  });

  it('P08/P09 la reversión repetida o simultánea es idempotente y deja una sola auditoría', async () => {
    const ids = await seed('pasajero_a', [4, 3, 2, 1, 0]);
    const results = await Promise.all([revert(ids[1]), revert(ids[1])]);
    expect(results.map(result => result.error)).toEqual([null, null]);
    expect((await revert(ids[1])).error).toBeNull();
    expect(await auditCount(ids[1])).toBe(1);
    expect(await summaryOf('pasajero_a')).toMatchObject({ contador_vigente: 4, pausa_activa: false });
  });

  it('P09 reversiones simultáneas de dos cancelaciones distintas dejan un contador consistente', async () => {
    const ids = await seed('pasajero_a', [5, 4, 3, 2, 1, 0]);
    const results = await Promise.all([revert(ids[0]), revert(ids[1])]);
    expect(results.map(result => result.error)).toEqual([null, null]);
    expect(await summaryOf('pasajero_a')).toMatchObject({ contador_vigente: 4, pausa_activa: false });
  });

  it('P10/P11 soporte de otra región, usuarios normales y anónimos son rechazados sin efectos', async () => {
    const ids = await seed('pasajero_a', [4, 3, 2, 1, 0]);
    expect((await revert(ids[1], 'soporte_tepoztlan')).error?.code).toBe('P0002');
    for (const key of ['pasajero_a', 'chofer_a', 'comercio_a'] as UserKey[]) {
      expect((await revert(ids[1], key)).error?.code, key).toBe('42501');
    }
    expect((await getAnonTestClient().rpc('revertir_cancelacion_atribuible', { p_cancelacion_id: ids[1], p_motivo: 'x' })).error).not.toBeNull();
    expect((await revert(ids[1], 'soporte_jonacatepec', '  ')).error?.code).toBe('22023');
    expect(await summaryOf('pasajero_a')).toMatchObject({ contador_vigente: 5, pausa_activa: true });
    expect(await auditCount(ids[1])).toBe(0);
  });

  it('P12 la pausa de otro usuario permanece intacta', async () => {
    const ids = await seed('pasajero_a', [4, 3, 2, 1, 0]);
    await seed('pasajero_b', [4, 3, 2, 1, 0]);
    expect((await revert(ids[1])).error).toBeNull();
    expect(await summaryOf('pasajero_b')).toMatchObject({ contador_vigente: 5, pausa_activa: true });
  });

  it('una cancelación no atribuible no puede revertirse', async () => {
    const [id] = await seed('pasajero_a', [1]);
    await queryAsServiceRole('UPDATE public.cancelaciones SET atribuible = false WHERE id = $1', [id]);
    expect((await revert(id)).error?.code).toBe('22023');
  });

  it('P14/P15 tras levantar la pausa el usuario solicita de nuevo; con pausa vigente sigue bloqueado', async () => {
    const ids = await seed('pasajero_a', [5, 4, 3, 2, 1, 0]);
    expect(await requestCancel()).toMatchObject({ exito: false, pausa_activa: true, mensaje: 'Cuenta en pausa temporal' });
    expect((await revert(ids[0])).error).toBeNull();
    expect((await revert(ids[1])).error).toBeNull();
    expect(await summaryOf('pasajero_a')).toMatchObject({ contador_vigente: 4, pausa_activa: false });
    expect(await requestCancel()).toMatchObject({ exito: true });
  });

  it('bloquea una nueva solicitud de viaje durante una pausa activa y permite las solicitudes tras levantarla', async () => {
    await seed('pasajero_a', [4, 3, 2, 1, 0]);
    const reference = `Origen pausa ${randomUUID()}`;
    const blocked = await requestTripDuringPause(reference);
    expect(blocked.error?.code).toBe('P0001');
    expect(blocked.error?.message).toMatch(/pausa|cancelaciones/i);

    const profile = await profileOf('pasajero_a');
    const row = await queryAsServiceRole(
      'SELECT count(*)::int AS total FROM public.solicitudes_viaje WHERE pasajero_id = (SELECT id FROM public.pasajeros WHERE perfil_id = $1) AND origen_referencia = $2',
      [profile.id, reference],
    );
    expect(row.rows[0].total).toBe(0);

    await queryAsServiceRole(
      'UPDATE public.cancelaciones SET pausa_hasta = now(), revertida = true, actualizado_en = now() WHERE usuario_id = $1',
      [profile.id],
    );
    const allowed = await requestTripDuringPause(reference);
    expect(allowed.error).toBeNull();
  });

  it('C09 permite reintentar durante pausa la misma clave con los mismos parámetros', async () => {
    const key = `idempotent-pause-${randomUUID()}`;
    const reference = `Origen idempotente ${randomUUID()}`;
    const created = await requestTrip(reference, key);
    expect(created.error).toBeNull();
    await seed('pasajero_a', [4, 3, 2, 1, 0]);

    const retried = await requestTrip(reference, key);
    expect(retried.error).toBeNull();
    expect(retried.data?.id).toBe(created.data?.id);
  });

  it('C10 rechaza reutilizar una clave con parámetros distintos', async () => {
    const key = `idempotency-conflict-${randomUUID()}`;
    const created = await requestTrip(`Origen original ${randomUUID()}`, key);
    expect(created.error).toBeNull();

    const conflicted = await requestTrip(`Origen distinto ${randomUUID()}`, key);
    expect(conflicted.error?.code).toBe('P0003');
  });

  it('C11 rechaza una clave perteneciente a otro usuario sin revelar su solicitud', async () => {
    const key = `cross-user-key-${randomUUID()}`;
    const tepoztlan = await profileOf('pasajero_b');
    const passenger = await queryAsServiceRole(
      'SELECT id FROM public.pasajeros WHERE perfil_id = $1',
      [tepoztlan.id],
    );
    const zones = await queryAsServiceRole(
      'SELECT id FROM public.zonas WHERE region_id = $1 AND activa AND es_sintetica ORDER BY nombre',
      [tepoztlan.region_id],
    );
    expect(zones.rows.length).toBeGreaterThanOrEqual(2);
    const owned = await queryAsServiceRole(
      `INSERT INTO public.solicitudes_viaje (
         pasajero_id, origen_lat, origen_lng, origen_referencia, destino_lat, destino_lng,
         destino_referencia, distancia_estimada, tarifa_estimada, estado, region_id,
         zona_origen_id, zona_destino_id, plazas_ocupadas, bebes_sin_plaza, idempotency_key
       ) VALUES ($1, 18.977, -99.097, 'Fixture C11 Tepoztlán origen',
         18.978, -99.098, 'Fixture C11 Tepoztlán destino', 1, NULL, 'pendiente',
         $2, $3, $4, 1, 0, $5)
       RETURNING id`,
      [passenger.rows[0].id, tepoztlan.region_id, zones.rows[0].id, zones.rows[1].id, key],
    );
    const ownedId = owned.rows[0].id as string;

    const foreign = await requestTrip(`Origen pasajero A ${randomUUID()}`, key, 'pasajero_a');
    expect(foreign.error?.code).toBe('P0003');
    expect(foreign.error?.message).toContain('IDEMPOTENCY_KEY_CONFLICT');
    expect(foreign.error?.message).not.toContain(ownedId);
  });

  it('C12 identifica inequívocamente una pausa activa con el contrato de dominio', async () => {
    await seed('pasajero_a', [4, 3, 2, 1, 0]);
    const blocked = await requestTrip(`Origen contrato ${randomUUID()}`, `domain-pause-${randomUUID()}`);
    expect(blocked.error?.code).toBe('P0001');
    expect(blocked.error?.message).toContain('PAUSA_CANCELACIONES_ACTIVA');
  });

  it('C08 permite una sola solicitud cuando dos reintentos simultáneos usan la misma clave', async () => {
    const key = `concurrent-request-${randomUUID()}`;
    const reference = `Origen concurrente ${randomUUID()}`;
    const results = await Promise.all([
      requestTrip(reference, key),
      requestTrip(reference, key),
    ]);
    expect(results.map(result => result.error)).toEqual([null, null]);
    expect(results[0].data?.id).toBe(results[1].data?.id);
    const profile = await profileOf('pasajero_a');
    const rows = await queryAsServiceRole(
      'SELECT count(*)::int AS total FROM public.solicitudes_viaje WHERE pasajero_id = (SELECT id FROM public.pasajeros WHERE perfil_id = $1) AND idempotency_key = $2',
      [profile.id, key],
    );
    expect(rows.rows[0].total).toBe(1);
  });

  it('C07-A/B/C verifica el orden real de la quinta cancelación y la solicitud', async () => {
    // C07-A: la quinta cancelación confirma antes que la solicitud.
    await seed('pasajero_a', [4, 3, 2, 1]);
    const tripA = await newTrip();
    const passenger = await getTestClient('pasajero_a');
    const cancellationA = await passenger.rpc('cancel_service', {
      p_id_servicio: tripA,
      p_tipo_servicio: 'viaje',
      p_motivo: 'Quinta cancelación primero',
      p_idempotency_key: `cancel-first-a-${randomUUID()}`,
    });
    expect(cancellationA.error).toBeNull();
    expect(cancellationA.data[0]).toMatchObject({ exito: true, numero_cancelacion: 5, pausa_activa: true });
    const referenceA = `Origen cancelación primero ${randomUUID()}`;
    const requestA = await requestTrip(referenceA, `cancel-first-request-${randomUUID()}`);
    expect(requestA.error?.code).toBe('P0001');
    expect(requestA.error?.message).toContain('PAUSA_CANCELACIONES_ACTIVA');
    const profile = await profileOf('pasajero_a');
    const rowsA = await queryAsServiceRole(
      'SELECT count(*)::int AS total FROM public.solicitudes_viaje WHERE pasajero_id = (SELECT id FROM public.pasajeros WHERE perfil_id = $1) AND origen_referencia = $2',
      [profile.id, referenceA],
    );
    expect(rowsA.rows[0].total).toBe(0);

    // C07-B: la solicitud confirma antes de activar la quinta cancelación.
    await queryAsServiceRole('DELETE FROM public.cancelaciones WHERE usuario_id = $1', [profile.id]);
    await seed('pasajero_a', [4, 3, 2, 1]);
    const referenceB = `Origen solicitud primero ${randomUUID()}`;
    const keyB = `request-first-b-${randomUUID()}`;
    const requestB = await requestTrip(referenceB, keyB);
    expect(requestB.error).toBeNull();
    expect(requestB.data?.id).toBeTruthy();
    const tripB = await newTrip();
    const cancellationB = await passenger.rpc('cancel_service', {
      p_id_servicio: tripB,
      p_tipo_servicio: 'viaje',
      p_motivo: 'Quinta cancelación después',
      p_idempotency_key: `cancel-after-b-${randomUUID()}`,
    });
    expect(cancellationB.error).toBeNull();
    expect(cancellationB.data[0]).toMatchObject({ exito: true, numero_cancelacion: 5, pausa_activa: true });
    const rowsB = await queryAsServiceRole(
      'SELECT count(*)::int AS total FROM public.solicitudes_viaje WHERE pasajero_id = (SELECT id FROM public.pasajeros WHERE perfil_id = $1) AND idempotency_key = $2',
      [profile.id, keyB],
    );
    expect(rowsB.rows[0].total).toBe(1);

    // C07-C: ambas comienzan simultáneamente; el lock determina el único orden válido.
    await queryAsServiceRole('DELETE FROM public.cancelaciones WHERE usuario_id = $1', [profile.id]);
    await seed('pasajero_a', [4, 3, 2, 1]);
    const tripC = await newTrip();
    const referenceC = `Origen carrera simultánea ${randomUUID()}`;
    const keyC = `concurrent-c-request-${randomUUID()}`;
    const [cancellationC, requestC] = await Promise.all([
      passenger.rpc('cancel_service', {
        p_id_servicio: tripC,
        p_tipo_servicio: 'viaje',
        p_motivo: 'Quinta cancelación simultánea',
        p_idempotency_key: `cancel-concurrent-c-${randomUUID()}`,
      }),
      requestTrip(referenceC, keyC),
    ]);
    expect(cancellationC.error).toBeNull();
    expect(cancellationC.data[0].exito).toBe(true);
    if (requestC.error) {
      expect(requestC.error.code).toBe('P0001');
      expect(requestC.error.message).toContain('PAUSA_CANCELACIONES_ACTIVA');
    } else {
      expect(requestC.data?.id).toBeTruthy();
    }
    const summaryC = await summaryOf('pasajero_a');
    expect(summaryC.pausa_activa).toBe(true);
    const duplicateRowsC = await queryAsServiceRole(
      'SELECT count(*)::int AS total FROM public.solicitudes_viaje WHERE pasajero_id = (SELECT id FROM public.pasajeros WHERE perfil_id = $1) AND idempotency_key = $2',
      [profile.id, keyC],
    );
    expect(duplicateRowsC.rows[0].total).toBe(requestC.error ? 0 : 1);
  });
});

describe('RPC de soporte regional', () => {
  async function blockedTrip() {
    const tripId = await newTrip();
    return tripId;
  }

  it('listar_viajes_bloqueados muestra solo viajes de la región con su motivo y rechaza otros actores', async () => {
    const tripId = await blockedTrip();
    const list = await (await getTestClient('soporte_jonacatepec')).rpc('listar_viajes_bloqueados', {});
    expect(list.error).toBeNull();
    expect(list.data.find((row: { viaje_id: string }) => row.viaje_id === tripId)).toMatchObject({ motivo_bloqueo: 'sin_chofer', estado: 'asignado' });
    const other = await (await getTestClient('soporte_tepoztlan')).rpc('listar_viajes_bloqueados', {});
    expect(other.data.some((row: { viaje_id: string }) => row.viaje_id === tripId)).toBe(false);
    for (const key of ['pasajero_a', 'chofer_a'] as UserKey[]) {
      expect((await (await getTestClient(key)).rpc('listar_viajes_bloqueados', {})).error?.code, key).toBe('42501');
    }
    expect((await getAnonTestClient().rpc('listar_viajes_bloqueados', {})).error).not.toBeNull();
  });

  it('un viaje resuelto sale de la lista y la auditoría es visible para soporte de la región', async () => {
    const tripId = await blockedTrip();
    const support = await getTestClient('soporte_jonacatepec');
    expect((await support.rpc('resolver_viaje_bloqueado', { p_viaje_id: tripId, p_razon: 'Sin chofer verificado' })).error).toBeNull();
    const list = await support.rpc('listar_viajes_bloqueados', {});
    expect(list.data.some((row: { viaje_id: string }) => row.viaje_id === tripId)).toBe(false);
    const audit = await support.from('auditoria').select('accion, detalles').eq('registro_id', tripId);
    expect(audit.data).toHaveLength(1);
    expect(audit.data?.[0].accion).toBe('viaje_resuelto_bloqueado');
    const foreign = await (await getTestClient('soporte_tepoztlan')).from('auditoria').select('id').eq('registro_id', tripId);
    expect(foreign.data ?? []).toEqual([]);
  });
});
