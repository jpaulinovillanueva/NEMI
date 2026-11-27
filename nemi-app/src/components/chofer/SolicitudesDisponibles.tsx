import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { useAuthStore } from '../../stores';
import { NavBar } from '../common/NavBar';
import { Loading, EmptyState } from '../common/States';
import type { Solicitud } from '../../types/database';

// Simulación de sonido urgente
const reproducirSonidoUrgente = () => {
  // En producción, usar Web Audio API o archivo de audio
  const audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
  const oscillator = audioContext.createOscillator();
  const gainNode = audioContext.createGain();
  
  oscillator.connect(gainNode);
  gainNode.connect(audioContext.destination);
  
  oscillator.frequency.value = 800;
  oscillator.type = 'sine';
  
  gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
  gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
  
  oscillator.start(audioContext.currentTime);
  oscillator.stop(audioContext.currentTime + 0.5);
};

export const SolicitudesDisponibles: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const perfil = useAuthStore(state => state.perfil);
  const [solicitudes, setSolicitudes] = useState<Solicitud[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aceptandoId, setAceptandoId] = useState<string | null>(null);

  const cargarSolicitudes = useCallback(async () => {
    if (!perfil || !usuario) return;
    
    try {
      setError(null);

      // Obtener solicitudes pendientes (no más de 1 minuto)
      const ahora = new Date();
      const hace1Minuto = new Date(ahora.getTime() - 60000);

      const { data, error: err } = await supabase
        .from('solicitudes_viaje')
        .select('*')
        .eq('estado', 'pendiente')
        .gte('creado_en', hace1Minuto.toISOString())
        .order('creado_en', { ascending: false })
        .limit(20);

      if (err) throw err;
      setSolicitudes(data || []);
      
      if (data && data.length > 0) {
        reproducirSonidoUrgente();
      }
    } catch (err) {
      console.error('Error cargando solicitudes:', err);
      setError('Error al cargar solicitudes');
    } finally {
      setCargando(false);
    }
  }, [perfil, usuario]);

  useEffect(() => {
    cargarSolicitudes();
    // Recargar cada 5 segundos
    const intervalo = setInterval(cargarSolicitudes, 5000);
    return () => clearInterval(intervalo);
  }, [perfil, usuario, cargarSolicitudes]);

  const handleAceptar = async (solicitudId: string) => {
    if (!perfil || !usuario) return;
    
    try {
      setAceptandoId(solicitudId);

      // Obtener turno activo del chofer
      const { data: turno, error: errTurno } = await supabase
        .from('turnos_chofer')
        .select('id, vehiculo_id')
        .eq('chofer_id', perfil.id)
        .eq('activo', true)
        .single();

      if (errTurno || !turno) {
        throw new Error('No tienes un turno activo. Por favor, inicia turno.');
      }

      // Obtener solicitud
      const { data: solicitud, error: errSolicitud } = await supabase
        .from('solicitudes_viaje')
        .select('*')
        .eq('id', solicitudId)
        .single();

      if (errSolicitud || !solicitud) {
        throw new Error('Solicitud no encontrada');
      }

      // ATOMICIDAD: Cambiar estado de solicitud a "aceptada"
      const { error: errActualizar } = await supabase
        .from('solicitudes_viaje')
        .update({ estado: 'aceptada' })
        .eq('id', solicitudId)
        .eq('estado', 'pendiente'); // Double-check para atomicidad

      if (errActualizar) throw errActualizar;

      // Crear viaje
      const { data: viaje, error: errViaje } = await supabase
        .from('viajes')
        .insert({
          solicitud_id: solicitudId,
          pasajero_id: solicitud.pasajero_id,
          chofer_id: perfil.id,
          turno_chofer_id: turno.id,
          origen_lat: solicitud.origen_lat,
          origen_lng: solicitud.origen_lng,
          origen_referencia: solicitud.origen_referencia,
          destino_lat: solicitud.destino_lat,
          destino_lng: solicitud.destino_lng,
          destino_referencia: solicitud.destino_referencia,
          distancia_km: solicitud.distancia_estimada,
          tarifa_base: 15, // De configuración regional
          tarifa_por_km: 6,
          tarifa_total: solicitud.tarifa_estimada,
          tarifa_chofer: solicitud.tarifa_estimada * 0.8, // 80% al chofer
          tarifa_plataforma: solicitud.tarifa_estimada * 0.2, // 20% a Nemi
          estado: 'asignado',
        })
        .select()
        .single();

      if (errViaje) throw errViaje;

      navigate(`/chofer/viaje/${viaje.id}`);
    } catch (err) {
      console.error('Error aceptando solicitud:', err);
      setError(err instanceof Error ? err.message : 'Error al aceptar solicitud');
      setAceptandoId(null);
    }
  };

  if (cargando) return <Loading />;

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo="Solicitudes disponibles" mostrarRetorno={true} />

      <div className="max-w-2xl mx-auto p-4 space-y-4">
        {/* Info de actualización */}
        <div className="bg-blue-50 border border-blue-300 p-3 rounded-lg text-sm text-blue-800">
          <p>🔄 Se actualiza automáticamente cada 5 segundos</p>
        </div>

        {/* Error */}
        {error && (
          <div className="bg-red-50 border border-red-300 text-red-800 px-4 py-3 rounded-lg text-sm">
            {error}
          </div>
        )}

        {/* Lista de solicitudes */}
        {solicitudes.length === 0 ? (
          <EmptyState 
            titulo="Sin solicitudes"
            mensaje="No hay solicitudes disponibles en este momento"
          />
        ) : (
          <div className="space-y-3">
            {solicitudes.map(solicitud => (
              <div
                key={solicitud.id}
                className="bg-white p-4 rounded-lg shadow-md border-l-4 border-amber-500 hover:shadow-lg transition"
              >
                <div className="flex justify-between items-start mb-3">
                  <h3 className="font-bold text-lg text-gray-800">
                    📍 Nueva solicitud
                  </h3>
                  <span className="text-xs bg-amber-100 text-amber-800 px-2 py-1 rounded font-semibold">
                    NUEVO
                  </span>
                </div>

                <div className="space-y-2 mb-4">
                  <div>
                    <p className="text-sm text-gray-500">Origen</p>
                    <p className="font-semibold text-gray-800">{solicitud.origen_referencia}</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Destino</p>
                    <p className="font-semibold text-gray-800">{solicitud.destino_referencia}</p>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 mb-4 pt-3 border-t border-gray-200">
                  <div>
                    <p className="text-sm text-gray-500">Distancia est.</p>
                    <p className="font-bold text-green-900">{solicitud.distancia_estimada.toFixed(1)} km</p>
                  </div>
                  <div>
                    <p className="text-sm text-gray-500">Tarifa</p>
                    <p className="font-bold text-green-900">${solicitud.tarifa_estimada.toFixed(2)}</p>
                  </div>
                </div>

                <button
                  onClick={() => handleAceptar(solicitud.id)}
                  disabled={aceptandoId === solicitud.id}
                  className="w-full bg-green-900 text-white py-3 rounded-lg font-bold text-lg hover:bg-green-800 transition disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {aceptandoId === solicitud.id ? '⏳ Aceptando...' : '✅ Aceptar'}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
