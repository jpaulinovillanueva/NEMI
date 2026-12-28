import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import {
  cancelacionesService,
  mensajeResultadoCancelacion,
  mensajeResumenCancelaciones,
  traducirErrorCancelacion,
  type ResumenCancelaciones,
} from '../../services/cancelaciones';
import { NavBar } from '../common/NavBar';
import { Loading } from '../common/States';
import { ConfirmModal } from '../common/ConfirmModal';

const MOTIVOS_CANCELACION = [
  { id: 'cambio_de_planes', label: 'Cambio de planes' },
  { id: 'chofer_no_disponible', label: 'Chofer no disponible' },
  { id: 'vehiculo_problema', label: 'Problema con el vehículo' },
  { id: 'espera_larga', label: 'Espera muy larga' },
  { id: 'otro', label: 'Otro motivo' },
];

export const SolicitudCancelacion: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const [motivo, setMotivo] = useState<string>('');
  const [detalles, setDetalles] = useState<string>('');
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mostrarConfirmacion, setMostrarConfirmacion] = useState(false);
  const [resumen, setResumen] = useState<ResumenCancelaciones | null>(null);
  const [resultadoMensaje, setResultadoMensaje] = useState<string | null>(null);
  const enviando = useRef(false);
  const tituloResultado = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let activo = true;
    cancelacionesService.obtenerResumen()
      .then(valor => { if (activo) setResumen(valor); })
      .catch(() => { if (activo) setResumen(null); });
    return () => { activo = false; };
  }, []);

  useEffect(() => {
    if (resultadoMensaje) tituloResultado.current?.focus();
  }, [resultadoMensaje]);

  const handleCancelar = async () => {
    if (enviando.current) return;
    if (!motivo) {
      setError('Debe seleccionar un motivo');
      return;
    }

    if (!id || !usuario?.id) {
      setError('No se pudo identificar la sesión o el viaje.');
      return;
    }

    enviando.current = true;
    let cancelado = false;
    try {
      setCargando(true);
      setError(null);

      const motivoSeleccionado = MOTIVOS_CANCELACION.find(opcion => opcion.id === motivo)?.label;
      if (!motivoSeleccionado) throw new Error('Debe seleccionar un motivo válido.');
      const motivoCompleto = detalles.trim()
        ? `${motivoSeleccionado}: ${detalles.trim()}`
        : motivoSeleccionado;

      const { data, error: cancelError } = await supabase.rpc('cancel_service', {
        p_id_servicio: id,
        p_tipo_servicio: 'viaje',
        p_motivo: motivoCompleto,
        p_idempotency_key: idempotencyKey,
      });
      if (cancelError) throw cancelError;

      const resultado = Array.isArray(data) ? data[0] : data;
      if (!resultado?.exito) {
        setError(resultado?.pausa_activa
          ? mensajeResultadoCancelacion(resultado)
          : resultado?.mensaje || 'No se pudo cancelar el viaje.');
        setMostrarConfirmacion(false);
        return;
      }
      cancelado = true;

      // Registrar en incidencias si hay detalles
      if (detalles.trim()) {
        const { error: incidentError } = await supabase
          .from('incidencias')
          .insert({
            tipo: 'viaje',
            origen_id: usuario.id,
            origen_tipo: 'pasajero',
            viaje_id: id,
            descripcion: `Cancelación de viaje. ${motivoCompleto}`,
            urgencia: 'baja',
            estado: 'abierta',
          });
        if (incidentError) throw incidentError;
      }

      setMostrarConfirmacion(false);
      setResultadoMensaje(mensajeResultadoCancelacion(resultado));
    } catch (error) {
      console.error('Error cancelando viaje:', error);
      const detalleError = traducirErrorCancelacion(error);
      if (cancelado) {
        setMostrarConfirmacion(false);
        setResultadoMensaje(`Tu viaje fue cancelado, pero no pudimos guardar los detalles adicionales. ${detalleError}`);
      } else {
        setError(detalleError);
        setMostrarConfirmacion(false);
      }
    } finally {
      enviando.current = false;
      setCargando(false);
    }
  };

  if (cargando) return <Loading />;

  if (resultadoMensaje) {
    return (
      <div className="min-h-screen bg-gray-50">
        <NavBar titulo="Cancelar viaje" />
        <main className="max-w-2xl mx-auto p-4 space-y-4">
          <div role="status" className="bg-white rounded-lg shadow-md p-6 space-y-3">
            <h1 ref={tituloResultado} tabIndex={-1} className="text-xl font-bold text-green-900">
              Viaje cancelado
            </h1>
            <p className="text-gray-800">{resultadoMensaje}</p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={() => navigate('/pasajero/dashboard', { replace: true })}
              className="flex-1 bg-green-900 text-white py-3 rounded-lg font-semibold"
            >
              Volver al inicio
            </button>
            <button
              type="button"
              onClick={() => navigate('/pasajero/viajes')}
              className="flex-1 border border-gray-300 text-gray-800 py-3 rounded-lg font-semibold"
            >
              Consultar mi historial
            </button>
            <button
              type="button"
              onClick={() => navigate('/pasajero/incidencias/reportar')}
              className="flex-1 border border-gray-300 text-gray-800 py-3 rounded-lg font-semibold"
            >
              Contactar a soporte
            </button>
          </div>
        </main>
      </div>
    );
  }

  const avisoVigente = resumen ? mensajeResumenCancelaciones(resumen) : null;

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo="Cancelar viaje" mostrarRetorno={true} />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {/* Aviso */}
        <div role="status" className="bg-red-50 border-l-4 border-red-600 p-4 rounded">
          <p className="text-red-800 font-semibold">⚠️ Cancelación de viaje</p>
          <p className="text-sm text-red-700 mt-2">
            {avisoVigente ?? 'Las cancelaciones frecuentes pueden generar restricciones temporales.'}
          </p>
        </div>

        {/* Formulario */}
        <div className="bg-white rounded-lg shadow-md p-6 space-y-4">
          <div>
            <label className="block text-sm font-semibold text-gray-800 mb-2">
              Motivo de cancelación *
            </label>
            <div className="space-y-2">
              {MOTIVOS_CANCELACION.map((m) => (
                <label key={m.id} className="flex items-center gap-3 cursor-pointer p-3 border rounded-lg hover:bg-gray-50 transition" >
                  <input
                    type="radio"
                    name="motivo"
                    value={m.id}
                    checked={motivo === m.id}
                    onChange={(e) => setMotivo(e.target.value)}
                    className="w-4 h-4"
                  />
                  <span className="text-gray-800">{m.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-semibold text-gray-800 mb-2">
              Detalles adicionales (opcional)
            </label>
            <textarea
              value={detalles}
              onChange={(e) => setDetalles(e.target.value)}
              placeholder="Cuéntanos más sobre tu cancelación..."
              className="w-full border border-gray-300 rounded-lg p-3 resize-none focus:outline-none focus:ring-2 focus:ring-green-900"
              rows={4}
              maxLength={500}
            />
            <p className="text-xs text-gray-500 mt-1">{detalles.length}/500</p>
          </div>

          {error && (
            <div role="alert" className="bg-red-50 border border-red-300 text-red-800 px-4 py-3 rounded-lg text-sm">
              {error}
            </div>
          )}

          <div className="flex gap-3 pt-4">
            <button
              onClick={() => navigate(-1)}
              className="flex-1 border border-gray-300 text-gray-800 py-3 rounded-lg font-semibold hover:bg-gray-50 transition"
            >
              Mantener viaje
            </button>
            <button
              onClick={() => setMostrarConfirmacion(true)}
              disabled={!motivo || cargando}
              className="flex-1 bg-red-600 text-white py-3 rounded-lg font-semibold hover:bg-red-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Cancelar viaje
            </button>
          </div>
        </div>
      </div>

      {/* Modal de confirmación */}
      <ConfirmModal
        titulo="¿Cancelar viaje?"
        mensaje="Esta acción no se puede deshacer. Se registrará como una cancelación."
        mostrar={mostrarConfirmacion}
        onConfirmar={handleCancelar}
        onCancelar={() => setMostrarConfirmacion(false)}
        textoBtnConfirmar="Sí, cancelar"
        textoBtnCancelar="No, mantener"
        tipo="peligroso"
      />
    </div>
  );
};
