import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { soporteService } from '../../services/soporte';
import { NavBar } from '../common/NavBar';
import { ConfirmModal } from '../common/ConfirmModal';

export const SOS: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const [ubicacion, setUbicacion] = useState<{ lat: number; lng: number } | null>(null);
  const [obteniendoUbicacion, setObteniendoUbicacion] = useState(false);
  const [sosActivo, setSosActivo] = useState(false);
  const [sosEventoId, setSosEventoId] = useState<string | null>(null);
  const [sosEstado, setSosEstado] = useState<'abierto' | 'en_proceso' | 'cancelacion_solicitada' | null>(null);
  const [descripcion, setDescripcion] = useState<string>('');
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [mostrarConfirm, setMostrarConfirm] = useState(false);
  const [mostrarInfo, setMostrarInfo] = useState(true);

  const verificarSosActivo = useCallback(async () => {
    if (!usuario) return;

    try {
      const { data, error } = await supabase
        .from('sos_eventos')
        .select('id, estado, lat, lng')
        .eq('origen_id', usuario.id)
        .in('estado', ['abierto', 'en_proceso', 'cancelacion_solicitada'])
        .order('creado_en', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;

      if (data) {
        setSosActivo(true);
        setSosEventoId(data.id);
        setSosEstado(data.estado);
        setUbicacion({ lat: data.lat, lng: data.lng });
      } else {
        setSosActivo(false);
        setSosEventoId(null);
        setSosEstado(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo verificar el evento SOS');
    }
  }, [usuario]);

  // Obtener ubicación actual
  const obtenerUbicacion = () => {
    setError('');
    setObteniendoUbicacion(true);

    if (!navigator.geolocation) {
      setError('La geolocalización no está disponible en este dispositivo.');
      setObteniendoUbicacion(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        setUbicacion({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        });
        setObteniendoUbicacion(false);
      },
      (error) => {
        setError(`No se pudo obtener la ubicación: ${error.message}`);
        setObteniendoUbicacion(false);
      },
      { enableHighAccuracy: true }
    );
  };

  // Verificar si hay un SOS activo
  useEffect(() => {
    if (usuario) {
      verificarSosActivo();
    }
  }, [usuario, verificarSosActivo]);

  const activarSOS = async () => {
    if (!usuario || !ubicacion) return;

    try {
      setError('');
      setCargando(true);

      const data = await soporteService.registrarSOS(
        usuario.id,
        'pasajero',
        ubicacion.lat,
        ubicacion.lng,
        descripcion || 'SOS activado',
      );

      setSosActivo(true);
      setSosEventoId(data.id);
      setSosEstado(data.estado);
      setMostrarConfirm(false);
      setMostrarInfo(true);

      const { error: notificationError } = await supabase.functions.invoke('enviar-notificacion-fcm', {
        body: {
          titulo: '🆘 SOS URGENTE',
          cuerpo: `${usuario.email} activó SOS en ${ubicacion.lat}, ${ubicacion.lng}`,
          tipo: 'sos',
          usuario_id: 'soporte', // A todos los de soporte
          urgente: true,
        },
      });
      if (notificationError) {
        setError(`El SOS quedó registrado, pero falló la notificación a soporte: ${notificationError.message}`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo completar el registro del SOS');
      await verificarSosActivo();
    } finally {
      setCargando(false);
    }
  };

  const desactivarSOS = async () => {
    if (!sosEventoId) return;

    try {
      setError('');
      setCargando(true);

      const evento = await soporteService.transicionarSOS(sosEventoId, 'cancelar', descripcion);
      if (evento.estado === 'cancelado') {
        setSosActivo(false);
        setSosEventoId(null);
        setSosEstado(null);
        setDescripcion('');
      } else if (
        evento.estado === 'abierto'
        || evento.estado === 'en_proceso'
        || evento.estado === 'cancelacion_solicitada'
      ) {
        setSosActivo(true);
        setSosEstado(evento.estado);
        if (evento.estado === 'cancelacion_solicitada') {
          setError('Tu solicitud de cancelación quedó registrada; soporte debe cerrar el evento.');
        }
      } else {
        throw new Error('El evento SOS devolvió un estado inesperado después de la cancelación');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cancelar el evento SOS');
    } finally {
      setCargando(false);
    }
  };

  if (mostrarInfo && sosActivo) {
    return (
      <div className="bg-gradient-to-b from-red-600 to-red-700 min-h-screen text-white p-4 flex flex-col items-center justify-center">
        <div className="text-center space-y-6 max-w-md">
          {/* Pulso animado */}
          <div className="relative inline-block">
            <div className="absolute inset-0 bg-red-500 rounded-full animate-pulse"></div>
            <div className="relative text-7xl bg-red-700 rounded-full w-32 h-32 flex items-center justify-center">
              🆘
            </div>
          </div>

          <div>
            <h1 className="text-4xl font-black mb-2">SOS ACTIVO</h1>
            <p className="text-lg text-red-100">
              {sosEstado === 'cancelacion_solicitada'
                ? 'Tu solicitud de cancelación está pendiente de soporte.'
                : 'Tu emergencia quedó registrada para atención de soporte.'}
            </p>
          </div>
          {error && <p role="alert" className="rounded bg-red-900 p-3 text-sm">{error}</p>}

          {/* Información de ubicación */}
          {ubicacion && (
            <div className="bg-red-800 bg-opacity-50 rounded-lg p-4 text-sm">
              <p className="text-red-100">Tu ubicación:</p>
              <p className="font-mono font-bold">
                {ubicacion.lat.toFixed(4)}, {ubicacion.lng.toFixed(4)}
              </p>
            </div>
          )}

          {/* Instrucciones */}
          <div className="bg-red-800 bg-opacity-50 rounded-lg p-6 text-left space-y-3">
            <h2 className="font-bold text-lg mb-3">📋 Qué hacer ahora:</h2>
            <div className="space-y-2 text-sm">
              <p>✅ Mantente en un lugar seguro</p>
              <p>✅ No cuelgues el teléfono</p>
              <p>✅ Nuestro equipo se comunicará pronto</p>
              <p>✅ Si es una emergencia de vida, llama a emergencias (911)</p>
            </div>
          </div>

          {/* Botones */}
          <div className="space-y-3 pt-4">
            <button
              onClick={() => setMostrarInfo(false)}
              className="w-full bg-white text-red-700 font-bold py-3 px-6 rounded-lg hover:bg-gray-100 transition"
            >
              Entendido, ver detalles
            </button>

            {sosEstado !== 'cancelacion_solicitada' && (
              <button
                onClick={desactivarSOS}
                disabled={cargando}
                className="w-full bg-gray-700 hover:bg-gray-800 disabled:opacity-50 text-white font-bold py-3 px-6 rounded-lg transition"
              >
                {cargando ? '⏳ Solicitando...' : '❌ Solicitar cancelación del SOS'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (sosActivo) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <div className="fixed top-0 left-0 right-0 bg-red-600 text-white py-3 px-4 text-center font-bold">
          🆘 SOS ACTIVO - Soporte en camino
        </div>

        <NavBar titulo="SOS" />

        <div className="max-w-2xl mx-auto p-4 space-y-6 mt-8">
          {error && (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700">
              {error}
            </div>
          )}
          {/* Estado SOS */}
          <div className="bg-red-50 border-2 border-red-600 rounded-lg p-6">
            <div className="flex items-center gap-3 mb-4">
              <span className="text-5xl animate-pulse">🆘</span>
              <div>
                <h1 className="text-2xl font-bold text-red-700">SOS Activo</h1>
                <p className="text-red-600">Tu ubicación está siendo monitoreada</p>
              </div>
            </div>

            {ubicacion && (
              <div className="bg-white rounded-lg p-4 mb-4 font-mono text-sm">
                <p className="text-gray-600 mb-1">Ubicación:</p>
                <p className="font-bold">Lat: {ubicacion.lat.toFixed(6)}</p>
                <p className="font-bold">Lng: {ubicacion.lng.toFixed(6)}</p>
              </div>
            )}

            {sosEstado !== 'cancelacion_solicitada' && (
              <button
                onClick={desactivarSOS}
                disabled={cargando}
                className="w-full bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white font-bold py-3 px-6 rounded-lg transition"
              >
                {cargando ? '⏳ Solicitando...' : '✅ Solicitar cancelación'}
              </button>
            )}
          </div>

          {/* Próximos pasos */}
          <div className="bg-blue-50 border-l-4 border-blue-600 rounded-lg p-6">
            <h2 className="font-bold text-blue-900 mb-3">📞 Próximos pasos:</h2>
            <ul className="text-blue-800 space-y-2 text-sm">
              <li>✅ Nuestro equipo de soporte revisará tu ubicación</li>
              <li>✅ Intentarán comunicarse por teléfono</li>
              <li>✅ Si es necesario, coordinarán con autoridades</li>
            </ul>
          </div>

          {/* Información adicional */}
          <div className="bg-amber-50 border-l-4 border-amber-600 rounded-lg p-6">
            <h2 className="font-bold text-amber-900 mb-3">⚠️ Importante:</h2>
            <p className="text-amber-800 text-sm mb-3">
              Si se trata de una emergencia grave (accidente, agresión, etc.), por favor llama también a emergencias:
            </p>
            <a
              href="tel:911"
              className="block w-full bg-red-600 text-white font-bold py-3 rounded-lg text-center hover:bg-red-700 transition"
            >
              📞 Llamar a Emergencias (911)
            </a>
          </div>

          {/* Botón volver */}
          <button
            onClick={() => navigate('/pasajero/dashboard')}
            className="w-full bg-gray-200 hover:bg-gray-300 text-gray-800 font-semibold py-3 rounded-lg transition"
          >
            ← Volver al dashboard
          </button>
        </div>
      </div>
    );
  }

  // Formulario inicial de SOS
  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="SOS" />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {error && (
          <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-700">
            {error}
          </div>
        )}
        {/* Warning grande */}
        <div className="bg-red-100 border-4 border-red-600 rounded-lg p-8 text-center">
          <div className="text-7xl mb-4">🆘</div>
          <h1 className="text-3xl font-black text-red-700 mb-2">BOTÓN DE EMERGENCIA</h1>
          <p className="text-red-800 text-lg">
            Usa esto solo en caso de emergencia real
          </p>
        </div>

        {/* Instrucciones */}
        <div className="bg-white rounded-lg shadow-md p-6 space-y-4">
          <h2 className="text-xl font-bold text-gray-800">¿Cuándo usar SOS?</h2>
          <ul className="space-y-3 text-gray-700">
            <li className="flex gap-3">
              <span className="text-2xl">⚠️</span>
              <span>Acoso, amenaza o conducta inapropiada del chofer</span>
            </li>
            <li className="flex gap-3">
              <span className="text-2xl">🚗</span>
              <span>Accidente o problema de seguridad en el vehículo</span>
            </li>
            <li className="flex gap-3">
              <span className="text-2xl">🛣️</span>
              <span>Chofer se va por ruta desconocida o sospechosa</span>
            </li>
            <li className="flex gap-3">
              <span className="text-2xl">📍</span>
              <span>Pérdida de ubicación o problema de comunicación</span>
            </li>
          </ul>
        </div>

        {/* Ubicación */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <label className="block text-lg font-bold text-gray-800 mb-3">
            Tu ubicación (obligatoria)
          </label>

          {ubicacion ? (
            <div className="bg-green-50 border border-green-300 rounded-lg p-4 mb-4">
              <p className="font-semibold text-green-900 mb-2">✅ Ubicación detectada</p>
              <p className="font-mono text-sm text-green-800">
                {ubicacion.lat.toFixed(4)}, {ubicacion.lng.toFixed(4)}
              </p>
            </div>
          ) : (
            <button
              onClick={obtenerUbicacion}
              disabled={obteniendoUbicacion}
              className="w-full bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white font-bold py-3 px-6 rounded-lg transition mb-4"
            >
              {obteniendoUbicacion ? '⏳ Obteniendo ubicación...' : '📍 Obtener Mi Ubicación'}
            </button>
          )}

          {!ubicacion && (
            <p className="text-red-600 font-semibold">Debes compartir tu ubicación para activar SOS</p>
          )}
        </div>

        {/* Descripción */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <label className="block text-lg font-bold text-gray-800 mb-2">
            Descripción breve (opcional)
          </label>
          <p className="text-sm text-gray-600 mb-3">
            Cuéntanos brevemente qué está pasando
          </p>

          <textarea
            value={descripcion}
            onChange={(e) => setDescripcion(e.target.value)}
            placeholder="Ej: El chofer quiere ir por otra ruta..."
            rows={3}
            className="w-full border border-gray-300 rounded-lg p-3 resize-none focus:outline-none focus:border-red-500"
          />
        </div>

        {/* Botón SOS (grande y rojo) */}
        <button
          onClick={() => setMostrarConfirm(true)}
          disabled={!ubicacion || cargando}
          className="w-full h-20 bg-red-600 hover:bg-red-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-black text-2xl rounded-lg transition transform hover:scale-105 shadow-lg"
        >
          🆘 ACTIVAR SOS
        </button>

        {/* Aviso legal */}
        <div className="bg-gray-100 rounded-lg p-4 text-xs text-gray-600">
          <p className="mb-2">
            Al activar SOS, aceptas que:
          </p>
          <ul className="space-y-1 ml-4">
            <li>• Nuestro equipo de soporte será notificado de tu emergencia</li>
            <li>• Tu ubicación será compartida con soporte</li>
            <li>• Se puede contactar con autoridades si es necesario</li>
          </ul>
        </div>

        {/* Modal confirmar */}
        <ConfirmModal
          isOpen={mostrarConfirm}
          titulo="⚠️ Confirmar SOS"
          mensaje="¿Estás seguro de que necesitas activar SOS? Solo úsalo en caso de emergencia real. Nuestro equipo será notificado inmediatamente."
          textoBotonConfirmar="Sí, activar SOS"
          textoBotonCancelar="Cancelar"
          onConfirmar={activarSOS}
          onCancelar={() => setMostrarConfirm(false)}
          cargando={cargando}
          tipo="peligroso"
        />
      </div>
    </div>
  );
};
