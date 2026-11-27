import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { NavBar } from '../common/NavBar';
import { Loading } from '../common/States';
import { useParams, useNavigate } from 'react-router-dom';
import { ConfirmModal } from '../common/ConfirmModal';

interface ItemPedido {
  id: string;
  producto_id: string;
  cantidad: number;
  precio_unitario: number;
  productos?: {
    nombre: string;
    descripcion?: string;
    precio: number;
    disponibilidad: boolean;
  };
}

interface Pedido {
  id: string;
  comercio_id: string;
  repartidor_id?: string;
  estado: string;
  total: number;
  fecha_pedido: string;
  detalles_cliente?: string;
  items_pedido?: ItemPedido[];
}

export const PedidoDetalle: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { usuario } = useAuth();
  const navigate = useNavigate();
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [loading, setLoading] = useState(true);
  const [actualizando, setActualizando] = useState(false);
  const [error, setError] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const [accionConfirm, setAccionConfirm] = useState<'confirmar' | 'preparar' | 'listo' | 'cancelar'>('confirmar');

  const cargarPedido = useCallback(async () => {
    try {
      setError('');

      const { data, error: dbError } = await supabase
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
            productos(nombre, descripcion, precio, disponibilidad)
          )
        `)
        .eq('id', id)
        .eq('comercio_id', usuario?.id || '')
        .single();

      if (dbError) throw dbError;
      if (!data) throw new Error('Pedido no encontrado');

      setPedido(data as unknown as Pedido);
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error cargando pedido';
      setError(mensaje);
      console.error('Error:', err);
    } finally {
      setLoading(false);
    }
  }, [id, usuario]);

  useEffect(() => {
    if (!id || !usuario) return;
    cargarPedido();
  }, [id, usuario, cargarPedido]);

  const actualizarEstado = async () => {
    if (!pedido || !usuario) return;

    setActualizando(true);

    try {
      setError('');

      const estadoMap: Record<string, string> = {
        confirmar: 'confirmado',
        preparar: 'preparando',
        listo: 'listo',
        cancelar: 'cancelado',
      };

      const nuevoEstado = estadoMap[accionConfirm];

      const { error: updateError } = await supabase
        .from('pedidos')
        .update({
          estado: nuevoEstado,
          actualizado_en: new Date().toISOString(),
        })
        .eq('id', pedido.id)
        .eq('comercio_id', usuario.id);

      if (updateError) throw updateError;

      // Registrar en auditoría
      await supabase
        .from('auditoria')
        .insert([
          {
            usuario_id: usuario.id,
            tipo_evento: 'pedido_estado_cambio',
            detalles: {
              pedido_id: pedido.id,
              estado_anterior: pedido.estado,
              estado_nuevo: nuevoEstado,
            },
            timestamp: new Date().toISOString(),
          },
        ]);

      await cargarPedido();
      setShowConfirm(false);
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error actualizando pedido';
      setError(mensaje);
    } finally {
      setActualizando(false);
    }
  };

  if (loading) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Detalle del Pedido" />
        <Loading mensaje="Cargando pedido..." />
      </div>
    );
  }

  if (!pedido) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Detalle del Pedido" />
        <div className="max-w-2xl mx-auto p-4 mt-6">
          <div className="bg-red-50 border border-red-200 rounded-lg p-6 text-center">
            <p className="text-red-700 font-semibold">❌ Pedido no encontrado</p>
            <button
              onClick={() => navigate('/comercio/pedidos')}
              className="mt-4 bg-green-900 text-white font-bold py-2 px-4 rounded-lg"
            >
              Volver a Pedidos
            </button>
          </div>
        </div>
      </div>
    );
  }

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

  const puedeConfirmar = pedido.estado === 'nuevo';
  const puedePreparar = pedido.estado === 'confirmado';
  const puedeMarcarlisto = pedido.estado === 'preparando';
  const puedeCancelar = ['nuevo', 'confirmado', 'preparando'].includes(pedido.estado);

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Detalle del Pedido" />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        {/* Header */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h1 className="text-3xl font-bold text-green-900">📋 Pedido #{pedido.id.slice(0, 8).toUpperCase()}</h1>
              <p className="text-gray-600 mt-2">📅 {new Date(pedido.fecha_pedido).toLocaleString()}</p>
            </div>
            <span className="px-4 py-2 rounded-full text-lg font-bold bg-green-100 text-green-800 border-2 border-green-300">
              {getEstadoLabel(pedido.estado)}
            </span>
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 mt-4">
              <p className="text-red-700 text-sm font-semibold">❌ {error}</p>
            </div>
          )}
        </div>

        {/* Items del Pedido */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h2 className="text-xl font-bold text-gray-800 mb-4">📦 Artículos del Pedido</h2>
          <div className="space-y-3">
            {(pedido.items_pedido || []).map(item => (
              <div key={item.id} className="border-b pb-3 last:border-b-0">
                <div className="flex justify-between items-start">
                  <div className="flex-1">
                    <h3 className="font-bold text-gray-800">
                      {item.productos?.nombre || `Producto ${item.producto_id.slice(0, 4)}`}
                    </h3>
                    {item.productos?.descripcion && (
                      <p className="text-sm text-gray-600 mt-1">{item.productos.descripcion}</p>
                    )}
                    <p className="text-sm text-gray-700 mt-2">
                      Cantidad: <span className="font-bold">{item.cantidad}</span> x ${item.precio_unitario.toFixed(2)}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-lg font-bold text-green-900">
                      ${(item.cantidad * item.precio_unitario).toFixed(2)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Total */}
          <div className="bg-green-50 rounded-lg p-4 mt-4 border border-green-200">
            <div className="flex justify-between items-center">
              <span className="text-lg font-bold text-green-900">Total a Pagar:</span>
              <span className="text-3xl font-bold text-green-900">${pedido.total.toFixed(2)}</span>
            </div>
          </div>
        </div>

        {/* Detalles del Cliente */}
        {pedido.detalles_cliente && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-6">
            <h2 className="text-lg font-bold text-blue-900 mb-2">💬 Notas del Cliente</h2>
            <p className="text-blue-800">{pedido.detalles_cliente}</p>
          </div>
        )}

        {/* Botones de Acción */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h2 className="text-lg font-bold text-gray-800 mb-4">🔧 Acciones</h2>
          <div className="grid grid-cols-2 gap-3">
            {puedeConfirmar && (
              <button
                onClick={() => {
                  setAccionConfirm('confirmar');
                  setShowConfirm(true);
                }}
                disabled={actualizando}
                className="bg-green-600 text-white font-bold py-2 px-4 rounded-lg hover:bg-green-700 transition disabled:opacity-50"
              >
                ✅ Confirmar Pedido
              </button>
            )}

            {puedePreparar && (
              <button
                onClick={() => {
                  setAccionConfirm('preparar');
                  setShowConfirm(true);
                }}
                disabled={actualizando}
                className="bg-blue-600 text-white font-bold py-2 px-4 rounded-lg hover:bg-blue-700 transition disabled:opacity-50"
              >
                👨‍🍳 Comenzar Preparación
              </button>
            )}

            {puedeMarcarlisto && (
              <button
                onClick={() => {
                  setAccionConfirm('listo');
                  setShowConfirm(true);
                }}
                disabled={actualizando}
                className="bg-purple-600 text-white font-bold py-2 px-4 rounded-lg hover:bg-purple-700 transition disabled:opacity-50"
              >
                📦 Marcar Listo
              </button>
            )}

            {puedeCancelar && (
              <button
                onClick={() => {
                  setAccionConfirm('cancelar');
                  setShowConfirm(true);
                }}
                disabled={actualizando}
                className="bg-red-600 text-white font-bold py-2 px-4 rounded-lg hover:bg-red-700 transition disabled:opacity-50"
              >
                ❌ Cancelar Pedido
              </button>
            )}

            {!puedeConfirmar && !puedePreparar && !puedeMarcarlisto && !puedeCancelar && (
              <div className="col-span-2 bg-gray-50 p-4 rounded-lg text-center text-gray-600">
                <p className="font-semibold">Este pedido no puede cambiar de estado</p>
              </div>
            )}
          </div>

          <button
            onClick={() => navigate('/comercio/pedidos')}
            className="w-full mt-4 bg-gray-600 text-white font-bold py-2 px-4 rounded-lg hover:bg-gray-700 transition"
          >
            ← Volver a Pedidos
          </button>
        </div>
      </div>

      {/* Modal de Confirmación */}
      <ConfirmModal
        mostrar={showConfirm}
        titulo={
          accionConfirm === 'confirmar'
            ? '✅ Confirmar Pedido'
            : accionConfirm === 'preparar'
            ? '👨‍🍳 Comenzar Preparación'
            : accionConfirm === 'listo'
            ? '📦 Marcar como Listo'
            : '❌ Cancelar Pedido'
        }
        mensaje={
          accionConfirm === 'confirmar'
            ? '¿Confirmar que el pedido fue recibido y está listo para preparar?'
            : accionConfirm === 'preparar'
            ? '¿Comenzar la preparación del pedido?'
            : accionConfirm === 'listo'
            ? '¿Marcar el pedido como listo para recoger?'
            : '¿Cancelar este pedido? No podrá recuperarse.'
        }
        onConfirmar={actualizarEstado}
        onCancelar={() => {
          setShowConfirm(false);
        }}
        cargando={actualizando}
        tipo={accionConfirm === 'cancelar' ? 'peligroso' : 'info'}
      />
    </div>
  );
};
