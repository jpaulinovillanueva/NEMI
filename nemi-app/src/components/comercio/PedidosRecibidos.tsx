import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { Loading } from '../common/States';
import { useNavigate } from 'react-router-dom';

interface Pedido {
  id: string;
  comercio_id: string;
  repartidor_id?: string;
  estado: string;
  total: number;
  fecha_pedido: string;
  items_pedido?: Array<{
    id: string;
    producto_id: string;
    cantidad: number;
    precio_unitario: number;
    productos?: {
      nombre: string;
      precio: number;
    };
  }>;
  detalles_cliente?: string;
  comercios?: {
    nombre: string;
  };
}

export const PedidosRecibidos: React.FC = () => {
  const { usuario } = useAuth();
  const navigate = useNavigate();
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filtroEstado, setFiltroEstado] = useState<string>('nuevo');

  const cargarPedidos = useCallback(async () => {
    try {
      setError('');

      let query = supabase
        .from('pedidos')
        .select(`
          id,
          comercio_id,
          repartidor_id,
          estado,
          total,
          fecha_pedido,
          detalles_cliente,
          items_pedido(
            id,
            producto_id,
            cantidad,
            precio_unitario,
            productos(nombre, precio)
          ),
          comercios(nombre)
        `)
        .eq('comercio_id', usuario?.id || '');

      if (filtroEstado !== 'todos') {
        query = query.eq('estado', filtroEstado);
      }

      const { data, error: dbError } = await query.order('fecha_pedido', { ascending: false });

      if (dbError) throw dbError;

      setPedidos((data || []) as unknown as Pedido[]);
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error cargando pedidos';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  }, [usuario, filtroEstado]);

  useEffect(() => {
    if (!usuario) return;
    cargarPedidos();
    const interval = setInterval(cargarPedidos, 10000);
    return () => clearInterval(interval);
  }, [usuario, cargarPedidos]);

  const getEstadoBadgeColor = (estado: string) => {
    switch (estado) {
      case 'nuevo':
        return 'bg-blue-100 text-blue-800 border-blue-300';
      case 'confirmado':
        return 'bg-green-100 text-green-800 border-green-300';
      case 'preparando':
        return 'bg-yellow-100 text-yellow-800 border-yellow-300';
      case 'listo':
        return 'bg-purple-100 text-purple-800 border-purple-300';
      case 'entregado':
        return 'bg-gray-100 text-gray-800 border-gray-300';
      case 'cancelado':
        return 'bg-red-100 text-red-800 border-red-300';
      default:
        return 'bg-gray-100 text-gray-800 border-gray-300';
    }
  };

  const getEstadoLabel = (estado: string) => {
    const labels: Record<string, string> = {
      nuevo: '🆕 Nuevo',
      confirmado: '✅ Confirmado',
      preparando: '👨‍🍳 Preparando',
      listo: '📦 Listo',
      entregado: '🎉 Entregado',
      cancelado: '❌ Cancelado',
    };
    return labels[estado] || estado;
  };

  if (loading) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Pedidos Recibidos" />
        <Loading mensaje="Cargando pedidos..." />
      </div>
    );
  }

  const pedidosNuevos = pedidos.filter(p => p.estado === 'nuevo').length;

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Pedidos Recibidos" />

      <div className="max-w-6xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold text-green-900 mb-2">📋 Pedidos Recibidos</h1>
              <p className="text-gray-600">Gestiona los pedidos de tus clientes</p>
            </div>
            {pedidosNuevos > 0 && (
              <div className="bg-blue-100 text-blue-700 font-bold px-4 py-2 rounded-lg text-2xl">
                {pedidosNuevos} {pedidosNuevos === 1 ? 'nuevo' : 'nuevos'}
              </div>
            )}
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
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            {['nuevo', 'confirmado', 'preparando', 'listo', 'entregado', 'todos'].map(estado => (
              <button
                key={estado}
                onClick={() => setFiltroEstado(estado)}
                className={`py-2 px-2 rounded-lg font-semibold text-sm transition ${
                  filtroEstado === estado
                    ? 'bg-green-900 text-white'
                    : 'bg-gray-200 text-gray-800 hover:bg-gray-300'
                }`}
              >
                {estado === 'nuevo' && '🆕'}
                {estado === 'confirmado' && '✅'}
                {estado === 'preparando' && '👨‍🍳'}
                {estado === 'listo' && '📦'}
                {estado === 'entregado' && '🎉'}
                {estado === 'todos' && '📋'}
              </button>
            ))}
          </div>
        </div>

        {/* Lista de Pedidos */}
        {pedidos.length > 0 ? (
          <div className="space-y-4">
            {pedidos.map(pedido => (
              <div
                key={pedido.id}
                onClick={() => navigate(`/comercio/pedido/${pedido.id}`)}
                className="bg-white rounded-lg shadow-md hover:shadow-lg transition cursor-pointer border-l-4 border-green-900 p-6"
              >
                <div className="space-y-3">
                  {/* Encabezado */}
                  <div className="flex items-start justify-between">
                    <div>
                      <h2 className="text-lg font-bold text-gray-800">
                        Pedido #{pedido.id.slice(0, 8).toUpperCase()}
                      </h2>
                      <p className="text-sm text-gray-600 mt-1">
                        📅 {new Date(pedido.fecha_pedido).toLocaleString()}
                      </p>
                    </div>
                    <span className={`px-3 py-1 rounded-full text-sm font-bold border ${getEstadoBadgeColor(pedido.estado)}`}>
                      {getEstadoLabel(pedido.estado)}
                    </span>
                  </div>

                  {/* Resumen de Ítems */}
                  <div className="bg-gray-50 rounded-lg p-3">
                    <p className="text-sm font-bold text-gray-700 mb-2">📦 Artículos:</p>
                    <ul className="space-y-1">
                      {(pedido.items_pedido || []).slice(0, 2).map((item: any) => (
                        <li key={item.id} className="text-sm text-gray-600">
                          • {item.productos?.nombre || `Producto ${item.producto_id.slice(0, 4)}`} x{item.cantidad}
                        </li>
                      ))}
                      {(pedido.items_pedido || []).length > 2 && (
                        <li className="text-sm text-gray-600 font-semibold">
                          + {(pedido.items_pedido || []).length - 2} más...
                        </li>
                      )}
                    </ul>
                  </div>

                  {/* Detalles del Cliente */}
                  {pedido.detalles_cliente && (
                    <div className="bg-blue-50 rounded-lg p-3 border border-blue-200">
                      <p className="text-xs font-bold text-blue-900 mb-1">💬 Notas del Cliente:</p>
                      <p className="text-sm text-blue-800">{pedido.detalles_cliente}</p>
                    </div>
                  )}

                  {/* Total y Acciones */}
                  <div className="flex items-center justify-between pt-3 border-t">
                    <div>
                      <p className="text-sm text-gray-600">Total:</p>
                      <p className="text-2xl font-bold text-green-900">${pedido.total.toFixed(2)}</p>
                    </div>
                    <button
                      onClick={e => {
                        e.stopPropagation();
                        navigate(`/comercio/pedido/${pedido.id}`);
                      }}
                      className="bg-green-900 text-white font-bold py-2 px-4 rounded-lg hover:bg-green-800 transition"
                    >
                      Ver Detalle
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-green-50 border border-green-200 rounded-lg p-6 text-center">
            <p className="text-green-700 font-semibold">✅ Sin pedidos en este estado</p>
          </div>
        )}
      </div>
    </div>
  );
};
