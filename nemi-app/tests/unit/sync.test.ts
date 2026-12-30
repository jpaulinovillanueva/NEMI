import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';

const { supabaseMock } = vi.hoisted(() => ({ supabaseMock: { from: vi.fn(), rpc: vi.fn() } }));
vi.mock('../../src/config/supabase', () => ({ supabase: supabaseMock }));

import { createSyncManager, executeQueuedOperation, type SyncDependencies } from '../../src/services/sync';
import { OfflineDatabase, type SyncQueueItem } from '../../src/services/offline/database';
import { queuePostgrestResponses } from '../helpers/postgrest-mock';

function createItem(overrides: Partial<SyncQueueItem> = {}): SyncQueueItem {
  return {
    id: 'user-a:key-1',
    usuario_id: 'user-a',
    tipo: 'crear',
    tabla: 'solicitudes_viaje',
    datos: { id: 'request-1' },
    idempotency_key: 'key-1',
    estado: 'pendiente_local',
    intentos: 0,
    creado_en: 0,
    actualizado_en: 0,
    ...overrides,
  };
}

function createHarness(items: SyncQueueItem[] = [createItem()]) {
  let online = true;
  let onlineHandler: (() => void) | null = null;
  const intervalCallback = vi.fn();
  const calls = { interval: 0, clearedIntervals: 0, listenerAdded: 0, listenerRemoved: 0 };
  const dependencies: SyncDependencies = {
    getSession: vi.fn(async () => ({ data: { session: { user: { id: 'user-a' } } }, error: null })),
    getQueue: vi.fn(async (userId: string) => items.filter(item => item.usuario_id === userId && item.estado === 'pendiente_local')),
    updateState: vi.fn(async (itemId, state, options) => {
      const item = items.find(value => value.id === itemId);
      if (!item) return false;
      item.estado = state;
      item.actualizado_en = Date.now();
      if (options?.intentos !== undefined) item.intentos = options.intentos;
      if (options?.error !== undefined) item.error = options.error;
      if (state === 'pendiente_local' && options?.error === undefined) delete item.error;
      return true;
    }),
    markSynced: vi.fn(async (itemId: string) => {
      const item = items.find(value => value.id === itemId);
      if (!item) return false;
      item.estado = 'confirmado';
      return true;
    }),
    execute: vi.fn(async () => ({ error: null })),
    isOnline: () => online,
    setInterval: vi.fn((callback: () => void) => {
      intervalCallback.mockImplementation(callback);
      calls.interval += 1;
      return 99;
    }),
    clearInterval: vi.fn(() => { calls.clearedIntervals += 1; }),
    setTimeout: (callback, delay) => window.setTimeout(callback, delay),
    clearTimeout: id => window.clearTimeout(id),
    addOnlineListener: vi.fn((callback: () => void) => {
      onlineHandler = callback;
      calls.listenerAdded += 1;
    }),
    removeOnlineListener: vi.fn(() => {
      onlineHandler = null;
      calls.listenerRemoved += 1;
    }),
    logError: vi.fn(),
  };

  return {
    items,
    dependencies,
    calls,
    setOnline(value: boolean) { online = value; },
    emitOnline() { onlineHandler?.(); },
    intervalCallback,
  };
}

const temporaryDatabases: OfflineDatabase[] = [];
beforeEach(() => vi.clearAllMocks());
afterEach(() => {
  vi.useRealTimers();
  temporaryDatabases.splice(0).forEach(database => database.cerrar());
});

describe('syncManager productivo', () => {
  it('no procesa cola offline ni intenta Auth mientras el dispositivo está sin conexión', async () => {
    const harness = createHarness();
    harness.setOnline(false);
    const manager = createSyncManager(harness.dependencies);

    await manager.sincronizar();

    expect(harness.dependencies.getSession).not.toHaveBeenCalled();
    expect(harness.dependencies.execute).not.toHaveBeenCalled();
  });

  it('procesa únicamente la cola del usuario autenticado y marca operaciones confirmadas', async () => {
    const items = [
      createItem({ id: 'user-a:key-1', usuario_id: 'user-a' }),
      createItem({ id: 'user-b:key-1', usuario_id: 'user-b' }),
    ];
    const harness = createHarness(items);
    const manager = createSyncManager(harness.dependencies);

    await manager.sincronizar();

    expect(harness.dependencies.getQueue).toHaveBeenCalledWith('user-a');
    expect(harness.dependencies.execute).toHaveBeenCalledTimes(1);
    expect(harness.dependencies.markSynced).toHaveBeenCalledWith('user-a:key-1');
    expect(items[0].estado).toBe('confirmado');
    expect(items[1].estado).toBe('pendiente_local');
  });

  it('no consulta cola si no hay sesión y registra errores de recuperación de sesión', async () => {
    const harness = createHarness();
    vi.mocked(harness.dependencies.getSession).mockResolvedValueOnce({
      data: { session: null },
      error: null,
    });
    const manager = createSyncManager(harness.dependencies);

    await manager.sincronizar();
    expect(harness.dependencies.getQueue).not.toHaveBeenCalled();

    vi.mocked(harness.dependencies.getSession).mockResolvedValueOnce({
      data: { session: null },
      error: { message: 'session refresh failed' },
    });
    await manager.sincronizar();
    expect(harness.dependencies.logError).toHaveBeenCalledWith(
      'Error recuperando sesión para sincronización:',
      { message: 'session refresh failed' },
    );
  });

  it('registra errores al leer la cola y omite elementos que no pudo reclamar', async () => {
    const harness = createHarness();
    const manager = createSyncManager(harness.dependencies);

    vi.mocked(harness.dependencies.getQueue).mockRejectedValueOnce(new Error('queue unavailable'));
    await manager.sincronizar();
    expect(harness.dependencies.logError).toHaveBeenCalledWith(
      'Error sincronizando cola offline:',
      expect.any(Error),
    );

    vi.mocked(harness.dependencies.updateState).mockResolvedValueOnce(false);
    await manager.sincronizar();
    expect(harness.dependencies.execute).not.toHaveBeenCalled();
  });

  it('registra errores si falla la reencolación tras el backoff', async () => {
    let retryCallback: (() => void) | undefined;
    const harness = createHarness();
    harness.dependencies.setTimeout = vi.fn((callback) => {
      retryCallback = callback;
      return 123;
    });
    harness.dependencies.clearTimeout = vi.fn();
    vi.mocked(harness.dependencies.execute).mockResolvedValueOnce({
      error: { message: 'network unavailable' },
    });
    const manager = createSyncManager(harness.dependencies);

    await manager.sincronizar();
    vi.mocked(harness.dependencies.updateState).mockRejectedValueOnce(new Error('cannot requeue'));
    retryCallback?.();
    await vi.waitFor(() => expect(harness.dependencies.logError).toHaveBeenCalledWith(
      'Error reencolando operación offline:',
      harness.items[0].id,
      expect.any(Error),
    ));
    manager.detener();
  });

  it('evita sincronizaciones simultáneas para la misma instancia', async () => {
    const harness = createHarness();
    let finish!: (value: { error: null }) => void;
    vi.mocked(harness.dependencies.execute).mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const manager = createSyncManager(harness.dependencies);

    const first = manager.sincronizar();
    await vi.waitFor(() => expect(harness.dependencies.execute).toHaveBeenCalledOnce());
    await manager.sincronizar();
    expect(harness.dependencies.execute).toHaveBeenCalledOnce();
    finish({ error: null });
    await first;
  });

  it('reintenta con backoff limitado y detiene los errores persistentes tras cinco intentos', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(0));
    const harness = createHarness();
    vi.mocked(harness.dependencies.execute).mockResolvedValue({ error: { message: 'network unavailable', status: 503 } });
    const manager = createSyncManager(harness.dependencies);

    await manager.sincronizar();
    expect(harness.items[0]).toMatchObject({ estado: 'error_reintentable', intentos: 1 });
    for (const [delay, expectedCalls] of [[1000, 2], [2000, 3], [4000, 4], [8000, 5]] as const) {
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(harness.dependencies.execute).toHaveBeenCalledTimes(expectedCalls - 1);
      await vi.advanceTimersByTimeAsync(1);
      expect(harness.dependencies.execute).toHaveBeenCalledTimes(expectedCalls);
      expect(harness.items[0].intentos).toBe(expectedCalls);
    }
    expect(harness.items[0]).toMatchObject({
      estado: 'error_definitivo',
      intentos: 5,
      error: 'network unavailable',
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(harness.dependencies.execute).toHaveBeenCalledTimes(5);
    manager.detener();
  });

  it('marca errores definitivos sin reintentar', async () => {
    vi.useFakeTimers();
    const harness = createHarness();
    vi.mocked(harness.dependencies.execute).mockResolvedValue({
      error: { code: '42501', message: 'permission denied' },
    });
    const manager = createSyncManager(harness.dependencies);

    await manager.sincronizar();
    expect(harness.items[0]).toMatchObject({ estado: 'error_definitivo', intentos: 1, error: 'permission denied' });
    await vi.advanceTimersByTimeAsync(20_000);
    expect(harness.dependencies.execute).toHaveBeenCalledOnce();
    manager.detener();
  });

  it('registra una sola escucha online y elimina intervalos, listener y timers al detenerse', async () => {
    vi.useFakeTimers();
    const harness = createHarness();
    const manager = createSyncManager(harness.dependencies);

    harness.setOnline(false);
    manager.iniciar(5000);
    manager.iniciar(5000);
    await Promise.resolve();
    expect(harness.calls.interval).toBe(1);
    expect(harness.calls.listenerAdded).toBe(1);
    expect(harness.dependencies.execute).not.toHaveBeenCalled();
    harness.setOnline(true);
    harness.emitOnline();
    await vi.waitFor(() => expect(harness.dependencies.execute).toHaveBeenCalledOnce());

    manager.detener();
    expect(harness.calls.clearedIntervals).toBe(1);
    expect(harness.calls.listenerRemoved).toBe(1);
  });

  it('permite detener el sincronizador antes de iniciarlo', () => {
    const harness = createHarness();
    const manager = createSyncManager(harness.dependencies);

    manager.detener();
    manager.detener();

    expect(harness.dependencies.clearInterval).not.toHaveBeenCalled();
    expect(harness.dependencies.removeOnlineListener).not.toHaveBeenCalled();
  });
});

describe('ejecución de operaciones offline', () => {
  it('inserta, actualiza sin reenviar id y elimina por id', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [
      { data: null, error: null },
      { data: null, error: null },
      { data: null, error: null },
    ]);

    await expect(executeQueuedOperation(createItem({ tipo: 'crear', datos: { nombre: 'Solicitud' } })))
      .resolves.toEqual({ data: null, error: null });
    await expect(executeQueuedOperation(createItem({ tipo: 'actualizar', datos: { id: 'row-1', nombre: 'Actualizada' } })))
      .resolves.toEqual({ data: null, error: null });
    await expect(executeQueuedOperation(createItem({ tipo: 'eliminar', datos: { id: 'row-1' } })))
      .resolves.toEqual({ data: null, error: null });

    expect(postgrest.calls).toContainEqual({ table: 'solicitudes_viaje', method: 'insert', args: [{ nombre: 'Solicitud' }] });
    expect(postgrest.calls).toContainEqual({ table: 'solicitudes_viaje', method: 'update', args: [{ nombre: 'Actualizada' }] });
    expect(postgrest.calls).toContainEqual({ table: 'solicitudes_viaje', method: 'delete', args: [] });
    expect(postgrest.calls).toContainEqual({ table: 'solicitudes_viaje', method: 'eq', args: ['id', 'row-1'] });
  });

  it('rechaza actualizaciones y eliminaciones sin identidad de fila', async () => {
    await expect(executeQueuedOperation(createItem({ tipo: 'actualizar', datos: { nombre: 'No ID' } })))
      .resolves.toMatchObject({ error: { code: '22023' } });
    await expect(executeQueuedOperation(createItem({ tipo: 'eliminar', datos: {} })))
      .resolves.toMatchObject({ error: { code: '22023' } });
  });

  it('reenvía una solicitud de viaje con la clave de idempotencia de la cola', async () => {
    supabaseMock.rpc.mockResolvedValue({ data: { id: 'request-1' }, error: null });
    const point = { lat: 13.7, lng: -89.2, referencia: 'Parque central' };

    await expect(executeQueuedOperation(createItem({
      tabla: 'rpc:crear_solicitud_viaje',
      idempotency_key: 'travel-key',
      datos: {
        regionId: 'region-1',
        zonaOrigenId: 'zone-1',
        zonaDestinoId: null,
        origen: point,
        destino: { ...point, referencia: 'Mercado' },
        plazasOcupadas: 2,
        bebesSinPlaza: 1,
      },
    }))).resolves.toEqual({ error: null });

    expect(supabaseMock.rpc).toHaveBeenCalledWith(
      'crear_solicitud_viaje',
      expect.objectContaining({ p_idempotency_key: 'travel-key', p_plazas_ocupadas: 2 }),
    );
  });

  it('reenvía un mandado usando la RPC existente y la misma clave de idempotencia', async () => {
    supabaseMock.rpc.mockResolvedValue({ data: [{ id: 'mandado-1' }], error: null });
    const point = { lat: 13.7, lng: -89.2, referencia: 'Parque central' };

    await expect(executeQueuedOperation(createItem({
      tabla: 'rpc:crear_mandado',
      idempotency_key: 'mandado-key',
      datos: {
        regionId: 'region-1',
        zonaOrigenId: 'zone-1',
        zonaDestinoId: 'zone-2',
        origen: point,
        destino: { ...point, referencia: 'Mercado' },
        tipo: 'solo_llevar',
        descripcion: 'Recoger un paquete',
        metodoMercancia: 'no_aplica',
        montoEstimado: null,
        comercioId: null,
        comercioNombre: null,
      },
    }))).resolves.toEqual({ error: null });

    expect(supabaseMock.rpc).toHaveBeenCalledWith(
      'crear_mandado',
      expect.objectContaining({ p_idempotency_key: 'mandado-key', p_tipo_mandado: 'solo_llevar' }),
    );
  });

  it('guarda las colecciones por usuario para consultarlas sin señal', async () => {
    const database = new OfflineDatabase(`nemi-offline-cache-${Date.now()}-${Math.random()}`);
    temporaryDatabases.push(database);
    const places = [{ id: 'place-a', nombre: 'Casa' }];
    await database.guardarColeccionUsuario('user-a', 'lugares_guardados', places);

    await expect(database.obtenerColeccionUsuario('user-a', 'lugares_guardados')).resolves.toEqual(places);
    await expect(database.obtenerColeccionUsuario('user-b', 'lugares_guardados')).resolves.toBeNull();
  });
});
