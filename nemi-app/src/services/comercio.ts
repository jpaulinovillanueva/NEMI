import { supabase } from '../config/supabase';
import type { Comercio, Pedido } from '../types/database';
import { transicionarPedido, type EstadoPedido } from './pedidos';

export interface ProductoInput {
  nombre: string;
  descripcion?: string | null;
  precio: number;
  categoria: string;
  disponible?: boolean;
  foto_url?: string | null;
}

export interface Producto extends ProductoInput {
  id: string;
  comercio_id: string;
  disponible: boolean;
  fecha_registro: string;
  fecha_actualizacion: string;
}

export const comercioService = {
  async obtenerComercioPorPerfil(
    perfilId: string,
  ): Promise<Pick<Comercio, 'id' | 'abierto' | 'horario_apertura' | 'horario_cierre'> | null> {
    const { data, error } = await supabase
      .from('comercios')
      .select('id, abierto, horario_apertura, horario_cierre')
      .eq('perfil_id', perfilId)
      .maybeSingle();

    if (error) throw error;
    return data;
  },

  async actualizarDisponibilidad(comercioId: string, abierto: boolean): Promise<boolean> {
    const { data, error } = await supabase
      .from('comercios')
      .update({ abierto })
      .eq('id', comercioId)
      .select('abierto')
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new Error('No se encontró el comercio para actualizar su disponibilidad.');
    return data.abierto;
  },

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

      if (uploadError) throw uploadError;
      const { data: { publicUrl } } = supabase.storage
        .from('comercios')
        .getPublicUrl(`${perfilId}/${filename}`);
      fotoUrl = publicUrl;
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
    if (!articulos.length || articulos.some(articulo =>
      !articulo.nombre.trim()
      || !Number.isFinite(articulo.cantidad)
      || articulo.cantidad <= 0
      || !Number.isFinite(articulo.precio)
      || articulo.precio < 0
    )) {
      throw new Error('El pedido debe incluir artículos válidos');
    }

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

  async aceptarPedido(pedidoId: string) {
    return transicionarPedido(pedidoId, 'confirmado');
  },

  async actualizarEstadoPedido(pedidoId: string, nuevoEstado: EstadoPedido) {
    return transicionarPedido(pedidoId, nuevoEstado);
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
    return transicionarPedido(pedidoId, 'asignado', {
        repartidor_id: repartidorId,
      });
  },

  async obtenerProductos(comercioId: string): Promise<Producto[]> {
    const { data, error } = await supabase
      .from('productos')
      .select('*')
      .eq('comercio_id', comercioId)
      .order('nombre', { ascending: true });

    if (error) throw error;
    return data || [];
  },

  async crearProducto(comercioId: string, producto: ProductoInput) {
    validarProducto(producto);
    const { data, error } = await supabase
      .from('productos')
      .insert({
        comercio_id: comercioId,
        nombre: producto.nombre.trim(),
        descripcion: producto.descripcion?.trim() || null,
        precio: producto.precio,
        categoria: producto.categoria,
        disponible: producto.disponible ?? true,
        foto_url: producto.foto_url ?? null,
      })
      .select()
      .single();

    if (error) throw error;
    return data;
  },

  async actualizarProducto(comercioId: string, productoId: string, cambios: ProductoInput) {
    validarProducto(cambios);
    const { data, error } = await supabase
      .from('productos')
      .update({
        nombre: cambios.nombre.trim(),
        descripcion: cambios.descripcion?.trim() || null,
        precio: cambios.precio,
        categoria: cambios.categoria,
        disponible: cambios.disponible ?? true,
        foto_url: cambios.foto_url ?? null,
      })
      .eq('id', productoId)
      .eq('comercio_id', comercioId)
      .select()
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new Error('Producto no encontrado para este comercio');
    return data;
  },

  async cambiarDisponibilidadProducto(comercioId: string, productoId: string, disponible: boolean) {
    const { data, error } = await supabase
      .from('productos')
      .update({ disponible })
      .eq('id', productoId)
      .eq('comercio_id', comercioId)
      .select()
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new Error('Producto no encontrado para este comercio');
    return data;
  },

  async desactivarProducto(comercioId: string, productoId: string) {
    const { data, error } = await supabase
      .from('productos')
      .update({ disponible: false })
      .eq('id', productoId)
      .eq('comercio_id', comercioId)
      .select()
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new Error('Producto no encontrado para este comercio');
    return data;
  },

  async invitarRepartidor(comercioId: string, emailRepartidor: string) {
    const { data: repartidor, error: profileError } = await supabase
      .from('perfiles')
      .select('id')
      .eq('email', emailRepartidor)
      .eq('tipo_usuario', 'repartidor')
      .single();

    if (profileError && profileError.code !== 'PGRST116') throw profileError;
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

function validarProducto(producto: ProductoInput) {
  if (!producto.nombre.trim() || !producto.categoria.trim() || !Number.isFinite(producto.precio) || producto.precio <= 0) {
    throw new Error('Nombre, categoría y precio válido son obligatorios');
  }
}
