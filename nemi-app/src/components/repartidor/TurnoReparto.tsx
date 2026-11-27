import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { ConfirmModal } from '../common/ConfirmModal';
import { Loading } from '../common/States';

interface TurnoActivo {
  id: string;
  estado: string;
  fecha_inicio: string;
  ubicacion_lat?: number;
  ubicacion_lon?: number;
}

export const TurnoReparto: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const [turnoActivo, setTurnoActivo] = useState<TurnoActivo | null>(null);
  const [loading, setLoading] = useState(true);
  const [iniciando, setIniciando] = useState(false);
  const [error, setError] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);

  const cargarTurno = useCallback(async () => {
    try {
      setError('');

      // Verificar turno activo
      const { data: turno } = await supabase
        .from('turnos_reparto')
        .select('*')
        .eq('repartidor_id', usuario?.id)
        .eq('estado', 'activo')
        .single();

      setTurnoActivo(turno || null);
    } catch (err) {
      // No es error si no encuentra turno
      if (!(err instanceof Error && err.message.includes('no rows'))) {
        setError('Error verificando turno');
      }
    } finally {
      setLoading(false);
    }
  }, [usuario]);

  const [ahora] = useState(() => new Date().getTime());

  useEffect(() => {
    if (!usuario) return;
    cargarTurno();
    const interval = setInterval(cargarTurno, 10000);
    return () => clearInterval(interval);
  }, [usuario, cargarTurno]);

  const handleInitiarTurno = async () => {
    if (!usuario) return;

    setIniciando(true);

    try {
      // Obtener ubicación actual
      let ubicacion = { lat: 0, lon: 0 };

      if (navigator.geolocation) {
        try {
          const position = await new Promise<GeolocationPosition>((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 5000 });
          });

          ubicacion = {
            lat: position.coords.latitude,
            lon: position.coords.longitude,
          };
        } catch (err) {
          console.error('Error obteniendo ubicación:', err);
        }
      }

      // Verificar que no haya otro turno activo
      const { data: turnoExistente } = await supabase
        .from('turnos_reparto')
        .select('id')
        .eq('repartidor_id', usuario.id)
        .eq('estado', 'activo')
        .single();

      if (turnoExistente) {
        throw new Error('Ya tienes un turno activo');
      }

      // Crear turno
      const timestamp = new Date().getTime();
      const { data: turnoCreado, error: turnoError } = await supabase
        .from('turnos_reparto')
        .insert([
          {
            repartidor_id: usuario.id,
            estado: 'activo',
            fecha_inicio: new Date().toISOString(),
            ubicacion_lat: ubicacion.lat,
            ubicacion_lon: ubicacion.lon,
            idempotency_key: `turno-rept-${usuario.id}-${timestamp}`,
          },
        ])
        .select()
        .single();

      if (turnoError) throw turnoError;

      // Registrar en auditoría
      await supabase
        .from('auditoria')
        .insert([
          {
            usuario_id: usuario.id,
            tipo_evento: 'turno_reparto_iniciado',
            detalles: {
              turno_id: turnoCreado.id,
            },
            timestamp: new Date().toISOString(),
          },
        ]);

      setTurnoActivo(turnoCreado);
      navigate('/repartidor/dashboard');
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error iniciando turno';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setIniciando(false);
      setShowConfirm(false);
    }
  };

  const handleCerrarTurno = async () => {
    if (!turnoActivo) return;

    setIniciando(true);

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
        }
      }

      // Actualizar turno
      const { error: updateError } = await supabase
        .from('turnos_reparto')
        .update({
          estado: 'cerrado',
          fecha_cierre: new Date().toISOString(),
          ubicacion_cierre_lat: ubicacionCierre.lat,
          ubicacion_cierre_lon: ubicacionCierre.lon,
        })
        .eq('id', turnoActivo.id);

      if (updateError) throw updateError;

      // Registrar en auditoría
      await supabase
        .from('auditoria')
        .insert([
          {
            usuario_id: usuario?.id,
            tipo_evento: 'turno_reparto_cerrado',
            detalles: {
              turno_id: turnoActivo.id,
            },
            timestamp: new Date().toISOString(),
          },
        ]);

      setTurnoActivo(null);
      navigate('/repartidor/dashboard');
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error cerrando turno';
      setError(mensaje);
    } finally {
      setIniciando(false);
      setShowConfirm(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Turno de Reparto" />
        <Loading mensaje="Cargando turno..." />
      </div>
    );
  }

  if (turnoActivo) {
    const fechaInicio = new Date(turnoActivo.fecha_inicio);
    const duracion = Math.floor((ahora - fechaInicio.getTime()) / 60000);

    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Turno Activo" />

        <div className="max-w-2xl mx-auto p-4 space-y-6">
          {/* Estado turno */}
          <div className="bg-green-50 border-2 border-green-900 rounded-lg p-6">
            <div className="flex items-center gap-3 mb-4">
              <span className="text-5xl animate-pulse">🟢</span>
              <div>
                <h1 className="text-2xl font-bold text-green-900">Turno Activo</h1>
                <p className="text-green-700">Estás disponible para recibir entregas</p>
              </div>
            </div>

            <div className="bg-white rounded-lg p-4 space-y-3 font-mono text-sm">
              <p><strong>Desde:</strong> {fechaInicio.toLocaleTimeString()}</p>
              <p><strong>Duración:</strong> {duracion} minutos</p>
              {turnoActivo.ubicacion_lat && (
                <p><strong>Ubicación:</strong> {turnoActivo.ubicacion_lat.toFixed(4)}, {turnoActivo.ubicacion_lon?.toFixed(4)}</p>
              )}
            </div>
          </div>

          {/* Acciones */}
          <div className="space-y-3">
            <button
              onClick={() => navigate('/repartidor/asignaciones')}
              className="w-full bg-blue-600 text-white font-bold py-3 rounded-lg hover:bg-blue-700 transition"
            >
              📦 Ver Asignaciones
            </button>

            <button
              onClick={() => setShowConfirm(true)}
              className="w-full bg-red-600 text-white font-bold py-3 rounded-lg hover:bg-red-700 transition"
            >
              ⏹️ Cerrar Turno
            </button>

            <button
              onClick={() => navigate('/repartidor/dashboard')}
              className="w-full bg-gray-600 text-white font-bold py-3 rounded-lg hover:bg-gray-700 transition"
            >
              ← Volver al Dashboard
            </button>
          </div>
        </div>

        {/* Confirmación cerrar turno */}
        <ConfirmModal
          mostrar={showConfirm}
          titulo="Cerrar Turno"
          mensaje="¿Estás seguro de que quieres cerrar tu turno? No podrás recibir nuevas entregas."
          onConfirmar={handleCerrarTurno}
          onCancelar={() => setShowConfirm(false)}
        />
      </div>
    );
  }

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Iniciar Turno" />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h1 className="text-3xl font-bold text-green-900 mb-2">¿Listo para Repartir?</h1>
          <p className="text-gray-600">Inicia tu turno para comenzar a recibir entregas</p>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-red-700 font-semibold">❌ {error}</p>
          </div>
        )}

        {/* Requisitos */}
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-6">
          <h2 className="text-lg font-bold text-blue-900 mb-4">Requisitos para Iniciar Turno</h2>
          <ul className="space-y-2 text-blue-800">
            <li>✅ Estar vinculado a comercios</li>
            <li>✅ Conexión a Internet</li>
            <li>✅ Localización activada</li>
            <li>✅ Batería suficiente</li>
            <li>✅ Vehículo listo (si es necesario)</li>
          </ul>
        </div>

        {/* Botón iniciar turno */}
        <button
          onClick={() => setShowConfirm(true)}
          disabled={iniciando}
          className="w-full bg-green-900 text-white font-bold py-4 rounded-lg hover:bg-green-800 transition disabled:opacity-50 text-lg"
        >
          {iniciando ? '⏳ Iniciando...' : '🟢 Iniciar Turno de Reparto'}
        </button>

        {/* Opciones */}
        <div className="space-y-2">
          <button
            onClick={() => navigate('/repartidor/mis-relaciones')}
            className="w-full bg-blue-600 text-white font-bold py-2 rounded-lg hover:bg-blue-700 transition"
          >
            Mis Comercios
          </button>

          <button
            onClick={() => navigate('/repartidor/dashboard')}
            className="w-full bg-gray-200 text-gray-800 font-bold py-2 rounded-lg hover:bg-gray-300 transition"
          >
            ← Volver al Dashboard
          </button>
        </div>
      </div>

      {/* Confirmación */}
      <ConfirmModal
        mostrar={showConfirm}
        titulo="Iniciar Turno"
        mensaje="¿Iniciar tu turno de reparto? Tu ubicación será compartida mientras esté activo."
        onConfirmar={handleInitiarTurno}
        onCancelar={() => setShowConfirm(false)}
      />
    </div>
  );
};
