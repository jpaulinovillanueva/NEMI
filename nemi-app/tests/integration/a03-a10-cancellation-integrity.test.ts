import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { getAnonTestClient, getTestClient, TEST_USERS } from '../helpers/rls-auth';
import { closePool, queryAsServiceRole } from '../helpers/pg-direct';

type UserKey = keyof typeof TEST_USERS;

const tripIds: string[] = [];
const orderIds: string[] = [];
const CONFLICT = 'Clave de idempotencia en conflicto';
const INVALID = 'Clave de idempotencia inválida';

async function profileOf(userKey: UserKey) {
  const result = await queryAsServiceRole('SELECT id, region_id FROM public.perfiles WHERE email = $1', [TEST_USERS[userKey].email]);
  return result.rows[0] as { id: string; region_id: string };
}

async function createTrip(options: { driver?: boolean; estado?: string } = {}) {
  const passenger = await queryAsServiceRole(
    `SELECT pas.id, p.region_id FROM public.pasajeros pas JOIN public.perfiles p ON p.id = pas.perfil_id WHERE p.email = $1`,
    [TEST_USERS.pasajero_a.email],
  );
  const driver = options.driver
    ? (await queryAsServiceRole(
      `SELECT c.id FROM public.choferes c JOIN public.perfiles p ON p.id = c.perfil_id WHERE p.email = $1`,
      [TEST_USERS.chofer_a.email],
    )).rows[0].id
    : null;
  const trip = await queryAsServiceRole(
    `INSERT INTO public.viajes (pasajero_id, chofer_id, region_id, origen_lat, origen_lng, origen_referencia,
       destino_lat, destino_lng, destino_referencia, distancia_km, tarifa_base, tarifa_por_km, tarifa_total,
       tarifa_chofer, tarifa_plataforma, estado)
     VALUES ($1, $2, $3, 18.7881, -98.9032, 'Fixture A03-A10', 18.7891, -98.9042, 'Destino', 1, 15, 6, 21, 18, 3, $4)
     RETURNING id`,
    [passenger.rows[0].id, driver, passenger.rows[0].region_id, options.estado ?? 'asignado'],
  );
  tripIds.push(trip.rows[0].id);
  return trip.rows[0].id as string;
}

async function createOrder() {
  const commerce = await queryAsServiceRole(
    `SELECT c.id FROM public.comercios c JOIN public.perfiles p ON p.id = c.perfil_id WHERE p.email = $1`,
    [TEST_USERS.comercio_a.email],
  );
  const id = randomUUID();
  await queryAsServiceRole(
    `INSERT INTO public.pedidos (id, comercio_id, cliente_nombre, cliente_telefono, cliente_lat, cliente_lng,
       cliente_referencia, articulos, total_pedido, estado)
     VALUES ($1, $2, 'Fixture A05', '+525550000004', 18.7881, -98.9032, 'Destino A05',
       '[{"nombre":"Fixture","cantidad":1}]'::jsonb, 25, 'pendiente')`,
    [id, commerce.rows[0].id],
  );
  orderIds.push(id);
  return id;
}

// Cinco cancelaciones atribuibles previas: la quinta activa la pausa. daysAgo[i] fija la antigüedad.
async function seedFive(daysAgo: number[] = [4, 3, 2, 1, 0]) {
  const profile = await profileOf('pasajero_a');
  const ids: string[] = [];
  for (let index = 0; index < daysAgo.length; index += 1) {
    const level = index + 1;
    const row = await queryAsServiceRole(
      `INSERT INTO public.cancelaciones (usuario_id, region_id, tipo_servicio, id_servicio, motivo, atribuible, revertida,
         numero_en_30d, nivel, pausa_desde, pausa_hasta, creado_en, actualizado_en)
       VALUES ($1, $2, 'viaje', $3, 'Fixture A-03', true, false, $4, $5,
         CASE WHEN $4 >= 5 THEN now() END, CASE WHEN $4 >= 5 THEN now() + interval '24 hours' END,
         now() - ($6 || ' days')::interval - ($7 || ' minutes')::interval, now())
       RETURNING id`,
      [profile.id, profile.region_id, randomUUID(), level, level <= 3 ? 'aviso' : level === 4 ? 'advertencia' : 'pausa',
        String(daysAgo[index]), String(daysAgo.length - index)],
    );
    ids.push(row.rows[0].id);
  }
  return ids;
}

async function summary(userKey: UserKey, targetUserId?: string) {
  const client = await getTestClient(userKey);
  return client.rpc('obtener_resumen_cancelaciones', targetUserId ? { p_usuario_id: targetUserId } : {});
}

async function revert(cancellationId: string, userKey: UserKey = 'soporte_jonacatepec') {
  const client = await getTestClient(userKey);
  return client.rpc('revertir_cancelacion_atribuible', { p_cancelacion_id: cancellationId, p_motivo: 'Corrección A-03' });
}

async function historic(ids: string[]) {
  const result = await queryAsServiceRole(
    'SELECT id, numero_en_30d, nivel, revertida FROM public.cancelaciones WHERE id = ANY($1::uuid[]) ORDER BY numero_en_30d',
    [ids],
  );
  return result.rows as Array<{ id: string; numero_en_30d: number; nivel: string; revertida: boolean }>;
}

async function cancelTrip(tripId: string, key: string | null, userKey: UserKey = 'pasajero_a') {
  const client = await getTestClient(userKey);
  return client.rpc('cancel_service', { p_id_servicio: tripId, p_tipo_servicio: 'viaje', p_motivo: 'Prueba A-05', p_idempotency_key: key });
}

async function cancelOrder(orderId: string, key: string | null) {
  const client = await getTestClient('comercio_a');
  return client.rpc('cancel_service', { p_id_servicio: orderId, p_tipo_servicio: 'pedido', p_motivo: 'Prueba A-05', p_idempotency_key: key });
}

async function rowsByKey(key: string) {
  const result = await queryAsServiceRole('SELECT usuario_id, id_servicio FROM public.cancelaciones WHERE idempotency_key = $1', [key]);
  return result.rows as Array<{ usuario_id: string; id_servicio: string }>;
}

async function tripState(id: string) {
  const result = await queryAsServiceRole('SELECT estado, quien_cancelo, razon_cancelacion, chofer_id, tarifa_total FROM public.viajes WHERE id = $1', [id]);
  return result.rows[0];
}

afterEach(async () => {
  for (const key of ['pasajero_a', 'comercio_a'] as UserKey[]) {
    await queryAsServiceRole('DELETE FROM public.cancelaciones WHERE usuario_id = $1', [(await profileOf(key)).id]);
  }
});

afterAll(async () => {
  await queryAsServiceRole('DELETE FROM public.pedidos WHERE id = ANY($1::uuid[])', [orderIds]);
  await queryAsServiceRole('DELETE FROM public.viajes WHERE id = ANY($1::uuid[])', [tripIds]);
  await closePool();
});

describe('A-03: contador vigente frente a datos históricos tras reversiones', () => {
  it('A03-01..05/11 revertir la segunda baja el contador vigente y conserva el histórico', async () => {
    const ids = await seedFive();
    const initial = await summary('pasajero_a');
    expect(initial.data[0]).toMatchObject({ contador_vigente: 5, nivel_vigente: 'pausa', pausa_activa: true, ventana_dias: 30 });

    const reverted = await revert(ids[1]);
    expect(reverted.error).toBeNull();
    const current = await summary('pasajero_a');
    expect(current.data[0]).toMatchObject({ contador_vigente: 4, nivel_vigente: 'advertencia', pausa_activa: false, pausa_hasta: null });

    const stored = await historic(ids);
    expect(stored.map(row => [row.numero_en_30d, row.nivel, row.revertida])).toEqual([
      [1, 'aviso', false], [2, 'aviso', true], [3, 'aviso', false], [4, 'advertencia', false], [5, 'pausa', false],
    ]);

    expect((await revert(ids[4])).error).toBeNull();
    const lifted = await summary('pasajero_a');
    expect(lifted.data[0]).toMatchObject({ contador_vigente: 3, nivel_vigente: 'aviso', pausa_activa: false, pausa_hasta: null });
  });

  it('A03-06/12 una cancelación fuera de la ventana no cuenta y revertirla no cambia el contador vigente', async () => {
    const ids = await seedFive([40, 3, 2, 1, 0]);
    expect((await summary('pasajero_a')).data[0]).toMatchObject({ contador_vigente: 4, nivel_vigente: 'advertencia' });
    expect((await revert(ids[0])).error).toBeNull();
    expect((await summary('pasajero_a')).data[0].contador_vigente).toBe(4);
  });

  it('A03-07/08 dos reversiones simultáneas y la repetición dejan una reversión y una auditoría', async () => {
    const ids = await seedFive();
    const results = await Promise.all([revert(ids[1]), revert(ids[1])]);
    expect(results.map(result => result.error)).toEqual([null, null]);
    expect((await revert(ids[1])).error).toBeNull();
    const audit = await queryAsServiceRole(
      "SELECT count(*)::int AS total FROM public.auditoria WHERE accion = 'cancelacion_revertida' AND registro_id = $1",
      [ids[1]],
    );
    expect(audit.rows[0].total).toBe(1);
    expect((await summary('pasajero_a')).data[0].contador_vigente).toBe(4);
  });

  it('A03-09 soporte de otra región no revierte ni consulta el resumen ajeno', async () => {
    const ids = await seedFive();
    const profile = await profileOf('pasajero_a');
    expect((await revert(ids[1], 'soporte_tepoztlan')).error?.code).toBe('P0002');
    expect((await summary('soporte_tepoztlan', profile.id)).error?.code).toBe('42501');
    expect((await historic([ids[1]]))[0].revertida).toBe(false);
    expect((await summary('soporte_jonacatepec', profile.id)).data[0].contador_vigente).toBe(5);
  });

  it('A03-10 un usuario no consulta cancelaciones ajenas ni por RPC ni por RLS', async () => {
    await seedFive();
    const profile = await profileOf('pasajero_a');
    for (const key of ['pasajero_b', 'chofer_a', 'comercio_a'] as UserKey[]) {
      expect((await summary(key, profile.id)).error?.code, key).toBe('42501');
    }
    expect((await summary('pasajero_a', randomUUID())).error?.code).toBe('42501');
    expect((await getAnonTestClient().rpc('obtener_resumen_cancelaciones', {})).error).not.toBeNull();
    const direct = await (await getTestClient('pasajero_b')).from('cancelaciones').select('id').eq('usuario_id', profile.id);
    expect(direct.data ?? []).toEqual([]);
  });

  it('el resumen propio sin cancelaciones es cero y sin pausa', async () => {
    const result = await summary('pasajero_a');
    expect(result.data[0]).toMatchObject({ contador_vigente: 0, nivel_vigente: 'ninguno', pausa_activa: false });
  });
});

describe('A-04: resolver_viaje_bloqueado con viaje sin chofer', () => {
  it('A04-01/02/08/09/10 soporte regional cancela un viaje activo sin chofer conservando precio y participantes', async () => {
    const tripId = await createTrip({ driver: false, estado: 'asignado' });
    const before = await tripState(tripId);
    expect(before.chofer_id).toBeNull();
    const support = await getTestClient('soporte_jonacatepec');
    const result = await support.rpc('resolver_viaje_bloqueado', { p_viaje_id: tripId, p_razon: 'Viaje sin chofer verificado' });
    expect(result.error).toBeNull();
    const after = await tripState(tripId);
    expect(after).toMatchObject({ estado: 'cancelado', chofer_id: null });
    expect(after.tarifa_total).toBe(before.tarifa_total);
    const audit = await queryAsServiceRole(
      "SELECT perfil_id, detalles FROM public.auditoria WHERE accion = 'viaje_resuelto_bloqueado' AND registro_id = $1", [tripId],
    );
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0].perfil_id).toBe((await profileOf('soporte_jonacatepec')).id);
    expect(audit.rows[0].detalles).toMatchObject({ motivo_bloqueo: 'sin_chofer', estado_anterior: 'asignado', estado_nuevo: 'cancelado', razon: 'Viaje sin chofer verificado' });
  });

  it('A04-03/04/05 soporte de otra región, pasajero y chofer no pueden resolver un viaje sin chofer', async () => {
    const tripId = await createTrip({ driver: false, estado: 'en_camino' });
    const args = { p_viaje_id: tripId, p_razon: 'Intento no autorizado' };
    expect((await (await getTestClient('soporte_tepoztlan')).rpc('resolver_viaje_bloqueado', args)).error?.code).toBe('P0002');
    for (const key of ['pasajero_a', 'chofer_a'] as UserKey[]) {
      expect((await (await getTestClient(key)).rpc('resolver_viaje_bloqueado', args)).error?.code, key).toBe('42501');
    }
    expect((await tripState(tripId)).estado).toBe('en_camino');
  });
  // A04-06 y A04-07 (viaje sano / terminal) ya están cubiertas en f01-f03-viajes-hardening.test.ts.
});

describe('A-05: idempotency_key y conflictos controlados', () => {
  it('A05-01 mismo usuario, misma clave y misma operación es idempotente', async () => {
    const key = randomUUID();
    const tripId = await createTrip();
    const first = await cancelTrip(tripId, key);
    const retry = await cancelTrip(tripId, key);
    expect(first.data[0]).toMatchObject({ exito: true });
    expect(retry.data[0]).toMatchObject({ exito: true, mensaje: 'Cancelación registrada (idempotente)' });
    expect(await rowsByKey(key)).toHaveLength(1);
  });

  it('A05-02 misma clave con otra operación del mismo usuario es un conflicto controlado', async () => {
    const key = randomUUID();
    const first = await createTrip();
    const second = await createTrip();
    await cancelTrip(first, key);
    const result = await cancelTrip(second, key);
    expect(result.error).toBeNull();
    expect(result.data[0]).toMatchObject({ exito: false, nivel: 'error', mensaje: CONFLICT });
    expect((await tripState(second)).estado).toBe('asignado');
    expect(await rowsByKey(key)).toHaveLength(1);
  });

  it('A05-03/04/08 otro usuario con una clave ajena recibe un conflicto genérico sin datos ni detalle técnico', async () => {
    const key = randomUUID();
    const tripId = await createTrip();
    await cancelTrip(tripId, key);
    const orderId = await createOrder();
    const result = await cancelOrder(orderId, key);
    expect(result.error).toBeNull();
    expect(result.data[0]).toMatchObject({ exito: false, nivel: 'error', mensaje: CONFLICT, numero_cancelacion: 0 });
    const message = String(result.data[0].mensaje);
    expect(message).not.toMatch(/duplicate|unique|violates|index|cancelaciones|key value|[0-9a-f]{8}-[0-9a-f]{4}/i);
    const rows = await rowsByKey(key);
    expect(rows).toEqual([{ usuario_id: (await profileOf('pasajero_a')).id, id_servicio: tripId }]);
    const order = await queryAsServiceRole('SELECT estado FROM public.pedidos WHERE id = $1', [orderId]);
    expect(order.rows[0].estado).toBe('pendiente');
  });

  it('A05-05 dos solicitudes simultáneas con la misma clave crean una sola cancelación efectiva', async () => {
    const key = randomUUID();
    const tripId = await createTrip();
    const results = await Promise.all([cancelTrip(tripId, key), cancelTrip(tripId, key)]);
    expect(results.every(result => result.error === null && result.data[0].exito === true)).toBe(true);
    expect(results.filter(result => String(result.data[0].mensaje).includes('idempotente'))).toHaveLength(1);
    expect(await rowsByKey(key)).toHaveLength(1);
  });

  it('A05-05/08 dos usuarios compitiendo por la misma clave: uno gana y el otro recibe el conflicto de dominio', async () => {
    const key = randomUUID();
    const tripId = await createTrip();
    const orderId = await createOrder();
    const results = await Promise.all([cancelTrip(tripId, key), cancelOrder(orderId, key)]);
    expect(results.every(result => result.error === null)).toBe(true);
    const outcomes = results.map(result => result.data[0]);
    expect(outcomes.filter(row => row.exito)).toHaveLength(1);
    expect(outcomes.filter(row => !row.exito).map(row => row.mensaje)).toEqual([CONFLICT]);
    expect(await rowsByKey(key)).toHaveLength(1);
  });

  it('A05-06/07 una clave vacía, en blanco o demasiado larga se rechaza con un mensaje claro y sin efectos', async () => {
    const tripId = await createTrip();
    for (const key of ['', '   ', 'k'.repeat(256)]) {
      const result = await cancelTrip(tripId, key);
      expect(result.error, JSON.stringify(key.length)).toBeNull();
      expect(result.data[0]).toMatchObject({ exito: false, mensaje: INVALID });
    }
    expect((await tripState(tripId)).estado).toBe('asignado');
    const edge = await cancelTrip(tripId, 'k'.repeat(255));
    expect(edge.data[0].exito).toBe(true);
  });

  it('no cambia el índice único global de idempotency_key ni la clave nula', async () => {
    const indexes = await queryAsServiceRole("SELECT indexdef FROM pg_indexes WHERE tablename = 'cancelaciones' AND indexdef ILIKE '%idempotency_key%'");
    expect(indexes.rows.some(row => /UNIQUE INDEX idx_cancelaciones_idempotency .*WHERE \(idempotency_key IS NOT NULL\)/.test(row.indexdef))).toBe(true);
    const result = await cancelTrip(await createTrip(), null);
    expect(result.data[0].exito).toBe(true);
  });
});

describe('A-08: actor administrativo identificable en viajes resueltos por soporte', () => {
  it('A08-01..05/08/09/10 la auditoría identifica al soporte y quien_cancelo no se falsifica', async () => {
    const tripId = await createTrip({ driver: true, estado: 'en_camino' });
    const support = await getTestClient('soporte_jonacatepec');
    const supportProfile = await profileOf('soporte_jonacatepec');
    expect((await support.rpc('resolver_viaje_bloqueado', { p_viaje_id: tripId, p_razon: 'Turno nulo verificado' })).error).toBeNull();
    expect((await support.rpc('resolver_viaje_bloqueado', { p_viaje_id: tripId, p_razon: 'Turno nulo verificado' })).error).toBeNull();

    const history = await queryAsServiceRole(
      `SELECT v.quien_cancelo, v.razon_cancelacion, a.perfil_id, a.detalles,
              (SELECT p.tipo_usuario FROM public.perfiles p WHERE p.id = a.perfil_id) AS actor_rol
       FROM public.viajes v
       JOIN public.auditoria a ON a.tabla = 'viajes' AND a.registro_id = v.id AND a.accion = 'viaje_resuelto_bloqueado'
       WHERE v.id = $1`,
      [tripId],
    );
    expect(history.rows).toHaveLength(1);
    const row = history.rows[0];
    expect(row.quien_cancelo).toBeNull();
    expect(row.razon_cancelacion).toContain('Resolución administrativa de soporte');
    expect(row.perfil_id).toBe(supportProfile.id);
    expect(row.actor_rol).toBe('soporte');
    expect(row.detalles).toMatchObject({
      region_id: supportProfile.region_id, estado_anterior: 'en_camino', estado_nuevo: 'cancelado', razon: 'Turno nulo verificado',
    });
  });

  it('A08-06/07 soporte de otra región y usuarios normales no pueden resolver ni dejan auditoría', async () => {
    const tripId = await createTrip({ driver: true, estado: 'asignado' });
    const args = { p_viaje_id: tripId, p_razon: 'Intento no autorizado' };
    expect((await (await getTestClient('soporte_tepoztlan')).rpc('resolver_viaje_bloqueado', args)).error?.code).toBe('P0002');
    for (const key of ['pasajero_a', 'chofer_a', 'comercio_a'] as UserKey[]) {
      expect((await (await getTestClient(key)).rpc('resolver_viaje_bloqueado', args)).error?.code, key).toBe('42501');
    }
    const audit = await queryAsServiceRole("SELECT count(*)::int AS total FROM public.auditoria WHERE registro_id = $1", [tripId]);
    expect(audit.rows[0].total).toBe(0);
    expect((await tripState(tripId)).estado).toBe('asignado');
  });

  it('documenta el significado de quien_cancelo NULL y de los campos históricos en el esquema', async () => {
    const comments = await queryAsServiceRole(
      `SELECT a.attname, col_description(a.attrelid, a.attnum) AS comment
       FROM pg_attribute a
       WHERE (a.attrelid = 'public.viajes'::regclass AND a.attname = 'quien_cancelo')
          OR (a.attrelid = 'public.cancelaciones'::regclass AND a.attname IN ('numero_en_30d', 'nivel'))`,
    );
    const byName = Object.fromEntries(comments.rows.map(row => [row.attname, row.comment as string]));
    expect(byName.quien_cancelo).toContain('viaje_resuelto_bloqueado');
    expect(byName.numero_en_30d).toContain('obtener_resumen_cancelaciones');
    expect(byName.nivel).toContain('obtener_resumen_cancelaciones');
  });
});

describe('A-10: EXECUTE de cancel_service', () => {
  it('A10-01/04/05 anon y PUBLIC no ejecutan cancel_service y no hay sobrecargas', async () => {
    const privileges = await queryAsServiceRole(
      `SELECT count(*)::int AS overloads,
              bool_or(has_function_privilege('anon', p.oid, 'EXECUTE')) AS anon_exec,
              bool_or(has_function_privilege('public', p.oid, 'EXECUTE')) AS public_exec,
              bool_and(has_function_privilege('authenticated', p.oid, 'EXECUTE')) AS auth_exec,
              bool_and(has_function_privilege('service_role', p.oid, 'EXECUTE')) AS service_exec
       FROM pg_proc p WHERE p.proname = 'cancel_service'`,
    );
    expect(privileges.rows[0]).toEqual({ overloads: 1, anon_exec: false, public_exec: false, auth_exec: true, service_exec: true });
    const anon = await getAnonTestClient().rpc('cancel_service', {
      p_id_servicio: randomUUID(), p_tipo_servicio: 'viaje', p_motivo: 'Prueba A-10', p_idempotency_key: randomUUID(),
    });
    expect(anon.error?.code).toBe('42501');
  });

  it('A10-02/03/08 un autenticado autorizado cancela y uno ajeno es rechazado sin efectos', async () => {
    const tripId = await createTrip();
    const foreign = await cancelTrip(tripId, randomUUID(), 'pasajero_b');
    expect(foreign.data[0]).toMatchObject({ exito: false, mensaje: 'Servicio no encontrado o sin permisos' });
    expect((await tripState(tripId)).estado).toBe('asignado');
    const own = await cancelTrip(tripId, randomUUID());
    expect(own.data[0]).toMatchObject({ exito: true });
    expect((await tripState(tripId)).estado).toBe('cancelado');
  });

  it('A10-06 las RPC internas de soporte siguen funcionando para authenticated y siguen cerradas para anon', async () => {
    const privileges = await queryAsServiceRole(
      `SELECT p.proname,
              has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
              has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec
       FROM pg_proc p
       WHERE p.proname IN ('revertir_cancelacion_atribuible', 'resolver_viaje_bloqueado', 'obtener_resumen_cancelaciones')
       ORDER BY p.proname`,
    );
    expect(privileges.rows).toEqual([
      { proname: 'obtener_resumen_cancelaciones', anon_exec: false, auth_exec: true },
      { proname: 'resolver_viaje_bloqueado', anon_exec: false, auth_exec: true },
      { proname: 'revertir_cancelacion_atribuible', anon_exec: false, auth_exec: true },
    ]);
  });
});
