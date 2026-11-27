import { supabase } from '../config/supabase';
import { offlineDb } from './offline/database';

class SyncManager {
  private syncInProgress = false;
  private syncInterval: number | null = null;

  iniciar(intervaloMs = 10000) {
    this.syncInterval = window.setInterval(() => {
      this.sincronizar();
    }, intervaloMs);

    // Sincronizar cuando vuelve la conexión
    window.addEventListener('online', () => {
      this.sincronizar();
    });
  }

  detener() {
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
      this.syncInterval = null;
    }
  }

  async sincronizar() {
    if (this.syncInProgress || !navigator.onLine) return;

    this.syncInProgress = true;
    try {
      const cola = await offlineDb.obtenerCola();

      for (const item of cola) {
        try {
          if (item.tipo === 'crear') {
            const { error } = await supabase.from(item.tabla).insert(item.datos);
            if (!error) {
              await offlineDb.marcarComoSincronizado(item.id);
            }
          } else if (item.tipo === 'actualizar') {
            const { error } = await supabase
              .from(item.tabla)
              .update(item.datos)
              .eq('id', item.datos.id);
            if (!error) {
              await offlineDb.marcarComoSincronizado(item.id);
            }
          }
        } catch (error) {
          console.error('Error sincronizando item:', error);
        }
      }
    } catch (error) {
      console.error('Error sincronizando:', error);
    } finally {
      this.syncInProgress = false;
    }
  }
}

export const syncManager = new SyncManager();
