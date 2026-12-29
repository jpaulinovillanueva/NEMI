import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { useAuthStore } from '../../stores';
import { NavBar } from '../common/NavBar';
import { Loading, EmptyState, ErrorState } from '../common/States';
import type { Viaje } from '../../types/database';

export const PasajeroDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const perfil = useAuthStore(state => state.perfil);
  const [viajes, setViajes] = useState<Viaje[]>([]);
  const [viajeActivo, setViajeActivo] = useState<Viaje | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargarViajes = useCallback(async () => {
    if (!perfil || !usuario) return;
    
    try {
      setCargando(true);
      setError(null);

      // Cargar viaje activo (si existe)
      const { data: viajeActivoData, error: errorActivo } = await supabase
        .from('viajes')
        .select('*')
        .eq('pasajero_id', perfil.id)
        .in('estado', ['asignado', 'en_camino', 'llegue', 'iniciado'])
        .maybeSingle();

      if (errorActivo) throw errorActivo;

      if (viajeActivoData) {
        setViajeActivo(viajeActivoData);
      }

      // Cargar últimos 10 viajes completados o cancelados
      const { data: viajesData, error: errorViajes } = await supabase
        .from('viajes')
        .select('*')
        .eq('pasajero_id', perfil.id)
        .in('estado', ['completado', 'cancelado'])
        .order('creado_en', { ascending: false })
        .limit(10);

      if (errorViajes) throw errorViajes;
      setViajes(viajesData || []);
    } catch (err) {
      console.error('Error cargando viajes:', err);
      setError('Error al cargar viajes. Intenta de nuevo.');
    } finally {
      setCargando(false);
    }
  }, [perfil, usuario]);

  useEffect(() => {
    cargarViajes();
  }, [cargarViajes]);

  if (cargando) return <Loading />;

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo="Mis viajes" mostrarRetorno={false} />

      <div className="max-w-2xl mx-auto p-6 space-y-6">
        <div className="grid gap-3 sm:grid-cols-2">
          <button
            onClick={() => navigate('/pasajero/solicitar-viaje')}
            className="min-h-16 w-full rounded-xl bg-green-900 px-5 py-4 text-xl font-bold text-white shadow-md transition hover:bg-green-800"
          >
            Pedir viaje
          </button>
          <button
            onClick={() => navigate('/pasajero/mandados')}
            className="min-h-16 w-full rounded-xl bg-blue-800 px-5 py-4 text-xl font-bold text-white shadow-md transition hover:bg-blue-700"
          >
            Pedir mandado
          </button>
        </div>

        {/* Viaje activo */}
        {viajeActivo && (
          <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-amber-500">
            <h2 className="text-lg font-bold text-gray-800 mb-4">📍 Viaje en progreso</h2>
            <div className="space-y-3">
              <p className="text-sm"><strong>Origen:</strong> {viajeActivo.origen_referencia}</p>
              <p className="text-sm"><strong>Destino:</strong> {viajeActivo.destino_referencia}</p>
              <p className="text-sm"><strong>Estado:</strong> <span className="bg-amber-100 text-amber-800 px-2 py-1 rounded">{viajeActivo.estado}</span></p>
              <p className="text-lg font-bold text-green-900">${viajeActivo.tarifa_total.toFixed(2)}</p>
            </div>
            <div className="flex gap-3 mt-4">
              <button
                onClick={() => navigate(`/pasajero/viaje/${viajeActivo.id}`)}
                className="flex-1 bg-green-900 text-white py-2 rounded hover:bg-green-800 transition"
              >
                Ver detalles
              </button>
              <button
                onClick={() => navigate(`/pasajero/viaje/${viajeActivo.id}/cancelar`)}
                className="flex-1 bg-red-600 text-white py-2 rounded hover:bg-red-700 transition"
              >
                Cancelar
              </button>
            </div>
          </div>
        )}

        {/* Histórico */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h2 className="text-lg font-bold text-gray-800 mb-4">📋 Histórico</h2>
          {viajes.length === 0 ? (
            <EmptyState 
              titulo="Sin viajes"
              mensaje="Aún no tienes viajes registrados"
            />
          ) : (
            <div className="space-y-3">
              {viajes.map(viaje => (
                <div
                  key={viaje.id}
                  onClick={() => navigate(`/pasajero/viaje/${viaje.id}`)}
                  className="p-4 border rounded-lg hover:bg-gray-50 cursor-pointer transition"
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="font-semibold text-gray-800">{viaje.origen_referencia} → {viaje.destino_referencia}</p>
                      <p className="text-xs text-gray-500">{new Date(viaje.creado_en).toLocaleDateString()}</p>
                    </div>
                    <span className={`px-2 py-1 text-xs rounded font-semibold ${
                      viaje.estado === 'completado' ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'
                    }`}>
                      {viaje.estado}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-green-900 mt-2">${viaje.tarifa_total.toFixed(2)}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Menu adicional */}
        <div className="grid grid-cols-2 gap-4">
          <button
            onClick={() => navigate('/pasajero/incidencias')}
            className="bg-blue-50 border border-blue-300 text-blue-900 py-4 rounded-lg hover:bg-blue-100 transition"
          >
            🔴 Reportar incidencia
          </button>
          <button
            onClick={() => navigate('/pasajero/sos')}
            className="bg-red-50 border border-red-300 text-red-900 py-4 rounded-lg hover:bg-red-100 transition"
          >
            🚨 SOS
          </button>
        </div>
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
