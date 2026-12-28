import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { repartidorService } from '../../services/repartidor';
import { NavBar } from '../common/NavBar';
import { ConfirmModal } from '../common/ConfirmModal';
import { Loading } from '../common/States';

interface TurnoActivo {
  id: string;
  estado: 'activo';
  inicio: string;
}

export const TurnoReparto: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const usuarioId = usuario?.id;
  const [turnoActivo, setTurnoActivo] = useState<TurnoActivo | null>(null);
  const [loading, setLoading] = useState(true);
  const [iniciando, setIniciando] = useState(false);
  const [error, setError] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);

  const cargarTurno = useCallback(async () => {
    try {
      setError('');

      if (!usuarioId) throw new Error('Se requiere una sesión de repartidor.');
      const { data: repartidor, error: roleError } = await supabase
        .from('repartidores')
        .select('id')
        .eq('perfil_id', usuarioId)
        .maybeSingle();
      if (roleError) throw roleError;
      if (!repartidor) throw new Error('No hay un perfil de repartidor vinculado a esta cuenta.');

      const { data: turno, error: turnoError } = await supabase
        .from('turnos_reparto')
        .select('*')
        .eq('repartidor_id', repartidor.id)
        .eq('estado', 'activo')
        .maybeSingle();
      if (turnoError) throw turnoError;

      setTurnoActivo(turno as TurnoActivo | null);
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error verificando turno';
      setError(mensaje);
      console.error('Error verificando turno:', err);
    } finally {
      setLoading(false);
    }
  }, [usuarioId]);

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
      const { data: repartidor, error: roleError } = await supabase
        .from('repartidores')
        .select('id')
        .eq('perfil_id', usuario.id)
        .maybeSingle();
      if (roleError) throw roleError;
      if (!repartidor) throw new Error('No hay un perfil de repartidor vinculado a esta cuenta.');

      const turnoCreado = await repartidorService.crearTurnoReparto(repartidor.id);
      setTurnoActivo(turnoCreado as TurnoActivo);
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
      await repartidorService.cerrarTurnoReparto(turnoActivo.id);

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
    const fechaInicio = new Date(turnoActivo.inicio);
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
        mensaje="¿Iniciar tu turno de reparto?"
        onConfirmar={handleInitiarTurno}
        onCancelar={() => setShowConfirm(false)}
      />
    </div>
  );
};
