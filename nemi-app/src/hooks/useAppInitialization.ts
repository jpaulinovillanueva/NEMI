import { useEffect } from 'react';
import type { User } from '@supabase/supabase-js';
import { authService } from '../services/auth';
import { notificationService } from '../services/notifications/notification';
import { offlineDb } from '../services/offline/database';
import { syncManager } from '../services/sync';
import { useAuthStore, useNotificacionStore } from '../stores';
import type { Perfil } from '../types/database';

export function useOfflineDatabaseInitialization() {
  useEffect(() => {
    let active = true;
    void Promise.resolve(offlineDb.inicializar()).catch((error: unknown) => {
      if (active) console.error('Error inicializando almacenamiento offline:', error);
    });

    return () => {
      active = false;
    };
  }, []);
}

export function useSyncManagerLifecycle() {
  useEffect(() => {
    syncManager.iniciar();
    return () => syncManager.detener();
  }, []);
}

export function useProfileInitialization(usuario: User | null) {
  const usuarioId = usuario?.id;
  const setPerfil = useAuthStore(state => state.setPerfil);
  const setRegionId = useAuthStore(state => state.setRegionId);
  const setTipoUsuario = useAuthStore(state => state.setTipoUsuario);
  const setError = useAuthStore(state => state.setError);

  useEffect(() => {
    let active = true;
    setPerfil(null);
    setRegionId(null);
    setTipoUsuario(null);
    setError(null);

    if (!usuarioId) {
      return () => {
        active = false;
      };
    }

    void authService.obtenerPerfil(usuarioId).then(perfil => {
      if (!active) return;
      if (perfil.id !== usuarioId) {
        throw new Error('El perfil no corresponde al usuario autenticado.');
      }
      setPerfil(perfil);
      setRegionId(perfil.region_id);
      setTipoUsuario(perfil.tipo_usuario);
      setError(null);
    }).catch((error: unknown) => {
      if (!active) return;
      const message = error instanceof Error ? error.message : 'No se pudo cargar el perfil';
      setError(message);
      console.error('Error cargando perfil:', error);
    });

    return () => {
      active = false;
    };
  }, [usuarioId, setPerfil, setRegionId, setTipoUsuario, setError]);
}

export function useNotificationInitialization(usuario: User | null, perfil: Perfil | null) {
  const usuarioId = usuario?.id;
  const perfilId = perfil?.id;
  const agregarNotificacion = useNotificacionStore(state => state.agregarNotificacion);
  const limpiarNotificaciones = useNotificacionStore(state => state.limpiar);

  useEffect(() => {
    let active = true;
    limpiarNotificaciones();

    if (import.meta.env.VITE_NEMI_TEST_MODE === 'true') {
      return () => {
        active = false;
      };
    }

    if (!usuarioId || perfilId !== usuarioId) {
      return () => {
        active = false;
      };
    }

    void (async () => {
      const notificationState = await notificationService.inicializarNotificaciones(usuarioId);
      if (!active) return;
      if (notificationState.estado === 'error_recuperable' || notificationState.estado === 'error_definitivo') {
        console.warn('No se pudieron inicializar las notificaciones:', notificationState.mensaje);
      }

      const historial = await notificationService.obtenerHistorial(usuarioId, 20);
      if (!active) return;
      for (const notificacion of [...(historial ?? [])].reverse()) {
        agregarNotificacion(notificacion);
      }
    })().catch((error: unknown) => {
      if (active) console.error('Error cargando historial de notificaciones:', error);
    });

    return () => {
      active = false;
    };
  }, [usuarioId, perfilId, agregarNotificacion, limpiarNotificaciones]);
}
