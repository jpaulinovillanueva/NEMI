import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { comercioService } from '../../services/comercio';
import { transicionarPedido, type EstadoPedido } from '../../services/pedidos';
import type { Pedido } from '../../types/database';
import { ConfirmModal } from '../common/ConfirmModal';
import { Loading } from '../common/States';
import { NavBar } from '../common/NavBar';

type AccionPedido = 'confirmar' | 'preparar' | 'listo' | 'cancelar';

const ESTADO_POR_ACCION: Record<AccionPedido, EstadoPedido> = {
  confirmar: 'confirmado',
  preparar: 'preparando',
  listo: 'listo',
  cancelar: 'cancelado',
};

export const PedidoDetalle: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const { usuario } = useAuth();
  const usuarioId = usuario?.id;
  const navigate = useNavigate();
  const [pedido, setPedido] = useState<Pedido | null>(null);
  const [loading, setLoading] = useState(true);
  const [actualizando, setActualizando] = useState(false);
  const [error, setError] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const [accionConfirm, setAccionConfirm] = useState<AccionPedido>('confirmar');

  const cargarPedido = useCallback(async () => {
    if (!id || !usuarioId) return;

    try {
      setError('');
      const comercio = await comercioService.obtenerComercioPorPerfil(usuarioId);
      if (!comercio) throw new Error('No hay un comercio vinculado a esta cuenta.');

      const { data, error: dbError } = await supabase
        .from('pedidos')
        .select('*')
        .eq('id', id)
        .eq('comercio_id', comercio.id)
        .maybeSingle();

      if (dbError) throw dbError;
      if (!data) throw new Error('Pedido no encontrado');
      setPedido(data);
    } catch (err) {
      const mensaje = err instanceof Error ? err.message : 'Error cargando pedido';
      setError(mensaje);
      console.error('Error cargando pedido:', err);
    } finally {
      setLoading(false);
    }
  }, [id, usuarioId]);

  useEffect(() => {
    cargarPedido();
  }, [cargarPedido]);

  const actualizarEstado = async () => {
    if (!pedido) return;
    setActualizando(true);

    try {
      setError('');
      await transicionarPedido(pedido.id, ESTADO_POR_ACCION[accionConfirm]);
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
            <p className="text-red-700 font-semibold">❌ {error || 'Pedido no encontrado'}</p>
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

  const labels: Record<string, string> = {
    pendiente: '🆕 Pendiente',
    confirmado: '✅ Confirmado',
    preparando: '👨‍🍳 Preparando',
    listo: '📦 Listo',
    asignado: '📌 Asignado a reparto',
    recogido: '📦 Recogido',
    en_camino: '🚗 En camino',
    entregado: '🎉 Entregado',
    cancelado: '❌ Cancelado',
  };
  const puedeConfirmar = pedido.estado === 'pendiente';
  const puedePreparar = pedido.estado === 'confirmado';
  const puedeMarcarListo = pedido.estado === 'preparando';
  const puedeCancelar = ['pendiente', 'confirmado', 'preparando'].includes(pedido.estado);
  const articulos = Array.isArray(pedido.articulos) ? pedido.articulos : [];

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar
        titulo="Detalle del Pedido"
        ayudaContexto={{
          tipo: 'pedido',
          id: pedido.id,
          resumen: `${labels[pedido.estado] || pedido.estado}; total $${pedido.total_pedido.toFixed(2)}`,
        }}
      />

      <div className="max-w-2xl mx-auto p-4 space-y-6">
        <div className="bg-white rounded-lg shadow-md p-6">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h1 className="text-3xl font-bold text-green-900">📋 Pedido #{pedido.id.slice(0, 8).toUpperCase()}</h1>
              <p className="text-gray-600 mt-2">📅 {new Date(pedido.creado_en).toLocaleString()}</p>
            </div>
            <span className="px-4 py-2 rounded-full text-lg font-bold bg-green-100 text-green-800 border-2 border-green-300">
              {labels[pedido.estado] || pedido.estado}
            </span>
          </div>
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 mt-4">
              <p className="text-red-700 text-sm font-semibold">❌ {error}</p>
            </div>
          )}
        </div>

        <div className="bg-white rounded-lg shadow-md p-6">
          <h2 className="text-xl font-bold text-gray-800 mb-4">📦 Artículos del Pedido</h2>
          <div className="space-y-3">
            {articulos.map((item, index) => {
              const precio = item.precio ?? item.precio_unitario ?? 0;
              return (
                <div key={`${pedido.id}-${index}`} className="border-b pb-3 last:border-b-0">
                  <div className="flex justify-between items-start">
                    <div className="flex-1">
                      <h3 className="font-bold text-gray-800">{item.nombre}</h3>
                      <p className="text-sm text-gray-700 mt-2">
                        Cantidad: <span className="font-bold">{item.cantidad}</span> x ${precio.toFixed(2)}
                      </p>
                    </div>
                    <p className="text-lg font-bold text-green-900">
                      ${(item.cantidad * precio).toFixed(2)}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="bg-green-50 rounded-lg p-4 mt-4 border border-green-200">
            <div className="flex justify-between items-center">
              <span className="text-lg font-bold text-green-900">Total a Pagar:</span>
              <span className="text-3xl font-bold text-green-900">${pedido.total_pedido.toFixed(2)}</span>
            </div>
          </div>
        </div>

        <div className="bg-blue-50 border border-blue-200 rounded-lg p-6">
          <h2 className="text-lg font-bold text-blue-900 mb-2">👤 Datos del Cliente</h2>
          <p className="text-blue-800">{pedido.cliente_nombre} · {pedido.cliente_telefono}</p>
          <p className="text-blue-800 mt-2">📍 {pedido.cliente_referencia}</p>
        </div>

        <div className="bg-white rounded-lg shadow-md p-6">
          <h2 className="text-lg font-bold text-gray-800 mb-4">🔧 Acciones</h2>
          <div className="grid grid-cols-2 gap-3">
            {puedeConfirmar && (
              <button onClick={() => { setAccionConfirm('confirmar'); setShowConfirm(true); }} disabled={actualizando}
                className="bg-green-600 text-white font-bold py-2 px-4 rounded-lg hover:bg-green-700 transition disabled:opacity-50">
                ✅ Confirmar Pedido
              </button>
            )}
            {puedePreparar && (
              <button onClick={() => { setAccionConfirm('preparar'); setShowConfirm(true); }} disabled={actualizando}
                className="bg-blue-600 text-white font-bold py-2 px-4 rounded-lg hover:bg-blue-700 transition disabled:opacity-50">
                👨‍🍳 Comenzar Preparación
              </button>
            )}
            {puedeMarcarListo && (
              <button onClick={() => { setAccionConfirm('listo'); setShowConfirm(true); }} disabled={actualizando}
                className="bg-purple-600 text-white font-bold py-2 px-4 rounded-lg hover:bg-purple-700 transition disabled:opacity-50">
                📦 Marcar Listo
              </button>
            )}
            {puedeCancelar && (
              <button onClick={() => { setAccionConfirm('cancelar'); setShowConfirm(true); }} disabled={actualizando}
                className="bg-red-600 text-white font-bold py-2 px-4 rounded-lg hover:bg-red-700 transition disabled:opacity-50">
                ❌ Cancelar Pedido
              </button>
            )}
            {!puedeConfirmar && !puedePreparar && !puedeMarcarListo && !puedeCancelar && (
              <div className="col-span-2 bg-gray-50 p-4 rounded-lg text-center text-gray-600">
                <p className="font-semibold">Este pedido no puede cambiarse desde el comercio</p>
              </div>
            )}
          </div>
          <button onClick={() => navigate('/comercio/pedidos')}
            className="w-full mt-4 bg-gray-600 text-white font-bold py-2 px-4 rounded-lg hover:bg-gray-700 transition">
            ← Volver a Pedidos
          </button>
        </div>
      </div>

      <ConfirmModal
        mostrar={showConfirm}
        titulo={accionConfirm === 'confirmar' ? '✅ Confirmar Pedido' : accionConfirm === 'preparar' ? '👨‍🍳 Comenzar Preparación' : accionConfirm === 'listo' ? '📦 Marcar como Listo' : '❌ Cancelar Pedido'}
        mensaje={accionConfirm === 'confirmar' ? '¿Confirmar que el pedido fue recibido y está listo para preparar?' : accionConfirm === 'preparar' ? '¿Comenzar la preparación del pedido?' : accionConfirm === 'listo' ? '¿Marcar el pedido como listo para recoger?' : '¿Cancelar este pedido? No podrá recuperarse.'}
        onConfirmar={actualizarEstado}
        onCancelar={() => setShowConfirm(false)}
        cargando={actualizando}
        tipo={accionConfirm === 'cancelar' ? 'peligroso' : 'info'}
      />
    </div>
  );
};
