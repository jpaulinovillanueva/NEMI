import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../../config/supabase';
import { useAuth } from '../../hooks';
import { repartidorService } from '../../services/repartidor';
import { mensajeErrorSencillo } from '../../utils/userFacingError';
import type { Pedido } from '../../types/database';
import { ConfirmModal } from '../common/ConfirmModal';
import { Loading } from '../common/States';
import { NavBar } from '../common/NavBar';

type EstadoFiltro = 'todas' | 'asignado' | 'recogido' | 'en_camino' | 'entregado';
type MetodoPago = 'efectivo' | 'transferencia' | 'otro';

const ESTADOS_SIGUIENTES: Partial<Record<Pedido['estado'], Pedido['estado']>> = {
  asignado: 'recogido',
  recogido: 'en_camino',
};

const LABEL_ESTADO: Record<string, string> = {
  asignado: '📌 Asignado',
  recogido: '📦 Recogido',
  en_camino: '🚗 En camino',
  entregado: '✅ Entregado',
};

export const AsignacionesReparto: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const perfilId = usuario?.id;
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [loading, setLoading] = useState(true);
  const [actualizando, setActualizando] = useState(false);
  const [cobrandoPedidoId, setCobrandoPedidoId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [mensaje, setMensaje] = useState('');
  const [filtro, setFiltro] = useState<EstadoFiltro>('todas');
  const [pedidoSeleccionado, setPedidoSeleccionado] = useState<Pedido | null>(null);
  const [estadoSeleccionado, setEstadoSeleccionado] = useState<Pedido['estado'] | null>(null);
  const [montos, setMontos] = useState<Record<string, string>>({});
  const [metodos, setMetodos] = useState<Record<string, MetodoPago>>({});

  const cargarPedidos = useCallback(async () => {
    if (!perfilId) return;
    try {
      setError('');
      const { data: repartidor, error: roleError } = await supabase
        .from('repartidores')
        .select('id')
        .eq('perfil_id', perfilId)
        .maybeSingle();

      if (roleError) throw roleError;
      if (!repartidor) throw new Error('No hay un perfil de repartidor vinculado a esta cuenta.');

      const [activos, historial] = await Promise.all([
        repartidorService.obtenerPedidosAsignados(repartidor.id),
        repartidorService.obtenerHistorialEntregas(repartidor.id),
      ]);
      const pedidosPorId = new Map([...activos, ...historial].map(pedido => [pedido.id, pedido]));
      setPedidos(Array.from(pedidosPorId.values()));
    } catch (err) {
      setError(mensajeErrorSencillo(
        err,
        'No se pudieron cargar tus entregas. Revisa tu conexión e inténtalo de nuevo.',
      ));
      console.error('Error cargando pedidos de reparto:', err);
    } finally {
      setLoading(false);
    }
  }, [perfilId]);

  useEffect(() => {
    if (!perfilId) return;
    cargarPedidos();
    const interval = setInterval(cargarPedidos, 10000);
    return () => clearInterval(interval);
  }, [perfilId, cargarPedidos]);

  const actualizarEstado = async () => {
    if (!pedidoSeleccionado || !estadoSeleccionado) return;
    setActualizando(true);
    try {
      setError('');
      await repartidorService.actualizarEstadoPedido(pedidoSeleccionado.id, estadoSeleccionado);
      await cargarPedidos();
      setPedidoSeleccionado(null);
      setEstadoSeleccionado(null);
    } catch (err) {
      setError(mensajeErrorSencillo(
        err,
        'No se pudo actualizar el pedido. Revisa los datos e inténtalo de nuevo.',
      ));
    } finally {
      setActualizando(false);
    }
  };

  const registrarCobro = async (pedido: Pedido) => {
    const monto = Number(montos[pedido.id] ?? pedido.total_pedido);
    setCobrandoPedidoId(pedido.id);
    try {
      setError('');
      const resultado = await repartidorService.registrarCobro(
        pedido.id,
        monto,
        metodos[pedido.id] ?? pedido.metodo_pago,
        `nemi-cobro-${pedido.id}`,
      );
      setMensaje(`Cobro registrado. Cambio: $${resultado.cambio.toFixed(2)}.`);
      await cargarPedidos();
    } catch (err) {
      setError(mensajeErrorSencillo(
        err,
        'No se pudo registrar el cobro. Revisa el monto e inténtalo de nuevo.',
      ));
    } finally {
      setCobrandoPedidoId(null);
    }
  };

  if (loading) {
    return (
      <div className="bg-gray-50 min-h-screen">
        <NavBar titulo="Mis Entregas" />
        <Loading mensaje="Cargando pedidos asignados..." />
      </div>
    );
  }

  const pedidosFiltrados = filtro === 'todas' ? pedidos : pedidos.filter(pedido => pedido.estado === filtro);

  return (
    <div className="bg-gray-50 min-h-screen">
      <NavBar titulo="Mis Entregas" />
      <div className="max-w-2xl mx-auto p-4 space-y-6">
        <div className="bg-white rounded-lg shadow-md p-6">
          <h1 className="text-3xl font-bold text-green-900 mb-2">Entregas Asignadas</h1>
          <p className="text-gray-600">Gestiona pedidos y registra los cobros al entregar.</p>
        </div>

        {error && (
          <div role="alert" className="bg-red-50 border border-red-200 rounded-lg p-4">
            <p className="text-red-700 font-semibold">❌ {error}</p>
          </div>
        )}
        {mensaje && (
          <div role="status" className="bg-green-50 border border-green-200 rounded-lg p-4">
            <p className="text-green-700 font-semibold">✅ {mensaje}</p>
          </div>
        )}

        <div className="bg-white rounded-lg shadow-md p-4">
          <label className="text-sm font-bold text-gray-700 mb-2 block">Filtrar por estado:</label>
          <div className="grid grid-cols-3 gap-2">
            {(['todas', 'asignado', 'recogido', 'en_camino', 'entregado'] as EstadoFiltro[]).map(estado => (
              <button
                key={estado}
                onClick={() => setFiltro(estado)}
                className={`py-2 px-2 rounded-lg font-semibold text-sm transition ${
                  filtro === estado ? 'bg-green-900 text-white' : 'bg-gray-200 text-gray-800 hover:bg-gray-300'
                }`}
              >
                {estado === 'todas' ? '📋 Todas' : LABEL_ESTADO[estado]}
              </button>
            ))}
          </div>
        </div>

        {pedidosFiltrados.length > 0 ? (
          <div className="space-y-4">
            {pedidosFiltrados.map(pedido => (
              <article key={pedido.id} className="bg-white rounded-lg shadow-md p-6 space-y-4">
                <div>
                  <h2 className="text-lg font-bold text-green-900">Pedido #{pedido.id.slice(0, 8).toUpperCase()}</h2>
                  <p><strong>Cliente:</strong> {pedido.cliente_nombre}</p>
                  <p><strong>Teléfono:</strong> {pedido.cliente_telefono}</p>
                  <p><strong>Entrega:</strong> {pedido.cliente_referencia}</p>
                  <p><strong>Total:</strong> ${pedido.total_pedido.toFixed(2)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/ayuda', {
                    state: {
                      contexto: {
                        tipo: 'pedido',
                        id: pedido.id,
                        resumen: `${LABEL_ESTADO[pedido.estado] ?? pedido.estado}; total $${pedido.total_pedido.toFixed(2)}`,
                      },
                    },
                  })}
                  className="min-h-11 rounded-lg border border-green-800 px-4 font-semibold text-green-900"
                >
                  Reportar problema de este pedido
                </button>

                <div className="bg-blue-50 rounded-lg p-3">
                  <p className="text-sm text-gray-600">Estado actual</p>
                  <p className="text-lg font-bold text-blue-900">{LABEL_ESTADO[pedido.estado] ?? pedido.estado}</p>
                </div>

                {ESTADOS_SIGUIENTES[pedido.estado] && (
                  <button
                    onClick={() => {
                      setPedidoSeleccionado(pedido);
                      setEstadoSeleccionado(ESTADOS_SIGUIENTES[pedido.estado] ?? null);
                    }}
                    disabled={actualizando}
                    className="w-full bg-green-900 text-white font-bold py-2 rounded-lg hover:bg-green-800 transition disabled:opacity-50"
                  >
                    → {LABEL_ESTADO[ESTADOS_SIGUIENTES[pedido.estado] ?? '']}
                  </button>
                )}

                {pedido.estado === 'en_camino' && (
                  <div className="space-y-3 border-t pt-4">
                    <h3 className="font-bold text-gray-800">Registrar cobro</h3>
                    <label className="block text-sm font-semibold text-gray-700">
                      Monto recibido
                      <input
                        type="number"
                        min={pedido.total_pedido}
                        step="0.01"
                        value={montos[pedido.id] ?? pedido.total_pedido}
                        onChange={event => setMontos(current => ({ ...current, [pedido.id]: event.target.value }))}
                        className="mt-1 w-full rounded border p-2"
                      />
                    </label>
                    <label className="block text-sm font-semibold text-gray-700">
                      Método de pago
                      <select
                        value={metodos[pedido.id] ?? pedido.metodo_pago}
                        onChange={event => setMetodos(current => ({ ...current, [pedido.id]: event.target.value as MetodoPago }))}
                        className="mt-1 w-full rounded border p-2"
                      >
                        <option value="efectivo">Efectivo</option>
                        <option value="transferencia">Transferencia</option>
                        <option value="otro">Otro</option>
                      </select>
                    </label>
                    <button
                      onClick={() => registrarCobro(pedido)}
                      disabled={cobrandoPedidoId === pedido.id}
                      className="w-full bg-blue-700 text-white font-bold py-2 rounded-lg hover:bg-blue-800 disabled:opacity-50"
                    >
                      {cobrandoPedidoId === pedido.id ? 'Registrando...' : '💳 Cobrar y marcar entregado'}
                    </button>
                  </div>
                )}

                {pedido.estado === 'entregado' && (
                  <div className="bg-green-100 text-green-700 font-bold py-2 rounded-lg text-center">
                    ✅ Entrega completada
                  </div>
                )}
              </article>
            ))}
          </div>
        ) : (
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-6 text-center">
            <p className="text-yellow-700 mb-2">📦 No hay pedidos en este estado</p>
            <p className="text-gray-600 text-sm">Los pedidos asignados aparecerán aquí.</p>
          </div>
        )}

        <button
          onClick={() => navigate('/repartidor/dashboard')}
          className="w-full bg-gray-200 text-gray-800 font-bold py-2 rounded-lg hover:bg-gray-300 transition"
        >
          ← Volver al Dashboard
        </button>
      </div>

      <ConfirmModal
        mostrar={Boolean(pedidoSeleccionado && estadoSeleccionado)}
        titulo="Actualizar estado del pedido"
        mensaje={`¿Cambiar el estado a ${estadoSeleccionado ? LABEL_ESTADO[estadoSeleccionado] : ''}?`}
        onConfirmar={actualizarEstado}
        onCancelar={() => { setPedidoSeleccionado(null); setEstadoSeleccionado(null); }}
        cargando={actualizando}
      />
    </div>
  );
};
