import { useCallback, useEffect, useState } from 'react';
import { offlineDb, type SyncQueueItem } from '../../services/offline/database';

interface OfflineSyncStatusProps {
  usuarioId?: string;
}

function stateLabel(item: SyncQueueItem) {
  switch (item.estado) {
    case 'pendiente_local':
    case 'enviando':
      return 'Pendiente local';
    case 'confirmado':
      return 'Confirmada';
    case 'error_reintentable':
      return 'Error temporal; se reintentará';
    case 'error_definitivo':
      return 'No se pudo sincronizar; requiere revisión';
  }
}

export function OfflineSyncStatus({ usuarioId }: OfflineSyncStatusProps) {
  const [operations, setOperations] = useState<SyncQueueItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!usuarioId) {
      setOperations([]);
      setError(null);
      return;
    }

    try {
      const current = await offlineDb.obtenerOperaciones(usuarioId);
      setOperations(current);
      setError(null);
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Error consultando sincronización offline';
      setError(message);
      console.error('Error consultando sincronización offline:', reason);
    }
  }, [usuarioId]);

  useEffect(() => {
    void refresh();
    window.addEventListener('nemi:offline-queue-change', refresh);
    window.addEventListener('online', refresh);
    window.addEventListener('offline', refresh);
    return () => {
      window.removeEventListener('nemi:offline-queue-change', refresh);
      window.removeEventListener('online', refresh);
      window.removeEventListener('offline', refresh);
    };
  }, [refresh]);

  if (!usuarioId) return null;
  if (error) {
    return <p role="alert" className="fixed bottom-4 right-4 z-50 rounded bg-red-800 p-3 text-white">{error}</p>;
  }
  if (operations.length === 0) return null;

  return (
    <aside aria-label="Cola offline" className="fixed bottom-4 right-4 z-50 max-w-sm space-y-2">
      {operations.map(operation => (
        <p
          key={operation.id}
          role="status"
          aria-label={`Estado de sincronización: ${stateLabel(operation)}`}
          className="rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white shadow-lg"
        >
          {stateLabel(operation)}
        </p>
      ))}
    </aside>
  );
}
