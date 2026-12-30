import React, { useEffect, useState } from 'react';
import { notificationService, type EstadoPermisoNavegador } from '../../services/notifications/notification';
import { useAuthStore, useNotificacionStore } from '../../stores';
import type { HistorialNotificacion } from '../../types/database';

export const CentroNotificaciones: React.FC = () => {
  const perfilId = useAuthStore(state => state.perfil?.id ?? null);
  const notificaciones = useNotificacionStore(state => state.notificaciones);
  const noLeidas = useNotificacionStore(state => state.noLeidas);
  const marcarComoLeida = useNotificacionStore(state => state.marcarComoLeida);
  const mostrarCentro = useNotificacionStore(state => state.mostrarCentro);
  const setMostrarCentro = useNotificacionStore(state => state.setMostrarCentro);
  const agregarNotificacion = useNotificacionStore(state => state.agregarNotificacion);
  const [avisoVisible, setAvisoVisible] = useState<HistorialNotificacion | null>(null);
  const [permiso, setPermiso] = useState<EstadoPermisoNavegador>(
    () => notificationService.obtenerEstadoPermisoNavegador(),
  );
  const [mensajePermiso, setMensajePermiso] = useState<string | null>(null);
  const [errorHistorial, setErrorHistorial] = useState<string | null>(null);

  useEffect(() => {
    if (!perfilId) return;
    try {
      const idsExistentes = new Set(
        useNotificacionStore.getState().notificaciones.map(notificacion => notificacion.id),
      );
      for (const notificacion of notificationService.obtenerHistorialLocal(perfilId).reverse()) {
        if (!idsExistentes.has(notificacion.id)) {
          agregarNotificacion(notificacion);
          idsExistentes.add(notificacion.id);
        }
      }
      setErrorHistorial(null);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo cargar el historial local.';
      setErrorHistorial(message);
    }
  }, [perfilId, agregarNotificacion]);

  useEffect(() => {
    let timer: number | null = null;
    const mostrarAviso = (event: Event) => {
      const notification = (event as CustomEvent<HistorialNotificacion>).detail;
      setAvisoVisible(notification);
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => setAvisoVisible(null), 8000);
    };
    window.addEventListener('nemi:notification-arrived', mostrarAviso);
    return () => {
      window.removeEventListener('nemi:notification-arrived', mostrarAviso);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, []);

  const solicitarPermiso = async () => {
    setMensajePermiso(null);
    try {
      const result = await notificationService.solicitarPermisoNavegador();
      setPermiso(result);
      setMensajePermiso(
        result === 'permitido'
          ? 'Listo. Los avisos del navegador están activados.'
          : result === 'bloqueado'
            ? 'El permiso está bloqueado. Cámbialo en la configuración del navegador.'
            : result === 'no_disponible'
              ? 'Este navegador no admite avisos fuera de la app.'
              : 'No se activó el permiso. Puedes intentarlo más tarde.',
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo solicitar el permiso.';
      setMensajePermiso(message);
    }
  };

  const leerNotificacion = (id: string) => {
    marcarComoLeida(id);
    if (!perfilId) return;
    try {
      notificationService.marcarAvisoLocalComoLeido(perfilId, id);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'No se pudo actualizar el aviso local.';
      setErrorHistorial(message);
    }
  };

  const avisoToast = avisoVisible && (
    <section
      role="status"
      aria-live="polite"
      className="fixed right-4 top-4 z-[60] w-[min(24rem,calc(100vw-2rem))] rounded-xl border-2 border-green-800 bg-white p-4 shadow-xl"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-green-950">{avisoVisible.titulo}</h2>
          <p className="mt-1 text-gray-800">{avisoVisible.cuerpo}</p>
          {avisoVisible.deep_link && (
            <a className="mt-3 inline-block font-semibold text-green-900 underline" href={avisoVisible.deep_link}>
              Abrir en Nemi
            </a>
          )}
        </div>
        <button
          type="button"
          aria-label="Cerrar aviso"
          onClick={() => setAvisoVisible(null)}
          className="min-h-11 min-w-11 rounded-lg text-xl text-gray-700"
        >
          ×
        </button>
      </div>
    </section>
  );

  if (!mostrarCentro) {
    return (
      <>
        {avisoToast}
        <button
          type="button"
          aria-label={`🔔 Abrir notificaciones${noLeidas > 0 ? `; ${noLeidas} sin leer` : ''}`}
          onClick={() => setMostrarCentro(true)}
          className="fixed bottom-4 right-4 z-40 rounded-full bg-green-800 p-4 text-white shadow-lg hover:bg-green-900"
        >
          🔔
          {noLeidas > 0 && (
            <span aria-hidden="true" className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full bg-red-600 text-xs text-white">
              {noLeidas}
            </span>
          )}
        </button>
      </>
    );
  }

  return (
    <>
      {avisoToast}
      <div className="fixed bottom-4 right-4 z-50 flex max-h-[min(34rem,calc(100vh-2rem))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden rounded-xl bg-white shadow-xl">
        <div className="flex items-center justify-between bg-green-800 p-4 text-white">
          <h3 className="text-lg font-bold">Notificaciones</h3>
          <button
            type="button"
            aria-label="Cerrar notificaciones"
            onClick={() => setMostrarCentro(false)}
            className="min-h-11 min-w-11 rounded-lg text-xl hover:bg-green-900"
          >
            ✕
          </button>
        </div>

        <div className="border-b border-gray-200 p-3">
          {permiso === 'pendiente' && (
            <button
              type="button"
              onClick={() => void solicitarPermiso()}
              className="min-h-11 w-full rounded-lg bg-blue-800 px-3 py-2 font-semibold text-white hover:bg-blue-900"
            >
              Activar avisos en este navegador
            </button>
          )}
          {permiso === 'permitido' && (
            <p className="text-sm font-semibold text-green-900">Avisos del navegador activados.</p>
          )}
          {permiso === 'bloqueado' && (
            <p className="text-sm text-gray-700">El permiso está bloqueado en el navegador. Puedes cambiarlo en su configuración.</p>
          )}
          {permiso === 'no_disponible' && (
            <p className="text-sm text-gray-700">Este navegador no admite avisos fuera de la app. Las alertas aparecerán aquí.</p>
          )}
          {mensajePermiso && <p role="status" className="mt-2 text-sm text-gray-700">{mensajePermiso}</p>}
          {errorHistorial && <p role="alert" className="mt-2 text-sm text-red-800">{errorHistorial}</p>}
        </div>

        <div className="flex-1 overflow-y-auto">
          {notificaciones.length === 0 ? (
            <div className="p-4 text-center text-gray-600">No tienes notificaciones</div>
          ) : (
            notificaciones.map(notif => (
              <button
                type="button"
                key={notif.id}
                aria-pressed={notif.leida}
                onClick={() => leerNotificacion(notif.id)}
                className={`block w-full border-b border-gray-200 p-4 text-left hover:bg-gray-50 ${
                  notif.leida ? 'bg-white' : 'bg-green-50'
                }`}
              >
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-gray-950">{notif.titulo}</span>
                    <span className="mt-1 block text-sm text-gray-700">{notif.cuerpo}</span>
                    <span className="mt-2 block text-xs text-gray-500">
                      {new Date(notif.creado_en).toLocaleString('es-MX')}
                    </span>
                  </span>
                  {!notif.leida && <span aria-label="Sin leer" className="mt-1 h-3 w-3 shrink-0 rounded-full bg-green-700" />}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </>
  );
};
