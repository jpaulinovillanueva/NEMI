import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

export const Loading: React.FC<{ mensaje?: string }> = ({ mensaje = 'Cargando...' }) => (
  <div role="status" aria-live="polite" className="flex flex-col items-center justify-center min-h-screen bg-green-900">
    <div className="text-white text-center">
      <div className="mb-4 text-4xl">🚗</div>
      <p className="text-lg">{mensaje}</p>
      <div className="mt-4 flex justify-center gap-1">
        <div aria-hidden="true" className="w-2 h-2 bg-white rounded-full animate-bounce"></div>
        <div aria-hidden="true" className="w-2 h-2 bg-white rounded-full animate-bounce" style={{ animationDelay: '0.1s' }}></div>
        <div aria-hidden="true" className="w-2 h-2 bg-white rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
      </div>
    </div>
  </div>
);

export const ErrorState: React.FC<{ 
  titulo: string; 
  mensaje: string; 
  onReintentar?: () => void;
}> = ({ titulo, mensaje, onReintentar }) => (
  <div role="alert" className="flex flex-col items-center justify-center min-h-screen bg-gray-50 p-6">
    <div className="text-center max-w-md">
      <div className="text-6xl mb-4">⚠️</div>
      <h2 className="text-2xl font-bold text-gray-800 mb-2">{titulo}</h2>
      <p className="text-gray-600 mb-6">{mensaje}</p>
      {onReintentar && (
        <button
          onClick={onReintentar}
          className="min-h-11 min-w-11 bg-green-900 text-white px-6 py-2 rounded-lg hover:bg-green-800 transition"
        >
          Reintentar
        </button>
      )}
    </div>
  </div>
);

interface EmptyStateProps {
  icono?: string; 
  titulo: string; 
  mensaje: string;
  accionLabel?: string;
  hrefAccion?: string;
  onAccion?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icono = '📭',
  titulo,
  mensaje,
  accionLabel = 'Volver al inicio',
  hrefAccion,
  onAccion,
}) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const rol = pathname.split('/').filter(Boolean)[0];
  const panelPorRol: Record<string, string> = {
    pasajero: '/pasajero/dashboard',
    chofer: '/chofer/dashboard',
    comercio: '/comercio/dashboard',
    repartidor: '/repartidor/dashboard',
    soporte: '/soporte/dashboard',
    admin: '/admin/dashboard',
  };
  const siguientePasoPorRol: Record<string, { etiqueta: string; ruta: string }> = {
    pasajero: { etiqueta: 'Pedir un viaje', ruta: '/pasajero/solicitar-viaje' },
    chofer: { etiqueta: 'Ver solicitudes', ruta: '/chofer/solicitudes' },
    comercio: { etiqueta: 'Revisar productos', ruta: '/comercio/productos' },
    repartidor: { etiqueta: 'Ver asignaciones', ruta: '/repartidor/asignaciones' },
    soporte: { etiqueta: 'Ver incidencias', ruta: '/soporte/incidencias' },
    admin: { etiqueta: 'Ver incidencias', ruta: '/soporte/incidencias' },
  };
  const estaEnPanel = pathname === panelPorRol[rol];
  const rutaPredeterminada = estaEnPanel
    ? siguientePasoPorRol[rol]?.ruta ?? '/'
    : panelPorRol[rol] ?? '/';
  const etiquetaPredeterminada = estaEnPanel
    ? siguientePasoPorRol[rol]?.etiqueta ?? 'Continuar'
    : 'Volver al inicio';

  return (
    <div className="flex flex-col items-center justify-center py-12 px-6">
      <div className="text-5xl mb-4">{icono}</div>
      <h3 className="text-lg font-semibold text-gray-800 mb-2">{titulo}</h3>
      <p className="text-gray-600 text-center">{mensaje}</p>
      <button
        type="button"
        onClick={onAccion ?? (() => navigate(hrefAccion ?? rutaPredeterminada))}
        className="mt-5 min-h-14 w-full max-w-sm rounded-lg bg-green-900 px-6 py-3 text-lg font-bold text-white transition hover:bg-green-800"
      >
        {accionLabel ?? etiquetaPredeterminada}
      </button>
    </div>
  );
};

export const AccessDenied: React.FC = () => (
  <div className="flex flex-col items-center justify-center min-h-screen bg-gray-50">
    <div className="text-center max-w-md">
      <div className="text-6xl mb-4">🚫</div>
      <h2 className="text-2xl font-bold text-gray-800 mb-2">Acceso denegado</h2>
      <p className="text-gray-600">No tienes permiso para ver esta página.</p>
    </div>
  </div>
);
