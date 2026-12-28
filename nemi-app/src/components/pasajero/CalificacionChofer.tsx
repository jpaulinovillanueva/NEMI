import React, { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { Loading } from '../common/States';
import { ConfirmModal } from '../common/ConfirmModal';

export const CalificacionChofer: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const [puntuacion, setPuntuacion] = useState<number>(5);
  const [comentario, setComentario] = useState<string>('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mostrarConfirmacion, setMostrarConfirmacion] = useState(false);

  const handleCalificar = async () => {
    if (cargando) return;
    if (!id) {
      setError('Viaje no encontrado');
      return;
    }
    if (!usuario?.id) {
      setError('Debes iniciar sesión para calificar.');
      return;
    }

    try {
      setCargando(true);
      setError(null);

      const { data: viaje, error: errViaje } = await supabase
        .from('viajes')
        .select('chofer_id, pasajero_id, estado')
        .eq('id', id)
        .single();

      if (errViaje || !viaje) throw errViaje || new Error('Viaje no encontrado');
      if (viaje.pasajero_id !== usuario.id) {
        setError('No participaste en este viaje.');
        return;
      }
      if (viaje.estado !== 'completado') {
        setError('El viaje debe estar completado para calificar.');
        return;
      }

      const { error: errCalif } = await supabase
        .from('calificaciones')
        .insert({
          origen_tipo: 'pasajero',
          origen_id: usuario.id,
          destino_tipo: 'chofer',
          destino_id: viaje.chofer_id,
          puntuacion: Math.round(puntuacion),
          comentario: comentario || null,
          viaje_id: id,
        });

      if (errCalif) throw errCalif;

      navigate('/pasajero/dashboard', { replace: true });
    } catch (err) {
      console.error('Error calificando:', err);
      setError('Error al guardar calificación');
    } finally {
      setCargando(false);
    }
  };

  if (cargando) return <Loading />;

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo="Calificar chofer" mostrarRetorno={true} />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {/* Tarjeta de puntuación */}
        <div className="bg-white rounded-lg shadow-md p-6 text-center space-y-6">
          <h2 className="text-xl font-bold text-gray-800">¿Cómo fue tu experiencia?</h2>

          {/* Estrellas interactivas */}
          <div className="flex justify-center gap-4 text-6xl">
            {[1, 2, 3, 4, 5].map((estrella) => (
              <button
                key={estrella}
                onClick={() => setPuntuacion(estrella)}
                className={`transition transform hover:scale-110 ${
                  estrella <= puntuacion ? 'text-amber-400' : 'text-gray-300'
                }`}
              >
                ★
              </button>
            ))}
          </div>

          <div className="text-center">
            <p className="text-4xl font-bold text-green-900">{puntuacion}</p>
            <p className="text-sm text-gray-500">
              {puntuacion === 1 && 'Muy insatisfecho'}
              {puntuacion === 2 && 'Insatisfecho'}
              {puntuacion === 3 && 'Normal'}
              {puntuacion === 4 && 'Satisfecho'}
              {puntuacion === 5 && 'Muy satisfecho'}
            </p>
          </div>
        </div>

        {/* Comentario */}
        <div className="bg-white rounded-lg shadow-md p-6 space-y-3">
          <label className="block text-sm font-semibold text-gray-800">
            Comentario (opcional)
          </label>
          <textarea
            value={comentario}
            onChange={(e) => setComentario(e.target.value)}
            placeholder="Cuéntale al chofer qué podría mejorar..."
            className="w-full border border-gray-300 rounded-lg p-3 resize-none focus:outline-none focus:ring-2 focus:ring-green-900"
            rows={4}
            maxLength={500}
          />
          <p className="text-xs text-gray-500">{comentario.length}/500</p>
        </div>

        {/* Error */}
        {error && (
          <div role="alert" className="bg-red-50 border border-red-300 text-red-800 px-4 py-3 rounded-lg text-sm">
            {error}
          </div>
        )}

        {/* Botones */}
        <div className="flex gap-3">
          <button
            onClick={() => navigate(-1)}
            className="flex-1 border border-gray-300 text-gray-800 py-3 rounded-lg font-semibold hover:bg-gray-50 transition"
          >
            Cancelar
          </button>
          <button
            onClick={() => setMostrarConfirmacion(true)}
            disabled={cargando}
            className="flex-1 bg-green-900 text-white py-3 rounded-lg font-semibold hover:bg-green-800 transition disabled:opacity-50"
          >
            Enviar calificación
          </button>
        </div>
      </div>

      <ConfirmModal
        titulo="Enviar calificación"
        mensaje={`¿Estás seguro de que quieres dar ${Math.round(puntuacion)} estrella${puntuacion !== 1 ? 's' : ''} al chofer?`}
        mostrar={mostrarConfirmacion}
        onConfirmar={handleCalificar}
        onCancelar={() => setMostrarConfirmacion(false)}
        textoBtnConfirmar="Sí, confirmar"
        textoBtnCancelar="Cambiar"
      />
    </div>
  );
};
