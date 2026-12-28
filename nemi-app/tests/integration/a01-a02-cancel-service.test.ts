import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { getAnonTestClient, getTestClient } from '../helpers/rls-auth';
import { closePool, getTestProfile, queryAsServiceRole } from '../helpers/pg-direct';

const orderIds: string[] = [];
const tripIds: string[] = [];
const SIGNATURE = 'cancel_service(uuid,character varying,character varying,boolean,character varying)';

async function commerceProfile(userKey: 'comercio_a' | 'comercio_b' = 'comercio_a') {
  const profile = await getTestProfile(userKey);
  const commerce = await queryAsServiceRole('SELECT id FROM public.comercios WHERE perfil_id = $1', [profile.id]);
  return { profileId: profile.id as string, regionId: profile.region_id as string, commerceId: commerce.rows[0].id as string };
}

async function createOrder(estado = 'pendiente') {
  const { commerceId } = await commerceProfile();
  const id = randomUUID();
  await queryAsServiceRole(
    `INSERT INTO public.pedidos (id, comercio_id, cliente_nombre, cliente_telefono, cliente_lat, cliente_lng,
       cliente_referencia, articulos, total_pedido, estado)
     VALUES ($1, $2, 'Fixture A01', '+525550000003', 18.7881, -98.9032, 'Destino A01',
       '[{"nombre":"Fixture","cantidad":1}]'::jsonb, 25, $3)`,
    [id, commerceId, estado],
  );
  orderIds.push(id);
  return id;
}

async function createTrip(estado = 'asignado') {
  const passenger = await queryAsServiceRole(
    `SELECT pas.id, p.region_id FROM public.pasajeros pas JOIN public.perfiles p ON p.id = pas.perfil_id
     WHERE p.email = 'pasajero.a@nemi.test'`,
  );
  const trip = await queryAsServiceRole(
    `INSERT INTO public.viajes (pasajero_id, region_id, origen_lat, origen_lng, origen_referencia,
       destino_lat, destino_lng, destino_referencia, distancia_km, tarifa_base, tarifa_por_km, tarifa_total,
       tarifa_chofer, tarifa_plataforma, estado)
     VALUES ($1, $2, 18.7881, -98.9032, 'Fixture A01', 18.7891, -98.9042, 'Destino', 1, 15, 6, 21, 18, 3, $3)
     RETURNING id`,
    [passenger.rows[0].id, passenger.rows[0].region_id, estado],
  );
  tripIds.push(trip.rows[0].id);
  return trip.rows[0].id as string;
}

async function seedCancellations(count: number, ageDays = 0) {
  const { profileId, regionId } = await commerceProfile();
  for (let index = 0; index < count; index += 1) {
    await queryAsServiceRole(
      `INSERT INTO public.cancelaciones (usuario_id, region_id, tipo_servicio, id_servicio, motivo,
         atribuible, revertida, numero_en_30d, nivel, creado_en, actualizado_en)
       VALUES ($1, $2, 'pedido', $3, 'Fixture previo', true, false, $4, 'aviso',
         now() - ($5 || ' days')::interval - ($6 || ' minutes')::interval, now())`,
      [profileId, regionId, randomUUID(), index + 1, String(ageDays), String(index + 10)],
    );
  }
}

async function cancelOrder(orderId: string, key: string | null = randomUUID(), user: 'comercio_a' | 'comercio_b' = 'comercio_a') {
  const client = await getTestClient(user);
  return client.rpc('cancel_service', {
    p_id_servicio: orderId,
    p_tipo_servicio: 'pedido',
    p_motivo: 'Prueba A-01',
    p_idempotency_key: key,
  });
}

async function readOrder(id: string) {
  const result = await queryAsServiceRole('SELECT estado, actualizado_en FROM public.pedidos WHERE id = $1', [id]);
  return result.rows[0] as { estado: string; actualizado_en: Date };
}

async function cancellationsFor(serviceId: string) {
  const result = await queryAsServiceRole(
    'SELECT numero_en_30d, nivel, pausa_hasta FROM public.cancelaciones WHERE id_servicio = $1',
    [serviceId],
  );
  return result.rows;
}

async function totalCancellations() {
  const { profileId } = await commerceProfile();
  const result = await queryAsServiceRole('SELECT count(*)::int AS total FROM public.cancelaciones WHERE usuario_id = $1', [profileId]);
  return result.rows[0].total as number;
}

afterEach(async () => {
  const { profileId } = await commerceProfile();
  await queryAsServiceRole('DELETE FROM public.cancelaciones WHERE usuario_id = $1', [profileId]);
});

afterAll(async () => {
  await queryAsServiceRole('DELETE FROM public.pedidos WHERE id = ANY($1::uuid[])', [orderIds]);
  await queryAsServiceRole('DELETE FROM public.viajes WHERE id = ANY($1::uuid[])', [tripIds]);
  await closePool();
});

describe('A-01: pedidos terminales no generan cancelaciones atribuibles', () => {
  it('A01-01 un pedido entregado no puede cancelarse y no deja consecuencias', async () => {
    const orderId = await createOrder('entregado');
    const before = await readOrder(orderId);
    const result = await cancelOrder(orderId);
    expect(result.error).toBeNull();
    expect(result.data[0]).toMatchObject({ exito: false, nivel: 'error', pausa_activa: false, mensaje: 'El pedido ya no es cancelable' });
    expect(await readOrder(orderId)).toEqual(before);
    expect(await cancellationsFor(orderId)).toEqual([]);
  });

  it('A01-02 y A01-07 un pedido cancelado no se cancela de nuevo con una nueva idempotency_key', async () => {
    const orderId = await createOrder('pendiente');
    const first = await cancelOrder(orderId);
    expect(first.data[0]).toMatchObject({ exito: true, numero_cancelacion: 1 });
    const second = await cancelOrder(orderId);
    expect(second.data[0]).toMatchObject({ exito: false, mensaje: 'El pedido ya no es cancelable' });
    expect(await cancellationsFor(orderId)).toHaveLength(1);
  });

  it('A01-03 los estados terminales del esquema son exactamente entregado y cancelado', async () => {
    const constraint = await queryAsServiceRole(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint
       WHERE conrelid = 'public.pedidos'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) ILIKE '%entregado%'`,
    );
    const states = [...String(constraint.rows[0].def).matchAll(/'([a-z_]+)'::character varying/g)].map(match => match[1]).sort();
    expect(states).toEqual(['asignado', 'cancelado', 'confirmado', 'en_camino', 'entregado', 'listo', 'pendiente', 'preparando', 'recogido']);
    for (const estado of ['entregado', 'cancelado']) {
      const orderId = await createOrder(estado);
      const result = await cancelOrder(orderId);
      expect(result.data[0].exito).toBe(false);
      expect(await cancellationsFor(orderId)).toEqual([]);
    }
  });

  it('A01-04 un pedido activo y cancelable se cancela con una sola cancelación', async () => {
    for (const estado of ['pendiente', 'preparando', 'en_camino']) {
      const orderId = await createOrder(estado);
      const result = await cancelOrder(orderId);
      expect(result.data[0]).toMatchObject({ exito: true, nivel: 'aviso' });
      expect((await readOrder(orderId)).estado).toBe('cancelado');
      expect(await cancellationsFor(orderId)).toHaveLength(1);
    }
  });

  it('A01-05 un comercio ajeno no cancela el pedido ni revela su estado', async () => {
    const orderId = await createOrder('pendiente');
    const result = await cancelOrder(orderId, randomUUID(), 'comercio_b');
    expect(result.data[0]).toMatchObject({ exito: false, mensaje: 'Servicio no encontrado o sin permisos' });
    expect((await readOrder(orderId)).estado).toBe('pendiente');
    const terminalId = await createOrder('entregado');
    const foreign = await cancelOrder(terminalId, randomUUID(), 'comercio_b');
    expect(foreign.data[0].mensaje).toBe('Servicio no encontrado o sin permisos');
    expect(await cancellationsFor(orderId)).toEqual([]);
  });

  it('A01-06 reintentar con la misma idempotency_key devuelve el resultado original', async () => {
    const orderId = await createOrder('pendiente');
    const key = randomUUID();
    const first = await cancelOrder(orderId, key);
    const retry = await cancelOrder(orderId, key);
    expect(first.data[0]).toMatchObject({ exito: true, numero_cancelacion: 1, nivel: 'aviso' });
    expect(retry.data[0]).toMatchObject({ exito: true, numero_cancelacion: 1, nivel: 'aviso', mensaje: 'Cancelación registrada (idempotente)' });
    expect(await cancellationsFor(orderId)).toHaveLength(1);
  });

  it('A01-08 A01-09 A01-10 un pedido terminal no incrementa contador, no pausa y no audita', async () => {
    await seedCancellations(4);
    const orderId = await createOrder('entregado');
    const result = await cancelOrder(orderId);
    expect(result.data[0]).toMatchObject({ exito: false, pausa_activa: false });
    expect(await totalCancellations()).toBe(4);
    const paused = await queryAsServiceRole(
      "SELECT count(*)::int AS total FROM public.cancelaciones WHERE pausa_hasta IS NOT NULL AND id_servicio = $1",
      [orderId],
    );
    expect(paused.rows[0].total).toBe(0);
    const audit = await queryAsServiceRole('SELECT count(*)::int AS total FROM public.auditoria WHERE registro_id = $1', [orderId]);
    expect(audit.rows[0].total).toBe(0);
    const next = await cancelOrder(await createOrder('pendiente'));
    expect(next.data[0]).toMatchObject({ exito: true, numero_cancelacion: 5, nivel: 'pausa' });
  });

  it('A01-11 dos cancelaciones simultáneas del mismo pedido no crean duplicados', async () => {
    const orderId = await createOrder('pendiente');
    const results = await Promise.all([cancelOrder(orderId), cancelOrder(orderId)]);
    expect(results.filter(result => result.data?.[0]?.exito === true)).toHaveLength(1);
    expect(await cancellationsFor(orderId)).toHaveLength(1);
    expect((await readOrder(orderId)).estado).toBe('cancelado');
  });

  it('A01-12 A01-14 una cancelación válida conserva la regla 3/4/5 y la pausa de 24 horas', async () => {
    await seedCancellations(2);
    const third = await cancelOrder(await createOrder());
    expect(third.data[0]).toMatchObject({ numero_cancelacion: 3, nivel: 'aviso' });
    const fourth = await cancelOrder(await createOrder());
    expect(fourth.data[0]).toMatchObject({ numero_cancelacion: 4, nivel: 'advertencia' });
    const orderId = await createOrder();
    const fifth = await cancelOrder(orderId);
    expect(fifth.data[0]).toMatchObject({ numero_cancelacion: 5, nivel: 'pausa', pausa_activa: true });
    const stored = await queryAsServiceRole(
      "SELECT pausa_hasta > now() + interval '23 hours' AND pausa_hasta <= now() + interval '24 hours' AS pausa_24h FROM public.cancelaciones WHERE id_servicio = $1",
      [orderId],
    );
    expect(stored.rows[0].pausa_24h).toBe(true);
    const blockedId = await createOrder();
    const blocked = await cancelOrder(blockedId);
    expect(blocked.data[0]).toMatchObject({ exito: false, pausa_activa: true });
    expect((await readOrder(blockedId)).estado).toBe('pendiente');
  });

  it('A01-13 las cancelaciones de hace más de 30 días no cuentan', async () => {
    await seedCancellations(4, 31);
    const result = await cancelOrder(await createOrder());
    expect(result.data[0]).toMatchObject({ exito: true, numero_cancelacion: 1, nivel: 'aviso' });
  });

  it('A01-15 la cancelación de un viaje activo sigue funcionando', async () => {
    const tripId = await createTrip('asignado');
    const client = await getTestClient('pasajero_a');
    const result = await client.rpc('cancel_service', {
      p_id_servicio: tripId, p_tipo_servicio: 'viaje', p_motivo: 'Prueba A-01', p_idempotency_key: randomUUID(),
    });
    expect(result.data[0]).toMatchObject({ exito: true });
    const stored = await queryAsServiceRole('SELECT estado FROM public.viajes WHERE id = $1', [tripId]);
    expect(stored.rows[0].estado).toBe('cancelado');
    const passenger = await getTestProfile('pasajero_a');
    await queryAsServiceRole('DELETE FROM public.cancelaciones WHERE usuario_id = $1', [passenger.id]);
  });

  it('A01-16 la cancelación de un viaje terminal sigue rechazada', async () => {
    const tripId = await createTrip('completado');
    const client = await getTestClient('pasajero_a');
    const result = await client.rpc('cancel_service', {
      p_id_servicio: tripId, p_tipo_servicio: 'viaje', p_motivo: 'Prueba A-01', p_idempotency_key: randomUUID(),
    });
    expect(result.data[0]).toMatchObject({ exito: false, mensaje: 'El viaje ya no es cancelable' });
    const stored = await queryAsServiceRole('SELECT estado FROM public.viajes WHERE id = $1', [tripId]);
    expect(stored.rows[0].estado).toBe('completado');
  });
});

describe('A-02: cancel_service SECURITY DEFINER con resolución de objetos segura', () => {
  async function definition() {
    const result = await queryAsServiceRole(
      `SELECT p.oid::regprocedure::text AS signature, p.prosecdef, p.proconfig, p.prosrc,
              (SELECT count(*)::int FROM pg_proc WHERE proname = 'cancel_service') AS overloads,
              has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
              has_function_privilege('authenticated', p.oid, 'EXECUTE') AS auth_exec,
              has_function_privilege('public', p.oid, 'EXECUTE') AS public_exec,
              has_schema_privilege('anon', 'public', 'CREATE') AS anon_create,
              has_schema_privilege('authenticated', 'public', 'CREATE') AS auth_create
       FROM pg_proc p WHERE p.proname = 'cancel_service'`,
    );
    return result.rows[0];
  }

  it('A02-01 A02-08 conserva la firma y no crea sobrecargas', async () => {
    const row = await definition();
    expect(row.signature).toBe(SIGNATURE);
    expect(row.overloads).toBe(1);
  });

  it('A02-02 A02-03 sigue siendo SECURITY DEFINER con search_path = pg_catalog, pg_temp', async () => {
    const row = await definition();
    expect(row.prosecdef).toBe(true);
    expect(row.proconfig).toEqual(['search_path=pg_catalog, pg_temp']);
  });

  it('A02-04 A02-05 todo objeto de aplicación está calificado y no hay SQL dinámico ni objetos temporales', async () => {
    const { prosrc } = await definition();
    const unqualified = [...prosrc.matchAll(/\b(?:FROM|JOIN|UPDATE|INTO)\s+(?!public\.|pg_catalog\.|v_|pausa_activa)([a-z_]+)/gi)]
      .map(match => match[1].toLowerCase())
          .filter(name => name !== 'of');
    expect(unqualified).toEqual([]);
    expect(prosrc).not.toMatch(/\bEXECUTE\b|pg_temp\.|CREATE\s+TEMP/i);
    expect(prosrc).toContain('auth.uid()');
  });

  it('A02-06 no amplía EXECUTE: PUBLIC no lo tiene y public no es escribible por roles de cliente', async () => {
    const row = await definition();
    expect(row.public_exec).toBe(false);
    expect(row.auth_exec).toBe(true);
    expect(row.anon_create).toBe(false);
    expect(row.auth_create).toBe(false);
  });

  it('A02-07 A02-09 funciona para un usuario autenticado y autorizado', async () => {
    const result = await cancelOrder(await createOrder('pendiente'));
    expect(result.error).toBeNull();
    expect(result.data[0]).toMatchObject({ exito: true, numero_cancelacion: 1, nivel: 'aviso' });
  });

  it('A02-10 rechaza al usuario no autenticado sin efectos', async () => {
    const orderId = await createOrder('pendiente');
    const anon = getAnonTestClient();
    const result = await anon.rpc('cancel_service', {
      p_id_servicio: orderId, p_tipo_servicio: 'pedido', p_motivo: 'Prueba A-02', p_idempotency_key: randomUUID(),
    });
    if (result.error) {
      expect(result.error.code).toBe('42501');
    } else {
      expect(result.data[0]).toMatchObject({ exito: false, mensaje: 'No autenticado' });
    }
    expect((await readOrder(orderId)).estado).toBe('pendiente');
    expect(await cancellationsFor(orderId)).toEqual([]);
  });
});
