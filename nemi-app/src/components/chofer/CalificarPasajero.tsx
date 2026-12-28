import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { ConfirmModal } from '../common/ConfirmModal';
import { Loading } from '../common/States';

interface ViajeConPasajero {
  id: string;
  pasajeroPerfilId: string;
  estado: string;
  tarifa_total: number;
  fin_viaje: string | null;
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
  const [calificacionId, setCalificacionId] = useState<string | null>(null);

  const cargarViaje = useCallback(async () => {
    try {
      setLoading(true);
      setError('');

      const { data: chofer, error: choferError } = await supabase
        .from('choferes')
        .select('id')
        .eq('perfil_id', usuario?.id)
        .maybeSingle();

      if (choferError) throw choferError;
      if (!chofer) throw new Error('No tienes permiso para calificar este viaje');

      const { data: viajeData, error: viajeError } = await supabase
        .from('viajes')
        .select(`
          id,
          pasajero_id,
          estado,
          tarifa_total,
          fin_viaje,
          pasajeros(
            perfil_id,
            perfiles(nombre, foto_perfil_url)
          )
        `)
        .eq('id', viajeId)
        .eq('chofer_id', chofer.id)
        .maybeSingle();

      if (viajeError) throw viajeError;

      if (!viajeData) {
        throw new Error('No tienes permiso para calificar este viaje');
      }

      if (viajeData.estado !== 'completado') {
        throw new Error('Solo puedes calificar viajes completados');
      }

      const pasajeros = viajeData.pasajeros as Array<{
        perfil_id: string;
        perfiles: Array<{ nombre: string; foto_perfil_url?: string }>;
      }> | null;
      const pasajero = pasajeros?.[0];
      if (!pasajero?.perfil_id) throw new Error('No encontramos los datos del pasajero');

      const viajeTransformado: ViajeConPasajero = {
        id: viajeData.id,
        pasajeroPerfilId: pasajero.perfil_id,
        estado: viajeData.estado,
        tarifa_total: viajeData.tarifa_total,
        fin_viaje: viajeData.fin_viaje,
        pasajero: pasajero.perfiles?.[0] || {
          nombre: 'Pasajero',
        },
      };

      setViaje(viajeTransformado);

      const { data: calificacionExistente, error: calificacionError } = await supabase
        .from('calificaciones')
        .select('id, puntuacion, comentario')
        .eq('viaje_id', viajeData.id)
        .eq('origen_id', usuario?.id)
        .maybeSingle();

      if (calificacionError) throw calificacionError;
      if (calificacionExistente) {
        setCalificacionId(calificacionExistente.id);
        setCalificacion(calificacionExistente.puntuacion);
        setComentario(calificacionExistente.comentario || '');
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
    if (!usuario || !viajeId) {
      setError('No encontramos el viaje o no tienes permiso para verlo.');
      setLoading(false);
      return;
    }
    cargarViaje();
  }, [usuario, viajeId, cargarViaje]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!usuario || !viaje || enviando) return;

    if (calificacion < 1 || calificacion > 5) {
      setError('Calificación debe estar entre 1 y 5');
      return;
    }

    setShowConfirm(true);
  };

  const registrarCalificacion = async () => {
    if (!usuario || !viaje || enviando) return;
    setEnviando(true);

    try {
      const payload = {
        origen_tipo: 'chofer',
        origen_id: usuario.id,
        destino_tipo: 'pasajero',
        destino_id: viaje.pasajeroPerfilId,
        puntuacion: calificacion,
        comentario: comentario.trim() || null,
        viaje_id: viaje.id,
      };

      const { error: calificacionError } = calificacionId
        ? await supabase.from('calificaciones').update(payload).eq('id', calificacionId)
        : await supabase.from('calificaciones').insert(payload);

      if (calificacionError) throw calificacionError;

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

        {calificacionId && (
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
                  aria-label={`Calificar con ${star} ${star === 1 ? 'estrella' : 'estrellas'}`}
                  aria-pressed={star === calificacion}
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
            <label htmlFor="rating-comment" className="block text-sm font-bold text-gray-700 mb-2">
              Comentario (Opcional)
            </label>
            <textarea
              id="rating-comment"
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
            className="w-full bg-green-900 text-white font-bold py-3 rounded-lg hover:bg-green-800 transition disabled:opacity-50"
          >
            {enviando ? '⏳ Enviando...' : '✅ Enviar Calificación'}
          </button>
        </form>

        {/* Info viaje */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h3 className="text-lg font-bold text-gray-800 mb-4">📋 Resumen del Viaje</h3>
          <div className="space-y-2 text-gray-700">
            <p><strong>Tarifa:</strong> ${viaje.tarifa_total.toFixed(2)}</p>
            <p><strong>Estado:</strong> {viaje.estado}</p>
            <p><strong>Finalizado:</strong> {viaje.fin_viaje ? new Date(viaje.fin_viaje).toLocaleString() : 'No disponible'}</p>
          </div>
        </div>
      </div>

      {/* Confirmación */}
      <ConfirmModal
        mostrar={showConfirm}
        titulo="Confirmar Calificación"
        mensaje={`¿Enviar calificación de ${calificacion} estrellas para ${viaje.pasajero?.nombre}?`}
        onConfirmar={registrarCalificacion}
        onCancelar={() => setShowConfirm(false)}
        cargando={enviando}
      />
    </div>
  );
};
