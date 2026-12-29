import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { closePool, getTestProfile, queryAsServiceRole } from '../helpers/pg-direct';
import { getTestClient, TEST_USERS } from '../helpers/rls-auth';

type UserKey = keyof typeof TEST_USERS;
type TestClient = Awaited<ReturnType<typeof getTestClient>>;

const createdMandadoIds: string[] = [];
const createdMovementIds: string[] = [];
const createdTurnIds: string[] = [];
const createdVehicleIds: string[] = [];
let driverId = '';
let regionId = '';
let zones: [string, string] = ['', ''];
let vehicleId = '';
let turnId = '';
let commerceId = '';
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
  if (createdTurnIds.length) {
    await queryAsServiceRole('DELETE FROM public.turnos_chofer WHERE id = ANY($1::uuid[])', [createdTurnIds]);
    createdTurnIds.length = 0;
  }
  if (createdVehicleIds.length) {
    await queryAsServiceRole('DELETE FROM public.vehiculos WHERE id = ANY($1::uuid[])', [createdVehicleIds]);
    createdVehicleIds.length = 0;
  }
});

afterAll(async () => {
  await closePool();
});

describe('Flujo local de mandados', () => {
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
