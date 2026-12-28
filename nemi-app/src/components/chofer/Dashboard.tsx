import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { useAuthStore } from '../../stores';
import { NavBar } from '../common/NavBar';
import { Loading, EmptyState, ErrorState } from '../common/States';
import type { Solicitud, TurnoChofer, Viaje } from '../../types/database';

export const ChoferDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const perfil = useAuthStore(state => state.perfil);
  const [turnoActivo, setTurnoActivo] = useState<TurnoChofer | null>(null);
  const [viajeActual, setViajeActual] = useState<Viaje | null>(null);
  const [solicitudes, setSolicitudes] = useState<Solicitud[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargarDatos = useCallback(async () => {
    if (!perfil || !usuario) return;

    try {
      setCargando(true);

      const { data: chofer, error: driverError } = await supabase
        .from('choferes')
        .select('id')
        .eq('perfil_id', usuario.id)
        .single();
      if (driverError) throw driverError;

      const { data: turno, error: turnError } = await supabase
        .from('turnos_chofer')
        .select('*')
        .eq('chofer_id', chofer.id)
        .eq('estado', 'activo')
        .maybeSingle();
      if (turnError) throw turnError;

      setTurnoActivo(turno || null);

      if (turno) {
        // Cargar viaje en progreso
        const { data: viaje, error: rideError } = await supabase
          .from('viajes')
          .select('*')
          .eq('chofer_id', chofer.id)
          .in('estado', ['asignado', 'en_camino', 'llegue', 'iniciado'])
          .maybeSingle();
        if (rideError) throw rideError;

        setViajeActual(viaje || null);

        // Cargar solicitudes disponibles en la región
        const { data: solicits, error: requestsError } = await supabase
          .from('solicitudes_viaje')
          .select('*')
          .eq('estado', 'pendiente')
          .limit(10);
        if (requestsError) throw requestsError;

        setSolicitudes(solicits || []);
      } else {
        setViajeActual(null);
        setSolicitudes([]);
      }
    } catch (err) {
      console.error('Error cargando datos:', err);
      setError(err instanceof Error ? err.message : 'Error al cargar datos');
    } finally {
      setCargando(false);
    }
  }, [perfil, usuario]);

  useEffect(() => {
    cargarDatos();
    const intervalo = setInterval(cargarDatos, 10000); // Actualizar cada 10s
    return () => clearInterval(intervalo);
  }, [cargarDatos]);

  if (cargando) return <Loading />;

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo={turnoActivo ? '✅ Turno activo' : '⏸️ Sin turno'} mostrarRetorno={false} />

      <div className="max-w-2xl mx-auto p-6 space-y-6">
        {/* Estado del turno */}
        {turnoActivo ? (
          <div className="bg-green-100 border border-green-300 rounded-lg p-6">
            <h2 className="text-lg font-bold text-green-900 mb-4">🕐 Turno en progreso</h2>
            <p className="text-sm mb-4">Iniciado: {new Date(turnoActivo.inicio).toLocaleTimeString()}</p>
            <button
              onClick={() => navigate('/chofer/turno/cerrar')}
              className="w-full bg-red-600 text-white py-2 rounded hover:bg-red-700 transition"
            >
              Cerrar turno
            </button>
          </div>
        ) : (
          <div className="bg-yellow-100 border border-yellow-300 rounded-lg p-6">
            <h2 className="text-lg font-bold text-yellow-900 mb-4">⏸️ Sin turno activo</h2>
            <button
              onClick={() => navigate('/chofer/turno')}
              className="w-full bg-green-900 text-white py-2 rounded hover:bg-green-800 transition"
            >
              Iniciar turno
            </button>
          </div>
        )}

        {/* Viaje actual en progreso */}
        {viajeActual && (
          <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-blue-500">
            <h2 className="text-lg font-bold text-gray-800 mb-4">📍 Viaje en progreso</h2>
            <div className="space-y-3">
              <p className="text-sm"><strong>Pasajero:</strong> Esperando clasificación</p>
              <p className="text-sm"><strong>Origen:</strong> {viajeActual.origen_referencia}</p>
              <p className="text-sm"><strong>Destino:</strong> {viajeActual.destino_referencia}</p>
              <p className="text-sm"><strong>Estado:</strong> <span className="bg-blue-100 text-blue-800 px-2 py-1 rounded">{viajeActual.estado}</span></p>
              {viajeActual.regla_precio_version === 'pasajero_v1' ? (
                <p className="text-lg font-bold text-green-900">
                  ${Number(viajeActual.total_acordado ?? viajeActual.tarifa_total).toFixed(2)} total
                  · ${Number(viajeActual.precio_por_pasajero ?? 0).toFixed(2)} por plaza, sin comisión
                </p>
              ) : (
                <p className="text-lg font-bold text-green-900">${viajeActual.tarifa_total.toFixed(2)}</p>
              )}
            </div>
            <div className="flex gap-3 mt-4">
              <button
                onClick={() => navigate(`/chofer/viaje/${viajeActual.id}`)}
                className="flex-1 bg-blue-600 text-white py-2 rounded hover:bg-blue-700 transition"
              >
                Ver en mapa
              </button>
            </div>
          </div>
        )}

        {/* Solicitudes disponibles */}
        {turnoActivo && solicitudes.length > 0 && (
          <div className="bg-white rounded-lg shadow-md p-6">
            <h2 className="text-lg font-bold text-gray-800 mb-4">🚗 {solicitudes.length} Solicitudes disponibles</h2>
            <div className="space-y-3">
              {solicitudes.map(solicitud => (
                <div key={solicitud.id} className="p-4 border rounded-lg">
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <p className="font-semibold text-gray-800">{solicitud.origen_referencia}</p>
                      <p className="text-xs text-gray-500">↓</p>
                      <p className="font-semibold text-gray-800">{solicitud.destino_referencia}</p>
                    </div>
                    <p className="text-sm text-gray-600">El pasajero espera una oferta por plaza</p>
                  </div>
                  <button
                    onClick={() => navigate('/chofer/solicitudes-disponibles')}
                    className="w-full bg-green-900 text-white py-2 rounded hover:bg-green-800 transition font-semibold"
                  >
                    Proponer precio
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {turnoActivo && solicitudes.length === 0 && !viajeActual && (
          <EmptyState 
            icono="📭"
            titulo="Sin solicitudes"
            mensaje="Esperando nuevas solicitudes de viaje en tu zona"
          />
        )}
      </div>

      {error && (
        <ErrorState 
          titulo="Error"
          mensaje={error}
          onReintentar={cargarDatos}
        />
      )}
    </div>
  );
};
