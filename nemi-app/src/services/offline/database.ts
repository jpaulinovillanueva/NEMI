import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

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
    value: any;
    indexes: { 'by-estado': string };
  };
}

class OfflineDatabase {
  private db: IDBPDatabase<NemiDB> | null = null;

  async inicializar() {
    this.db = await openDB<NemiDB>('nemi-db', 1, {
      upgrade(db) {
        // Solicitudes
        if (!db.objectStoreNames.contains('solicitudes')) {
          const solicitudes = db.createObjectStore('solicitudes', { keyPath: 'id' });
          solicitudes.createIndex('by-estado', 'estado');
        }

        // Viajes
        if (!db.objectStoreNames.contains('viajes')) {
          const viajes = db.createObjectStore('viajes', { keyPath: 'id' });
          viajes.createIndex('by-estado', 'estado');
        }

        // Pedidos
        if (!db.objectStoreNames.contains('pedidos')) {
          const pedidos = db.createObjectStore('pedidos', { keyPath: 'id' });
          pedidos.createIndex('by-estado', 'estado');
        }

        // Perfiles
        if (!db.objectStoreNames.contains('perfiles')) {
          db.createObjectStore('perfiles', { keyPath: 'id' });
        }

        // Mapas offline
        if (!db.objectStoreNames.contains('mapas_offline')) {
          db.createObjectStore('mapas_offline', { keyPath: 'region_id' });
        }

        // Cola de sincronización
        if (!db.objectStoreNames.contains('cola_sincronizacion')) {
          const cola = db.createObjectStore('cola_sincronizacion', { keyPath: 'id' });
          cola.createIndex('by-estado', 'estado');
        }
      },
    });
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

  async agregarACola(operacion: {
    tipo: 'crear' | 'actualizar' | 'eliminar';
    tabla: string;
    datos: any;
  }) {
    if (!this.db) await this.inicializar();
    await this.db!.add('cola_sincronizacion', {
      id: `${Date.now()}-${Math.random()}`,
      ...operacion,
      estado: 'pendiente',
      creado_en: new Date(),
    });
  }

  async obtenerCola() {
    if (!this.db) await this.inicializar();
    return this.db!.getAllFromIndex('cola_sincronizacion', 'by-estado', 'pendiente');
  }

  async marcarComoSincronizado(itemId: string) {
    if (!this.db) await this.inicializar();
    const item = await this.db!.get('cola_sincronizacion', itemId);
    if (item) {
      await this.db!.put('cola_sincronizacion', {
        ...item,
        estado: 'sincronizado',
      });
    }
  }

  async limpiar() {
    if (!this.db) await this.inicializar();
    await Promise.all([
      this.db!.clear('solicitudes'),
      this.db!.clear('viajes'),
      this.db!.clear('pedidos'),
    ]);
  }
}

export const offlineDb = new OfflineDatabase();
