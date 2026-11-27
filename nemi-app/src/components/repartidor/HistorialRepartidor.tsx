import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { Loading } from '../common/States';

interface Entrega {
  id: string;
  repartidor_id: string;
  pedido_id: string;
  comercio_id: string;
  estado: string;
  fecha_asignacion: string;
  fecha_recogida?: string;
  fecha_entrega?: string;
  total_cobrado?: number;
  detalles: any;
  comercios?: {
    nombre: string;
  };
  pedidos?: {
    total: number;
  };
}

export const HistorialRepartidor: React.FC = () => {
  const { usuario } = useAuth();
  const [entregas, setEntregas] = useState<Entrega[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<string>('entregado');
  const [page, setPage] = useState(1);
  const itemsPerPage = 10;

  const cargarEntregas = useCallback(async () => {
    try {
      setError('');

      let query = supabase
        .from('asignaciones_reparto')
        .select(`
          id,
          repartidor_id,
          pedido_id,
          comercio_id,
          estado,
          fecha_asignacion,
          fecha_recogida,
          fecha_entrega,
          total_cobrado,
          detalles,
          comercios(nombre),
          pedidos(total)
        `)
        .eq('repartidor_id', usuario?.id || '');

      if (filtroEstado !== 'todos') {
        query = query.eq('estado', filtroEstado);
      }

      const { data, error: dbError } = await query
        .order('fecha_asignacion', { ascending: false })
        .range((page - 1) * itemsPerPage, page * itemsPerPage - 1);

      if (dbError) throw dbError;

      setEntregas((data || []) as unknown as Entrega[]);
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error cargando entregas';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  }, [usuario, filtroEstado, page]);

  useEffect(() => {
    if (!usuario) return;
    cargarEntregas();
  }, [usuario, cargarEntregas]);

  const getEstadoLabel = (estado: string) => {
    const labels: Record<string, string> = {
      asignada: '📋 Asignada',
      recogida: '📦 Recogida',
      entregada: '✅ Entregada',
      cancelada: '❌ Cancelada',
    };
    return labels[estado] || estado;
  };

  const getEstadoColor = (estado: string) => {
    switch (estado) {
      case 'asignada':
        return 'bg-blue-100 text-blue-800 border-blue-300';
      case 'recogida':
        return 'bg-yellow-100 text-yellow-800 border-yellow-300';
      case 'entregada':
        return 'bg-green-100 text-green-800 border-green-300';
      case 'cancelada':
        return 'bg-red-100 text-red-800 border-red-300';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-300';
    }
  };

  if (loading) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Historial de Entregas" />
        <Loading mensaje="Cargando entregas..." />
      </div>
    );
  }

  const totalEntregado = entregas
    .filter(e => e.estado === 'entregada')
    .reduce((sum, e) => sum + (e.total_cobrado || 0), 0);

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Historial de Entregas" />

      <div className="max-w-6xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <div>
            <h1 className="text-3xl font-bold text-green-900 mb-2">📊 Historial de Entregas</h1>
            <p className="text-gray-600">Revisa tus entregas y ganancias</p>
          </div>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-red-700 font-semibold">❌ {error}</p>
          </div>
        )}

        {/* Filtros */}
        <div className="bg-white rounded-lg shadow-md p-4">
          <label className="block text-sm font-bold text-gray-700 mb-2">Filtrar por Estado:</label>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {['asignada', 'recogida', 'entregada', 'cancelada', 'todos'].map(estado => (
              <button
                key={estado}
                onClick={() => {
                  setFiltroEstado(estado);
                  setPage(1);
                }}
                className={`py-2 px-2 rounded-lg font-semibold text-sm transition ${
                  filtroEstado === estado
                    ? 'bg-green-900 text-white'
                    : 'bg-gray-200 text-gray-800 hover:bg-gray-300'
                }`}
              >
                {estado === 'asignada' && '📋'}
                {estado === 'recogida' && '📦'}
                {estado === 'entregada' && '✅'}
                {estado === 'cancelada' && '❌'}
                {estado === 'todos' && '📋'}
              </button>
            ))}
          </div>
        </div>

        {/* Estadísticas rápidas */}
        {entregas.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-green-50 rounded-lg shadow-md p-4 border border-green-200">
              <p className="text-sm text-green-700 font-bold">Total Entregas</p>
              <p className="text-3xl font-bold text-green-900">{entregas.length}</p>
            </div>
            <div className="bg-blue-50 rounded-lg shadow-md p-4 border border-blue-200">
              <p className="text-sm text-blue-700 font-bold">Entregas Exitosas</p>
              <p className="text-3xl font-bold text-blue-900">
                {entregas.filter(e => e.estado === 'entregada').length}
              </p>
            </div>
            <div className="bg-yellow-50 rounded-lg shadow-md p-4 border border-yellow-200">
              <p className="text-sm text-yellow-700 font-bold">Total Cobrado</p>
              <p className="text-3xl font-bold text-yellow-900">${totalEntregado.toFixed(2)}</p>
            </div>
          </div>
        )}

        {/* Lista de entregas */}
        {entregas.length > 0 ? (
          <div className="space-y-4">
            {entregas.map(entrega => (
              <div
                key={entrega.id}
                className="bg-white rounded-lg shadow-md hover:shadow-lg transition border-l-4 border-green-900 p-6"
              >
                <div className="space-y-3">
                  {/* Encabezado */}
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <h2 className="text-lg font-bold text-gray-800">
                        {(entrega.comercios as any)?.[0]?.nombre || 'Comercio'}
                      </h2>
                      <p className="text-sm text-gray-600 mt-1">
                        📅 {new Date(entrega.fecha_asignacion).toLocaleString()}
                      </p>
                      <p className="text-sm text-gray-600">
                        📋 Pedido #{entrega.pedido_id.slice(0, 8).toUpperCase()}
                      </p>
                    </div>
                    <span className={`px-3 py-1 rounded-full text-sm font-bold border ${getEstadoColor(entrega.estado)}`}>
                      {getEstadoLabel(entrega.estado)}
                    </span>
                  </div>

                  {/* Detalles de la entrega */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 bg-gray-50 rounded-lg p-3">
                    <div>
                      <p className="text-xs text-gray-600 font-bold">Total Pedido</p>
                      <p className="text-lg font-bold text-gray-800">
                        ${(entrega.pedidos as any)?.[0]?.total || 0}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-gray-600 font-bold">Cobrado</p>
                      <p className="text-lg font-bold text-green-900">${(entrega.total_cobrado || 0).toFixed(2)}</p>
                    </div>
                    {entrega.fecha_entrega && (
                      <div>
                        <p className="text-xs text-gray-600 font-bold">Tiempo Entrega</p>
                        <p className="text-lg font-bold text-gray-800">
                          {Math.round(
                            (new Date(entrega.fecha_entrega).getTime() -
                              new Date(entrega.fecha_asignacion).getTime()) /
                              60000
                          )}{' '}
                          min
                        </p>
                      </div>
                    )}
                  </div>

                  {/* Notas */}
                  {entrega.detalles?.notas && (
                    <div className="bg-blue-50 rounded-lg p-3 border border-blue-200">
                      <p className="text-xs font-bold text-blue-900 mb-1">📝 Notas:</p>
                      <p className="text-sm text-blue-800">{entrega.detalles.notas}</p>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-green-50 border border-green-200 rounded-lg p-6 text-center">
            <p className="text-green-700 font-semibold">✅ Sin entregas en este estado</p>
          </div>
        )}

        {/* Paginación */}
        {entregas.length >= itemsPerPage && (
          <div className="bg-white rounded-lg shadow-md p-4 flex gap-2 justify-center">
            <button
              onClick={() => setPage(Math.max(1, page - 1))}
              disabled={page === 1}
              className="px-4 py-2 bg-gray-200 text-gray-800 rounded-lg disabled:opacity-50"
            >
              ← Anterior
            </button>
            <span className="px-4 py-2 bg-green-900 text-white rounded-lg font-bold">{page}</span>
            <button
              onClick={() => setPage(page + 1)}
              disabled={entregas.length < itemsPerPage}
              className="px-4 py-2 bg-gray-200 text-gray-800 rounded-lg disabled:opacity-50"
            >
              Siguiente →
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
