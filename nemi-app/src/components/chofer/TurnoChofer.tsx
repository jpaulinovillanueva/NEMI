import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { ConfirmModal } from '../common/ConfirmModal';
import { Loading } from '../common/States';

interface VehiculoSeleccionado {
  id: string;
  placa: string | null;
  tipo: string;
  chasis: string | null;
  numero_economico: string | null;
  color: string | null;
}

interface TurnoActivo {
  id: string;
  estado: string;
  inicio: string;
}

export const TurnoChofer: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const usuarioId = usuario?.id;
  const [choferId, setChoferId] = useState<string | null>(null);
  const [vehiculo, setVehiculo] = useState<VehiculoSeleccionado | null>(null);
  const [turnoActivo, setTurnoActivo] = useState<TurnoActivo | null>(null);
  const [loading, setLoading] = useState(true);
  const [iniciando, setIniciando] = useState(false);
  const [error, setError] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);

  const cargarDatos = useCallback(async () => {
    try {
      setError('');

      // Obtener vehículo seleccionado
      const vehiculoId = sessionStorage.getItem('vehiculoSeleccionado');
      if (!vehiculoId) {
        setError('No hay vehículo seleccionado. Selecciona uno primero.');
        navigate('/chofer/seleccionar-vehiculo');
        return;
      }

      if (!usuarioId) throw new Error('Se requiere una sesión de chofer.');
      const { data: chofer, error: driverError } = await supabase
        .from('choferes')
        .select('id')
        .eq('perfil_id', usuarioId)
        .single();
      if (driverError) throw driverError;
      setChoferId(chofer.id);

      const { data: vehiculoData, error: vehicleError } = await supabase
        .from('vehiculos')
        .select('id, placa, tipo, chasis, numero_economico, color')
        .eq('id', vehiculoId)
        .single();
      if (vehicleError) throw vehicleError;

      if (vehiculoData) {
        setVehiculo(vehiculoData);
      }

      // Verificar turno activo
      const { data: turno, error: turnError } = await supabase
        .from('turnos_chofer')
        .select('*')
        .eq('chofer_id', chofer.id)
        .eq('estado', 'activo')
        .maybeSingle();
      if (turnError) throw turnError;

      setTurnoActivo(turno || null);
    } catch (err) {
      console.error('Error cargando datos:', err);
      setError(err instanceof Error ? err.message : 'Error cargando datos');
    } finally {
      setLoading(false);
    }
  }, [usuarioId, navigate]);

  const [ahora] = useState(() => new Date().getTime());

  useEffect(() => {
    if (!usuarioId) return;
    cargarDatos();
    const interval = setInterval(cargarDatos, 10000); // Recargar cada 10s
    return () => clearInterval(interval);
  }, [usuarioId, cargarDatos]);

  const handleInitiarTurno = async () => {
    if (!usuario || !vehiculo) return;

    setIniciando(true);

    try {
      if (!choferId) throw new Error('No se pudo cargar el perfil de chofer.');

      // Verificar que no haya otro turno activo
      const { data: turnoExistente } = await supabase
        .from('turnos_chofer')
        .select('id')
        .eq('chofer_id', choferId)
        .eq('estado', 'activo')
        .maybeSingle();

      if (turnoExistente) {
        throw new Error('Ya tienes un turno activo');
      }

      // Crear turno atómico
      const { data: turnoCreado, error: turnoError } = await supabase
        .from('turnos_chofer')
        .insert({
          chofer_id: choferId,
          vehiculo_id: vehiculo.id,
          estado: 'activo',
          inicio: new Date().toISOString(),
        })
        .select()
        .single();

      if (turnoError) throw turnoError;

      setTurnoActivo(turnoCreado);
      navigate('/chofer/dashboard');
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error iniciando turno';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setIniciando(false);
      setShowConfirm(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Turno" />
        <Loading mensaje="Cargando turno..." />
      </div>
    );
  }

  // Si ya hay turno activo, mostrar estado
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
                <p className="text-green-700">Estás disponible para aceptar viajes</p>
              </div>
            </div>

            <div className="bg-white rounded-lg p-4 space-y-3 font-mono text-sm">
              <p><strong>Vehículo:</strong> {vehiculo?.placa ?? 'Sin placa'} ({vehiculo?.tipo})</p>
              {vehiculo?.numero_economico && <p><strong>Número económico:</strong> {vehiculo.numero_economico}</p>}
              {vehiculo?.color && <p><strong>Color:</strong> {vehiculo.color}</p>}
              <p><strong>Desde:</strong> {fechaInicio.toLocaleTimeString()}</p>
              <p><strong>Duración:</strong> {duracion} minutos</p>
            </div>
          </div>

          {/* Botones acciones */}
          <div className="space-y-3">
            <button
              onClick={() => navigate('/chofer/solicitudes-disponibles')}
              className="w-full bg-blue-600 text-white font-bold py-3 rounded-lg hover:bg-blue-700 transition"
            >
              🔍 Ver Solicitudes Disponibles
            </button>

            <button
              onClick={() => navigate('/chofer/turno/cierre')}
              className="w-full bg-red-600 text-white font-bold py-3 rounded-lg hover:bg-red-700 transition"
            >
              ⏹️ Cerrar Turno
            </button>

            <button
              onClick={() => navigate('/chofer/dashboard')}
              className="w-full bg-gray-600 text-white font-bold py-3 rounded-lg hover:bg-gray-700 transition"
            >
              ← Volver al Dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Formulario para iniciar turno
  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Iniciar Turno" />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h1 className="text-3xl font-bold text-green-900 mb-2">¿Listo para trabajar?</h1>
          <p className="text-gray-600">Inicia tu turno para comenzar a aceptar viajes</p>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-red-700 font-semibold">❌ {error}</p>
          </div>
        )}

        {/* Información de vehículo */}
        <div className="bg-white rounded-lg shadow-md p-6 space-y-4">
          <h2 className="text-xl font-bold text-green-900">Vehículo de Trabajo</h2>

          <div className="bg-gray-50 rounded-lg p-4 space-y-2">
            <p><strong>Placa:</strong> {vehiculo?.placa ?? 'Sin placa'}</p>
            <p><strong>Tipo:</strong> {vehiculo?.tipo}</p>
            {vehiculo?.numero_economico && <p><strong>Número económico:</strong> {vehiculo.numero_economico}</p>}
            {vehiculo?.color && <p><strong>Color:</strong> {vehiculo.color}</p>}
            {vehiculo?.chasis && <p><strong>Chasis:</strong> {vehiculo.chasis}</p>}
          </div>
        </div>

        {/* Requisitos */}
        <div className="bg-blue-50 border border-blue-200 rounded-lg p-6">
          <h2 className="text-lg font-bold text-blue-900 mb-4">Requisitos para Iniciar Turno</h2>
          <ul className="space-y-2 text-blue-800">
            <li>✅ Vehículo en buen estado</li>
            <li>✅ Documentos al día</li>
            <li>✅ Conexión a Internet</li>
            <li>✅ Batería suficiente</li>
          </ul>
        </div>

        {/* Botón iniciar turno */}
        <button
          onClick={() => setShowConfirm(true)}
          disabled={iniciando}
          className="w-full bg-green-900 text-white font-bold py-4 rounded-lg hover:bg-green-800 transition disabled:opacity-50 text-lg"
        >
          {iniciando ? '⏳ Iniciando...' : '🟢 Iniciar Turno'}
        </button>

        {/* Cambiar vehículo */}
        <button
          onClick={() => navigate('/chofer/seleccionar-vehiculo')}
          disabled={iniciando}
          className="w-full bg-gray-200 text-gray-800 font-bold py-2 rounded-lg hover:bg-gray-300 transition"
        >
          Cambiar Vehículo
        </button>
      </div>

      {/* Confirmación */}
      <ConfirmModal
        mostrar={showConfirm}
        titulo="Iniciar Turno"
        mensaje={`¿Iniciar turno con el vehículo ${vehiculo?.placa ?? 'Sin placa'}${vehiculo?.numero_economico ? `, número económico ${vehiculo.numero_economico}` : ''}?`}
        onConfirmar={handleInitiarTurno}
        onCancelar={() => setShowConfirm(false)}
      />
    </div>
  );
};
