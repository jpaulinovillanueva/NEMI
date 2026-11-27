import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { ConfirmModal } from '../common/ConfirmModal';
import { Loading } from '../common/States';

interface ViajeConPasajero {
  id: string;
  pasajero_id: string;
  estado: string;
  precio_final: number;
  fecha_fin: string;
  calificacion_chofer?: number;
  pasajero?: {
    nombre: string;
    foto_perfil_url?: string;
  };
}

export const CalificarPasajero: React.FC = () => {
  const navigate = useNavigate();
  const { id: viajeId } = useParams<{ id: string }>();
  const { usuario } = useAuth();
  const [viaje, setViaje] = useState<ViajeConPasajero | null>(null);
  const [calificacion, setCalificacion] = useState(5);
  const [comentario, setComentario] = useState('');
  const [loading, setLoading] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const [yaCalificado, setYaCalificado] = useState(false);

  const cargarViaje = useCallback(async () => {
    try {
      setLoading(true);
      setError('');

      // Obtener viaje con datos del pasajero
      const { data: viajeData, error: viajeError } = await supabase
        .from('viajes')
        .select(`
          id,
          pasajero_id,
          estado,
          precio_final,
          fecha_fin,
          calificacion_chofer,
          perfiles!pasajero_id(
            nombre,
            foto_perfil_url
          )
        `)
        .eq('id', viajeId)
        .eq('chofer_id', usuario?.id)
        .single();

      if (viajeError) {
        throw new Error('No encontramos el viaje');
      }

      if (!viajeData) {
        throw new Error('No tienes permiso para calificar este viaje');
      }

      if (viajeData.estado !== 'completado') {
        throw new Error('Solo puedes calificar viajes completados');
      }

      // Transformar datos
      const viajeTransformado: ViajeConPasajero = {
        id: viajeData.id,
        pasajero_id: viajeData.pasajero_id,
        estado: viajeData.estado,
        precio_final: viajeData.precio_final,
        fecha_fin: viajeData.fecha_fin,
        calificacion_chofer: viajeData.calificacion_chofer,
        pasajero: (viajeData.perfiles as any)?.[0] || {
          nombre: 'Pasajero',
        },
      };

      setViaje(viajeTransformado);

      // Verificar si ya fue calificado
      if (viajeTransformado.calificacion_chofer) {
        setCalificacion(viajeTransformado.calificacion_chofer);
        setYaCalificado(true);
      }
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error cargando viaje';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  }, [usuario, viajeId]);

  useEffect(() => {
    if (!usuario || !viajeId) return;
    cargarViaje();
  }, [usuario, viajeId, cargarViaje]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!usuario || !viaje) return;

    if (calificacion < 1 || calificacion > 5) {
      setError('Calificación debe estar entre 1 y 5');
      return;
    }

    setEnviando(true);

    try {
      // Registrar calificación
      const { error: calificacionError } = await supabase
        .from('calificaciones')
        .upsert([
          {
            viaje_id: viaje.id,
            calificador_id: usuario.id,
            calificado_id: viaje.pasajero_id,
            tipo_relacion: 'chofer_pasajero',
            calificacion: calificacion,
            comentario: comentario.trim() || null,
            fecha_registro: new Date().toISOString(),
          },
        ], {
          onConflict: 'viaje_id,calificador_id',
        });

      if (calificacionError) throw calificacionError;

      // Actualizar viaje con calificación
      const { error: updateError } = await supabase
        .from('viajes')
        .update({
          calificacion_chofer: calificacion,
          comentario_chofer: comentario.trim() || null,
        })
        .eq('id', viaje.id);

      if (updateError) throw updateError;

      // Registrar en auditoría
      await supabase
        .from('auditoria')
        .insert([
          {
            usuario_id: usuario.id,
            tipo_evento: 'calificacion_registro',
            detalles: {
              viaje_id: viaje.id,
              pasajero_id: viaje.pasajero_id,
              calificacion: calificacion,
            },
            timestamp: new Date().toISOString(),
          },
        ]);

      navigate('/chofer/dashboard', {
        state: { calificacionRegistrada: true },
      });
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error registrando calificación';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setEnviando(false);
      setShowConfirm(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Calificar Pasajero" />
        <Loading mensaje="Cargando viaje..." />
      </div>
    );
  }

  if (!viaje) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Calificar Pasajero" />

        <div className="max-w-2xl mx-auto p-4 space-y-6">
          <div className="bg-red-50 border border-red-200 rounded-lg p-6 text-center">
            <p className="text-red-700 font-semibold mb-4">❌ {error}</p>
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
      <NavBar titulo="Calificar Pasajero" />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h1 className="text-3xl font-bold text-green-900 mb-2">¿Cómo fue el viaje?</h1>
          <p className="text-gray-600">Tu opinión nos ayuda a mejorar</p>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-red-700 font-semibold">❌ {error}</p>
          </div>
        )}

        {yaCalificado && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <p className="text-blue-700 font-semibold">ℹ️ Ya calificaste este viaje. Puedes actualizar tu calificación.</p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="bg-white rounded-lg shadow-md p-6 space-y-6">
          {/* Info pasajero */}
          <div className="flex items-center gap-4 pb-6 border-b border-gray-200">
            {viaje.pasajero?.foto_perfil_url ? (
              <img
                src={viaje.pasajero.foto_perfil_url}
                alt={viaje.pasajero?.nombre || 'Pasajero'}
                className="w-16 h-16 rounded-full object-cover"
              />
            ) : (
              <div className="w-16 h-16 rounded-full bg-gray-300 flex items-center justify-center text-2xl">
                👤
              </div>
            )}
            <div>
              <h2 className="text-lg font-bold text-gray-800">{viaje.pasajero?.nombre || 'Pasajero'}</h2>
              <p className="text-gray-600">Calificar experiencia</p>
            </div>
          </div>

          {/* Calificación por estrellas */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-4">Calificación</label>
            <div className="flex justify-center gap-3">
              {[1, 2, 3, 4, 5].map(star => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setCalificacion(star)}
                  disabled={enviando}
                  className={`text-5xl transition transform hover:scale-110 ${
                    star <= calificacion ? 'text-yellow-400' : 'text-gray-300'
                  }`}
                >
                  ⭐
                </button>
              ))}
            </div>
            <p className="text-center text-lg font-bold text-gray-700 mt-4">
              {calificacion} de 5 estrellas
            </p>
          </div>

          {/* Descripción de puntuación */}
          <div className="bg-gray-50 rounded-lg p-4 text-center">
            {calificacion === 5 && <p className="text-green-700 font-semibold">🤩 ¡Excelente experiencia!</p>}
            {calificacion === 4 && <p className="text-green-600 font-semibold">😊 Muy bueno</p>}
            {calificacion === 3 && <p className="text-yellow-600 font-semibold">😐 Satisfactorio</p>}
            {calificacion === 2 && <p className="text-orange-600 font-semibold">😕 Podría mejorar</p>}
            {calificacion === 1 && <p className="text-red-600 font-semibold">😞 Mala experiencia</p>}
          </div>

          {/* Comentario */}
          <div>
            <label className="block text-sm font-bold text-gray-700 mb-2">
              Comentario (Opcional)
            </label>
            <textarea
              value={comentario}
              onChange={e => setComentario(e.target.value)}
              placeholder="Cuéntanos sobre la experiencia... ¿Fue puntual? ¿Cómodo el vehículo?"
              maxLength={500}
              disabled={enviando}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-green-900 outline-none resize-none h-24"
            />
            <p className="text-gray-500 text-sm mt-1">{comentario.length}/500 caracteres</p>
          </div>

          {/* Botón submit */}
          <button
            type="submit"
            disabled={enviando}
            onClick={() => setShowConfirm(true)}
            className="w-full bg-green-900 text-white font-bold py-3 rounded-lg hover:bg-green-800 transition disabled:opacity-50"
          >
            {enviando ? '⏳ Enviando...' : '✅ Enviar Calificación'}
          </button>
        </form>

        {/* Info viaje */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h3 className="text-lg font-bold text-gray-800 mb-4">📋 Resumen del Viaje</h3>
          <div className="space-y-2 text-gray-700">
            <p><strong>ID Viaje:</strong> {viaje.id.slice(0, 8)}</p>
            <p><strong>Tarifa:</strong> ${viaje.precio_final?.toFixed(2) || '0.00'}</p>
            <p><strong>Estado:</strong> {viaje.estado}</p>
            <p><strong>Finalizado:</strong> {new Date(viaje.fecha_fin).toLocaleString()}</p>
          </div>
        </div>
      </div>

      {/* Confirmación */}
      <ConfirmModal
        mostrar={showConfirm}
        titulo="Confirmar Calificación"
        mensaje={`¿Enviar calificación de ${calificacion} estrellas para ${viaje.pasajero?.nombre}?`}
        onConfirmar={() => {
          const form = document.querySelector('form') as HTMLFormElement;
          if (form) form.dispatchEvent(new Event('submit', { bubbles: true }));
        }}
        onCancelar={() => setShowConfirm(false)}
      />
    </div>
  );
};
