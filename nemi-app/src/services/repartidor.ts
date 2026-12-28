import { supabase } from '../config/supabase';
import type { Pedido } from '../types/database';
import { transicionarPedido, type EstadoPedido } from './pedidos';

export const repartidorService = {
  async vincularComercio(repartidorId: string, comercioId: string) {
    // Verificar si ya está vinculado
    const { data: existente, error: lookupError } = await supabase
      .from('asignaciones_repartidor')
      .select('*')
      .eq('repartidor_id', repartidorId)
      .eq('comercio_id', comercioId);

    if (lookupError) throw lookupError;
    if (existente && existente.length > 0) {
      return existente[0];
    }

    const { data, error } = await supabase.from('asignaciones_repartidor').insert({
      repartidor_id: repartidorId,
      comercio_id: comercioId,
      activo: true,
    });

    if (error) throw error;
    return data;
  },

  async crearTurnoReparto(repartidorId: string) {
    const { data: turnosActivos, error: lookupError } = await supabase
      .from('turnos_reparto')
      .select('*')
      .eq('repartidor_id', repartidorId)
      .eq('estado', 'activo');

    if (lookupError) throw lookupError;
    if (turnosActivos && turnosActivos.length > 0) {
      throw new Error('Ya tienes un turno activo.');
    }

    const { data, error } = await supabase.from('turnos_reparto').insert({
      repartidor_id: repartidorId,
      inicio: new Date().toISOString(),
      estado: 'activo',
    }).select().single();

    if (error) throw error;
    return data;
  },

  async cerrarTurnoReparto(turnoId: string) {
    const { data, error } = await supabase
      .from('turnos_reparto')
      .update({
        fin: new Date().toISOString(),
        estado: 'finalizado',
      })
      .eq('id', turnoId);

    if (error) throw error;
    return data;
  },

  async obtenerPedidosAsignados(repartidorId: string): Promise<Pedido[]> {
    const { data, error } = await supabase
      .from('pedidos')
      .select('*')
      .eq('repartidor_id', repartidorId)
      .in('estado', ['asignado', 'recogido', 'en_camino'])
      .order('creado_en', { ascending: false });

    if (error) throw error;
    return data || [];
  },

  async actualizarEstadoPedido(pedidoId: string, nuevoEstado: EstadoPedido) {
    return transicionarPedido(pedidoId, nuevoEstado);
  },

  async registrarCobro(
    pedidoId: string,
    montoEntregado: number,
    metodoPago: 'efectivo' | 'transferencia' | 'otro',
    idempotencyKey: string,
  ) {
    if (!idempotencyKey.trim()) throw new Error('idempotency_key es obligatoria');
    if (!Number.isFinite(montoEntregado) || montoEntregado <= 0) throw new Error('El monto debe ser mayor que cero');

    const { data: pedido, error: lookupError } = await supabase
      .from('pedidos')
      .select('total_pedido, estado')
      .eq('id', pedidoId)
      .single();

    if (lookupError) throw lookupError;
    if (!pedido) throw new Error('Pedido no encontrado');
    if (montoEntregado < pedido.total_pedido) throw new Error('El monto recibido es menor que el total del pedido');

    const cambio = montoEntregado - pedido.total_pedido;

    const { error: paymentError } = await supabase.rpc('registrar_cobro', {
      p_pedido_id: pedidoId,
      p_monto: pedido.total_pedido,
      p_idempotency_key: idempotencyKey,
    });
    if (paymentError) throw paymentError;

    const { data: pedidoActualizado, error: updateError } = await supabase
      .from('pedidos')
      .update({
        estado: 'entregado',
        metodo_pago: metodoPago,
      })
      .eq('id', pedidoId)
      .eq('estado', pedido.estado)
      .select()
      .maybeSingle();

    if (updateError) throw updateError;
    if (!pedidoActualizado && pedido.estado !== 'entregado') {
      throw new Error('El pedido cambió durante el registro del cobro');
    }

    return { cambio, montoEntregado, totalPedido: pedido.total_pedido };
  },

  async obtenerComerciosAsignados(repartidorId: string) {
    const { data, error } = await supabase
      .from('asignaciones_repartidor')
      .select('comercios(*)')
      .eq('repartidor_id', repartidorId)
      .eq('activo', true);

    if (error) throw error;
    return data?.flatMap(a => a.comercios ? [a.comercios] : []) || [];
  },

  async obtenerHistorialEntregas(repartidorId: string, limite = 50) {
    const { data, error } = await supabase
      .from('pedidos')
      .select('*')
      .eq('repartidor_id', repartidorId)
      .eq('estado', 'entregado')
      .order('actualizado_en', { ascending: false })
      .limit(limite);

    if (error) throw error;
    return data || [];
  },
};
