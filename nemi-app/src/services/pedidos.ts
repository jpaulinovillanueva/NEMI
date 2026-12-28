import { supabase } from '../config/supabase';

export type EstadoPedido =
  | 'pendiente'
  | 'confirmado'
  | 'preparando'
  | 'listo'
  | 'asignado'
  | 'recogido'
  | 'en_camino'
  | 'entregado'
  | 'cancelado';

const ESTADOS_ORIGEN_POR_DESTINO: Record<EstadoPedido, readonly EstadoPedido[]> = {
  pendiente: [],
  confirmado: ['pendiente'],
  preparando: ['confirmado'],
  listo: ['preparando'],
  asignado: ['listo'],
  recogido: ['asignado'],
  en_camino: ['recogido'],
  entregado: ['en_camino'],
  cancelado: ['pendiente', 'confirmado', 'preparando', 'listo', 'asignado', 'recogido', 'en_camino'],
};

export async function transicionarPedido(
  pedidoId: string,
  nuevoEstado: EstadoPedido,
  cambios: Record<string, unknown> = {},
) {
  const estadosOrigen = ESTADOS_ORIGEN_POR_DESTINO[nuevoEstado];
  if (!estadosOrigen?.length) throw new Error(`Transición de pedido no permitida: ${nuevoEstado}`);

  const { data, error } = await supabase
    .from('pedidos')
    .update({ ...cambios, estado: nuevoEstado })
    .eq('id', pedidoId)
    .in('estado', estadosOrigen)
    .select()
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new Error(`No se puede cambiar el pedido a ${nuevoEstado}`);
  return data;
}
