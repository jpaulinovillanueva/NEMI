import { supabase } from '../config/supabase';
import type { Pedido } from '../types/database';

export const repartidorService = {
  async vincularComercio(repartidorId: string, comercioId: string) {
    // Verificar si ya está vinculado
    const { data: existente } = await supabase
      .from('asignaciones_repartidor')
      .select('*')
      .eq('repartidor_id', repartidorId)
      .eq('comercio_id', comercioId);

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
    // Verificar si hay turno activo
    const { data: turnosActivos } = await supabase
      .from('turnos_reparto')
      .select('*')
      .eq('repartidor_id', repartidorId)
      .eq('activo', true);

    if (turnosActivos && turnosActivos.length > 0) {
      throw new Error('Ya tienes un turno activo.');
    }

    const { data, error } = await supabase.from('turnos_reparto').insert({
      repartidor_id: repartidorId,
      inicio: new Date().toISOString(),
      activo: true,
    });

    if (error) throw error;
    return data;
  },

  async cerrarTurnoReparto(turnoId: string) {
    const { data, error } = await supabase
      .from('turnos_reparto')
      .update({
        fin: new Date().toISOString(),
        activo: false,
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

  async actualizarEstadoPedido(pedidoId: string, nuevoEstado: string) {
    const { data, error } = await supabase
      .from('pedidos')
      .update({ estado: nuevoEstado })
      .eq('id', pedidoId);

    if (error) throw error;
    return data;
  },

  async registrarCobro(
    pedidoId: string,
    montoEntregado: number,
    metodoPago: 'efectivo' | 'transferencia' | 'otro'
  ) {
    const { data: pedido } = await supabase
      .from('pedidos')
      .select('total_pedido')
      .eq('id', pedidoId)
      .single();

    if (!pedido) throw new Error('Pedido no encontrado');

    const cambio = montoEntregado - pedido.total_pedido;

    const { error } = await supabase
      .from('pedidos')
      .update({
        estado: 'entregado',
        metodo_pago: metodoPago,
      })
      .eq('id', pedidoId);

    if (error) throw error;

    return { cambio, montoEntregado, totalPedido: pedido.total_pedido };
  },

  async obtenerComerciosAsignados(repartidorId: string) {
    const { data, error } = await supabase
      .from('asignaciones_repartidor')
      .select('comercios(*)')
      .eq('repartidor_id', repartidorId)
      .eq('activo', true);

    if (error) throw error;
    return data?.map(a => a.comercios) || [];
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
