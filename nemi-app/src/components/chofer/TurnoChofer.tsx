import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { mandadoService } from '../../services/mandado';
import type { ConfiguracionMandados } from '../../types/database';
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
  acepta_pasajeros: boolean;
  acepta_mandados: boolean;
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
  const [serviciosError, setServiciosError] = useState('');
  const [mandadosPermitidos, setMandadosPermitidos] = useState(false);
  const [aceptaPasajeros, setAceptaPasajeros] = useState(true);
  const [aceptaMandados, setAceptaMandados] = useState(false);

  const cargarDatos = useCallback(async () => {
    try {
      setError('');
      setServiciosError('');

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

      const { data: perfil, error: profileError } = await supabase
        .from('perfiles')
        .select('region_id')
        .eq('id', usuarioId)
        .single();
      if (profileError) throw profileError;
      try {
        const configuracion: ConfiguracionMandados = await mandadoService.obtenerConfiguracion(perfil.region_id);
        setMandadosPermitidos(configuracion.permitir_mandados);
      } catch (configError) {
        setMandadosPermitidos(false);
        setServiciosError(configError instanceof Error
          ? configError.message
          : 'No se pudo consultar la configuración regional de mandados.');
      }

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
      if (turno) {
        setAceptaPasajeros(turno.acepta_pasajeros);
        setAceptaMandados(turno.acepta_mandados);
      }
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
      if (!aceptaPasajeros && !aceptaMandados) {
        throw new Error('Selecciona al menos un tipo de servicio para iniciar el turno.');
      }
      if (aceptaMandados && !mandadosPermitidos) {
        throw new Error('Los mandados no están habilitados en la configuración de tu región.');
      }

      // Crear turno atómico
      const { data: turnoCreado, error: turnoError } = await supabase
        .from('turnos_chofer')
        .insert({
          chofer_id: choferId,
          vehiculo_id: vehiculo.id,
          estado: 'activo',
          inicio: new Date().toISOString(),
          acepta_pasajeros: aceptaPasajeros,
          acepta_mandados: aceptaMandados,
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
                <p className="text-green-700">
                  Aceptas: {[
                    turnoActivo.acepta_pasajeros ? 'pasajeros' : null,
                    turnoActivo.acepta_mandados ? 'mandados' : null,
                  ].filter(Boolean).join(' y ')}
                </p>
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
            {turnoActivo.acepta_pasajeros && (
              <button
                onClick={() => navigate('/chofer/solicitudes-disponibles')}
                className="w-full bg-blue-600 text-white font-bold py-3 rounded-lg hover:bg-blue-700 transition"
              >
                🔍 Ver solicitudes de pasajeros
              </button>
            )}
            {turnoActivo.acepta_mandados && (
              <button
                onClick={() => navigate('/chofer/mandados-disponibles')}
                className="w-full bg-emerald-700 text-white font-bold py-3 rounded-lg hover:bg-emerald-800 transition"
              >
                📦 Ver mandados disponibles
              </button>
            )}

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
          <p className="text-gray-600">Elige qué servicios aceptas durante este turno.</p>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-red-700 font-semibold">❌ {error}</p>
          </div>
        )}
        {serviciosError && (
          <p role="status" className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            Mandados no disponibles: {serviciosError}
          </p>
        )}

        <fieldset className="space-y-3 rounded-lg bg-white p-5 shadow-md">
          <legend className="px-1 text-lg font-bold text-green-900">Servicios que aceptas</legend>
          <label className="flex items-center gap-3 rounded border p-4 text-base font-semibold">
            <input
              type="checkbox"
              checked={aceptaPasajeros}
              onChange={event => setAceptaPasajeros(event.target.checked)}
              className="h-5 w-5"
            />
            Pasajeros
          </label>
          <label className={`flex items-center gap-3 rounded border p-4 text-base font-semibold ${!mandadosPermitidos ? 'opacity-60' : ''}`}>
            <input
              type="checkbox"
              checked={aceptaMandados}
              onChange={event => setAceptaMandados(event.target.checked)}
              disabled={!mandadosPermitidos}
              className="h-5 w-5"
            />
            Mandados
            {!mandadosPermitidos && <span className="text-sm font-normal">No habilitados en esta región</span>}
          </label>
          {!aceptaPasajeros && !aceptaMandados && (
            <p role="alert" className="text-sm text-red-700">Debes aceptar al menos un tipo de servicio.</p>
          )}
        </fieldset>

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
