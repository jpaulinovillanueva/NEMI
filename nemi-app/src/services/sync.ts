import { supabase } from '../config/supabase';
import { offlineDb, type SyncQueueItem, type SyncQueueState } from './offline/database';

export type SyncError = { message: string; code?: string; status?: number };
export const MAX_SYNC_ATTEMPTS = 5;
export interface SyncDependencies {
  getSession: () => Promise<{ data: { session: { user: { id: string } } | null }; error: SyncError | null }>;
  getQueue: (userId: string) => Promise<SyncQueueItem[]>;
  updateState: (
    itemId: string,
    state: SyncQueueState,
    options?: { intentos?: number; error?: string },
  ) => Promise<boolean>;
  markSynced: (itemId: string) => Promise<boolean>;
  execute: (item: SyncQueueItem) => Promise<{ error: SyncError | null }>;
  isOnline: () => boolean;
  setInterval: (callback: () => void, delay: number) => number;
  clearInterval: (id: number) => void;
  setTimeout: (callback: () => void, delay: number) => number;
  clearTimeout: (id: number) => void;
  addOnlineListener: (callback: () => void) => void;
  removeOnlineListener: (callback: () => void) => void;
  logError: (...args: unknown[]) => void;
}

function isRetryable(error: SyncError): boolean {
  return error.status === 408
    || error.status === 429
    || (error.status !== undefined && error.status >= 500)
    || error.code === 'PGRST000'
    || /network|fetch|timeout|temporar/i.test(error.message);
}

function errorMessage(error: unknown): SyncError {
  if (error instanceof Error) return { message: error.message };
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const candidate = error as { message?: unknown; code?: unknown; status?: unknown };
    return {
      message: typeof candidate.message === 'string' ? candidate.message : 'Error desconocido de sincronización',
      ...(typeof candidate.code === 'string' ? { code: candidate.code } : {}),
      ...(typeof candidate.status === 'number' ? { status: candidate.status } : {}),
    };
  }
  return { message: 'Error desconocido de sincronización' };
}

export async function executeQueuedOperation(item: SyncQueueItem): Promise<{ error: SyncError | null }> {
  if (item.tipo === 'crear') {
    return supabase.from(item.tabla).insert(item.datos);
  }

  const recordId = item.datos.id;
  if (typeof recordId !== 'string' || !recordId) {
    return { error: { code: '22023', message: 'La operación offline requiere datos.id' } };
  }

  if (item.tipo === 'actualizar') {
    const { id: _id, ...updates } = item.datos;
    return supabase.from(item.tabla).update(updates).eq('id', recordId);
  }

  return supabase.from(item.tabla).delete().eq('id', recordId);
}

const defaultDependencies: SyncDependencies = {
  getSession: () => supabase.auth.getSession(),
  getQueue: userId => offlineDb.obtenerCola(userId),
  updateState: (id, state, options) => offlineDb.actualizarEstado(id, state, options),
  markSynced: id => offlineDb.marcarComoSincronizado(id),
  execute: executeQueuedOperation,
  isOnline: () => navigator.onLine,
  setInterval: (callback, delay) => window.setInterval(callback, delay),
  clearInterval: id => window.clearInterval(id),
  setTimeout: (callback, delay) => window.setTimeout(callback, delay),
  clearTimeout: id => window.clearTimeout(id),
  addOnlineListener: callback => window.addEventListener('online', callback),
  removeOnlineListener: callback => window.removeEventListener('online', callback),
  logError: (...args) => console.error(...args),
};

export function createSyncManager(dependencies: SyncDependencies = defaultDependencies) {
  let syncInProgress = false;
  let syncInterval: number | null = null;
  let onlineHandler: (() => void) | null = null;
  const retryTimers = new Map<string, number>();

  function scheduleRetry(item: SyncQueueItem, attempts: number) {
    if (retryTimers.has(item.id)) return;
    const delay = Math.min(1000 * (2 ** (attempts - 1)), 8000);
    const timerId = dependencies.setTimeout(() => {
      retryTimers.delete(item.id);
      void (async () => {
        try {
          await dependencies.updateState(item.id, 'pendiente_local', { intentos: attempts });
          await synchronize();
        } catch (error) {
          dependencies.logError('Error reencolando operación offline:', item.id, error);
        }
      })();
    }, delay);
    retryTimers.set(item.id, timerId);
  }

  async function markFailure(item: SyncQueueItem, error: unknown) {
    const failure = errorMessage(error);
    const attempts = item.intentos + 1;
    const retryable = isRetryable(failure) && attempts < MAX_SYNC_ATTEMPTS;
    const state: SyncQueueState = retryable ? 'error_reintentable' : 'error_definitivo';

    await dependencies.updateState(item.id, state, { intentos: attempts, error: failure.message });
    dependencies.logError(`Error ${retryable ? 'reintentable' : 'definitivo'} sincronizando operación:`, item.id, failure);
    if (retryable) scheduleRetry(item, attempts);
  }

  async function synchronize() {
    if (syncInProgress || !dependencies.isOnline()) return;

    syncInProgress = true;
    try {
      const { data: { session }, error: sessionError } = await dependencies.getSession();
      if (sessionError) {
        dependencies.logError('Error recuperando sesión para sincronización:', sessionError);
        return;
      }
      if (!session) return;

      const queue = await dependencies.getQueue(session.user.id);
      for (const item of queue) {
        try {
          const claimed = await dependencies.updateState(item.id, 'enviando');
          if (!claimed) continue;

          const { error } = await dependencies.execute(item);
          if (error) {
            await markFailure(item, error);
            continue;
          }
          await dependencies.markSynced(item.id);
        } catch (error) {
          try {
            await markFailure(item, error);
          } catch (stateError) {
            dependencies.logError('No se pudo actualizar el estado de sincronización:', item.id, stateError);
          }
        }
      }
    } catch (error) {
      dependencies.logError('Error sincronizando cola offline:', error);
    } finally {
      syncInProgress = false;
    }
  }

  function iniciar(intervaloMs = 10000) {
    if (syncInterval === null) {
      syncInterval = dependencies.setInterval(() => void synchronize(), intervaloMs);
    }
    if (!onlineHandler) {
      onlineHandler = () => void synchronize();
      dependencies.addOnlineListener(onlineHandler);
    }
    void synchronize();
  }

  function detener() {
    if (syncInterval !== null) {
      dependencies.clearInterval(syncInterval);
      syncInterval = null;
    }
    if (onlineHandler) {
      dependencies.removeOnlineListener(onlineHandler);
      onlineHandler = null;
    }
    for (const timer of retryTimers.values()) dependencies.clearTimeout(timer);
    retryTimers.clear();
  }

  return { iniciar, detener, sincronizar: synchronize };
}

export const syncManager = createSyncManager();
