import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closePool, getTestProfile, queryAsServiceRole } from '../helpers/pg-direct';
import { getTestClient, TEST_USERS } from '../helpers/rls-auth';

type UserKey = keyof typeof TEST_USERS;
type ConfigSnapshot = {
  id: string;
  cobro_habilitado: boolean;
  fecha_inicio_lanzamiento: string | null;
};

const createdTripIds: string[] = [];
const createdOrderIds: string[] = [];
const createdRequestIds: string[] = [];
const createdVehicleIds: string[] = [];
const createdTurnIds: string[] = [];
const createdZoneIds: string[] = [];
const movementServiceIds: string[] = [];
const paymentKeys: string[] = [];
let commissionConfig: ConfigSnapshot | null = null;
let serviceRegionId = '';
let driverActivationSnapshot: { id: string; activo: boolean | null } | null = null;

function suffix(): string {
  return randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase();
}

async function roleId(
  userKey: UserKey,
  table: 'pasajeros' | 'choferes' | 'comercios' | 'repartidores',
): Promise<string> {
  const profile = await getTestProfile(userKey);
  const result = await queryAsServiceRole(
    `SELECT id FROM public.${table} WHERE perfil_id = $1`,
    [profile.id],
  );
  if (result.rows.length !== 1) throw new Error(`Fixture ${userKey} no tiene fila en ${table}.`);
  return result.rows[0].id as string;
}

async function regionCenter() {
  const result = await queryAsServiceRole(
    'SELECT lat_centro, lng_centro FROM public.regiones WHERE id = $1',
    [serviceRegionId],
  );
  if (result.rows.length !== 1) throw new Error('No se encontró el centro de la región de prueba.');
  return {
    lat: Number(result.rows[0].lat_centro),
    lng: Number(result.rows[0].lng_centro),
  };
}

async function activarCobro() {
  await queryAsServiceRole(
    `UPDATE public.configuracion_comision_regional
     SET cobro_habilitado = true,
         fecha_inicio_lanzamiento = current_date - dias_gratis - 1
     WHERE id = $1`,
    [commissionConfig?.id],
  );
}

async function obtenerZonasOperativas() {
  const result = await queryAsServiceRole(
    `SELECT id FROM public.zonas
     WHERE region_id = $1 AND activa AND operativa
     ORDER BY nombre LIMIT 2`,
    [serviceRegionId],
  );
  if (result.rows.length < 2) throw new Error('La región de prueba necesita dos zonas operativas.');
  return [result.rows[0].id as string, result.rows[1].id as string] as const;
}

async function crearVehiculoChofer(capacidad: number) {
  const driver = await getTestClient('chofer_a');
  const vehicleSuffix = suffix();
  const { data, error } = await driver.rpc('registrar_vehiculo_chofer', {
    p_region_id: serviceRegionId,
    p_tipo: 'mototaxi',
    p_placa: `TST${vehicleSuffix}`,
    p_chasis: null,
    p_capacidad_plazas: capacidad,
    p_tipo_relacion: 'solo_yo',
    p_foto_unidad: 'https://fixture.local/fotos/unidad.jpg',
    p_foto_chasis: null,
    p_numero_economico: null,
    p_color: 'Azul',
  });
  if (error) return { data: null, error };
  const vehicle = Array.isArray(data) ? data[0] : data;
  if (!vehicle?.id) throw new Error('La RPC no devolvió el vehículo creado.');
  createdVehicleIds.push(vehicle.id);
  return { data: vehicle, error: null };
}

async function crearViajeLegacy(
  estado: 'iniciado' | 'completado' = 'iniciado',
  driverUserKey: 'chofer_a' | 'chofer_b' = 'chofer_a',
): Promise<string> {
  const id = randomUUID();
  const passengerId = await roleId('pasajero_a', 'pasajeros');
  const driverId = await roleId(driverUserKey, 'choferes');
  const center = await regionCenter();
  movementServiceIds.push(id);
  await queryAsServiceRole(
    `INSERT INTO public.viajes (
       id, pasajero_id, chofer_id, origen_lat, origen_lng, origen_referencia,
       destino_lat, destino_lng, destino_referencia, distancia_km,
       tarifa_base, tarifa_por_km, tarifa_total, tarifa_chofer, tarifa_plataforma,
       estado, region_id
     ) VALUES (
       $1, $2, $3, $4, $5, 'Origen de fixture',
       $6, $7, 'Destino de fixture', 2,
       1, 1, 2, 2, 0, $8, $9
     )`,
    [id, passengerId, driverId, center.lat, center.lng, center.lat + 0.01, center.lng + 0.01, estado, serviceRegionId],
  );
  createdTripIds.push(id);
  return id;
}

async function activarChoferParaRangoPrecio(): Promise<void> {
  const driverId = await roleId('chofer_a', 'choferes');
  const result = await queryAsServiceRole(
    'SELECT activo_en_app FROM public.choferes WHERE id = $1',
    [driverId],
  );
  if (result.rows.length !== 1) throw new Error('No se encontró el chofer para el fixture de rango.');
  driverActivationSnapshot = { id: driverId, activo: result.rows[0].activo_en_app as boolean | null };
  await queryAsServiceRole(
    'UPDATE public.choferes SET activo_en_app = true WHERE id = $1',
    [driverId],
  );
}

async function crearPedido(
  estado: string,
  comercioId: string,
  repartidorId: string | null = null,
): Promise<string> {
  const id = randomUUID();
  const center = await regionCenter();
  await queryAsServiceRole(
    `INSERT INTO public.pedidos (
       id, comercio_id, cliente_nombre, cliente_telefono, cliente_lat, cliente_lng,
       cliente_referencia, articulos, total_pedido, estado, repartidor_id
     ) VALUES (
       $1, $2, 'Pedido de prueba', '+525500000001', $3, $4,
       'Destino de prueba', '[{"nombre":"Artículo de prueba","cantidad":1}]'::jsonb,
       25, $5, $6
     )`,
    [id, comercioId, center.lat, center.lng, estado, repartidorId],
  );
  createdOrderIds.push(id);
  movementServiceIds.push(id);
  return id;
}

async function crearMovimientoPendiente(
  responsableTipo: 'chofer' | 'comercio',
  responsableId: string,
  monto: number,
): Promise<void> {
  const serviceId = randomUUID();
  movementServiceIds.push(serviceId);
  await queryAsServiceRole(
    `INSERT INTO public.movimientos_comision (
       region_id, responsable_tipo, responsable_id, servicio_tipo, servicio_id,
       monto_simulado, monto_cobrable, monto_pagado, estado, regla_version,
       fecha_servicio, fecha_vencimiento
     ) VALUES ($1, $2, $3, 'viaje', $4, 0, $5, 0, 'pendiente', 'fixture_v1', now(), now() + interval '7 days')`,
    [serviceRegionId, responsableTipo, responsableId, serviceId, monto],
  );
}

async function crearSolicitudDeViaje() {
  const passenger = await getTestClient('pasajero_a');
  const [originId, destinationId] = await obtenerZonasOperativas();
  const center = await regionCenter();
  const key = `comision-deuda-${randomUUID()}`;
  const { data, error } = await passenger.rpc('crear_solicitud_viaje', {
    p_region_id: serviceRegionId,
    p_zona_origen_id: originId,
    p_zona_destino_id: destinationId,
    p_origen_lat: center.lat,
    p_origen_lng: center.lng,
    p_origen_referencia: 'Origen de prueba',
    p_destino_lat: center.lat + 0.01,
    p_destino_lng: center.lng + 0.01,
    p_destino_referencia: 'Destino de prueba',
    p_distancia_estimada: 1,
    p_plazas_ocupadas: 1,
    p_bebes_sin_plaza: 0,
    p_idempotency_key: key,
  });
  if (error) throw error;
  const request = Array.isArray(data) ? data[0] : data;
  if (!request?.id) throw new Error('No se pudo crear la solicitud fixture.');
  createdRequestIds.push(request.id);
  return request.id as string;
}

async function crearObservacionPrecio(
  options: {
    price: number;
    passengerId: string;
    driverId: string;
    vehicleId: string;
    zones: readonly [string, string];
    center: { lat: number; lng: number };
    estado?: 'completado' | 'cancelado';
    pagosConfirmados?: boolean;
  },
): Promise<string> {
  const id = randomUUID();
  const price = options.price;
  const paidAt = options.pagosConfirmados === false ? null : new Date().toISOString();
  movementServiceIds.push(id);
  await queryAsServiceRole(
    `INSERT INTO public.viajes (
       id, pasajero_id, chofer_id, origen_lat, origen_lng, origen_referencia,
       destino_lat, destino_lng, destino_referencia, distancia_km,
       tarifa_base, tarifa_por_km, tarifa_total, tarifa_chofer, tarifa_plataforma,
       estado, region_id, zona_origen_id, zona_destino_id, vehiculo_id,
       plazas_ocupadas, bebes_sin_plaza, capacidad_efectiva, precio_por_pasajero,
       incremento_nocturno_total, total_acordado, moneda, fuente_precio,
       regla_precio_version, precio_acordado_en, pago_confirmado_pasajero_en,
       pago_confirmado_chofer_en
     ) VALUES (
       $1, $2, $3, $4, $5, 'Origen de observación',
       $6, $7, 'Destino de observación', 1,
       0, 0, $8, $8, 0,
       $9, $10, $11, $12, $13,
       1, 0, 2, $8, 0, $8, 'MXN', 'informado_chofer',
       'pasajero_v1', now(), $14, $14
     )`,
    [
      id,
      options.passengerId,
      options.driverId,
      options.center.lat,
      options.center.lng,
      options.center.lat + 0.01,
      options.center.lng + 0.01,
      price,
      options.estado ?? 'completado',
      serviceRegionId,
      options.zones[0],
      options.zones[1],
      options.vehicleId,
      paidAt,
    ],
  );
  createdTripIds.push(id);
  return id;
}

async function crearZonasSinteticas(): Promise<readonly [string, string]> {
  const names = [`Ruta ${suffix()} origen`, `Ruta ${suffix()} destino`];
  const ids: [string, string] = [randomUUID(), randomUUID()];
  for (const [index, id] of ids.entries()) {
    await queryAsServiceRole(
      `INSERT INTO public.zonas (
         id, region_id, nombre, nombre_normalizado, tipo_zona, activa, operativa, es_sintetica
       ) VALUES ($1, $2, $3, $4, 'localidad', true, true, true)`,
      [id, serviceRegionId, names[index], `fixture-${id}`],
    );
    createdZoneIds.push(id);
  }
  return ids;
}

beforeEach(async () => {
  const driverProfile = await getTestProfile('chofer_a');
  serviceRegionId = driverProfile.region_id;
  const result = await queryAsServiceRole(
    `SELECT id, cobro_habilitado, fecha_inicio_lanzamiento
     FROM public.configuracion_comision_regional
     WHERE region_id = $1 AND vigente_hasta IS NULL`,
    [serviceRegionId],
  );
  if (result.rows.length !== 1) throw new Error('Falta la configuración de comisión de la región operativa.');
  commissionConfig = result.rows[0] as ConfigSnapshot;
});

afterEach(async () => {
  if (paymentKeys.length) {
    await queryAsServiceRole(
      `DELETE FROM public.pagos_comision_aplicaciones
       WHERE pago_id IN (
         SELECT id FROM public.pagos_comision WHERE idempotency_key = ANY($1::text[])
       )`,
      [paymentKeys],
    );
    await queryAsServiceRole(
      'DELETE FROM public.pagos_comision WHERE idempotency_key = ANY($1::text[])',
      [paymentKeys],
    );
    paymentKeys.length = 0;
  }
  if (movementServiceIds.length) {
    await queryAsServiceRole(
      'DELETE FROM public.movimientos_comision WHERE servicio_id = ANY($1::uuid[])',
      [movementServiceIds],
    );
    movementServiceIds.length = 0;
  }
  if (createdTripIds.length) {
    await queryAsServiceRole('DELETE FROM public.viajes WHERE id = ANY($1::uuid[])', [createdTripIds]);
    createdTripIds.length = 0;
  }
  if (createdOrderIds.length) {
    await queryAsServiceRole('DELETE FROM public.pedidos WHERE id = ANY($1::uuid[])', [createdOrderIds]);
    createdOrderIds.length = 0;
  }
  if (createdRequestIds.length) {
    await queryAsServiceRole('DELETE FROM public.solicitudes_viaje WHERE id = ANY($1::uuid[])', [createdRequestIds]);
    createdRequestIds.length = 0;
  }
  if (createdTurnIds.length) {
    await queryAsServiceRole('DELETE FROM public.turnos_chofer WHERE id = ANY($1::uuid[])', [createdTurnIds]);
    createdTurnIds.length = 0;
  }
  if (createdVehicleIds.length) {
    await queryAsServiceRole('DELETE FROM public.vehiculos WHERE id = ANY($1::uuid[])', [createdVehicleIds]);
    createdVehicleIds.length = 0;
  }
  if (createdZoneIds.length) {
    await queryAsServiceRole('DELETE FROM public.zonas WHERE id = ANY($1::uuid[])', [createdZoneIds]);
    createdZoneIds.length = 0;
  }
  if (commissionConfig) {
    await queryAsServiceRole(
      `UPDATE public.configuracion_comision_regional
       SET cobro_habilitado = $2, fecha_inicio_lanzamiento = $3
       WHERE id = $1`,
      [commissionConfig.id, commissionConfig.cobro_habilitado, commissionConfig.fecha_inicio_lanzamiento],
    );
  }
  if (driverActivationSnapshot) {
    await queryAsServiceRole(
      'UPDATE public.choferes SET activo_en_app = $2 WHERE id = $1',
      [driverActivationSnapshot.id, driverActivationSnapshot.activo],
    );
    driverActivationSnapshot = null;
  }
});

afterAll(async () => {
  await closePool();
});

describe('Comisión, precio por plaza y capacidad regional', () => {
  it('simula una sola cuota por viaje completado y elimina el 80/20 del snapshot nuevo', async () => {
    const config = await queryAsServiceRole(
      `SELECT dias_gratis, cuota_viaje, cuota_pedido, tope_deuda, cobro_habilitado
       FROM public.configuracion_comision_regional WHERE id = $1`,
      [commissionConfig?.id],
    );
    expect(config.rows[0]).toMatchObject({
      dias_gratis: 60,
      cuota_viaje: '1.00',
      cuota_pedido: '2.00',
      tope_deuda: '50.00',
      cobro_habilitado: false,
    });

    const tripId = await crearViajeLegacy();
    await queryAsServiceRole(
      `UPDATE public.viajes SET estado = 'completado', fin_viaje = now() WHERE id = $1`,
      [tripId],
    );
    await queryAsServiceRole(
      `UPDATE public.viajes SET estado = 'completado' WHERE id = $1`,
      [tripId],
    );
    const trip = await queryAsServiceRole(
      'SELECT tarifa_total, tarifa_chofer, tarifa_plataforma FROM public.viajes WHERE id = $1',
      [tripId],
    );
    expect(Number(trip.rows[0].tarifa_plataforma)).toBe(0);
    expect(Number(trip.rows[0].tarifa_chofer)).toBe(Number(trip.rows[0].tarifa_total));

    const canceledTripId = await crearViajeLegacy();
    await queryAsServiceRole(
      `UPDATE public.viajes SET estado = 'cancelado', razon_cancelacion = 'Fixture cancelado' WHERE id = $1`,
      [canceledTripId],
    );
    const movements = await queryAsServiceRole(
      `SELECT servicio_tipo, servicio_id, responsable_tipo, monto_simulado, monto_cobrable, estado
       FROM public.movimientos_comision
       WHERE servicio_id = ANY($1::uuid[])`,
      [[tripId, canceledTripId]],
    );
    expect(movements.rows).toHaveLength(1);
    expect(movements.rows[0]).toMatchObject({
      servicio_tipo: 'viaje',
      servicio_id: tripId,
      responsable_tipo: 'chofer',
      monto_simulado: '1.00',
      monto_cobrable: '0.00',
      estado: 'simulado',
    });
  });

  it('simula la cuota del comercio al entregar un pedido, pero no al cancelarlo', async () => {
    const commerceId = await roleId('comercio_a', 'comercios');
    const deliveredId = await crearPedido('listo', commerceId);
    await queryAsServiceRole(
      `UPDATE public.pedidos SET estado = 'entregado' WHERE id = $1`,
      [deliveredId],
    );
    const canceledId = await crearPedido('listo', commerceId);
    await queryAsServiceRole(
      `UPDATE public.pedidos SET estado = 'cancelado' WHERE id = $1`,
      [canceledId],
    );
    const movements = await queryAsServiceRole(
      `SELECT responsable_tipo, responsable_id, servicio_tipo, monto_simulado, monto_cobrable, estado
       FROM public.movimientos_comision
       WHERE servicio_id = ANY($1::uuid[])`,
      [[deliveredId, canceledId]],
    );
    expect(movements.rows).toHaveLength(1);
    expect(movements.rows[0]).toMatchObject({
      responsable_tipo: 'comercio',
      responsable_id: commerceId,
      servicio_tipo: 'pedido',
      monto_simulado: '2.00',
      monto_cobrable: '0.00',
      estado: 'simulado',
    });
  });

  it('activa el cobro solo con configuración explícita, registra pagos parciales y aísla saldos', async () => {
    await activarCobro();
    const driverId = await roleId('chofer_a', 'choferes');
    const commerceId = await roleId('comercio_a', 'comercios');
    const driver = await getTestClient('chofer_a');
    const support = await getTestClient('soporte_jonacatepec');

    const tripId = await crearViajeLegacy();
    await queryAsServiceRole(
      `UPDATE public.viajes SET estado = 'completado', fin_viaje = now() WHERE id = $1`,
      [tripId],
    );
    const orderId = await crearPedido('listo', commerceId);
    await queryAsServiceRole(
      `UPDATE public.pedidos SET estado = 'entregado' WHERE id = $1`,
      [orderId],
    );

    const movements = await queryAsServiceRole(
      `SELECT servicio_tipo, servicio_id, monto_cobrable, fecha_vencimiento, estado
       FROM public.movimientos_comision
       WHERE servicio_id = ANY($1::uuid[])`,
      [[tripId, orderId]],
    );
    expect(movements.rows).toHaveLength(2);
    const travelMovement = movements.rows.find(row => row.servicio_id === tripId);
    const orderMovement = movements.rows.find(row => row.servicio_id === orderId);
    expect(Number(travelMovement?.monto_cobrable)).toBe(1);
    expect(Number(orderMovement?.monto_cobrable)).toBe(2);
    expect(travelMovement?.estado).toBe('pendiente');
    expect(travelMovement?.fecha_vencimiento).toBeTruthy();

    const ownSummary = await driver.rpc('obtener_resumen_comision');
    expect(ownSummary.error).toBeNull();
    expect(Number(ownSummary.data?.[0]?.saldo_pendiente)).toBe(1);
    const privateSummary = await driver.rpc('obtener_resumen_comision', {
      p_responsable_tipo: 'comercio',
      p_responsable_id: commerceId,
    });
    expect(privateSummary.error?.code).toBe('42501');
    const ownPaymentAttempt = await driver.rpc('registrar_pago_comision', {
      p_responsable_tipo: 'chofer',
      p_responsable_id: driverId,
      p_monto: 0.5,
      p_idempotency_key: `driver-payment-${randomUUID()}`,
    });
    expect(ownPaymentAttempt.error?.code).toBe('42501');

    const firstKey = `support-payment-${randomUUID()}`;
    paymentKeys.push(firstKey);
    const firstPayment = await support.rpc('registrar_pago_comision', {
      p_responsable_tipo: 'chofer',
      p_responsable_id: driverId,
      p_monto: 0.5,
      p_idempotency_key: firstKey,
    });
    const repeatedPayment = await support.rpc('registrar_pago_comision', {
      p_responsable_tipo: 'chofer',
      p_responsable_id: driverId,
      p_monto: 0.5,
      p_idempotency_key: firstKey,
    });
    expect(firstPayment.error).toBeNull();
    expect(repeatedPayment.error).toBeNull();
    expect(repeatedPayment.data?.[0]?.pago_id).toBe(firstPayment.data?.[0]?.pago_id);
    expect(Number(repeatedPayment.data?.[0]?.saldo_pendiente)).toBe(0.5);

    const secondKey = `support-payment-${randomUUID()}`;
    paymentKeys.push(secondKey);
    const secondPayment = await support.rpc('registrar_pago_comision', {
      p_responsable_tipo: 'chofer',
      p_responsable_id: driverId,
      p_monto: 0.5,
      p_idempotency_key: secondKey,
    });
    expect(secondPayment.error).toBeNull();
    expect(Number(secondPayment.data?.[0]?.saldo_pendiente)).toBe(0);
    const paidMovement = await queryAsServiceRole(
      'SELECT estado, monto_pagado FROM public.movimientos_comision WHERE servicio_id = $1',
      [tripId],
    );
    expect(paidMovement.rows[0]).toMatchObject({ estado: 'pagado', monto_pagado: '1.00' });

    const driverClient = await getTestClient('chofer_a');
    const hiddenOrderMovement = await driverClient
      .from('movimientos_comision')
      .select('id')
      .eq('servicio_id', orderId);
    expect(hiddenOrderMovement.error).toBeNull();
    expect(hiddenOrderMovement.data).toEqual([]);
    const supportSummary = await support.rpc('obtener_resumen_comision', {
      p_responsable_tipo: 'comercio',
      p_responsable_id: commerceId,
    });
    expect(supportSummary.error).toBeNull();
    expect(Number(supportSummary.data?.[0]?.saldo_pendiente)).toBe(2);
  });

  it('bloquea servicios nuevos solo al superar el tope activo y deja terminar servicios iniciados', async () => {
    await activarCobro();
    const driverId = await roleId('chofer_a', 'choferes');
    const secondDriverId = await roleId('chofer_b', 'choferes');
    const commerceId = await roleId('comercio_a', 'comercios');
    const riderId = await roleId('repartidor_a', 'repartidores');
    const driver = await getTestClient('chofer_a');
    const vehicle = await crearVehiculoChofer(2);
    if (vehicle.error || !vehicle.data) throw vehicle.error ?? new Error('No se creó el vehículo de prueba.');
    const turnId = randomUUID();
    createdTurnIds.push(turnId);
    await queryAsServiceRole(
      `INSERT INTO public.turnos_chofer (id, chofer_id, vehiculo_id, estado, inicio)
       VALUES ($1, $2, $3, 'activo', now())`,
      [turnId, driverId, vehicle.data.id],
    );

    const inProgressTripId = await crearViajeLegacy('iniciado', 'chofer_b');
    const inProgressOrderId = await crearPedido('en_camino', commerceId, riderId);
    await crearMovimientoPendiente('chofer', driverId, 51);
    await crearMovimientoPendiente('chofer', secondDriverId, 51);
    await crearMovimientoPendiente('comercio', commerceId, 51);

    const requestId = await crearSolicitudDeViaje();
    const blockedOffer = await driver.rpc('proponer_precio_solicitud', {
      p_solicitud_id: requestId,
      p_turno_chofer_id: turnId,
      p_precio_por_pasajero: 40,
      p_guardar_precio_habitual: false,
    });
    expect(blockedOffer.error?.code).toBe('P0001');
    expect(blockedOffer.error?.message).toContain('$51.00');
    expect(blockedOffer.error?.message).toContain('Paga tu saldo');

    const blockedOrderId = randomUUID();
    const center = await regionCenter();
    const blockedOrder = await queryAsServiceRole(
      `INSERT INTO public.pedidos (
         id, comercio_id, cliente_nombre, cliente_telefono, cliente_lat, cliente_lng,
         cliente_referencia, articulos, total_pedido, estado
       ) VALUES (
         $1, $2, 'Pedido bloqueado', '+525500000002', $3, $4,
         'Destino de prueba', '[{"nombre":"Artículo","cantidad":1}]'::jsonb, 10, 'pendiente'
       )`,
      [blockedOrderId, commerceId, center.lat, center.lng],
    ).then(() => null, error => error);
    expect(blockedOrder?.code).toBe('P0001');
    expect(blockedOrder?.message).toContain('$51.00');

    await queryAsServiceRole(
      'UPDATE public.configuracion_comision_regional SET cobro_habilitado = false WHERE id = $1',
      [commissionConfig?.id],
    );
    const simulatedOffer = await driver.rpc('proponer_precio_solicitud', {
      p_solicitud_id: requestId,
      p_turno_chofer_id: turnId,
      p_precio_por_pasajero: 40,
      p_guardar_precio_habitual: false,
    });
    expect(simulatedOffer.error).toBeNull();

    const simulatedOrderId = await crearPedido('listo', commerceId);
    await queryAsServiceRole(
      'UPDATE public.configuracion_comision_regional SET cobro_habilitado = true WHERE id = $1',
      [commissionConfig?.id],
    );
    const blockedAssignment = await queryAsServiceRole(
      'UPDATE public.pedidos SET repartidor_id = $2 WHERE id = $1',
      [simulatedOrderId, riderId],
    ).then(() => null, error => error);
    expect(blockedAssignment?.code).toBe('P0001');

    await queryAsServiceRole(
      `UPDATE public.viajes SET estado = 'completado', fin_viaje = now() WHERE id = $1`,
      [inProgressTripId],
    );
    await queryAsServiceRole(
      `UPDATE public.pedidos SET estado = 'entregado' WHERE id = $1`,
      [inProgressOrderId],
    );
    const finished = await queryAsServiceRole(
      `SELECT
         (SELECT estado FROM public.viajes WHERE id = $1) AS viaje_estado,
         (SELECT estado FROM public.pedidos WHERE id = $2) AS pedido_estado`,
      [inProgressTripId, inProgressOrderId],
    );
    expect(finished.rows[0]).toEqual({ viaje_estado: 'completado', pedido_estado: 'entregado' });
  });

  it('calcula la mediana de diez viajes pagados y excluye cancelados o no pagados', async () => {
    const driver = await getTestClient('chofer_a');
    const passengerId = await roleId('pasajero_a', 'pasajeros');
    const driverId = await roleId('chofer_a', 'choferes');
    const center = await regionCenter();
    await activarChoferParaRangoPrecio();
    const vehicle = await crearVehiculoChofer(2);
    if (vehicle.error || !vehicle.data) throw vehicle.error ?? new Error('No se creó el vehículo de prueba.');
    const zones = await crearZonasSinteticas();
    const prices = [30, 30, 40, 40, 50, 50, 60, 60, 70, 100];
    for (const price of prices) {
      await crearObservacionPrecio({
        price,
        passengerId,
        driverId,
        vehicleId: vehicle.data.id,
        zones,
        center,
      });
    }
    await crearObservacionPrecio({
      price: 999,
      passengerId,
      driverId,
      vehicleId: vehicle.data.id,
      zones,
      center,
      estado: 'cancelado',
    });
    await crearObservacionPrecio({
      price: 1000,
      passengerId,
      driverId,
      vehicleId: vehicle.data.id,
      zones,
      center,
      pagosConfirmados: false,
    });

    const { data, error } = await driver.rpc('obtener_rango_precio', {
      p_zona_origen_id: zones[0],
      p_zona_destino_id: zones[1],
      p_tipo_vehiculo: 'mototaxi',
    });
    expect(error).toBeNull();
    const range = Array.isArray(data) ? data[0] : data;
    expect(Number(range?.cantidad_observaciones)).toBe(10);
    expect(Number(range?.mediana)).toBe(50);
    expect(Number(range?.minimo)).toBe(30);
    expect(Number(range?.maximo)).toBe(100);
    expect(range?.estado_rango).toBe('RANGO_PRELIMINAR');
  });

  it('acepta solo capacidad 2 o 3 para mototaxi y deja las demás configuraciones intactas', async () => {
    const driver = await getTestClient('chofer_a');
    const twoSeats = await crearVehiculoChofer(2);
    const threeSeats = await crearVehiculoChofer(3);
    expect(twoSeats.error).toBeNull();
    expect(threeSeats.error).toBeNull();

    const invalidOne = await driver.rpc('registrar_vehiculo_chofer', {
      p_region_id: serviceRegionId,
      p_tipo: 'mototaxi',
      p_placa: `TST${suffix()}`,
      p_chasis: null,
      p_capacidad_plazas: 1,
      p_tipo_relacion: 'solo_yo',
      p_foto_unidad: 'https://fixture.local/fotos/unidad.jpg',
      p_foto_chasis: null,
      p_numero_economico: null,
      p_color: 'Azul',
    });
    const invalidFour = await driver.rpc('registrar_vehiculo_chofer', {
      p_region_id: serviceRegionId,
      p_tipo: 'mototaxi',
      p_placa: `TST${suffix()}`,
      p_chasis: null,
      p_capacidad_plazas: 4,
      p_tipo_relacion: 'solo_yo',
      p_foto_unidad: 'https://fixture.local/fotos/unidad.jpg',
      p_foto_chasis: null,
      p_numero_economico: null,
      p_color: 'Azul',
    });
    expect(invalidOne.error?.code).toBe('22023');
    expect(invalidOne.error?.message).toContain('entre 2 y 3 plazas');
    expect(invalidFour.error?.code).toBe('22023');
    expect(invalidFour.error?.message).toContain('entre 2 y 3 plazas');

    const unchanged = await queryAsServiceRole(
      `SELECT capacidad_minima_plazas, capacidad_maxima_plazas
       FROM public.configuracion_capacidad_regional
       WHERE region_id = $1 AND tipo_vehiculo = 'moto' AND vigente_hasta IS NULL`,
      [serviceRegionId],
    );
    expect(unchanged.rows[0]).toMatchObject({
      capacidad_minima_plazas: 1,
      capacidad_maxima_plazas: 2,
    });
  });
});
