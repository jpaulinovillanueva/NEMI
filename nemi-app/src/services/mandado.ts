import { supabase } from '../config/supabase';
import type {
  ComercioMandado,
  ConfiguracionMandados,
  Mandado,
  MandadoDisponible,
  PrecioSugeridoMandado,
  TipoMandado,
  TransferenciaMandadoComercio,
} from '../types/database';

export interface CrearMandadoInput {
  regionId: string;
  zonaOrigenId: string;
  zonaDestinoId: string;
  origen: { lat: number; lng: number; referencia: string };
  destino: { lat: number; lng: number; referencia: string };
  tipo: TipoMandado;
  descripcion: string;
  metodoMercancia: Mandado['pago_mercancia_metodo'];
  montoEstimado: number | null;
  comercioId: string | null;
  comercioNombre: string | null;
  idempotencyKey: string;
}

export type AccionMandado =
  | 'proponer_precio'
  | 'aceptar_precio'
  | 'rechazar'
  | 'confirmar_adelanto'
  | 'confirmar_transferencia_externa'
  | 'confirmar_monto_compra'
  | 'confirmar_compra'
  | 'recogido'
  | 'en_camino'
  | 'entregado'
  | 'cancelar';

export interface TransicionarMandadoInput {
  id: string;
  accion: AccionMandado;
  precioMandado?: number;
  montoMercancia?: number;
  pagoMandadoEstado?: 'pagado' | 'no_pagado';
  motivo?: string;
  fotoUrl?: string;
  cambioEntregado?: number;
}

export interface ReferenciaClienteMandado {
  nombre: string;
  es_nuevo: boolean;
  servicios_completados: number;
  cancelaciones_cliente: number;
  ultimo_servicio: string | null;
  promedio_estrellas: number | null;
  paga_completo: number;
  pago_tarde: number;
  no_pago: number;
}

export interface CalificacionMandado {
  puntuacion: number;
  etiqueta_pago: 'paga_completo' | 'pago_tarde' | 'no_pago' | null;
}

function firstRow<T>(data: T | T[] | null): T | null {
  return Array.isArray(data) ? data[0] ?? null : data;
}

export const mandadoService = {
  async obtenerConfiguracion(regionId: string): Promise<ConfiguracionMandados> {
    const { data, error } = await supabase.rpc('obtener_config_mandados_region', {
      p_region_id: regionId,
    });
    if (error) throw error;
    const config = firstRow(data);
    if (!config) throw new Error('Los mandados no están configurados para esta región.');
    return config as ConfiguracionMandados;
  },

  async listarComercios(regionId: string): Promise<ComercioMandado[]> {
    const { data, error } = await supabase.rpc('listar_comercios_mandados', {
      p_region_id: regionId,
    });
    if (error) throw error;
    return (data ?? []) as ComercioMandado[];
  },

  async crear(input: CrearMandadoInput): Promise<Mandado> {
    const { data, error } = await supabase.rpc('crear_mandado', {
      p_region_id: input.regionId,
      p_zona_origen_id: input.zonaOrigenId,
      p_zona_destino_id: input.zonaDestinoId,
      p_origen_lat: input.origen.lat,
      p_origen_lng: input.origen.lng,
      p_origen_referencia: input.origen.referencia,
      p_destino_lat: input.destino.lat,
      p_destino_lng: input.destino.lng,
      p_destino_referencia: input.destino.referencia,
      p_tipo_mandado: input.tipo,
      p_descripcion: input.descripcion,
      p_pago_mercancia_metodo: input.metodoMercancia,
      p_monto_mercancia_estimado: input.montoEstimado,
      p_comercio_id: input.comercioId,
      p_comercio_nombre: input.comercioNombre,
      p_idempotency_key: input.idempotencyKey,
    });
    if (error) throw error;
    const mandate = firstRow(data);
    if (!mandate) throw new Error('No se recibió el mandado creado.');
    return mandate as Mandado;
  },

  async obtenerPrecioSugerido(
    regionId: string,
    zonaOrigenId: string,
    zonaDestinoId: string,
    tipo: TipoMandado,
  ): Promise<PrecioSugeridoMandado> {
    const { data, error } = await supabase.rpc('obtener_precio_sugerido_mandado', {
      p_region_id: regionId,
      p_zona_origen_id: zonaOrigenId,
      p_zona_destino_id: zonaDestinoId,
      p_tipo_mandado: tipo,
    });
    if (error) throw error;
    const suggestion = firstRow(data);
    if (!suggestion) return { observaciones: 0, mediana: null };
    return suggestion as PrecioSugeridoMandado;
  },

  async listarDisponibles(): Promise<MandadoDisponible[]> {
    const { data, error } = await supabase.rpc('listar_mandados_disponibles');
    if (error) throw error;
    return (data ?? []) as MandadoDisponible[];
  },

  async obtener(id: string): Promise<Mandado> {
    const { data, error } = await supabase
      .from('mandados')
      .select('*')
      .eq('id', id)
      .single();
    if (error) throw error;
    return data as Mandado;
  },

  async listarCliente(clienteId: string): Promise<Mandado[]> {
    const { data, error } = await supabase
      .from('mandados')
      .select('*')
      .eq('cliente_id', clienteId)
      .order('creado_en', { ascending: false })
      .limit(50);
    if (error) throw error;
    return (data ?? []) as Mandado[];
  },

  async listarChofer(choferId: string): Promise<Mandado[]> {
    const { data, error } = await supabase
      .from('mandados')
      .select('*')
      .eq('chofer_id', choferId)
      .order('creado_en', { ascending: false })
      .limit(50);
    if (error) throw error;
    return (data ?? []) as Mandado[];
  },

  async obtenerContacto(id: string): Promise<{ nombre: string; telefono: string }> {
    const { data, error } = await supabase.rpc('obtener_contacto_mandado', {
      p_mandado_id: id,
    });
    if (error) throw error;
    const contact = firstRow(data);
    if (!contact) throw new Error('No se pudo consultar el contacto del mandado.');
    return contact as { nombre: string; telefono: string };
  },

  async transicionar(input: TransicionarMandadoInput): Promise<Mandado> {
    const { data, error } = await supabase.rpc('transicionar_mandado', {
      p_mandado_id: input.id,
      p_accion: input.accion,
      p_precio_mandado: input.precioMandado ?? null,
      p_monto_mercancia: input.montoMercancia ?? null,
      p_pago_mandado_estado: input.pagoMandadoEstado ?? null,
      p_motivo: input.motivo ?? null,
      p_foto_url: input.fotoUrl ?? null,
      p_cambio_entregado: input.cambioEntregado ?? null,
    });
    if (error) throw error;
    const mandate = firstRow(data);
    if (!mandate) throw new Error('No se recibió el mandado actualizado.');
    return mandate as Mandado;
  },

  async listarTransferenciasComercio(): Promise<TransferenciaMandadoComercio[]> {
    const { data, error } = await supabase.rpc('listar_transferencias_mandados_comercio');
    if (error) throw error;
    return (data ?? []) as TransferenciaMandadoComercio[];
  },

  async confirmarTransferencia(id: string): Promise<Mandado> {
    const { data, error } = await supabase.rpc('confirmar_transferencia_mandado', {
      p_mandado_id: id,
    });
    if (error) throw error;
    const mandate = firstRow(data);
    if (!mandate) throw new Error('No se recibió la confirmación de transferencia.');
    return mandate as Mandado;
  },

  async obtenerReferenciaCliente(id: string): Promise<ReferenciaClienteMandado> {
    const { data, error } = await supabase.rpc('obtener_referencia_cliente_para_mandado', {
      p_mandado_id: id,
    });
    if (error) throw error;
    const reference = firstRow(data);
    if (!reference) throw new Error('No se recibió la referencia del cliente.');
    return reference as ReferenciaClienteMandado;
  },

  async obtenerMiCalificacion(
    id: string,
    perfilId: string,
  ): Promise<CalificacionMandado | null> {
    const { data, error } = await supabase
      .from('calificaciones')
      .select('puntuacion, etiqueta_pago')
      .eq('mandado_id', id)
      .eq('origen_id', perfilId)
      .maybeSingle();
    if (error) throw error;
    return (data as CalificacionMandado | null) ?? null;
  },

  async calificar(
    id: string,
    puntuacion: number,
    etiquetaPago: CalificacionMandado['etiqueta_pago'],
  ): Promise<void> {
    const { error } = await supabase.rpc('calificar_mandado', {
      p_mandado_id: id,
      p_puntuacion: puntuacion,
      p_etiqueta_pago: etiquetaPago,
    });
    if (error) throw error;
  },
};
