import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { Loading } from '../common/States';
import { ConfirmModal } from '../common/ConfirmModal';

interface Comercio {
  id: string;
  nombre: string;
  estado: string;
}

interface Relacion {
  comercio_id: string;
  comercios: Comercio;
  fecha_inicio: string;
}

export const MisRelaciones: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const [relaciones, setRelaciones] = useState<Relacion[]>([]);
  const [comerciosDisponibles, setComerciosDisponibles] = useState<Comercio[]>([]);
  const [loading, setLoading] = useState(true);
  const [buscando, setBuscando] = useState(false);
  const [error, setError] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const [comercioSeleccionado, setComercioSeleccionado] = useState<string | null>(null);
  const [showBuscar, setShowBuscar] = useState(false);

  const cargarRelaciones = useCallback(async () => {
    try {
      setLoading(true);
      setError('');

      const { data, error: dbError } = await supabase
        .from('relaciones_repartidor_comercio')
        .select('comercio_id, fecha_inicio')
        .eq('repartidor_id', usuario?.id)
        .eq('estado', 'activa');

      if (dbError) throw dbError;

      const relacionesBase = data || [];
      if (relacionesBase.length === 0) {
        setRelaciones([]);
        return;
      }

      const { data: comercios, error: comerciosError } = await supabase
        .from('comercios')
        .select('perfil_id, nombre_establecimiento, activo')
        .in('perfil_id', relacionesBase.map(relacion => relacion.comercio_id));

      if (comerciosError) throw comerciosError;
      const comerciosPorPerfil = new Map(
        (comercios || []).map(comercio => [comercio.perfil_id, comercio]),
      );
      const relacionesTransformadas = relacionesBase.map(relacion => {
        const comercio = comerciosPorPerfil.get(relacion.comercio_id);
        return {
          comercio_id: relacion.comercio_id,
          fecha_inicio: relacion.fecha_inicio,
          comercios: {
            id: relacion.comercio_id,
            nombre: comercio?.nombre_establecimiento || 'Comercio',
            estado: comercio?.activo ? 'activo' : 'inactivo',
          },
        };
      });

      setRelaciones(relacionesTransformadas);
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error cargando relaciones';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  }, [usuario]);

  useEffect(() => {
    if (!usuario) return;
    cargarRelaciones();
  }, [usuario, cargarRelaciones]);

  const handleBuscarComercios = async () => {
    setBuscando(true);

    try {
      setError('');

      // Obtener todos los comercios disponibles (no vinculados aún)
      const { data, error: dbError } = await supabase
        .from('comercios')
        .select('perfil_id, nombre_establecimiento, activo')
        .eq('activo', true);

      if (dbError) throw dbError;

      const vinculados = new Set(relaciones.map(relacion => relacion.comercio_id));
      const disponibles = (data || [])
        .filter(comercio => comercio.perfil_id && !vinculados.has(comercio.perfil_id))
        .map(comercio => ({
          id: comercio.perfil_id,
          nombre: comercio.nombre_establecimiento,
          estado: 'activo',
        }));
      setComerciosDisponibles(disponibles);

      if (disponibles.length === 0) {
        setError('No hay comercios disponibles para vincular');
      }
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error buscando comercios';
      setError(mensaje);
    } finally {
      setBuscando(false);
    }
  };

  const handleVincular = async () => {
    if (!usuario || !comercioSeleccionado) return;

    try {
      setBuscando(true);
      setError('');

      // Crear vinculación
      const { error: vincularError } = await supabase
        .from('relaciones_repartidor_comercio')
        .insert([
          {
            repartidor_id: usuario.id,
            comercio_id: comercioSeleccionado,
            estado: 'activa',
          },
        ]);

      if (vincularError) throw vincularError;

      await cargarRelaciones();
      setComercioSeleccionado(null);
      setShowConfirm(false);
      setShowBuscar(false);
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error vinculando comercio';
      setError(mensaje);
    } finally {
      setBuscando(false);
    }
  };

  const handleDesvincular = async (comercioId: string) => {
    if (!usuario) return;

    try {
      setBuscando(true);

      const { error: desvincularError } = await supabase
        .from('relaciones_repartidor_comercio')
        .delete()
        .eq('repartidor_id', usuario.id)
        .eq('comercio_id', comercioId);

      if (desvincularError) throw desvincularError;

      await cargarRelaciones();
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error desvinculando comercio';
      setError(mensaje);
    } finally {
      setBuscando(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Mis Relaciones" />
        <Loading mensaje="Cargando relaciones..." />
      </div>
    );
  }

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Mis Comercios" />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h1 className="text-3xl font-bold text-green-900 mb-2">Comercios Vinculados</h1>
          <p className="text-gray-600">Puedes trabajar con múltiples comercios a la vez</p>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p role="alert" className="text-red-700 font-semibold">❌ {error}</p>
          </div>
        )}

        {/* Botón vincular */}
        <button
          onClick={() => {
            setShowBuscar(true);
            handleBuscarComercios();
          }}
          disabled={buscando}
          className="w-full bg-green-900 text-white font-bold py-3 rounded-lg hover:bg-green-800 transition disabled:opacity-50"
        >
          {buscando ? '⏳ Buscando...' : '➕ Vincular Nuevo Comercio'}
        </button>

        {/* Lista de comercios vinculados */}
        {relaciones.length > 0 ? (
          <div className="space-y-4">
            {relaciones.map(relacion => (
              <div
                key={relacion.comercio_id}
                className="bg-white rounded-lg shadow-md p-6 hover:shadow-lg transition"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1">
                    <h2 className="text-2xl font-bold text-green-900 mb-2">
                      {relacion.comercios.nombre}
                    </h2>

                    <div className="space-y-1 text-gray-700 mb-4">
                      <p><strong>Vinculado:</strong> {new Date(relacion.fecha_inicio).toLocaleDateString()}</p>
                      <p><strong>Estado:</strong> {relacion.comercios.estado}</p>
                    </div>

                    <div className="space-y-2">
                      <button
                        onClick={() => navigate('/repartidor/turno')}
                        className="w-full bg-blue-600 text-white font-bold py-2 rounded-lg hover:bg-blue-700 transition text-sm"
                      >
                        📋 Ver Entregas
                      </button>
                      <button
                        onClick={() => handleDesvincular(relacion.comercio_id)}
                        disabled={buscando}
                        className="w-full bg-red-100 text-red-700 font-bold py-2 rounded-lg hover:bg-red-200 transition text-sm disabled:opacity-50"
                      >
                        🔗 Desvincular
                      </button>
                    </div>
                  </div>

                  <div className="text-5xl">🏪</div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-6 text-center">
            <p className="text-yellow-700 mb-4">No tienes comercios vinculados aún</p>
            <p className="text-gray-600 text-sm">Busca y vinculate con comercios para comenzar a recibir entregas</p>
          </div>
        )}

        {/* Modal búsqueda de comercios */}
        {showBuscar && (
          <div className="bg-white rounded-lg shadow-md p-6 space-y-4">
            <h2 className="text-xl font-bold text-green-900">Buscar Comercios</h2>

            {comerciosDisponibles.length > 0 ? (
              <div className="space-y-3 max-h-64 overflow-y-auto">
                {comerciosDisponibles.map(comercio => (
                  <button
                    type="button"
                    key={comercio.id}
                    className="border border-gray-200 rounded-lg p-3 hover:bg-gray-50 transition cursor-pointer"
                    onClick={() => {
                      setComercioSeleccionado(comercio.id);
                      setShowConfirm(true);
                    }}
                  >
                    <h3 className="font-bold text-gray-800">{comercio.nombre}</h3>
                    <p className="text-sm text-gray-600">{comercio.estado}</p>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-gray-500 text-center py-4">No hay comercios disponibles</p>
            )}

            <button
              onClick={() => {
                setShowBuscar(false);
                setComerciosDisponibles([]);
              }}
              className="w-full bg-gray-200 text-gray-800 font-bold py-2 rounded-lg hover:bg-gray-300 transition"
            >
              ✕ Cerrar
            </button>
          </div>
        )}

        {/* Botón volver */}
        <button
          onClick={() => navigate('/repartidor/dashboard')}
          className="w-full bg-gray-200 text-gray-800 font-bold py-2 rounded-lg hover:bg-gray-300 transition"
        >
          ← Volver al Dashboard
        </button>
      </div>

      {/* Confirmación vincular */}
      <ConfirmModal
        mostrar={showConfirm}
        titulo="Vincular Comercio"
        mensaje={`¿Deseas vincularte con este comercio? Podrás aceptar entregas de aquí.`}
        onConfirmar={handleVincular}
        onCancelar={() => {
          setShowConfirm(false);
          setComercioSeleccionado(null);
        }}
      />
    </div>
  );
};
