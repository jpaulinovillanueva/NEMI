import React from 'react';
import { useNotificacionStore } from '../../stores';

export const CentroNotificaciones: React.FC = () => {
  const notificaciones = useNotificacionStore(state => state.notificaciones);
  const noLeidas = useNotificacionStore(state => state.noLeidas);
  const marcarComoLeida = useNotificacionStore(state => state.marcarComoLeida);
  const mostrarCentro = useNotificacionStore(state => state.mostrarCentro);
  const setMostrarCentro = useNotificacionStore(state => state.setMostrarCentro);

  if (!mostrarCentro) {
    return (
      <button
        onClick={() => setMostrarCentro(true)}
        className="fixed bottom-4 right-4 bg-green-600 text-white rounded-full p-4 shadow-lg hover:bg-green-700 z-40"
      >
        🔔
        {noLeidas > 0 && (
          <span className="absolute -top-2 -right-2 bg-red-500 text-white text-xs rounded-full h-6 w-6 flex items-center justify-center">
            {noLeidas}
          </span>
        )}
      </button>
    );
  }

  return (
    <div className="fixed bottom-4 right-4 w-96 bg-white rounded-lg shadow-xl z-50 max-h-96 overflow-hidden flex flex-col">
      <div className="bg-green-600 text-white p-4 flex justify-between items-center">
        <h3 className="font-semibold">Notificaciones</h3>
        <button
          onClick={() => setMostrarCentro(false)}
          className="text-xl hover:opacity-80"
        >
          ✕
        </button>
      </div>

      <div className="overflow-y-auto flex-1">
        {notificaciones.length === 0 ? (
          <div className="p-4 text-center text-gray-500">
            No tienes notificaciones
          </div>
        ) : (
          notificaciones.map((notif) => (
            <div
              key={notif.id}
              className={`p-4 border-b cursor-pointer hover:bg-gray-50 ${
                notif.leida ? 'bg-white' : 'bg-green-50'
              }`}
              onClick={() => marcarComoLeida(notif.id)}
            >
              <div className="flex justify-between items-start">
                <div className="flex-1">
                  <h4 className="font-semibold text-sm text-gray-900">{notif.titulo}</h4>
                  <p className="text-sm text-gray-600 mt-1">{notif.cuerpo}</p>
                  <p className="text-xs text-gray-400 mt-2">
                    {new Date(notif.creado_en).toLocaleTimeString('es-MX')}
                  </p>
                </div>
                {!notif.leida && (
                  <div className="ml-2 w-2 h-2 bg-green-600 rounded-full mt-1 flex-shrink-0"></div>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
