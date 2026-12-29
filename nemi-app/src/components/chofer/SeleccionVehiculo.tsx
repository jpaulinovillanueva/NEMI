import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { Loading } from '../common/States';

interface Vehiculo {
  id: string;
  placa: string | null;
  tipo: string;
  chasis: string | null;
  numero_economico: string | null;
  color: string | null;
  foto_unidad: string | null;
  relacion: string;
}

export const SeleccionVehiculo: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const usuarioId = usuario?.id;
  const [choferId, setChoferId] = useState<string | null>(null);
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [seleccionando, setSeleccionando] = useState(false);

  const cargarVehiculos = useCallback(async () => {
    try {
      setLoading(true);
      setError('');

      if (!usuarioId) throw new Error('Se requiere una sesión de chofer.');

      const { data: chofer, error: driverError } = await supabase
        .from('choferes')
        .select('id')
        .eq('perfil_id', usuarioId)
        .single();
      if (driverError) throw driverError;
      setChoferId(chofer.id);

      const { data, error: dbError } = await supabase
        .from('asignaciones_vehiculo')
        .select(`
          vehiculo_id,
          tipo_relacion,
          vehiculos!inner(
            id,
            placa,
            tipo,
            chasis,
            numero_economico,
            color,
            foto_unidad,
            activo
          )
        `)
        .eq('chofer_id', chofer.id)
        .eq('activo', true)
        .eq('vehiculos.activo', true);

      if (dbError) throw dbError;

      if (!data || data.length === 0) {
        setError('No tienes vehículos registrados. Registra uno primero.');
        setVehiculos([]);
        return;
      }

      // Transformar datos
      const vehiculosTransformados = data.map((item: any) => ({
        id: item.vehiculos.id,
        placa: item.vehiculos.placa,
        tipo: item.vehiculos.tipo,
        chasis: item.vehiculos.chasis,
        numero_economico: item.vehiculos.numero_economico,
        color: item.vehiculos.color,
        foto_unidad: item.vehiculos.foto_unidad,
        relacion: item.tipo_relacion,
      }));

      setVehiculos(vehiculosTransformados);
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error cargando vehículos';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  }, [usuarioId]);

  useEffect(() => {
    if (!usuarioId) return;
    cargarVehiculos();
  }, [usuarioId, cargarVehiculos]);

  const handleSeleccionar = async (vehiculoId: string) => {
    setSeleccionando(true);

    try {
      if (!choferId) throw new Error('No se pudo cargar el perfil de chofer.');

      const { data: turnoActivo, error: turnoError } = await supabase
        .from('turnos_chofer')
        .select('id')
        .eq('chofer_id', choferId)
        .eq('estado', 'activo')
        .maybeSingle();
      if (turnoError) throw turnoError;

      if (turnoActivo) {
        setError('Ya tienes un turno activo. Ciérralo antes de cambiar de vehículo.');
        setSeleccionando(false);
        return;
      }

      // Guardar vehículo seleccionado en sesión (localStorage por ahora)
      sessionStorage.setItem('vehiculoSeleccionado', vehiculoId);

      // Ir al dashboard de chofer
      navigate('/chofer/dashboard');
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error seleccionando vehículo';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setSeleccionando(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Seleccionar Vehículo" />
        <Loading mensaje="Cargando tus vehículos..." />
      </div>
    );
  }

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Seleccionar Vehículo" />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h1 className="text-3xl font-bold text-green-900 mb-2">¿Qué vehículo usarás?</h1>
          <p className="text-gray-600">Selecciona el vehículo con el que comenzarás tu turno</p>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4 space-y-3">
            <p className="text-red-700 font-semibold">❌ {error}</p>
            {error.includes('No tienes vehículos') && (
              <button
                onClick={() => navigate('/chofer/registro-vehiculo')}
                className="w-full bg-green-900 text-white font-bold py-2 rounded-lg hover:bg-green-800 transition"
              >
                Registrar Vehículo
              </button>
            )}
          </div>
        )}

        {/* Lista de vehículos */}
        {vehiculos.length > 0 ? (
          <div className="space-y-4">
            {vehiculos.map(vehiculo => (
              <div
                key={vehiculo.id}
                className="bg-white rounded-lg shadow-md overflow-hidden hover:shadow-lg transition"
              >
                <div className="p-6">
                  <div className="flex gap-6">
                    {vehiculo.foto_unidad ? (
                      <img
                        src={vehiculo.foto_unidad}
                        alt={`${vehiculo.tipo}: ${vehiculo.placa ?? 'Sin placa'}${vehiculo.numero_economico ? `, número económico ${vehiculo.numero_economico}` : ''}${vehiculo.color ? `, color ${vehiculo.color}` : ''}`}
                        className="w-32 h-32 object-cover rounded-lg"
                      />
                    ) : (
                      <div className="w-32 h-32 bg-gray-200 rounded-lg flex items-center justify-center text-5xl">
                        🚗
                      </div>
                    )}

                    <div className="flex-1">
                      <h2 className="text-2xl font-bold text-green-900 mb-2">{vehiculo.placa ?? 'Sin placa'}</h2>

                      <div className="space-y-1 text-gray-700 mb-4">
                        <p><strong>Tipo:</strong> {vehiculo.tipo}</p>
                        {vehiculo.numero_economico && <p><strong>Número económico:</strong> {vehiculo.numero_economico}</p>}
                        {vehiculo.color && <p><strong>Color:</strong> {vehiculo.color}</p>}
                        {vehiculo.chasis && <p><strong>Chasis:</strong> {vehiculo.chasis}</p>}
                        <p><strong>Relación:</strong> {vehiculo.relacion}</p>
                      </div>

                      <button
                        onClick={() => handleSeleccionar(vehiculo.id)}
                        disabled={seleccionando}
                        className="bg-green-900 text-white font-bold py-2 px-6 rounded-lg hover:bg-green-800 transition disabled:opacity-50"
                      >
                        {seleccionando ? '⏳ Seleccionando...' : '✅ Seleccionar'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          !error && (
            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-6 text-center">
              <p className="text-yellow-700 mb-4">No tienes vehículos registrados aún</p>
              <button
                onClick={() => navigate('/chofer/registro-vehiculo')}
                className="bg-green-900 text-white font-bold py-2 px-6 rounded-lg hover:bg-green-800 transition"
              >
                Registrar Mi Primer Vehículo
              </button>
            </div>
          )
        )}

        {/* Botón para registrar nuevo vehículo */}
        {vehiculos.length > 0 && (
          <button
            onClick={() => navigate('/chofer/registro-vehiculo')}
            className="w-full bg-gray-200 text-gray-800 font-bold py-3 rounded-lg hover:bg-gray-300 transition"
          >
            + Registrar Otro Vehículo
          </button>
        )}
      </div>
    </div>
  );
};
