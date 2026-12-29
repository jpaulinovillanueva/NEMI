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
  mandados_completados: number;
  ingresos_mandados: number;
  ingresos_totales: number;
  calificacion_promedio: number;
}

interface TurnoActivo {
  id: string;
  inicio: string;
}

export const CerrarTurno: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const [turno, setTurno] = useState<TurnoActivo | null>(null);
  const [viajeActivo, setViajeActivo] = useState(false);
  const [resumen, setResumen] = useState<TurnoResumen | null>(null);
  const [loading, setLoading] = useState(true);
  const [cerrando, setCerrando] = useState(false);
  const [error, setError] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);

  const cargarTurno = useCallback(async () => {
    try {
      setLoading(true);
      setError('');

      const { data: chofer, error: choferError } = await supabase
        .from('choferes')
        .select('id')
        .eq('perfil_id', usuario?.id)
        .maybeSingle();

      if (choferError) throw choferError;
      if (!chofer) throw new Error('No hay un perfil de chofer vinculado a esta cuenta.');

      const { data: turnoData, error: turnoError } = await supabase
        .from('turnos_chofer')
        .select('*')
        .eq('chofer_id', chofer.id)
        .eq('estado', 'activo')
        .maybeSingle();

      if (turnoError) throw turnoError;
      if (!turnoData) {
        setError('No hay turno activo para cerrar');
        setTurno(null);
        setResumen(null);
        setViajeActivo(false);
        return;
      }

      setTurno(turnoData);

      const { data: viajesActivos, error: viajesActivosError } = await supabase
        .from('viajes')
        .select('id')
        .eq('turno_chofer_id', turnoData.id)
        .in('estado', ['asignado', 'en_camino', 'llegue', 'iniciado'])
        .limit(1);

      if (viajesActivosError) throw viajesActivosError;
      const { data: mandadosActivos, error: mandadosActivosError } = await supabase
        .from('mandados')
        .select('id')
        .eq('turno_id', turnoData.id)
        .in('estado', ['aceptado', 'recogido', 'en_camino'])
        .limit(1);
      if (mandadosActivosError) throw mandadosActivosError;
      setViajeActivo(Boolean(viajesActivos?.length || mandadosActivos?.length));

      const fechaInicio = new Date(turnoData.inicio);
      const duracionMinutos = Math.floor((Date.now() - fechaInicio.getTime()) / 60000);

      const { data: viajes } = await supabase
        .from('viajes')
        .select('tarifa_chofer, calificacion_chofer')
        .eq('turno_chofer_id', turnoData.id)
        .eq('estado', 'completado');

      const ingresosTotales = viajes?.reduce((sum, v) => sum + (v.tarifa_chofer || 0), 0) || 0;
      const { data: mandados, error: mandadosError } = await supabase
        .from('mandados')
        .select('estado, precio_mandado, pago_mandado_estado')
        .eq('turno_id', turnoData.id)
        .eq('estado', 'entregado');
      if (mandadosError) throw mandadosError;
      const mandadosPagados = mandados?.filter(mandado => mandado.pago_mandado_estado === 'pagado') ?? [];
      const ingresosMandados = mandadosPagados.reduce(
        (sum, mandado) => sum + Number(mandado.precio_mandado ?? 0),
        0,
      );
      const calificaciones = viajes?.filter(v => v.calificacion_chofer).map(v => v.calificacion_chofer) || [];
      const calificacionPromedio = calificaciones.length > 0
        ? calificaciones.reduce((a, b) => a + b, 0) / calificaciones.length
        : 0;

      setResumen({
        duracion_minutos: duracionMinutos,
        viajes_completados: viajes?.length || 0,
        mandados_completados: mandadosPagados.length,
        ingresos_mandados: ingresosMandados,
        ingresos_totales: ingresosTotales + ingresosMandados,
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
    if (!usuario || !turno || cerrando) return;

    setCerrando(true);

    try {
      setError('');
      const { data: viajesActivos, error: viajesActivosError } = await supabase
        .from('viajes')
        .select('id')
        .eq('turno_chofer_id', turno.id)
        .in('estado', ['asignado', 'en_camino', 'llegue', 'iniciado'])
        .limit(1);

      if (viajesActivosError) throw viajesActivosError;
      const { data: mandadosActivos, error: mandadosActivosError } = await supabase
        .from('mandados')
        .select('id')
        .eq('turno_id', turno.id)
        .in('estado', ['aceptado', 'recogido', 'en_camino'])
        .limit(1);
      if (mandadosActivosError) throw mandadosActivosError;
      if (viajesActivos?.length || mandadosActivos?.length) {
        setViajeActivo(true);
        throw new Error('Finaliza o cancela el viaje o mandado activo antes de cerrar tu turno.');
      }

      const { error: updateError } = await supabase
        .from('turnos_chofer')
        .update({
          estado: 'finalizado',
          fin: new Date().toISOString(),
        })
        .eq('id', turno.id);

      if (updateError) throw updateError;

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
            <p role="alert" className="text-yellow-700 font-semibold mb-4">⚠️ {error}</p>
            <button
              type="button"
              onClick={() => void cargarTurno()}
              className="bg-yellow-700 text-white font-bold py-2 px-6 rounded-lg hover:bg-yellow-800 transition mr-2"
            >
              Reintentar
            </button>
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
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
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

            <div className="bg-emerald-50 rounded-lg p-4 border-l-4 border-emerald-600">
              <p className="text-gray-600 text-sm font-semibold mb-1">📦 Mandados pagados</p>
              <p className="text-2xl font-bold text-emerald-900">
                {resumen?.mandados_completados || 0}
              </p>
            </div>

            {/* Ingresos */}
            <div className="bg-yellow-50 rounded-lg p-4 border-l-4 border-yellow-600">
              <p className="text-gray-600 text-sm font-semibold mb-1">💰 Ingresos totales</p>
              <p className="text-2xl font-bold text-yellow-900">
                ${resumen?.ingresos_totales?.toFixed(2) || '0.00'}
              </p>
            </div>

            <div className="bg-teal-50 rounded-lg p-4 border-l-4 border-teal-600">
              <p className="text-gray-600 text-sm font-semibold mb-1">Ganancia por mandados</p>
              <p className="text-2xl font-bold text-teal-900">
                ${resumen?.ingresos_mandados?.toFixed(2) || '0.00'}
              </p>
              <p className="text-xs text-gray-600">No incluye mercancía.</p>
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
        {resumen && (resumen.viajes_completados > 0 || resumen.mandados_completados > 0) && (
          <div className="bg-white rounded-lg shadow-md p-6">
            <h2 className="text-xl font-bold text-green-900 mb-4">📊 Detalles Importantes</h2>
            <ul className="space-y-2 text-gray-700">
              {resumen.viajes_completados > 0 && (
                <li>✅ Promedio por viaje: ${((resumen.ingresos_totales - resumen.ingresos_mandados) / resumen.viajes_completados).toFixed(2)}</li>
              )}
              <li>✅ Viajes completados: {resumen.viajes_completados}</li>
              <li>✅ Mandados pagados: {resumen.mandados_completados}</li>
              {resumen.calificacion_promedio > 0 && (
                <li>✅ Clientes satisfechos: {Math.round((resumen.calificacion_promedio / 5) * 100)}%</li>
              )}
            </ul>
          </div>
        )}

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p role="alert" className="text-red-700 font-semibold">❌ {error}</p>
          </div>
        )}
        {viajeActivo && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4">
            <p role="status" className="text-amber-900 font-semibold">
            Finaliza o cancela el viaje o mandado activo antes de cerrar tu turno.
            </p>
          </div>
        )}

        {/* Botones */}
        <div className="space-y-3">
          <button
            onClick={() => setShowConfirm(true)}
            disabled={cerrando || viajeActivo}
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
        cargando={cerrando}
      />
    </div>
  );
};
