import { randomUUID } from 'node:crypto';
import { afterAll, describe, expect, it } from 'vitest';
import { getTestClient, logRLSResult, TEST_USERS } from '../helpers/rls-auth';
import { closePool, queryAsServiceRole } from '../helpers/pg-direct';

type UserKey = keyof typeof TEST_USERS;

async function createTripFixture(userKey: UserKey) {
  const user = TEST_USERS[userKey];
  const profile = await queryAsServiceRole(
    `SELECT profile.id, profile.region_id, passenger.id AS passenger_id
     FROM public.perfiles profile
     JOIN public.pasajeros passenger ON passenger.perfil_id = profile.id
     WHERE profile.email = $1`,
    [user.email],
  );
  if (profile.rows.length !== 1) throw new Error(`No hay perfil pasajero local para ${user.email}.`);

  const trip = await queryAsServiceRole(
    `INSERT INTO public.viajes (
       pasajero_id, origen_lat, origen_lng, origen_referencia,
       destino_lat, destino_lng, destino_referencia, distancia_km,
       tarifa_base, tarifa_por_km, tarifa_total, tarifa_chofer,
       tarifa_plataforma, estado
     ) VALUES ($1, 18.7881, -98.9032, 'Fixture de cancelación',
       18.7891, -98.9042, 'Destino fixture', 1, 15, 6, 21, 18, 3, 'asignado')
     RETURNING id`,
    [profile.rows[0].passenger_id],
  );
  return { id: trip.rows[0].id as string, userId: profile.rows[0].id as string, regionId: profile.rows[0].region_id as string };
}

async function seedCancellations(
  userKey: UserKey,
  count: number,
  options: { oldCount?: number; revertedCount?: number } = {},
) {
  const user = TEST_USERS[userKey];
  const profile = await queryAsServiceRole(
    'SELECT id, region_id FROM public.perfiles WHERE email = $1',
    [user.email],
  );
  if (profile.rows.length !== 1) throw new Error(`No hay perfil local para ${user.email}.`);

  await queryAsServiceRole('DELETE FROM public.cancelaciones WHERE usuario_id = $1', [profile.rows[0].id]);
  const entries = [
    ...Array.from({ length: count }, () => ({ old: false, reverted: false })),
    ...Array.from({ length: options.oldCount ?? 0 }, () => ({ old: true, reverted: false })),
    ...Array.from({ length: options.revertedCount ?? 0 }, () => ({ old: false, reverted: true })),
  ];
  for (const [index, entry] of entries.entries()) {
    await queryAsServiceRole(
      `INSERT INTO public.cancelaciones (
         usuario_id, region_id, tipo_servicio, id_servicio, motivo,
         atribuible, revertida, numero_en_30d, nivel, creado_en, actualizado_en
       ) VALUES ($1, $2, 'viaje', $3, 'Fixture previo', true, $4, $5, 'aviso',
         CASE WHEN $6 THEN now() - interval '31 days' ELSE now() - ($7 || ' minutes')::interval END,
         now())`,
      [
        profile.rows[0].id,
        profile.rows[0].region_id,
        randomUUID(),
        entry.reverted,
        index + 1,
        entry.old,
        index,
      ],
    );
  }
  return { userId: profile.rows[0].id as string };
}

async function cancel(userKey: UserKey, tripId: string, options: {
  attributable?: boolean;
  idempotencyKey?: string;
} = {}) {
  const client = await getTestClient(userKey);
  const result = await client.rpc('cancel_service', {
    p_id_servicio: tripId,
    p_tipo_servicio: 'viaje',
    p_motivo: 'Prueba sintética local',
    ...(options.attributable === undefined ? {} : { p_atribuible: options.attributable }),
    p_idempotency_key: options.idempotencyKey ?? randomUUID(),
  });
  return { client, result };
}

function logCancellation(userKey: UserKey, expected: 'permitido' | 'rechazado', result: {
  data: unknown;
  error: { message?: string; code?: string; status?: number | null } | null;
  status?: number;
}) {
  const entry = Array.isArray(result.data) ? result.data[0] as { exito?: boolean } | undefined : undefined;
  logRLSResult({
    usuario: userKey,
    rol: TEST_USERS[userKey].role,
    region: TEST_USERS[userKey].region,
    tabla: 'rpc.cancel_service',
    operacion: 'RPC',
    esperado: expected,
    exitoso: expected === 'permitido' ? !result.error && entry?.exito === true : !result.error && entry?.exito === false,
    status: result.status ?? result.error?.status ?? null,
    error: result.error ? `${result.error.code ?? 'error'}: ${result.error.message}` : undefined,
  });
}

afterAll(async () => {
  await queryAsServiceRole(
    `DELETE FROM public.cancelaciones
     WHERE usuario_id = (SELECT id FROM public.perfiles WHERE email = $1)`,
    [TEST_USERS.pasajero_a.email],
  );
  await closePool();
});

describe('Cancelaciones reales por RPC y política de 30 días', () => {
  it.each([1, 3])('cancelación %i se registra sin activar pausa', async (count) => {
    await seedCancellations('pasajero_a', count - 1);
    const trip = await createTripFixture('pasajero_a');
    const { result } = await cancel('pasajero_a', trip.id);
    const entry = result.data?.[0];
    logCancellation('pasajero_a', 'permitido', result);
    expect(result.error).toBeNull();
    expect(entry?.numero_cancelacion).toBe(count);
    expect(entry?.pausa_activa).toBe(false);
  });

  it('la cancelación 4 genera advertencia', async () => {
    await seedCancellations('pasajero_a', 3);
    const trip = await createTripFixture('pasajero_a');
    const { result } = await cancel('pasajero_a', trip.id);
    logCancellation('pasajero_a', 'permitido', result);
    expect(result.error).toBeNull();
    expect(result.data?.[0]?.numero_cancelacion).toBe(4);
    expect(result.data?.[0]?.nivel).toBe('advertencia');
  });

  it('la cancelación 5 activa una pausa de 24 horas', async () => {
    await seedCancellations('pasajero_a', 4);
    const trip = await createTripFixture('pasajero_a');
    const { result } = await cancel('pasajero_a', trip.id);
    const pauseUntil = result.data?.[0]?.pausa_hasta ? new Date(result.data[0].pausa_hasta).getTime() : 0;
    logCancellation('pasajero_a', 'permitido', result);
    expect(result.error).toBeNull();
    expect(result.data?.[0]?.numero_cancelacion).toBe(5);
    expect(result.data?.[0]?.nivel).toBe('pausa');
    expect(result.data?.[0]?.pausa_activa).toBe(true);
    expect(pauseUntil - Date.now()).toBeGreaterThan(23 * 60 * 60 * 1000);
    expect(pauseUntil - Date.now()).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
  });

  it('bloquea nuevas cancelaciones durante una pausa activa', async () => {
    await seedCancellations('pasajero_a', 4);
    const initialTrip = await createTripFixture('pasajero_a');
    const initial = await cancel('pasajero_a', initialTrip.id);
    expect(initial.result.error).toBeNull();
    const blockedTrip = await createTripFixture('pasajero_a');
    const blocked = await cancel('pasajero_a', blockedTrip.id);
    logCancellation('pasajero_a', 'rechazado', blocked.result);
    expect(blocked.result.error).toBeNull();
    expect(blocked.result.data?.[0]?.exito).toBe(false);
    expect(blocked.result.data?.[0]?.pausa_activa).toBe(true);
  });

  it('una pausa vencida deja de bloquear el RPC', async () => {
    await seedCancellations('pasajero_a', 4);
    const initialTrip = await createTripFixture('pasajero_a');
    const initial = await cancel('pasajero_a', initialTrip.id);
    expect(initial.result.error).toBeNull();
    const { userId } = await seedCancellations('pasajero_a', 5);
    await queryAsServiceRole(
      `UPDATE public.cancelaciones
       SET pausa_desde = now() - interval '24 hours',
           pausa_hasta = now() - interval '1 minute',
           numero_en_30d = 5,
           nivel = 'pausa'
       WHERE id = (
         SELECT id FROM public.cancelaciones
         WHERE usuario_id = $1 ORDER BY creado_en DESC LIMIT 1
       )`,
      [userId],
    );
    const client = initial.client;
    const pause = await client.rpc('has_active_pause_window', { p_usuario_id: userId });
    expect(pause.error).toBeNull();
    expect(pause.data?.[0]?.pausa_activa).toBe(false);
    const nextTrip = await createTripFixture('pasajero_a');
    const next = await cancel('pasajero_a', nextTrip.id);
    logCancellation('pasajero_a', 'permitido', next.result);
    expect(next.result.error).toBeNull();
    expect(next.result.data?.[0]?.exito).toBe(true);
  });

  it('las cancelaciones de más de 30 días no se contabilizan', async () => {
    await seedCancellations('pasajero_a', 0, { oldCount: 4 });
    const trip = await createTripFixture('pasajero_a');
    const { result } = await cancel('pasajero_a', trip.id);
    logCancellation('pasajero_a', 'permitido', result);
    expect(result.error).toBeNull();
    expect(result.data?.[0]?.numero_cancelacion).toBe(1);
  });

  it('F-01: un p_atribuible=false enviado por el cliente se ignora y la cancelación cuenta', async () => {
    const { userId } = await seedCancellations('pasajero_a', 2);
    const trip = await createTripFixture('pasajero_a');
    const { result } = await cancel('pasajero_a', trip.id, { attributable: false });
    logCancellation('pasajero_a', 'permitido', result);
    expect(result.error).toBeNull();
    expect(result.data?.[0]?.numero_cancelacion).toBe(3);
    const stored = await queryAsServiceRole(
      'SELECT atribuible, revertida, numero_en_30d FROM public.cancelaciones WHERE usuario_id = $1 AND id_servicio = $2',
      [userId, trip.id],
    );
    expect(stored.rows).toEqual([{ atribuible: true, revertida: false, numero_en_30d: 3 }]);
  });

  it('las cancelaciones revertidas se excluyen del contador', async () => {
    await seedCancellations('pasajero_a', 2, { revertedCount: 2 });
    const trip = await createTripFixture('pasajero_a');
    const { result } = await cancel('pasajero_a', trip.id);
    logCancellation('pasajero_a', 'permitido', result);
    expect(result.error).toBeNull();
    expect(result.data?.[0]?.numero_cancelacion).toBe(3);
  });

  it('repetir idempotency_key devuelve el mismo resultado sin duplicar la cancelación', async () => {
    const { userId } = await seedCancellations('pasajero_a', 0);
    const trip = await createTripFixture('pasajero_a');
    const idempotencyKey = randomUUID();
    const first = await cancel('pasajero_a', trip.id, { idempotencyKey });
    const second = await cancel('pasajero_a', trip.id, { idempotencyKey });
    logCancellation('pasajero_a', 'permitido', second.result);
    expect(first.result.error).toBeNull();
    expect(second.result.error).toBeNull();
    expect(second.result.data?.[0]?.numero_cancelacion).toBe(1);
    const count = await queryAsServiceRole(
      'SELECT count(*)::int AS count FROM public.cancelaciones WHERE usuario_id = $1 AND idempotency_key = $2',
      [userId, idempotencyKey],
    );
    expect(count.rows[0].count).toBe(1);
  });
});
