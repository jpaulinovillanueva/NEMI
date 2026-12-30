import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export type SyncQueueState =
  | 'pendiente_local'
  | 'enviando'
  | 'confirmado'
  | 'error_reintentable'
  | 'error_definitivo';

export interface SyncQueueItem {
  id: string;
  usuario_id: string;
  tipo: 'crear' | 'actualizar' | 'eliminar';
  tabla: string;
  datos: Record<string, unknown>;
  idempotency_key: string;
  estado: SyncQueueState;
  intentos: number;
  creado_en: number;
  actualizado_en: number;
  error?: string;
}

interface UserCollectionCache {
  id: string;
  usuario_id: string;
  coleccion: string;
  ambito: string;
  datos: unknown;
  actualizado_en: number;
}

interface NemiDB extends DBSchema {
  solicitudes: {
    key: string;
    value: any;
    indexes: { 'by-estado': string };
  };
  viajes: {
    key: string;
    value: any;
    indexes: { 'by-estado': string };
  };
  pedidos: {
    key: string;
    value: any;
    indexes: { 'by-estado': string };
  };
  perfiles: {
    key: string;
    value: any;
  };
  mapas_offline: {
    key: string;
    value: any;
  };
  cola_sincronizacion: {
    key: string;
    value: SyncQueueItem;
    indexes: {
      'by-estado': SyncQueueState;
      'by-usuario': string;
      'by-estado-usuario': [SyncQueueState, string];
      'by-idempotency-user': [string, string];
    };
  };
  colecciones_usuario: {
    key: string;
    value: UserCollectionCache;
    indexes: { 'by-usuario': string };
  };
}

export interface OfflineOperation {
  usuarioId: string;
  tipo: SyncQueueItem['tipo'];
  tabla: string;
  datos: Record<string, unknown>;
  idempotencyKey: string;
}

export class OfflineDatabase {
  private db: IDBPDatabase<NemiDB> | null = null;
  private readonly databaseName: string;

  constructor(databaseName = 'nemi-db') {
    this.databaseName = databaseName;
  }

  private notifyQueueChanged() {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('nemi:offline-queue-change'));
    }
  }

  async inicializar() {
    if (this.db) return;

    this.db = await openDB<NemiDB>(this.databaseName, 3, {
      upgrade(db, _oldVersion, _newVersion, transaction) {
        if (!db.objectStoreNames.contains('solicitudes')) {
          const solicitudes = db.createObjectStore('solicitudes', { keyPath: 'id' });
          solicitudes.createIndex('by-estado', 'estado');
        }

        if (!db.objectStoreNames.contains('viajes')) {
          const viajes = db.createObjectStore('viajes', { keyPath: 'id' });
          viajes.createIndex('by-estado', 'estado');
        }

        if (!db.objectStoreNames.contains('pedidos')) {
          const pedidos = db.createObjectStore('pedidos', { keyPath: 'id' });
          pedidos.createIndex('by-estado', 'estado');
        }

        if (!db.objectStoreNames.contains('perfiles')) {
          db.createObjectStore('perfiles', { keyPath: 'id' });
        }

        if (!db.objectStoreNames.contains('mapas_offline')) {
          db.createObjectStore('mapas_offline', { keyPath: 'region_id' });
        }

        const queue = db.objectStoreNames.contains('cola_sincronizacion')
          ? transaction.objectStore('cola_sincronizacion')
          : db.createObjectStore('cola_sincronizacion', { keyPath: 'id' });

        if (!queue.indexNames.contains('by-estado')) {
          queue.createIndex('by-estado', 'estado');
        }
        if (!queue.indexNames.contains('by-usuario')) {
          queue.createIndex('by-usuario', 'usuario_id');
        }
        if (!queue.indexNames.contains('by-estado-usuario')) {
          queue.createIndex('by-estado-usuario', ['estado', 'usuario_id']);
        }
        if (!queue.indexNames.contains('by-idempotency-user')) {
          queue.createIndex('by-idempotency-user', ['idempotency_key', 'usuario_id']);
        }

        if (!db.objectStoreNames.contains('colecciones_usuario')) {
          const collections = db.createObjectStore('colecciones_usuario', { keyPath: 'id' });
          collections.createIndex('by-usuario', 'usuario_id');
        }
      },
    });
  }

  async guardarColeccionUsuario<T>(
    usuarioId: string,
    coleccion: string,
    datos: T,
    ambito = 'todos',
  ) {
    if (!usuarioId.trim() || !coleccion.trim() || !ambito.trim()) {
      throw new Error('Se requiere usuario, colección y ámbito para guardar datos offline.');
    }
    if (!this.db) await this.inicializar();
    await this.db!.put('colecciones_usuario', {
      id: `${usuarioId}:${coleccion}:${ambito}`,
      usuario_id: usuarioId,
      coleccion,
      ambito,
      datos,
      actualizado_en: Date.now(),
    });
  }

  async obtenerColeccionUsuario<T>(
    usuarioId: string,
    coleccion: string,
    ambito = 'todos',
  ): Promise<T | null> {
    if (!usuarioId.trim() || !coleccion.trim() || !ambito.trim()) {
      throw new Error('Se requiere usuario, colección y ámbito para leer datos offline.');
    }
    if (!this.db) await this.inicializar();
    const cached = await this.db!.get(
      'colecciones_usuario',
      `${usuarioId}:${coleccion}:${ambito}`,
    );
    return cached ? cached.datos as T : null;
  }

  async guardarSolicitud(solicitud: any) {
    if (!this.db) await this.inicializar();
    await this.db!.put('solicitudes', {
      ...solicitud,
      estado_local: 'pendiente local',
    });
  }

  async obtenerSolicitudes() {
    if (!this.db) await this.inicializar();
    return this.db!.getAll('solicitudes');
  }

  async guardarViaje(viaje: any) {
    if (!this.db) await this.inicializar();
    await this.db!.put('viajes', viaje);
  }

  async obtenerViajes() {
    if (!this.db) await this.inicializar();
    return this.db!.getAll('viajes');
  }

  async guardarPedido(pedido: any) {
    if (!this.db) await this.inicializar();
    await this.db!.put('pedidos', pedido);
  }

  async obtenerPedidos() {
    if (!this.db) await this.inicializar();
    return this.db!.getAll('pedidos');
  }

  async guardarPerfil(perfil: any) {
    if (!this.db) await this.inicializar();
    await this.db!.put('perfiles', perfil);
  }

  async obtenerPerfil(perfilId: string) {
    if (!this.db) await this.inicializar();
    return this.db!.get('perfiles', perfilId);
  }

  async guardarMapaOffline(regionId: string, datos: any) {
    if (!this.db) await this.inicializar();
    await this.db!.put('mapas_offline', {
      region_id: regionId,
      datos,
      descargado_en: new Date(),
    });
  }

  async obtenerMapaOffline(regionId: string) {
    if (!this.db) await this.inicializar();
    return this.db!.get('mapas_offline', regionId);
  }

  async agregarACola(operacion: OfflineOperation): Promise<SyncQueueItem> {
    if (!this.db) await this.inicializar();
    const now = Date.now();
    const id = `${operacion.usuarioId}:${operacion.idempotencyKey}`;
    const item: SyncQueueItem = {
      id,
      usuario_id: operacion.usuarioId,
      tipo: operacion.tipo,
      tabla: operacion.tabla,
      datos: operacion.datos,
      idempotency_key: operacion.idempotencyKey,
      estado: 'pendiente_local',
      intentos: 0,
      creado_en: now,
      actualizado_en: now,
    };

    const transaction = this.db!.transaction('cola_sincronizacion', 'readwrite');
    const store = transaction.store;
    const existing = await store.index('by-idempotency-user')
      .get([operacion.idempotencyKey, operacion.usuarioId]);
    if (existing) {
      await transaction.done;
      return existing;
    }

    try {
      await store.add(item);
      await transaction.done;
      this.notifyQueueChanged();
      return item;
    } catch (error) {
      await transaction.done.catch(() => undefined);
      const existingAfterConflict = await this.db!.get('cola_sincronizacion', id);
      if (existingAfterConflict) return existingAfterConflict;
      throw error;
    }
  }

  async obtenerCola(usuarioId: string) {
    if (!this.db) await this.inicializar();
    const [pending, retryable] = await Promise.all([
      this.db!.getAllFromIndex(
        'cola_sincronizacion',
        'by-estado-usuario',
        ['pendiente_local', usuarioId],
      ),
      this.db!.getAllFromIndex(
        'cola_sincronizacion',
        'by-estado-usuario',
        ['error_reintentable', usuarioId],
      ),
    ]);
    const now = Date.now();
    const readyToRetry = retryable.filter(item => {
      const delay = Math.min(1000 * (2 ** Math.max(item.intentos - 1, 0)), 8000);
      return item.actualizado_en + delay <= now;
    });
    return [...pending, ...readyToRetry];
  }

  async obtenerOperaciones(usuarioId: string) {
    if (!this.db) await this.inicializar();
    return this.db!.getAllFromIndex('cola_sincronizacion', 'by-usuario', usuarioId);
  }

  async actualizarEstado(
    itemId: string,
    estado: SyncQueueState,
    options: { intentos?: number; error?: string } = {},
  ) {
    if (!this.db) await this.inicializar();
    const item = await this.db!.get('cola_sincronizacion', itemId);
    if (!item) return false;
    const updatedItem = {
      ...item,
      estado,
      actualizado_en: Date.now(),
      ...(options.intentos !== undefined ? { intentos: options.intentos } : {}),
      ...(options.error !== undefined ? { error: options.error } : {}),
    };
    if (estado === 'pendiente_local' && options.error === undefined) delete updatedItem.error;
    await this.db!.put('cola_sincronizacion', updatedItem);
    this.notifyQueueChanged();
    return true;
  }

  async marcarComoSincronizado(itemId: string) {
    return this.actualizarEstado(itemId, 'confirmado');
  }

  async limpiar() {
    if (!this.db) await this.inicializar();
    await Promise.all([
      this.db!.clear('solicitudes'),
      this.db!.clear('viajes'),
      this.db!.clear('pedidos'),
      this.db!.clear('perfiles'),
      this.db!.clear('cola_sincronizacion'),
      this.db!.clear('colecciones_usuario'),
    ]);
    this.notifyQueueChanged();
  }

  cerrar() {
    this.db?.close();
    this.db = null;
  }
}

export const offlineDb = new OfflineDatabase();
