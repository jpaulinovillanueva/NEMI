import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { useAuthStore } from '../../stores';
import { NavBar } from '../common/NavBar';
import { Loading, EmptyState, ErrorState } from '../common/States';
import type { Viaje } from '../../types/database';

export const MisViajesPasajero: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const perfil = useAuthStore(state => state.perfil);
  const [viajes, setViajes] = useState<Viaje[]>([]);
  const [filtro, setFiltro] = useState<'todos' | 'completados' | 'cancelados'>('todos');
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargarViajes = useCallback(async () => {
    if (!perfil || !usuario) return;
    
    try {
      setCargando(true);
      setError(null);

      let query = supabase
        .from('viajes')
        .select('*')
        .eq('pasajero_id', perfil.id);

      // Aplicar filtro
      if (filtro === 'completados') {
        query = query.eq('estado', 'completado');
      } else if (filtro === 'cancelados') {
        query = query.eq('estado', 'cancelado');
      } else {
        // todos
        query = query.in('estado', ['completado', 'cancelado']);
      }

      const { data, error: err } = await query
        .order('creado_en', { ascending: false })
        .limit(50);

      if (err) throw err;
      setViajes(data || []);
    } catch (err) {
      console.error('Error cargando viajes:', err);
      setError('Error al cargar viajes. Intenta de nuevo.');
    } finally {
      setCargando(false);
    }
  }, [perfil, usuario, filtro]);

  useEffect(() => {
    cargarViajes();
  }, [cargarViajes]);

  if (cargando) return <Loading />;

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo="Mis viajes" mostrarRetorno={true} />

      <div className="max-w-2xl mx-auto p-4 space-y-4">
        {/* Filtros */}
        <div className="flex gap-2 justify-center">
          <button
            onClick={() => setFiltro('todos')}
            className={`px-4 py-2 rounded font-semibold transition ${
              filtro === 'todos'
                ? 'bg-green-900 text-white'
                : 'bg-gray-200 text-gray-800 hover:bg-gray-300'
            }`}
          >
            Todos ({viajes.length})
          </button>
          <button
            onClick={() => setFiltro('completados')}
            className={`px-4 py-2 rounded font-semibold transition ${
              filtro === 'completados'
                ? 'bg-green-900 text-white'
                : 'bg-gray-200 text-gray-800 hover:bg-gray-300'
            }`}
          >
            Completados
          </button>
          <button
            onClick={() => setFiltro('cancelados')}
            className={`px-4 py-2 rounded font-semibold transition ${
              filtro === 'cancelados'
                ? 'bg-green-900 text-white'
                : 'bg-gray-200 text-gray-800 hover:bg-gray-300'
            }`}
          >
            Cancelados
          </button>
        </div>

        {/* Lista de viajes */}
        {viajes.length === 0 ? (
          <EmptyState 
            titulo="Sin viajes"
            mensaje={`No hay viajes ${filtro === 'todos' ? '' : filtro}`}
          />
        ) : (
          <div className="space-y-3">
            {viajes.map(viaje => (
              <div
                key={viaje.id}
                onClick={() => navigate(`/pasajero/viaje/${viaje.id}`)}
                className="bg-white p-4 rounded-lg shadow hover:shadow-lg cursor-pointer transition border-l-4 border-green-900"
              >
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <p className="font-bold text-gray-800">
                      📍 {viaje.origen_referencia}
                    </p>
                    <p className="text-sm text-gray-500 ml-6">
                      ➜ {viaje.destino_referencia}
                    </p>
                  </div>
                  <span className={`px-2 py-1 text-xs rounded font-semibold ${
                    viaje.estado === 'completado'
                      ? 'bg-green-100 text-green-800'
                      : 'bg-red-100 text-red-800'
                  }`}>
                    {viaje.estado.toUpperCase()}
                  </span>
                </div>

                <div className="flex justify-between items-center mt-3 pt-3 border-t border-gray-200">
                  <span className="text-xs text-gray-500">
                    {new Date(viaje.creado_en).toLocaleDateString('es-MX', {
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit'
                    })}
                  </span>
                  <span className="text-lg font-bold text-green-900">
                    ${viaje.tarifa_total.toFixed(2)}
                  </span>
                </div>

                {viaje.chofer_id && (
                  <div className="mt-3 pt-3 border-t border-gray-200 text-sm">
                    <p className="text-gray-600">
                      🚗 {viaje.distancia_km.toFixed(2)} km
                    </p>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {error && (
        <ErrorState 
          titulo="Error"
          mensaje={error}
          onReintentar={cargarViajes}
        />
      )}
    </div>
  );
};
