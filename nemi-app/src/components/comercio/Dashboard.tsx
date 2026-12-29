import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../hooks';
import { useAuthStore } from '../../stores';
import { comercioService } from '../../services/comercio';
import { comisionService, type ResumenComision } from '../../services/comision';
import { mandadoService } from '../../services/mandado';
import { NavBar } from '../common/NavBar';
import { Loading, EmptyState, ErrorState } from '../common/States';
import type { Pedido, TransferenciaMandadoComercio } from '../../types/database';

export const ComercialoDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const perfil = useAuthStore(state => state.perfil);
  const [pedidos, setPedidos] = useState<Pedido[]>([]);
  const [pedidoActivo, setPedidoActivo] = useState<Pedido | null>(null);
  const [transferenciasMandados, setTransferenciasMandados] = useState<TransferenciaMandadoComercio[]>([]);
  const [confirmandoTransferencia, setConfirmandoTransferencia] = useState<string | null>(null);
  const [errorTransferencia, setErrorTransferencia] = useState<string | null>(null);
  const [resumenComision, setResumenComision] = useState<ResumenComision | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cargarPedidos = useCallback(async () => {
    if (!perfil || !usuario) return;

    try {
      setCargando(true);
      setError(null);

      const comercio = await comercioService.obtenerComercioPorPerfil(usuario.id);
      if (!comercio) throw new Error('No hay un comercio vinculado a esta cuenta.');
      const todosLosPedidos = await comercioService.obtenerPedidosComercio(comercio.id);
      setPedidos(todosLosPedidos.slice(0, 20));
      setResumenComision(await comisionService.obtenerResumen());
      try {
        setTransferenciasMandados(await mandadoService.listarTransferenciasComercio());
        setErrorTransferencia(null);
      } catch (transferError) {
        console.error('Error cargando transferencias de mandados:', transferError);
        setErrorTransferencia('No se pudieron cargar las transferencias de mandados.');
      }
      setPedidoActivo(todosLosPedidos.find(pedido =>
        ['confirmado', 'preparando', 'listo', 'asignado', 'recogido', 'en_camino'].includes(pedido.estado),
      ) ?? null);
    } catch (err) {
      console.error('Error cargando pedidos:', err);
      setError('No se pudo cargar el panel del comercio. Intenta de nuevo.');
    } finally {
      setCargando(false);
    }
  }, [perfil, usuario]);

  const confirmarTransferencia = async (mandadoId: string) => {
    setConfirmandoTransferencia(mandadoId);
    setErrorTransferencia(null);
    try {
      await mandadoService.confirmarTransferencia(mandadoId);
      setTransferenciasMandados(current => current.map(transferencia =>
        transferencia.id === mandadoId
          ? { ...transferencia, pago_mercancia_estado: 'confirmado_por_comercio' }
          : transferencia,
      ));
    } catch (caught) {
      console.error('Error confirmando transferencia del mandado:', caught);
      setErrorTransferencia(caught instanceof Error
        ? caught.message
        : 'No se pudo confirmar la transferencia.');
    } finally {
      setConfirmandoTransferencia(null);
    }
  };

  useEffect(() => {
    cargarPedidos();
  }, [cargarPedidos]);

  if (cargando) return <Loading />;

  return (
    <div className="min-h-screen bg-gray-50">
      <NavBar titulo="📦 Pedidos" mostrarRetorno={false} />

      <div className="max-w-2xl mx-auto p-6 space-y-6">
        {/* Botones principales */}
        <div className="grid grid-cols-2 gap-4">
          <button
            onClick={() => navigate('/comercio/productos')}
            className="bg-green-900 text-white py-4 rounded-lg hover:bg-green-800 transition"
          >
            📋 Catálogo
          </button>
          <button
            onClick={() => navigate('/comercio/repartidores')}
            className="bg-blue-600 text-white py-4 rounded-lg hover:bg-blue-700 transition"
          >
            🚚 Repartidores
          </button>
        </div>

        {resumenComision && (
          <section aria-label="Saldo de comisión" className="grid gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 sm:grid-cols-3">
            <div>
              <p className="text-sm font-bold text-emerald-800">Saldo simulado</p>
              <p className="text-xl font-bold text-emerald-950">
                {new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(resumenComision.saldo_simulado)}
              </p>
            </div>
            <div>
              <p className="text-sm font-bold text-emerald-800">Saldo pendiente</p>
              <p className="text-xl font-bold text-emerald-950">
                {new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(resumenComision.saldo_pendiente)}
              </p>
            </div>
            <div>
              <p className="text-sm font-bold text-emerald-800">Próximo vencimiento</p>
              <p className="text-base font-semibold text-emerald-950">
                {resumenComision.proximo_vencimiento
                  ? new Date(resumenComision.proximo_vencimiento).toLocaleDateString('es-MX')
                  : 'Sin pagos pendientes'}
              </p>
            </div>
          </section>
        )}

        <section className="space-y-3 rounded-lg border border-blue-200 bg-white p-5 shadow-sm">
          <div>
            <h2 className="text-lg font-bold text-blue-950">Transferencias de mercancía para mandados</h2>
            <p className="text-sm text-gray-600">Confirma únicamente cuando hayas recibido la transferencia. No se muestran datos del cliente.</p>
          </div>
          {errorTransferencia && (
            <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">{errorTransferencia}</p>
          )}
          {transferenciasMandados.length === 0 ? (
            <p className="text-sm text-gray-600">No hay transferencias pendientes.</p>
          ) : transferenciasMandados.map(transferencia => (
            <article key={transferencia.id} className="rounded border p-3">
              <p className="font-semibold text-gray-900">{transferencia.descripcion}</p>
              <p className="text-sm text-gray-700">
                Mercancía: ${Number(transferencia.monto_mercancia_estimado).toFixed(2)}
                {transferencia.monto_mercancia_confirmado !== null
                  ? ` · monto confirmado ${Number(transferencia.monto_mercancia_confirmado).toFixed(2)}`
                  : ''}
              </p>
              <p className="mt-1 text-xs text-gray-600">
                Estado: {transferencia.pago_mercancia_estado.replaceAll('_', ' ')}
              </p>
              {transferencia.pago_mercancia_estado === 'pendiente' && (
                <button
                  type="button"
                  onClick={() => void confirmarTransferencia(transferencia.id)}
                  disabled={confirmandoTransferencia === transferencia.id}
                  className="mt-3 rounded bg-blue-800 px-4 py-2 font-semibold text-white disabled:opacity-50"
                >
                  {confirmandoTransferencia === transferencia.id ? 'Confirmando...' : 'Confirmar transferencia recibida'}
                </button>
              )}
            </article>
          ))}
        </section>

        {/* Pedido activo */}
        {pedidoActivo && (
          <div className="bg-white rounded-lg shadow-md p-6 border-l-4 border-orange-500">
            <h2 className="text-lg font-bold text-gray-800 mb-4">📍 Pedido en progreso</h2>
            <div className="space-y-3">
              <p className="text-sm"><strong>Cliente:</strong> {pedidoActivo.cliente_nombre}</p>
              <p className="text-sm"><strong>Teléfono:</strong> {pedidoActivo.cliente_telefono}</p>
              <p className="text-sm"><strong>Estado:</strong> <span className="bg-orange-100 text-orange-800 px-2 py-1 rounded">{pedidoActivo.estado}</span></p>
              <p className="text-lg font-bold text-green-900">${pedidoActivo.total_pedido.toFixed(2)}</p>
            </div>
            <button
              onClick={() => navigate(`/comercio/pedido/${pedidoActivo.id}`)}
              className="w-full mt-4 bg-orange-500 text-white py-2 rounded hover:bg-orange-600 transition"
            >
              Ver detalles
            </button>
          </div>
        )}

        {/* Histórico de pedidos */}
        <div className="bg-white rounded-lg shadow-md p-6">
          <h2 className="text-lg font-bold text-gray-800 mb-4">📋 Histórico</h2>
          {pedidos.length === 0 ? (
            <EmptyState 
              titulo="Sin pedidos"
              mensaje="Aún no tienes pedidos registrados"
            />
          ) : (
            <div className="space-y-3">
              {pedidos.map(pedido => (
                <div
                  key={pedido.id}
                  onClick={() => navigate(`/comercio/pedido/${pedido.id}`)}
                  className="p-4 border rounded-lg hover:bg-gray-50 cursor-pointer transition"
                >
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="font-semibold text-gray-800">{pedido.cliente_nombre}</p>
                      <p className="text-xs text-gray-500">{new Date(pedido.creado_en).toLocaleDateString()}</p>
                    </div>
                    <span className={`px-2 py-1 text-xs rounded font-semibold ${
                      pedido.estado === 'entregado' ? 'bg-green-100 text-green-800' : 
                      pedido.estado === 'cancelado' ? 'bg-red-100 text-red-800' :
                      'bg-blue-100 text-blue-800'
                    }`}>
                      {pedido.estado}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-green-900 mt-2">${pedido.total_pedido.toFixed(2)}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {error && (
        <ErrorState 
          titulo="Error"
          mensaje={error}
          onReintentar={cargarPedidos}
        />
      )}
    </div>
  );
};
