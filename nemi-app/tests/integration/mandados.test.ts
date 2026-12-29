import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closePool, getTestProfile, queryAsServiceRole } from '../helpers/pg-direct';
import { getAnonTestClient, getTestClient, TEST_USERS } from '../helpers/rls-auth';

type UserKey = keyof typeof TEST_USERS;
type TestClient = Awaited<ReturnType<typeof getTestClient>>;

const createdMandadoIds: string[] = [];
const createdMovementIds: string[] = [];
const createdOrderIds: string[] = [];
const createdTurnIds: string[] = [];
const createdVehicleIds: string[] = [];
let driverId = '';
let regionId = '';
let zones: [string, string] = ['', ''];
let vehicleId = '';
let turnId = '';
let commerceId = '';
let commerceName = '';
let originalCommerceOpen = true;
let center = { lat: 0, lng: 0 };

function row<T>(data: T | T[] | null): T | null {
  return Array.isArray(data) ? data[0] ?? null : data;
}

async function roleId(
  userKey: UserKey,
  table: 'pasajeros' | 'choferes' | 'comercios',
): Promise<string> {
  const profile = await getTestProfile(userKey);
  const result = await queryAsServiceRole(
    `SELECT id FROM public.${table} WHERE perfil_id = $1`,
    [profile.id],
  );
  if (result.rows.length !== 1) throw new Error(`Fixture ${userKey} no tiene fila en ${table}.`);
  return result.rows[0].id as string;
}

async function crearMandado(
  client: TestClient,
  options: {
    tipo?: 'solo_llevar' | 'compra_adelanto' | 'compra_chofer';
    metodo?: 'no_aplica' | 'transferencia_comercio' | 'efectivo_adelantado' | 'chofer_pone';
    monto?: number | null;
    comercioId?: string | null;
    comercioNombre?: string | null;
    key?: string;
    descripcion?: string;
  } = {},
): Promise<{ id: string }> {
  const type = options.tipo ?? 'solo_llevar';
  const method = options.metodo ?? (type === 'solo_llevar' ? 'no_aplica' : 'efectivo_adelantado');
  const { data, error } = await client.rpc('crear_mandado', {
    p_region_id: regionId,
    p_zona_origen_id: zones[0],
    p_zona_destino_id: zones[1],
    p_origen_lat: center.lat,
    p_origen_lng: center.lng,
    p_origen_referencia: 'Punto de recolección de prueba',
    p_destino_lat: center.lat + 0.01,
    p_destino_lng: center.lng + 0.01,
    p_destino_referencia: 'Punto de entrega de prueba',
    p_tipo_mandado: type,
    p_descripcion: options.descripcion ?? 'Encargo de prueba',
    p_pago_mercancia_metodo: method,
    p_monto_mercancia_estimado: options.monto ?? null,
    p_comercio_id: options.comercioId ?? null,
    p_comercio_nombre: options.comercioNombre ?? (type === 'solo_llevar' ? null : 'Comercio fixture'),
    p_idempotency_key: options.key ?? `mandado-${randomUUID()}`,
  });
  if (error) throw error;
  const mandate = row(data);
  if (!mandate?.id) throw new Error('La RPC no devolvió el mandado creado.');
  createdMandadoIds.push(mandate.id as string);
  return { id: mandate.id as string };
}

async function transicionar(
  client: TestClient,
  id: string,
  accion: string,
  options: Record<string, unknown> = {},
) {
  return client.rpc('transicionar_mandado', {
    p_mandado_id: id,
    p_accion: accion,
    p_precio_mandado: null,
    p_monto_mercancia: null,
    p_pago_mandado_estado: null,
    p_motivo: null,
    p_foto_url: null,
    p_cambio_entregado: null,
    ...options,
  });
}

async function proponerYConfirmar(
  passenger: TestClient,
  driver: TestClient,
  id: string,
  price = 75,
) {
  const proposal = await transicionar(driver, id, 'proponer_precio', {
    p_precio_mandado: price,
  });
  expect(proposal.error).toBeNull();
  const confirmation = await transicionar(passenger, id, 'aceptar_precio');
  expect(confirmation.error).toBeNull();
}

beforeEach(async () => {
  commerceId = '';
  const driverProfile = await getTestProfile('chofer_b');
  const passengerProfile = await getTestProfile('pasajero_a');
  if (driverProfile.region_id !== passengerProfile.region_id) {
    throw new Error('Los fixtures operativos deben compartir región sin cambiar configuración territorial.');
  }
  regionId = driverProfile.region_id;
  const zoneResult = await queryAsServiceRole(
    `SELECT id FROM public.zonas
     WHERE region_id = $1 AND activa AND operativa
     ORDER BY nombre LIMIT 2`,
    [regionId],
  );
  if (zoneResult.rows.length < 2) throw new Error('La región de prueba necesita dos zonas operativas.');
  zones = [zoneResult.rows[0].id as string, zoneResult.rows[1].id as string];

  const centerResult = await queryAsServiceRole(
    'SELECT lat_centro, lng_centro FROM public.regiones WHERE id = $1',
    [regionId],
  );
  if (centerResult.rows.length !== 1) throw new Error('No se encontró el centro de la región de prueba.');
  center = {
    lat: Number(centerResult.rows[0].lat_centro),
    lng: Number(centerResult.rows[0].lng_centro),
  };

  const driver = await getTestClient('chofer_b');
  driverId = await roleId('chofer_b', 'choferes');
  const vehicleSuffix = randomUUID().replace(/-/g, '').slice(0, 10).toUpperCase();
  const vehicleResult = await driver.rpc('registrar_vehiculo_chofer', {
    p_region_id: regionId,
    p_tipo: 'mototaxi',
    p_placa: `TST${vehicleSuffix}`,
    p_chasis: null,
    p_capacidad_plazas: 2,
    p_tipo_relacion: 'solo_yo',
    p_foto_unidad: 'https://fixture.local/fotos/unidad.jpg',
    p_foto_chasis: null,
    p_numero_economico: null,
    p_color: 'Azul',
  });
  if (vehicleResult.error) throw vehicleResult.error;
  const vehicle = row(vehicleResult.data);
  if (!vehicle?.id) throw new Error('No se pudo crear el vehículo fixture.');
  vehicleId = vehicle.id as string;
  createdVehicleIds.push(vehicleId);

  turnId = randomUUID();
  createdTurnIds.push(turnId);
  await queryAsServiceRole(
    `INSERT INTO public.turnos_chofer (
       id, chofer_id, vehiculo_id, estado, inicio, acepta_pasajeros, acepta_mandados
     ) VALUES ($1, $2, $3, 'activo', now(), true, true)`,
    [turnId, driverId, vehicleId],
  );
  commerceId = await roleId('comercio_a', 'comercios');
  const commerceResult = await queryAsServiceRole(
    'SELECT nombre_establecimiento, abierto FROM public.comercios WHERE id = $1',
    [commerceId],
  );
  if (commerceResult.rows.length !== 1) throw new Error('No se encontró el comercio fixture.');
  commerceName = commerceResult.rows[0].nombre_establecimiento as string;
  originalCommerceOpen = commerceResult.rows[0].abierto as boolean;
});

afterEach(async () => {
  if (createdMovementIds.length) {
    await queryAsServiceRole(
      `DELETE FROM public.movimientos_comision
       WHERE servicio_tipo = 'mandado' AND servicio_id = ANY($1::uuid[])`,
      [createdMovementIds],
    );
    createdMovementIds.length = 0;
  }
  if (createdMandadoIds.length) {
    await queryAsServiceRole('DELETE FROM public.mandados WHERE id = ANY($1::uuid[])', [createdMandadoIds]);
    createdMandadoIds.length = 0;
  }
  if (createdOrderIds.length) {
    await queryAsServiceRole('DELETE FROM public.pedidos WHERE id = ANY($1::uuid[])', [createdOrderIds]);
    createdOrderIds.length = 0;
  }
  if (createdTurnIds.length) {
    await queryAsServiceRole('DELETE FROM public.turnos_chofer WHERE id = ANY($1::uuid[])', [createdTurnIds]);
    createdTurnIds.length = 0;
  }
  if (createdVehicleIds.length) {
    await queryAsServiceRole('DELETE FROM public.vehiculos WHERE id = ANY($1::uuid[])', [createdVehicleIds]);
    createdVehicleIds.length = 0;
  }
  if (commerceId) {
    await queryAsServiceRole(
      'UPDATE public.comercios SET abierto = $2 WHERE id = $1',
      [commerceId, originalCommerceOpen],
    );
  }
});

afterAll(async () => {
  await closePool();
});

describe('Flujo local de mandados', () => {
  it('limita la referencia al chofer elegible y registra calificaciones de clientes con etiquetas verificables', async () => {
    const passenger = await getTestClient('pasajero_a');
    const otherPassenger = await getTestClient('pasajero_b');
    const driver = await getTestClient('chofer_b');
    const commerce = await getTestClient('comercio_a');
    const anonymous = getAnonTestClient();
    const mandate = await crearMandado(passenger, { descripcion: 'Encargo para referencia' });
    const newClientProfile = await getTestProfile('pasajero_b');
    const referenceMandateId = randomUUID();
    await queryAsServiceRole(
      `INSERT INTO public.mandados (
         id, region_id, cliente_id, tipo_mandado, descripcion,
         zona_origen_id, origen_lat, origen_lng, origen_referencia,
         zona_destino_id, destino_lat, destino_lng, destino_referencia,
         pago_mercancia_metodo, pago_mercancia_estado, compra_estado, idempotency_key
       ) VALUES (
         $1, $2, $3, 'solo_llevar', 'Encargo para cliente nuevo',
         $4, $5, $6, 'Punto de recolección de prueba',
         $7, $8, $9, 'Punto de entrega de prueba',
         'no_aplica', 'no_aplica', 'no_aplica', $10
       )`,
      [
        referenceMandateId,
        regionId,
        newClientProfile.id,
        zones[0],
        center.lat,
        center.lng,
        zones[1],
        center.lat + 0.01,
        center.lng + 0.01,
        `referencia-${randomUUID()}`,
      ],
    );
    createdMandadoIds.push(referenceMandateId);

    const referenceResult = await driver.rpc('obtener_referencia_cliente_para_mandado', {
      p_mandado_id: referenceMandateId,
    });
    expect(referenceResult.error).toBeNull();
    const initialReference = row(referenceResult.data);
    expect(initialReference).toMatchObject({
      nombre: expect.any(String),
      es_nuevo: true,
      servicios_completados: 0,
      promedio_estrellas: null,
      paga_completo: 0,
      pago_tarde: 0,
      no_pago: 0,
    });
    expect(Object.keys(initialReference ?? {}).sort()).toEqual([
      'cancelaciones_cliente',
      'es_nuevo',
      'no_pago',
      'nombre',
      'paga_completo',
      'pago_tarde',
      'promedio_estrellas',
      'servicios_completados',
      'ultimo_servicio',
    ]);

    for (const unauthorized of [passenger, otherPassenger, commerce, anonymous]) {
      const denied = await unauthorized.rpc('obtener_referencia_cliente_para_mandado', {
        p_mandado_id: referenceMandateId,
      });
      expect(denied.error).not.toBeNull();
      expect(denied.data).toBeNull();
    }

    await queryAsServiceRole(
      "UPDATE public.turnos_chofer SET estado = 'finalizado', fin = now() WHERE id = $1",
      [turnId],
    );
    const driverWithoutMandadoTurn = await driver.rpc('obtener_referencia_cliente_para_mandado', {
      p_mandado_id: referenceMandateId,
    });
    expect(driverWithoutMandadoTurn.error).not.toBeNull();
    await queryAsServiceRole(
      "UPDATE public.turnos_chofer SET estado = 'activo', fin = NULL WHERE id = $1",
      [turnId],
    );

    const prematureRating = await driver.rpc('calificar_mandado', {
      p_mandado_id: mandate.id,
      p_puntuacion: 4,
      p_etiqueta_pago: 'no_pago',
    });
    expect(prematureRating.error).not.toBeNull();

    await proponerYConfirmar(passenger, driver, mandate.id);
    expect((await transicionar(driver, mandate.id, 'recogido')).error).toBeNull();
    expect((await transicionar(driver, mandate.id, 'en_camino')).error).toBeNull();
    expect((await transicionar(driver, mandate.id, 'entregado', {
      p_pago_mandado_estado: 'no_pagado',
      p_motivo: 'El cliente no tenía efectivo',
    })).error).toBeNull();

    const wrongPaymentTag = await driver.rpc('calificar_mandado', {
      p_mandado_id: mandate.id,
      p_puntuacion: 2,
      p_etiqueta_pago: 'paga_completo',
    });
    expect(wrongPaymentTag.error?.code).toBe('22023');

    const driverRating = await driver.rpc('calificar_mandado', {
      p_mandado_id: mandate.id,
      p_puntuacion: 2,
      p_etiqueta_pago: 'no_pago',
    });
    expect(driverRating.error).toBeNull();
    const duplicateDriverRating = await driver.rpc('calificar_mandado', {
      p_mandado_id: mandate.id,
      p_puntuacion: 5,
      p_etiqueta_pago: 'no_pago',
    });
    expect(duplicateDriverRating.error).not.toBeNull();

    const customerRating = await passenger.rpc('calificar_mandado', {
      p_mandado_id: mandate.id,
      p_puntuacion: 5,
      p_etiqueta_pago: null,
    });
    expect(customerRating.error).toBeNull();
    const unrelatedRating = await otherPassenger.rpc('calificar_mandado', {
      p_mandado_id: mandate.id,
      p_puntuacion: 5,
      p_etiqueta_pago: null,
    });
    expect(unrelatedRating.error).not.toBeNull();
    const merchantRating = await commerce.rpc('calificar_mandado', {
      p_mandado_id: mandate.id,
      p_puntuacion: 5,
      p_etiqueta_pago: null,
    });
    expect(merchantRating.error).not.toBeNull();

    const paidMandate = await crearMandado(passenger, { descripcion: 'Encargo pagado para referencia' });
    await proponerYConfirmar(passenger, driver, paidMandate.id);
    expect((await transicionar(driver, paidMandate.id, 'recogido')).error).toBeNull();
    expect((await transicionar(driver, paidMandate.id, 'en_camino')).error).toBeNull();
    expect((await transicionar(driver, paidMandate.id, 'entregado', {
      p_pago_mandado_estado: 'pagado',
    })).error).toBeNull();
    createdMovementIds.push(paidMandate.id);

    const wrongPaidTag = await driver.rpc('calificar_mandado', {
      p_mandado_id: paidMandate.id,
      p_puntuacion: 4,
      p_etiqueta_pago: 'no_pago',
    });
    expect(wrongPaidTag.error?.code).toBe('22023');
    const paidDriverRating = await driver.rpc('calificar_mandado', {
      p_mandado_id: paidMandate.id,
      p_puntuacion: 4,
      p_etiqueta_pago: 'pago_tarde',
    });
    expect(paidDriverRating.error).toBeNull();

    const updatedReference = await driver.rpc('obtener_referencia_cliente_para_mandado', {
      p_mandado_id: mandate.id,
    });
    expect(updatedReference.error).toBeNull();
    const finalReference = row(updatedReference.data);
    expect(finalReference).toMatchObject({
      es_nuevo: false,
      no_pago: 1,
      pago_tarde: 1,
    });
    expect(finalReference?.servicios_completados).toBeGreaterThanOrEqual(1);
  });

  it('valida configuración, reintentos idempotentes y datos mínimos expuestos en solicitudes abiertas', async () => {
    const passenger = await getTestClient('pasajero_a');
    const driver = await getTestClient('chofer_b');
    const otherPassenger = await getTestClient('pasajero_b');
    const commerce = await getTestClient('comercio_a');

    const { data: configData, error: configError } = await passenger.rpc(
      'obtener_config_mandados_region',
      { p_region_id: regionId },
    );
    expect(configError).toBeNull();
    const config = row(configData);
    expect(config).toMatchObject({
      permitir_mandados: true,
      permitir_compra_adelanto: true,
      permitir_compra_chofer: true,
      permitir_transferencia_comercio: true,
      monto_maximo_compra_chofer: 500,
    });

    const key = `idempotencia-${randomUUID()}`;
    const first = await crearMandado(passenger, { key, descripcion: 'Encargo idempotente' });
    const replay = await crearMandado(passenger, { key, descripcion: 'Encargo idempotente' });
    expect(replay.id).toBe(first.id);
    const conflict = await crearMandado(passenger, { key, descripcion: 'Otro encargo' }).catch(error => error);
    expect(conflict.code).toBe('P0003');

    const { data: available, error: availableError } = await driver.rpc('listar_mandados_disponibles');
    expect(availableError).toBeNull();
    const openMandate = (available as Array<Record<string, unknown>>).find(item => item.id === first.id);
    expect(openMandate).toBeDefined();
    expect(openMandate).not.toHaveProperty('cliente_id');
    expect(openMandate).not.toHaveProperty('origen_lat');
    expect(openMandate).not.toHaveProperty('origen_referencia');
    expect(openMandate).not.toHaveProperty('telefono');

    const directDriverRead = await driver.from('mandados').select('*').eq('id', first.id);
    expect(directDriverRead.error).toBeNull();
    expect(directDriverRead.data).toEqual([]);
    const directOtherPassengerRead = await otherPassenger.from('mandados').select('*').eq('id', first.id);
    expect(directOtherPassengerRead.error).toBeNull();
    expect(directOtherPassengerRead.data).toEqual([]);
    const directCommerceRead = await commerce.from('mandados').select('*').eq('id', first.id);
    expect(directCommerceRead.error).toBeNull();
    expect(directCommerceRead.data).toEqual([]);
  });

  it('muestra comercios cerrados, bloquea compras nuevas y permite continuar mandados ya aceptados', async () => {
    const passenger = await getTestClient('pasajero_a');
    const driver = await getTestClient('chofer_b');
    const commerce = await getTestClient('comercio_a');
    const existing = await crearMandado(passenger, {
      tipo: 'compra_adelanto',
      metodo: 'transferencia_comercio',
      monto: 100,
      comercioId: commerceId,
      descripcion: 'Mandado aceptado antes del cierre',
    });
    const transferConfirmation = await commerce.rpc('confirmar_transferencia_mandado', {
      p_mandado_id: existing.id,
    });
    expect(transferConfirmation.error).toBeNull();
    await proponerYConfirmar(passenger, driver, existing.id);
    expect((await transicionar(driver, existing.id, 'confirmar_monto_compra', {
      p_monto_mercancia: 100,
    })).error).toBeNull();
    expect((await transicionar(passenger, existing.id, 'confirmar_compra')).error).toBeNull();

    const newOrder = await commerce.from('pedidos').insert({
      comercio_id: commerceId,
      cliente_nombre: 'Cliente de prueba',
      cliente_telefono: '5550100',
      cliente_lat: center.lat,
      cliente_lng: center.lng,
      cliente_referencia: 'Centro',
      articulos: [{ nombre: 'Producto de prueba', cantidad: 1, precio: 50 }],
      total_pedido: 50,
      estado: 'pendiente',
      metodo_pago: 'efectivo',
    }).select('id').single();
    if (newOrder.error) throw newOrder.error;
    if (!newOrder.data?.id) throw new Error('No se pudo crear el pedido abierto de prueba.');
    const orderId = newOrder.data.id as string;
    createdOrderIds.push(orderId);
    const confirmedOrder = await commerce.from('pedidos')
      .update({ estado: 'confirmado' })
      .eq('id', orderId)
      .eq('estado', 'pendiente')
      .select('estado')
      .maybeSingle();
    expect(confirmedOrder.error).toBeNull();
    expect(confirmedOrder.data?.estado).toBe('confirmado');

    await queryAsServiceRole(
      'UPDATE public.comercios SET abierto = false WHERE id = $1',
      [commerceId],
    );

    const catalog = await passenger.rpc('listar_comercios_mandados', { p_region_id: regionId });
    expect(catalog.error).toBeNull();
    const closedCommerce = (catalog.data as Array<Record<string, unknown>>)
      .find(item => item.id === commerceId);
    expect(closedCommerce).toMatchObject({
      abierto: false,
      horario_apertura: expect.any(String),
      horario_cierre: expect.any(String),
    });

    const rejectedPurchase = await crearMandado(passenger, {
      tipo: 'compra_adelanto',
      metodo: 'efectivo_adelantado',
      monto: 100,
      comercioId: commerceId,
    }).catch(error => error);
    expect(rejectedPurchase.code).toBe('P0001');
    expect(rejectedPurchase.message).toContain('cerrado');

    const rejectedManualPurchase = await crearMandado(passenger, {
      tipo: 'compra_adelanto',
      metodo: 'efectivo_adelantado',
      monto: 100,
      comercioNombre: commerceName,
    }).catch(error => error);
    expect(rejectedManualPurchase.code).toBe('P0001');
    expect(rejectedManualPurchase.message).toContain('cerrado');

    const rejectedOrder = await commerce.from('pedidos').insert({
      comercio_id: commerceId,
      cliente_nombre: 'Cliente de prueba',
      cliente_telefono: '5550100',
      cliente_lat: center.lat,
      cliente_lng: center.lng,
      cliente_referencia: 'Centro',
      articulos: [{ nombre: 'Producto de prueba', cantidad: 1, precio: 50 }],
      total_pedido: 50,
      estado: 'pendiente',
      metodo_pago: 'efectivo',
    });
    expect(rejectedOrder.error?.code).toBe('P0001');
    expect(rejectedOrder.error?.message).toContain('cerrado');

    const continuedOrder = await commerce.from('pedidos')
      .update({ estado: 'preparando' })
      .eq('id', orderId)
      .eq('estado', 'confirmado')
      .select('estado')
      .maybeSingle();
    expect(continuedOrder.error).toBeNull();
    expect(continuedOrder.data?.estado).toBe('preparando');
    expect((await transicionar(driver, existing.id, 'recogido')).error).toBeNull();
    expect((await transicionar(driver, existing.id, 'en_camino')).error).toBeNull();
  });

  it('cierra solo llevar como pagado con un movimiento de comisión y bloquea un segundo servicio activo', async () => {
    const passenger = await getTestClient('pasajero_a');
    const driver = await getTestClient('chofer_b');
    const first = await crearMandado(passenger);
    await proponerYConfirmar(passenger, driver, first.id, 80);

    const passengerRoleId = (await getTestProfile('pasajero_a')).id;
    const contact = await driver.rpc('obtener_contacto_mandado', { p_mandado_id: first.id });
    expect(contact.error).toBeNull();
    expect(row(contact.data)).toMatchObject({ nombre: expect.any(String), telefono: expect.any(String) });
    const beforeAcceptDirect = await driver.from('mandados').select('*').eq('id', first.id).single();
    expect(beforeAcceptDirect.error).toBeNull();
    expect(beforeAcceptDirect.data?.cliente_id).toBe(passengerRoleId);

    const second = await crearMandado(passenger, { descripcion: 'Segundo encargo' });
    const secondProposal = await transicionar(driver, second.id, 'proponer_precio', {
      p_precio_mandado: 95,
    });
    expect(secondProposal.error).toBeNull();
    const secondAcceptance = await transicionar(passenger, second.id, 'aceptar_precio');
    expect(secondAcceptance.error?.message).toContain('otro servicio activo');

    const picked = await transicionar(driver, first.id, 'recogido');
    expect(picked.error).toBeNull();
    const onRoute = await transicionar(driver, first.id, 'en_camino');
    expect(onRoute.error).toBeNull();
    const delivered = await transicionar(driver, first.id, 'entregado', {
      p_pago_mandado_estado: 'pagado',
    });
    expect(delivered.error).toBeNull();
    const repeated = await transicionar(driver, first.id, 'entregado', {
      p_pago_mandado_estado: 'pagado',
    });
    expect(repeated.error).not.toBeNull();

    const movement = await queryAsServiceRole(
      `SELECT count(*)::int AS count, sum(monto_simulado + monto_cobrable) AS cuota
       FROM public.movimientos_comision
       WHERE servicio_tipo = 'mandado' AND servicio_id = $1`,
      [first.id],
    );
    createdMovementIds.push(first.id);
    expect(movement.rows[0].count).toBe(1);
    expect(Number(movement.rows[0].cuota)).toBe(1);
  });

  it('separa transferencia a comercio y dinero del chofer, exige confirmación del monto y no cobra cancelados o no pagados', async () => {
    const passenger = await getTestClient('pasajero_a');
    const driver = await getTestClient('chofer_b');
    const commerce = await getTestClient('comercio_a');

    const transfer = await crearMandado(passenger, {
      tipo: 'compra_adelanto',
      metodo: 'transferencia_comercio',
      monto: 120,
      comercioId: commerceId,
    });
    const merchantList = await commerce.rpc('listar_transferencias_mandados_comercio');
    expect(merchantList.error).toBeNull();
    const merchantRow = (merchantList.data as Array<Record<string, unknown>>)
      .find(item => item.id === transfer.id);
    expect(merchantRow).toBeDefined();
    expect(merchantRow).not.toHaveProperty('cliente_id');
    expect(merchantRow).not.toHaveProperty('telefono');
    const merchantConfirmation = await commerce.rpc('confirmar_transferencia_mandado', {
      p_mandado_id: transfer.id,
    });
    expect(merchantConfirmation.error).toBeNull();
    await proponerYConfirmar(passenger, driver, transfer.id, 70);
    const purchaseAmount = await transicionar(driver, transfer.id, 'confirmar_monto_compra', {
      p_monto_mercancia: 112,
    });
    expect(purchaseAmount.error).toBeNull();
    const cannotSkipConfirmation = await transicionar(driver, transfer.id, 'recogido');
    expect(cannotSkipConfirmation.error?.message).toContain('Confirma el monto de la compra');
    const clientConfirmation = await transicionar(passenger, transfer.id, 'confirmar_compra');
    expect(clientConfirmation.error).toBeNull();
    expect(clientConfirmation.data).toMatchObject({
      compra_estado: 'comprado',
      pago_mercancia_estado: 'confirmado_por_comercio',
    });
    expect((await transicionar(driver, transfer.id, 'recogido')).error).toBeNull();
    expect((await transicionar(driver, transfer.id, 'en_camino')).error).toBeNull();
    const transferDelivered = await transicionar(driver, transfer.id, 'entregado', {
      p_pago_mandado_estado: 'pagado',
    });
    expect(transferDelivered.error).toBeNull();

    const driverPaidPurchase = await crearMandado(passenger, {
      tipo: 'compra_chofer',
      metodo: 'chofer_pone',
      monto: 250,
      comercioNombre: 'Tienda externa fixture',
    });
    await proponerYConfirmar(passenger, driver, driverPaidPurchase.id, 65);
    const actualAmount = await transicionar(driver, driverPaidPurchase.id, 'confirmar_monto_compra', {
      p_monto_mercancia: 240,
    });
    expect(actualAmount.error).toBeNull();
    expect((await transicionar(passenger, driverPaidPurchase.id, 'confirmar_compra')).error).toBeNull();
    expect((await transicionar(driver, driverPaidPurchase.id, 'recogido')).error).toBeNull();
    expect((await transicionar(driver, driverPaidPurchase.id, 'en_camino')).error).toBeNull();
    expect((await transicionar(driver, driverPaidPurchase.id, 'entregado', {
      p_pago_mandado_estado: 'pagado',
    })).error).toBeNull();

    const tooExpensive = await crearMandado(passenger, {
      tipo: 'compra_chofer',
      metodo: 'chofer_pone',
      monto: 501,
      comercioNombre: 'Tienda externa fixture',
    }).catch(error => error);
    expect(tooExpensive.code).toBe('P0001');

    const canceled = await crearMandado(passenger, { descripcion: 'Cancelación antes de recoger' });
    await proponerYConfirmar(passenger, driver, canceled.id, 55);
    expect((await transicionar(passenger, canceled.id, 'cancelar', {
      p_motivo: 'Cambio de planes',
    })).error).toBeNull();

    const unpaid = await crearMandado(passenger, { descripcion: 'Entrega sin pago fixture' });
    await proponerYConfirmar(passenger, driver, unpaid.id, 40);
    expect((await transicionar(driver, unpaid.id, 'recogido')).error).toBeNull();
    expect((await transicionar(driver, unpaid.id, 'en_camino')).error).toBeNull();
    expect((await transicionar(driver, unpaid.id, 'entregado', {
      p_pago_mandado_estado: 'no_pagado',
      p_motivo: 'El cliente no tenía efectivo',
    })).error).toBeNull();

    const movements = await queryAsServiceRole(
      `SELECT servicio_id FROM public.movimientos_comision
       WHERE servicio_tipo = 'mandado' AND servicio_id = ANY($1::uuid[])`,
      [[transfer.id, driverPaidPurchase.id, canceled.id, unpaid.id]],
    );
    createdMovementIds.push(transfer.id, driverPaidPurchase.id);
    expect(movements.rows.map(item => item.servicio_id).sort()).toEqual(
      [transfer.id, driverPaidPurchase.id].sort(),
    );
    const rows = await queryAsServiceRole(
      `SELECT tipo_mandado, precio_mandado, monto_mercancia_confirmado,
         pago_mercancia_estado, pago_mandado_estado
       FROM public.mandados WHERE id = ANY($1::uuid[])`,
      [[transfer.id, driverPaidPurchase.id]],
    );
    expect(rows.rows).toHaveLength(2);
    const transferRow = rows.rows.find(mandate => mandate.tipo_mandado === 'compra_adelanto');
    const driverPaidRow = rows.rows.find(mandate => mandate.tipo_mandado === 'compra_chofer');
    expect(Number(transferRow?.precio_mandado)).toBeGreaterThan(0);
    expect(Number(transferRow?.monto_mercancia_confirmado)).toBeGreaterThan(0);
    expect(transferRow?.pago_mercancia_estado).toBe('confirmado_por_comercio');
    expect(transferRow?.pago_mandado_estado).toBe('pagado');
    expect(Number(driverPaidRow?.precio_mandado)).toBeGreaterThan(0);
    expect(Number(driverPaidRow?.monto_mercancia_confirmado)).toBeGreaterThan(0);
    expect(driverPaidRow?.pago_mercancia_estado).toBe('pagado_al_entregar');
    expect(driverPaidRow?.pago_mandado_estado).toBe('pagado');
  });
});
