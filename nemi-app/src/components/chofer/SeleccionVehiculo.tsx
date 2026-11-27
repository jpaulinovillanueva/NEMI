import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { Loading } from '../common/States';

interface Vehiculo {
  id: string;
  placa: string;
  tipo: string;
  modelo: string;
  color: string;
  capacidad_personas: number;
  foto_vehiculo_url?: string;
  relacion: string;
}

export const SeleccionVehiculo: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const [vehiculos, setVehiculos] = useState<Vehiculo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [seleccionando, setSeleccionando] = useState(false);

  const cargarVehiculos = useCallback(async () => {
    try {
      setLoading(true);
      setError('');

      // Obtener vehículos vinculados al usuario
      const { data, error: dbError } = await supabase
        .from('persona_vehiculo')
        .select(`
          vehiculo_id,
          relacion,
          vehiculos!inner(
            id,
            placa,
            tipo,
            modelo,
            color,
            capacidad_personas,
            foto_vehiculo_url
          )
        `)
        .eq('usuario_id', usuario?.id)
        .eq('vehiculos.estado', 'activo');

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
        modelo: item.vehiculos.modelo,
        color: item.vehiculos.color,
        capacidad_personas: item.vehiculos.capacidad_personas,
        foto_vehiculo_url: item.vehiculos.foto_vehiculo_url,
        relacion: item.relacion,
      }));

      setVehiculos(vehiculosTransformados);
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error cargando vehículos';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  }, [usuario]);

  useEffect(() => {
    if (!usuario) return;
    cargarVehiculos();
  }, [usuario, cargarVehiculos]);

  const handleSeleccionar = async (vehiculoId: string) => {
    setSeleccionando(true);

    try {
      // Verificar que no haya otro turno activo para este chofer
      const { data: turnoActivo } = await supabase
        .from('turnos_chofer')
        .select('id')
        .eq('usuario_id', usuario?.id)
        .eq('estado', 'activo')
        .single();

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
                    {vehiculo.foto_vehiculo_url ? (
                      <img
                        src={vehiculo.foto_vehiculo_url}
                        alt={vehiculo.placa}
                        className="w-32 h-32 object-cover rounded-lg"
                      />
                    ) : (
                      <div className="w-32 h-32 bg-gray-200 rounded-lg flex items-center justify-center text-5xl">
                        🚗
                      </div>
                    )}

                    <div className="flex-1">
                      <h2 className="text-2xl font-bold text-green-900 mb-2">{vehiculo.placa}</h2>

                      <div className="space-y-1 text-gray-700 mb-4">
                        <p><strong>Tipo:</strong> {vehiculo.tipo}</p>
                        <p><strong>Modelo:</strong> {vehiculo.modelo}</p>
                        <p><strong>Color:</strong> {vehiculo.color}</p>
                        <p><strong>Capacidad:</strong> {vehiculo.capacidad_personas} personas</p>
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
