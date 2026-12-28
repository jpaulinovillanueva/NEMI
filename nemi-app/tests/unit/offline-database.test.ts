import 'fake-indexeddb/auto';
import { randomUUID } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDB } from 'idb';
import { OfflineDatabase } from '../../src/services/offline/database';

const databases: OfflineDatabase[] = [];

function createDatabase() {
  const database = new OfflineDatabase(`nemi-offline-test-${randomUUID()}`);
  databases.push(database);
  return database;
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const database of databases.splice(0)) database.cerrar();
});

describe('OfflineDatabase productiva', () => {
  it('guarda y recupera datos locales de solicitudes, viajes, pedidos, perfiles y mapas', async () => {
    const database = createDatabase();
    await database.guardarSolicitud({ id: 'request-1', estado: 'pendiente' });
    await database.guardarViaje({ id: 'ride-1', estado: 'asignado' });
    await database.guardarPedido({ id: 'order-1', estado: 'pendiente' });
    await database.guardarPerfil({ id: 'profile-1', nombre: 'Cuenta local' });
    await database.guardarMapaOffline('region-jona', { roads: ['route-1'] });

    await expect(database.obtenerSolicitudes()).resolves.toMatchObject([
      { id: 'request-1', estado_local: 'pendiente local' },
    ]);
    await expect(database.obtenerViajes()).resolves.toEqual([{ id: 'ride-1', estado: 'asignado' }]);
    await expect(database.obtenerPedidos()).resolves.toEqual([{ id: 'order-1', estado: 'pendiente' }]);
    await expect(database.obtenerPerfil('profile-1')).resolves.toEqual({ id: 'profile-1', nombre: 'Cuenta local' });
    await expect(database.obtenerMapaOffline('region-jona')).resolves.toMatchObject({
      region_id: 'region-jona',
      datos: { roads: ['route-1'] },
    });
  });

  it('persiste operaciones reales con estado pendiente local e identidad del usuario', async () => {
    const database = createDatabase();
    const operation = await database.agregarACola({
      usuarioId: 'passenger-a',
      tipo: 'crear',
      tabla: 'solicitudes_viaje',
      datos: { origen_referencia: 'casa' },
      idempotencyKey: 'trip-request-001',
    });

    expect(operation).toMatchObject({
      usuario_id: 'passenger-a',
      estado: 'pendiente_local',
      intentos: 0,
      idempotency_key: 'trip-request-001',
    });
    await expect(database.obtenerCola('passenger-a')).resolves.toEqual([operation]);
    await expect(database.obtenerCola('passenger-b')).resolves.toEqual([]);
  });

  it('lista operaciones confirmadas únicamente para el usuario propietario', async () => {
    const database = createDatabase();
    const passengerOperation = await database.agregarACola({
      usuarioId: 'passenger-a',
      tipo: 'actualizar',
      tabla: 'perfiles',
      datos: { nombre: 'Actualizado' },
      idempotencyKey: 'profile-update',
    });
    const otherPassengerOperation = await database.agregarACola({
      usuarioId: 'passenger-b',
      tipo: 'actualizar',
      tabla: 'perfiles',
      datos: { nombre: 'Otro' },
      idempotencyKey: 'profile-update',
    });
    await database.marcarComoSincronizado(passengerOperation.id);

    await expect(database.obtenerOperaciones('passenger-a')).resolves.toMatchObject([
      { id: passengerOperation.id, estado: 'confirmado' },
    ]);
    await expect(database.obtenerOperaciones('passenger-b')).resolves.toMatchObject([
      { id: otherPassengerOperation.id, estado: 'pendiente_local' },
    ]);
  });

  it('deduplica la misma clave por usuario, pero permite que otro usuario use esa clave', async () => {
    const database = createDatabase();
    const first = await database.agregarACola({
      usuarioId: 'passenger-a',
      tipo: 'crear',
      tabla: 'solicitudes_viaje',
      datos: { origen_referencia: 'primera' },
      idempotencyKey: 'shared-key',
    });
    const duplicate = await database.agregarACola({
      usuarioId: 'passenger-a',
      tipo: 'crear',
      tabla: 'solicitudes_viaje',
      datos: { origen_referencia: 'no debe reemplazar la primera' },
      idempotencyKey: 'shared-key',
    });
    const otherUser = await database.agregarACola({
      usuarioId: 'passenger-b',
      tipo: 'crear',
      tabla: 'solicitudes_viaje',
      datos: { origen_referencia: 'otra cuenta' },
      idempotencyKey: 'shared-key',
    });

    expect(duplicate.id).toBe(first.id);
    expect(duplicate.datos).toEqual({ origen_referencia: 'primera' });
    expect(otherUser.id).not.toBe(first.id);
    await expect(database.obtenerCola('passenger-a')).resolves.toHaveLength(1);
    await expect(database.obtenerCola('passenger-b')).resolves.toHaveLength(1);
  });

  it('retira del trabajo pendiente los elementos confirmados y actualiza errores/reintentos', async () => {
    const database = createDatabase();
    const item = await database.agregarACola({
      usuarioId: 'passenger-a',
      tipo: 'crear',
      tabla: 'solicitudes_viaje',
      datos: {},
      idempotencyKey: 'trip-request-state',
    });

    await database.actualizarEstado(item.id, 'error_reintentable', {
      intentos: 2,
      error: 'network unavailable',
    });
    expect(await database.obtenerCola('passenger-a')).toHaveLength(0);

    await database.actualizarEstado(item.id, 'pendiente_local');
    expect(await database.obtenerCola('passenger-a')).toHaveLength(1);
    const requeued = await database.obtenerCola('passenger-a');
    expect(requeued[0].error).toBeUndefined();
    await database.marcarComoSincronizado(item.id);
    expect(await database.obtenerCola('passenger-a')).toHaveLength(0);
  });

  it('devuelve false al actualizar una operación inexistente y limpia datos sensibles del usuario', async () => {
    const database = createDatabase();
    expect(await database.actualizarEstado('missing-item', 'error_definitivo')).toBe(false);
    await database.guardarSolicitud({ id: 'request-1' });
    await database.guardarViaje({ id: 'ride-1' });
    await database.guardarPedido({ id: 'order-1' });
    await database.guardarPerfil({ id: 'profile-1', email: 'synthetic@nemi.test' });
    await database.agregarACola({
      usuarioId: 'passenger-a',
      tipo: 'crear',
      tabla: 'solicitudes_viaje',
      datos: {},
      idempotencyKey: 'logout-cleanup',
    });
    await database.limpiar();

    await expect(database.obtenerSolicitudes()).resolves.toEqual([]);
    await expect(database.obtenerViajes()).resolves.toEqual([]);
    await expect(database.obtenerPedidos()).resolves.toEqual([]);
    await expect(database.obtenerPerfil('profile-1')).resolves.toBeUndefined();
    await expect(database.obtenerCola('passenger-a')).resolves.toEqual([]);
  });

  it('incluye errores reintentables en la cola solo cuando venció su backoff por usuario', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(10_000);
    const database = createDatabase();
    const item = await database.agregarACola({
      usuarioId: 'passenger-a',
      tipo: 'crear',
      tabla: 'solicitudes_viaje',
      datos: {},
      idempotencyKey: 'retry-window',
    });

    await database.actualizarEstado(item.id, 'error_reintentable', {
      intentos: 2,
      error: 'network unavailable',
    });
    await expect(database.obtenerCola('passenger-a')).resolves.toEqual([]);
    await expect(database.obtenerCola('passenger-b')).resolves.toEqual([]);
    now.mockReturnValue(11_999);
    await expect(database.obtenerCola('passenger-a')).resolves.toEqual([]);
    now.mockReturnValue(12_000);
    await expect(database.obtenerCola('passenger-a')).resolves.toMatchObject([
      { id: item.id, estado: 'error_reintentable', intentos: 2 },
    ]);
  });

  it('mantiene la cola en IndexedDB al reabrir el mismo almacén', async () => {
    const name = `nemi-offline-test-${randomUUID()}`;
    const firstDatabase = new OfflineDatabase(name);
    databases.push(firstDatabase);
    const item = await firstDatabase.agregarACola({
      usuarioId: 'passenger-a',
      tipo: 'crear',
      tabla: 'solicitudes_viaje',
      datos: { destino_referencia: 'trabajo' },
      idempotencyKey: 'trip-request-persistent',
    });
    firstDatabase.cerrar();

    const reopenedDatabase = new OfflineDatabase(name);
    databases.push(reopenedDatabase);
    await expect(reopenedDatabase.obtenerCola('passenger-a')).resolves.toEqual([item]);
  });

  it('preserva operaciones heredadas sin identidad sin hacerlas procesables', async () => {
    const name = `nemi-offline-legacy-${randomUUID()}`;
    const legacy = await openDB(name, 1, {
      upgrade(database) {
        database.createObjectStore('cola_sincronizacion', { keyPath: 'id' });
      },
    });
    await legacy.put('cola_sincronizacion', {
      id: 'legacy-operation',
      estado: 'pendiente_local',
      datos: { solicitud_id: 'request-1' },
    });
    legacy.close();

    const upgraded = new OfflineDatabase(name);
    databases.push(upgraded);
    await expect(upgraded.obtenerCola('passenger-a')).resolves.toEqual([]);

    const persisted = await openDB(name);
    await expect(persisted.get('cola_sincronizacion', 'legacy-operation')).resolves.toMatchObject({
      id: 'legacy-operation',
      estado: 'pendiente_local',
    });
    persisted.close();
  });
});
