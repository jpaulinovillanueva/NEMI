import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { ConfirmModal } from '../common/ConfirmModal';
import { Loading } from '../common/States';

interface TurnoResumen {
  duracion_minutos: number;
  viajes_completados: number;
  ingresos_totales: number;
  calificacion_promedio: number;
  ubicacion_cierre_lat?: number;
  ubicacion_cierre_lon?: number;
}

export const CerrarTurno: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const [turno, setTurno] = useState<any>(null);
  const [resumen, setResumen] = useState<TurnoResumen | null>(null);
  const [loading, setLoading] = useState(true);
  const [cerrando, setCerrando] = useState(false);
  const [error, setError] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);

  const cargarTurno = useCallback(async () => {
    try {
      setLoading(true);
      setError('');

      // Obtener turno activo
      const { data: turnoData, error: turnoError } = await supabase
        .from('turnos_chofer')
        .select('*')
        .eq('usuario_id', usuario?.id)
        .eq('estado', 'activo')
        .single();

      if (turnoError || !turnoData) {
        setError('No hay turno activo para cerrar');
        setTurno(null);
        return;
      }

      setTurno(turnoData);

      // Calcular resumen
      const fechaInicio = new Date(turnoData.fecha_inicio);
      const duracionMinutos = Math.floor((Date.now() - fechaInicio.getTime()) / 60000);

      // Obtener viajes completados en este turno
      const { data: viajes } = await supabase
        .from('viajes')
        .select('precio_final, calificacion_chofer')
        .eq('chofer_id', usuario?.id)
        .eq('turno_id', turnoData.id)
        .eq('estado', 'completado');

      const ingresosTotales = viajes?.reduce((sum, v) => sum + (v.precio_final || 0), 0) || 0;
      const calificaciones = viajes?.filter(v => v.calificacion_chofer).map(v => v.calificacion_chofer) || [];
      const calificacionPromedio = calificaciones.length > 0
        ? calificaciones.reduce((a, b) => a + b, 0) / calificaciones.length
        : 0;

      setResumen({
        duracion_minutos: duracionMinutos,
        viajes_completados: viajes?.length || 0,
        ingresos_totales: ingresosTotales,
        calificacion_promedio: calificacionPromedio,
      });
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error cargando turno';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  }, [usuario]);

  useEffect(() => {
    if (!usuario) return;
    cargarTurno();
  }, [usuario, cargarTurno]);

  const handleCerrarTurno = async () => {
    if (!usuario || !turno) return;

    setCerrando(true);

    try {
      // Obtener ubicación actual
      let ubicacionCierre = { lat: 0, lon: 0 };

      if (navigator.geolocation) {
        try {
          const position = await new Promise<GeolocationPosition>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 5000 });
          });

          ubicacionCierre = {
            lat: position.coords.latitude,
            lon: position.coords.longitude,
          };
        } catch (err) {
          console.error('Error obteniendo ubicación:', err);
          // Continuar sin ubicación
        }
      }

      // Actualizar turno a cerrado
      const { error: updateError } = await supabase
        .from('turnos_chofer')
        .update({
          estado: 'cerrado',
          fecha_cierre: new Date().toISOString(),
          ubicacion_cierre_lat: ubicacionCierre.lat,
          ubicacion_cierre_lon: ubicacionCierre.lon,
        })
        .eq('id', turno.id);

      if (updateError) throw updateError;

      // Registrar en auditoría
      await supabase
        .from('auditoria')
        .insert([
          {
            usuario_id: usuario.id,
            tipo_evento: 'turno_cerrado',
            detalles: {
              turno_id: turno.id,
              viajes_completados: resumen?.viajes_completados,
              ingresos: resumen?.ingresos_totales,
              duracion_minutos: resumen?.duracion_minutos,
            },
            timestamp: new Date().toISOString(),
          },
        ]);

      // Ir al dashboard
      navigate('/chofer/dashboard', {
        state: { turnoCompletado: true },
      });
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error cerrando turno';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setCerrando(false);
      setShowConfirm(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Cerrar Turno" />
        <Loading mensaje="Cargando turno..." />
      </div>
    );
  }

  if (!turno) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Cerrar Turno" />

        <div className="max-w-2xl mx-auto p-4 space-y-6">
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-6 text-center">
            <p className="text-yellow-700 font-semibold mb-4">⚠️ {error}</p>
            <button
              onClick={() => navigate('/chofer/dashboard')}
              className="bg-green-900 text-white font-bold py-2 px-6 rounded-lg hover:bg-green-800 transition"
            >
              Ir al Dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Cerrar Turno" />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {/* Resumen de turno */}
        <div className="bg-white rounded-lg shadow-md p-6 space-y-6">
          <h1 className="text-3xl font-bold text-green-900 mb-2">Resumen de Turno</h1>

          {/* Estadísticas */}
          <div className="grid grid-cols-2 gap-4">
            {/* Duración */}
            <div className="bg-blue-50 rounded-lg p-4 border-l-4 border-blue-600">
              <p className="text-gray-600 text-sm font-semibold mb-1">⏱️ Duración</p>
              <p className="text-2xl font-bold text-blue-900">
                {resumen?.duracion_minutos ? (
                  <>
                    {Math.floor(resumen.duracion_minutos / 60)}h{' '}
                    {resumen.duracion_minutos % 60}m
                  </>
                ) : (
                  '0m'
                )}
              </p>
            </div>

            {/* Viajes */}
            <div className="bg-green-50 rounded-lg p-4 border-l-4 border-green-600">
              <p className="text-gray-600 text-sm font-semibold mb-1">🚗 Viajes</p>
              <p className="text-2xl font-bold text-green-900">
                {resumen?.viajes_completados || 0}
              </p>
            </div>

            {/* Ingresos */}
            <div className="bg-yellow-50 rounded-lg p-4 border-l-4 border-yellow-600">
              <p className="text-gray-600 text-sm font-semibold mb-1">💰 Ingresos</p>
              <p className="text-2xl font-bold text-yellow-900">
                ${resumen?.ingresos_totales?.toFixed(2) || '0.00'}
              </p>
            </div>

            {/* Calificación */}
            <div className="bg-purple-50 rounded-lg p-4 border-l-4 border-purple-600">
              <p className="text-gray-600 text-sm font-semibold mb-1">⭐ Calificación</p>
              <p className="text-2xl font-bold text-purple-900">
                {resumen?.calificacion_promedio?.toFixed(1) || '-'}
              </p>
            </div>
          </div>
        </div>

        {/* Detalles de viajes */}
        {resumen && resumen.viajes_completados > 0 && (
          <div className="bg-white rounded-lg shadow-md p-6">
            <h2 className="text-xl font-bold text-green-900 mb-4">📊 Detalles Importantes</h2>
            <ul className="space-y-2 text-gray-700">
              <li>✅ Promedio por viaje: ${(resumen.ingresos_totales / resumen.viajes_completados).toFixed(2)}</li>
              <li>✅ Viajes completados: {resumen.viajes_completados}</li>
              {resumen.calificacion_promedio > 0 && (
                <li>✅ Clientes satisfechos: {Math.round((resumen.calificacion_promedio / 5) * 100)}%</li>
              )}
            </ul>
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-red-700 font-semibold">❌ {error}</p>
          </div>
        )}

        {/* Botones */}
        <div className="space-y-3">
          <button
            onClick={() => setShowConfirm(true)}
            disabled={cerrando}
            className="w-full bg-red-600 text-white font-bold py-3 rounded-lg hover:bg-red-700 transition disabled:opacity-50"
          >
            {cerrando ? '⏳ Cerrando...' : '⏹️ Confirmar Cierre de Turno'}
          </button>

          <button
            onClick={() => navigate('/chofer/dashboard')}
            disabled={cerrando}
            className="w-full bg-gray-600 text-white font-bold py-3 rounded-lg hover:bg-gray-700 transition"
          >
            ← Volver (Continuar Turno)
          </button>
        </div>

        {/* Aviso */}
        <div className="bg-orange-50 border border-orange-200 rounded-lg p-4">
          <p className="text-orange-700 text-sm">
            ⚠️ Al cerrar tu turno, dejarás de estar disponible para aceptar nuevos viajes.
            Tu ubicación no será compartida hasta que inicies un nuevo turno.
          </p>
        </div>
      </div>

      {/* Confirmación */}
      <ConfirmModal
        mostrar={showConfirm}
        titulo="Cerrar Turno"
        mensaje="¿Estás seguro de que quieres cerrar tu turno? No podrás aceptar nuevos viajes hasta que lo reinicies."
        onConfirmar={handleCerrarTurno}
        onCancelar={() => setShowConfirm(false)}
      />
    </div>
  );
};
