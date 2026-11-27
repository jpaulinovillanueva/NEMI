import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { Loading } from '../common/States';
import { ConfirmModal } from '../common/ConfirmModal';
import type { CompartirViaje as CompartirViajeType } from '../../types/database';

export const CompartirViaje: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const [compartirViaje, setCompartirViaje] = useState<CompartirViajeType | null>(null);
  const [_token, setToken] = useState<string>('');
  const [enlace, setEnlace] = useState<string>('');
  const [cargando, setCargando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [mostrarConfirmRevoke, setMostrarConfirmRevoke] = useState(false);
  const [revocando, setRevocando] = useState(false);

  const cargarCompartirViaje = useCallback(async () => {
    if (!id) return;

    try {
      setCargando(true);

      // Verificar si ya existe un link compartido
      const { data, error } = await supabase
        .from('compartir_viaje')
        .select('*')
        .eq('viaje_id', id)
        .eq('revocado', false)
        .maybeSingle();

      if (error && error.code !== 'PGRST116') throw error;

      if (data) {
        setCompartirViaje(data);
        // Generar URL con token
        const url = `${window.location.origin}/viaje/compartido/${data.token_acceso}`;
        setEnlace(url);
        setToken(data.token_acceso);
      }
    } catch (err) {
      console.error('Error cargando compartir viaje:', err);
    } finally {
      setCargando(false);
    }
  }, [id]);

  useEffect(() => {
    if (id) {
      cargarCompartirViaje();
    }
  }, [id, cargarCompartirViaje]);

  const generarNuevoEnlace = async () => {
    if (!id || !usuario) return;

    try {
      setCargando(true);

      // Generar token único
      const nuevoToken = `share_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      
      // Revocar enlace anterior si existe
      if (compartirViaje) {
        await supabase
          .from('compartir_viaje')
          .update({ revocado: true })
          .eq('id', compartirViaje.id);
      }

      // Crear nuevo compartir viaje
      const { data, error } = await supabase
        .from('compartir_viaje')
        .insert([
          {
            viaje_id: id,
            usuario_creador_id: usuario.id,
            token_acceso: nuevoToken,
            expira_en: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
            revocado: false,
          },
        ])
        .select()
        .single();

      if (error) throw error;

      setCompartirViaje(data);
      const url = `${window.location.origin}/viaje/compartido/${nuevoToken}`;
      setEnlace(url);
      setToken(nuevoToken);
      setCopiado(false);
    } catch (err) {
      console.error('Error creando enlace:', err);
    } finally {
      setCargando(false);
    }
  };

  const copiarAlPortapapeles = async () => {
    try {
      await navigator.clipboard.writeText(enlace);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch (err) {
      console.error('Error copiando:', err);
    }
  };

  const revocarEnlace = async () => {
    if (!compartirViaje) return;

    try {
      setRevocando(true);

      const { error } = await supabase
        .from('compartir_viaje')
        .update({ revocado: true })
        .eq('id', compartirViaje.id);

      if (error) throw error;

      setCompartirViaje(null);
      setEnlace('');
      setToken('');
      setMostrarConfirmRevoke(false);
    } catch (err) {
      console.error('Error revocando enlace:', err);
    } finally {
      setRevocando(false);
    }
  };

  if (cargando && !compartirViaje) {
    return <Loading mensaje="Cargando compartir viaje..." />;
  }

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Compartir Viaje" />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h1 className="text-3xl font-bold text-green-900 mb-2">Compartir Viaje</h1>
          <p className="text-gray-600">Comparte la ubicación en vivo de tu viaje con un familiar o amigo</p>
        </div>

        {/* Sin enlace compartido */}
        {!compartirViaje && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-6 text-center">
            <div className="text-5xl mb-4">📤</div>
            <h2 className="text-xl font-bold text-blue-900 mb-3">No hay enlace activo</h2>
            <p className="text-blue-700 mb-6">Genera un enlace para que otros puedan ver tu ubicación en tiempo real</p>
            <button
              onClick={generarNuevoEnlace}
              disabled={cargando}
              className="bg-green-600 hover:bg-green-700 disabled:opacity-50 text-white font-bold py-3 px-6 rounded-lg transition"
            >
              {cargando ? '⏳ Generando...' : '✨ Generar Enlace'}
            </button>
          </div>
        )}

        {/* Con enlace compartido */}
        {compartirViaje && (
          <div className="space-y-6">
            {/* Enlace activo */}
            <div className="bg-green-50 border border-green-200 rounded-lg p-6">
              <div className="flex items-center gap-2 mb-3">
                <span className="text-2xl">✅</span>
                <h2 className="text-lg font-bold text-green-900">Enlace Activo</h2>
              </div>

              <p className="text-sm text-gray-600 mb-4">
                Válido hasta: <span className="font-semibold">{new Date(compartirViaje.expira_en).toLocaleString('es-MX')}</span>
              </p>

              {/* Caja de enlace */}
              <div className="bg-white border-2 border-green-300 rounded-lg p-4 mb-4">
                <div className="bg-gray-100 p-3 rounded font-mono text-sm break-all mb-3">
                  {enlace}
                </div>

                <button
                  onClick={copiarAlPortapapeles}
                  className={`w-full py-2 px-4 rounded-lg font-semibold transition ${
                    copiado
                      ? 'bg-green-600 text-white'
                      : 'bg-gray-200 text-gray-800 hover:bg-gray-300'
                  }`}
                >
                  {copiado ? '✅ Copiado al portapapeles' : '📋 Copiar enlace'}
                </button>
              </div>

              {/* Opciones de compartir */}
              <div className="space-y-2">
                <button
                  onClick={() => {
                    const texto = `Mira mi viaje en tiempo real: ${enlace}`;
                    const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(texto)}`;
                    window.open(whatsappUrl, '_blank');
                  }}
                  className="w-full bg-green-100 hover:bg-green-200 text-green-900 font-semibold py-3 rounded-lg transition flex items-center justify-center gap-2"
                >
                  💬 Compartir por WhatsApp
                </button>

                <button
                  onClick={() => {
                    const texto = `Mira mi viaje en tiempo real: ${enlace}`;
                    const mailtoUrl = `mailto:?subject=Compartir viaje&body=${encodeURIComponent(texto)}`;
                    window.location.href = mailtoUrl;
                  }}
                  className="w-full bg-blue-100 hover:bg-blue-200 text-blue-900 font-semibold py-3 rounded-lg transition flex items-center justify-center gap-2"
                >
                  ✉️ Compartir por Email
                </button>
              </div>
            </div>

            {/* Generar nuevo enlace */}
            <button
              onClick={generarNuevoEnlace}
              disabled={cargando}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold py-3 px-6 rounded-lg transition"
            >
              {cargando ? '⏳ Generando...' : '🔄 Generar Nuevo Enlace'}
            </button>

            {/* Revocar enlace */}
            <button
              onClick={() => setMostrarConfirmRevoke(true)}
              className="w-full bg-red-100 hover:bg-red-200 text-red-900 font-semibold py-3 rounded-lg transition"
            >
              🚫 Revocar Enlace
            </button>
          </div>
        )}

        {/* Info de seguridad */}
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-6">
          <h3 className="font-bold text-amber-900 mb-3">🔒 Seguridad</h3>
          <ul className="text-sm text-amber-800 space-y-2">
            <li>✅ Los enlaces expiran en 24 horas</li>
            <li>✅ Solo quien tiene el enlace puede ver tu ubicación</li>
            <li>✅ Puedes revocar el enlace en cualquier momento</li>
            <li>✅ La ubicación se actualiza cada 5 segundos</li>
          </ul>
        </div>

        {/* Botón volver */}
        <button
          onClick={() => navigate(`/pasajero/viaje/${id}`)}
          className="w-full bg-gray-200 hover:bg-gray-300 text-gray-800 font-semibold py-3 rounded-lg transition"
        >
          ← Volver al viaje
        </button>
      </div>

      {/* Modal confirmar revoke */}
      <ConfirmModal
        isOpen={mostrarConfirmRevoke}
        titulo="Revocar Enlace"
        mensaje="¿Estás seguro de que deseas revocar este enlace? La persona que lo tiene ya no podrá ver tu ubicación."
        textoBotonConfirmar="Sí, revocar"
        textoBotonCancelar="Cancelar"
        onConfirmar={revocarEnlace}
        onCancelar={() => setMostrarConfirmRevoke(false)}
        cargando={revocando}
        tipo="peligroso"
      />
    </div>
  );
};
