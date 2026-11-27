import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { Loading, ErrorState } from '../common/States';
import type { Viaje } from '../../types/database';

export const ViajeEnProgreso: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { usuario: _usuario } = useAuth();
  const [viaje, setViaje] = useState<Viaje | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actualizando, setActualizando] = useState(false);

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
      // Recargar cada 3 segundos
      const intervalo = setInterval(cargarViaje, 3000);
      return () => clearInterval(intervalo);
    }
  }, [id, cargarViaje]);

  const cambiarEstado = async (nuevoEstado: string) => {
    if (!id) return;
    
    try {
      setActualizando(true);
      setError(null);

      const ahora = new Date().toISOString();
      const updateData: any = {
        estado: nuevoEstado,
        actualizado_en: ahora,
      };

      // Registrar timestamp de inicio o fin
      if (nuevoEstado === 'iniciado') {
        updateData.inicio_viaje = ahora;
      } else if (nuevoEstado === 'completado') {
        updateData.fin_viaje = ahora;
      }

      const { error: err } = await supabase
        .from('viajes')
        .update(updateData)
        .eq('id', id);

      if (err) throw err;

      await cargarViaje();

      if (nuevoEstado === 'completado') {
        // Redirigir a historial después de completar
        navigate('/chofer/dashboard');
      }
    } catch (err) {
      console.error('Error actualizando estado:', err);
      setError('Error al cambiar estado del viaje');
    } finally {
      setActualizando(false);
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
      default:
        return '❓';
    }
  };

  const getSiguienteEstado = (estadoActual: string) => {
    const flujo = ['asignado', 'en_camino', 'llegue', 'iniciado', 'completado'];
    const indice = flujo.indexOf(estadoActual);
    return flujo[indice + 1] || null;
  };

  if (cargando) return <Loading />;
  if (!viaje) return <ErrorState titulo="Viaje no encontrado" mensaje="" />;

  const siguienteEstado = getSiguienteEstado(viaje.estado);

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo="Viaje en progreso" mostrarRetorno={false} />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {/* Estado actual */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="text-center mb-4">
            <div className="text-6xl mb-3">{getEstadoIcono(viaje.estado)}</div>
            <p className="text-3xl font-bold text-green-900">{viaje.estado.toUpperCase()}</p>
            <p className="text-sm text-gray-500 mt-2">
              {new Date(viaje.actualizado_en).toLocaleTimeString('es-MX')}
            </p>
          </div>

          {/* Progreso visual */}
          <div className="flex justify-between items-center px-4 py-6">
            {['asignado', 'en_camino', 'llegue', 'iniciado', 'completado'].map((estado, idx) => (
              <div key={estado} className="flex flex-col items-center">
                <div className={`w-10 h-10 rounded-full flex items-center justify-center font-bold text-sm transition ${
                  ['asignado', 'en_camino', 'llegue', 'iniciado', 'completado'].indexOf(viaje.estado) >= idx
                    ? 'bg-green-900 text-white'
                    : 'bg-gray-300 text-gray-600'
                }`}>
                  {idx + 1}
                </div>
                <p className="text-xs mt-2 font-semibold">{estado}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Detalles del viaje */}
        <div className="bg-white rounded-lg shadow-md p-6 space-y-4">
          <h3 className="font-bold text-lg text-gray-800">📍 Ruta</h3>
          
          <div>
            <p className="text-sm text-gray-500">Origen</p>
            <p className="font-semibold text-gray-800">{viaje.origen_referencia}</p>
          </div>

          <div>
            <p className="text-sm text-gray-500">Destino</p>
            <p className="font-semibold text-gray-800">{viaje.destino_referencia}</p>
          </div>

          <div className="grid grid-cols-2 gap-4 pt-4 border-t border-gray-200">
            <div>
              <p className="text-sm text-gray-500">Distancia</p>
              <p className="font-bold text-green-900">{viaje.distancia_km.toFixed(2)} km</p>
            </div>
            <div>
              <p className="text-sm text-gray-500">Tu tarifa</p>
              <p className="font-bold text-green-900">${viaje.tarifa_chofer.toFixed(2)}</p>
            </div>
          </div>
        </div>

        {/* Error */}
        {error && (
          <div className="bg-red-50 border border-red-300 text-red-800 px-4 py-3 rounded-lg text-sm">
            {error}
          </div>
        )}

        {/* Botón de estado */}
        {siguienteEstado && (
          <button
            onClick={() => cambiarEstado(siguienteEstado)}
            disabled={actualizando}
            className="w-full bg-green-900 text-white py-4 rounded-lg font-bold text-lg hover:bg-green-800 transition disabled:opacity-50"
          >
            {actualizando ? '⏳ Actualizando...' : `✅ ${siguienteEstado.toUpperCase()}`}
          </button>
        )}

        {viaje.estado === 'completado' && (
          <div className="bg-green-50 border border-green-300 p-4 rounded-lg text-center">
            <p className="text-green-800 font-bold">✅ ¡Viaje completado!</p>
            <button
              onClick={() => navigate('/chofer/dashboard')}
              className="mt-3 w-full bg-green-900 text-white py-2 rounded-lg hover:bg-green-800 transition"
            >
              Volver al dashboard
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
