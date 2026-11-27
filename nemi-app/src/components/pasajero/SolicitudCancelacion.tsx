import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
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
  const { usuario: _usuario } = useAuth();
  const [motivo, setMotivo] = useState<string>('');
  const [detalles, setDetalles] = useState<string>('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mostrarConfirmacion, setMostrarConfirmacion] = useState(false);

  const handleCancelar = async () => {
    if (!motivo) {
      setError('Debe seleccionar un motivo');
      return;
    }

    if (!id) return;

    try {
      setCargando(true);
      setError(null);

      // Actualizar viaje
      const { error: err } = await supabase
        .from('viajes')
        .update({
          estado: 'cancelado',
          razon_cancelacion: motivo,
          quien_cancelo: 'pasajero',
          actualizado_en: new Date().toISOString(),
        })
        .eq('id', id);

      if (err) throw err;

      // Registrar en incidencias si hay detalles
      if (detalles) {
        await supabase
          .from('incidencias')
          .insert({
            tipo: 'viaje',
            origen_id: id,
            origen_tipo: 'pasajero',
            descripcion: `Cancelación de viaje. Motivo: ${motivo}. ${detalles}`,
            urgencia: 'baja',
            estado: 'abierta',
          });
      }

      navigate('/pasajero/dashboard', { replace: true });
    } catch (err) {
      console.error('Error cancelando viaje:', err);
      setError('Error al cancelar viaje. Intenta de nuevo.');
      setCargando(false);
    }
  };

  if (cargando) return <Loading />;

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo="Cancelar viaje" mostrarRetorno={true} />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {/* Aviso */}
        <div className="bg-red-50 border-l-4 border-red-600 p-4 rounded">
          <p className="text-red-800 font-semibold">⚠️ Cancelación de viaje</p>
          <p className="text-sm text-red-700 mt-2">
            Las cancelaciones frecuentes pueden afectar tu calificación. 
            Después de 5 cancelaciones en 30 días, tu cuenta será pausada 24 horas.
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
            <div className="bg-red-50 border border-red-300 text-red-800 px-4 py-3 rounded-lg text-sm">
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
