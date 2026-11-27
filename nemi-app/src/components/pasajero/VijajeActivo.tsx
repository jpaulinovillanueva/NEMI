import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { NavBar } from '../common/NavBar';
import { Loading, ErrorState } from '../common/States';
import type { Viaje } from '../../types/database';

export const VijajeActivo: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [viaje, setViaje] = useState<Viaje | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargarViaje = useCallback(async () => {
    if (!id) return;
    
    try {
      setError(null);
      const { data, error: err } = await supabase
        .from('viajes')
        .select('*')
        .eq('id', id)
        .single();

      if (err) throw err;
      setViaje(data);
    } catch (err) {
      console.error('Error cargando viaje:', err);
      setError('Error al cargar viaje');
    } finally {
      setCargando(false);
    }
  }, [id]);

  useEffect(() => {
    if (id) {
      cargarViaje();
      // Recargar cada 3 segundos para actualizaciones en tiempo real
      const intervalo = setInterval(cargarViaje, 3000);
      return () => clearInterval(intervalo);
    }
  }, [id, cargarViaje]);

  const getEstadoColor = (estado: string) => {
    switch (estado) {
      case 'asignado':
        return 'bg-blue-100 text-blue-800';
      case 'en_camino':
        return 'bg-amber-100 text-amber-800';
      case 'llegue':
        return 'bg-purple-100 text-purple-800';
      case 'iniciado':
        return 'bg-green-100 text-green-800';
      case 'completado':
        return 'bg-green-200 text-green-900';
      case 'cancelado':
        return 'bg-red-100 text-red-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getEstadoIcono = (estado: string) => {
    switch (estado) {
      case 'asignado':
        return '📲';
      case 'en_camino':
        return '🚗';
      case 'llegue':
        return '📍';
      case 'iniciado':
        return '▶️';
      case 'completado':
        return '✅';
      case 'cancelado':
        return '❌';
      default:
        return '❓';
    }
  };

  if (cargando) return <Loading />;
  if (!viaje) return <ErrorState titulo="Viaje no encontrado" mensaje="No se pudo cargar el viaje" />;

  const puedeAcciones = ['asignado', 'en_camino', 'llegue', 'iniciado'].includes(viaje.estado);

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo="Detalles del viaje" mostrarRetorno={true} />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {/* Estado actual */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-2xl font-bold text-gray-800">
              {getEstadoIcono(viaje.estado)} {viaje.estado.toUpperCase()}
            </h2>
            <span className={`px-4 py-2 rounded-lg font-semibold ${getEstadoColor(viaje.estado)}`}>
              {viaje.estado}
            </span>
          </div>
          <p className="text-sm text-gray-500">
            {new Date(viaje.creado_en).toLocaleDateString('es-MX', {
              weekday: 'long',
              year: 'numeric',
              month: 'long',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit'
            })}
          </p>
        </div>

        {/* Ruta */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h3 className="font-bold text-lg text-gray-800 mb-4">📍 Ruta</h3>
          <div className="space-y-4">
            <div className="flex gap-3">
              <div className="text-2xl">📍</div>
              <div className="flex-1">
                <p className="text-sm text-gray-500">Origen</p>
                <p className="font-semibold text-gray-800">{viaje.origen_referencia}</p>
                <p className="text-xs text-gray-400">
                  {viaje.origen_lat}, {viaje.origen_lng}
                </p>
              </div>
            </div>

            <div className="flex gap-3">
              <div className="text-2xl">📍</div>
              <div className="flex-1">
                <p className="text-sm text-gray-500">Destino</p>
                <p className="font-semibold text-gray-800">{viaje.destino_referencia}</p>
                <p className="text-xs text-gray-400">
                  {viaje.destino_lat}, {viaje.destino_lng}
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-gray-200 grid grid-cols-2 gap-4">
              <div>
                <p className="text-sm text-gray-500">Distancia</p>
                <p className="font-bold text-green-900">{viaje.distancia_km.toFixed(2)} km</p>
              </div>
              <div>
                <p className="text-sm text-gray-500">Tarifa Total</p>
                <p className="font-bold text-green-900">${viaje.tarifa_total.toFixed(2)}</p>
              </div>
            </div>
          </div>
        </div>

        {/* Desglose de tarifa */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h3 className="font-bold text-lg text-gray-800 mb-4">💰 Desglose de tarifa</h3>
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span>Tarifa base</span>
              <span className="font-semibold">${viaje.tarifa_base.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span>Por km ({viaje.distancia_km.toFixed(2)} km)</span>
              <span className="font-semibold">${(viaje.tarifa_por_km * viaje.distancia_km).toFixed(2)}</span>
            </div>
            <div className="border-t border-gray-200 pt-2 mt-2 flex justify-between font-bold text-lg">
              <span>Total</span>
              <span className="text-green-900">${viaje.tarifa_total.toFixed(2)}</span>
            </div>
          </div>
        </div>

        {/* Acciones */}
        {puedeAcciones && (
          <div className="bg-white rounded-lg shadow-md p-6 space-y-3">
            <h3 className="font-bold text-lg text-gray-800">Acciones</h3>
            <button
              onClick={() => navigate(`/pasajero/viaje/${viaje.id}/cancelar`)}
              className="w-full bg-red-600 text-white py-3 rounded-lg font-semibold hover:bg-red-700 transition"
            >
              🚫 Cancelar viaje
            </button>
            <button
              onClick={() => navigate(`/pasajero/viaje/${viaje.id}/compartir`)}
              className="w-full bg-blue-600 text-white py-3 rounded-lg font-semibold hover:bg-blue-700 transition"
            >
              👥 Compartir viaje
            </button>
            {viaje.estado === 'completado' && (
              <button
                onClick={() => navigate(`/pasajero/viaje/${viaje.id}/calificar`)}
                className="w-full bg-amber-600 text-white py-3 rounded-lg font-semibold hover:bg-amber-700 transition"
              >
                ⭐ Calificar chofer
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <ErrorState 
          titulo="Error"
          mensaje={error}
          onReintentar={cargarViaje}
        />
      )}
    </div>
  );
};
