import { supabase } from '../config/supabase';
import type { Pedido } from '../types/database';

export const comercioService = {
  async registrarComercio(
    perfilId: string,
    nombreEstablecimiento: string,
    lat: number,
    lng: number,
    direccionLocal: string,
    telefonoNegocio: string,
    horarioApertura: string,
    horarioCierre: string,
    fotoEstablecimiento?: File
  ) {
    let fotoUrl = null;

    if (fotoEstablecimiento) {
      const filename = `${perfilId}-${Date.now()}`;
      const { error: uploadError } = await supabase.storage
        .from('comercios')
        .upload(`${perfilId}/${filename}`, fotoEstablecimiento);

      if (!uploadError) {
        const { data: { publicUrl } } = supabase.storage
          .from('comercios')
          .getPublicUrl(`${perfilId}/${filename}`);
        fotoUrl = publicUrl;
      }
    }

    const { data, error } = await supabase.from('comercios').insert({
      perfil_id: perfilId,
      nombre_establecimiento: nombreEstablecimiento,
      lat,
      lng,
      direccion_local: direccionLocal,
      telefono_negocio: telefonoNegocio,
      foto_establecimiento: fotoUrl,
      horario_apertura: horarioApertura,
      horario_cierre: horarioCierre,
      activo: true,
    });

    if (error) throw error;
    return data;
  },

  async crearPedido(
    comercioId: string,
    clienteNombre: string,
    clienteTelefono: string,
    clienteLat: number,
    clienteLng: number,
    clienteReferencia: string,
    articulos: Array<{ nombre: string; cantidad: number; precio: number }>,
    metodoPago: 'efectivo' | 'transferencia' | 'otro'
  ) {
    const totalPedido = articulos.reduce((sum, art) => sum + art.cantidad * art.precio, 0);

    const { data, error } = await supabase.from('pedidos').insert({
      comercio_id: comercioId,
      cliente_nombre: clienteNombre,
      cliente_telefono: clienteTelefono,
      cliente_lat: clienteLat,
      cliente_lng: clienteLng,
      cliente_referencia: clienteReferencia,
      articulos,
      total_pedido: totalPedido,
      estado: 'pendiente',
      metodo_pago: metodoPago,
    });

    if (error) throw error;
    return data;
  },

  async aceptarPedido(pedidoId: string, cambios?: string) {
    const { data, error } = await supabase
      .from('pedidos')
      .update({
        estado: cambios ? 'confirmado' : 'confirmado',
      })
      .eq('id', pedidoId);

    if (error) throw error;
    return data;
  },

  async actualizarEstadoPedido(pedidoId: string, nuevoEstado: string) {
    const { data, error } = await supabase
      .from('pedidos')
      .update({ estado: nuevoEstado })
      .eq('id', pedidoId);

    if (error) throw error;
    return data;
  },

  async obtenerPedidosComercio(comercioId: string): Promise<Pedido[]> {
    const { data, error } = await supabase
      .from('pedidos')
      .select('*')
      .eq('comercio_id', comercioId)
      .order('creado_en', { ascending: false });

    if (error) throw error;
    return data || [];
  },

  async asignarRepartidor(pedidoId: string, repartidorId: string) {
    const { data, error } = await supabase
      .from('pedidos')
      .update({
        repartidor_id: repartidorId,
        estado: 'asignado',
      })
      .eq('id', pedidoId);

    if (error) throw error;
    return data;
  },

  async invitarRepartidor(comercioId: string, emailRepartidor: string) {
    const { data: repartidor } = await supabase
      .from('perfiles')
      .select('id')
      .eq('email', emailRepartidor)
      .eq('tipo_usuario', 'repartidor')
      .single();

    if (!repartidor) {
      throw new Error('Repartidor no encontrado');
    }

    const { data, error } = await supabase.from('asignaciones_repartidor').insert({
      repartidor_id: repartidor.id,
      comercio_id: comercioId,
      activo: true,
    });

    if (error) throw error;
    return data;
  },

  async obtenerRepartidores(comercioId: string) {
    const { data, error } = await supabase
      .from('asignaciones_repartidor')
      .select('repartidores(*)')
      .eq('comercio_id', comercioId)
      .eq('activo', true);

    if (error) throw error;
    return data?.map(a => a.repartidores) || [];
  },
};
