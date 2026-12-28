import { supabase } from '../config/supabase';
import type { Incidencia, SosEvento } from '../types/database';

export interface ViajeCompartidoPublico {
  viaje_id: string;
  estado: 'asignado' | 'en_camino' | 'llegue' | 'iniciado';
  origen_lat: number;
  origen_lng: number;
  origen_referencia: string;
  destino_lat: number;
  destino_lng: number;
  destino_referencia: string;
  compartido_hasta: string;
}

function isViajeCompartidoPublico(value: unknown): value is ViajeCompartidoPublico {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return typeof row.viaje_id === 'string'
    && ['asignado', 'en_camino', 'llegue', 'iniciado'].includes(String(row.estado))
    && typeof row.origen_lat === 'number'
    && typeof row.origen_lng === 'number'
    && typeof row.origen_referencia === 'string'
    && typeof row.destino_lat === 'number'
    && typeof row.destino_lng === 'number'
    && typeof row.destino_referencia === 'string'
    && typeof row.compartido_hasta === 'string';
}

function isSosEvento(value: unknown): value is SosEvento {
  if (!value || typeof value !== 'object') return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === 'string'
    && typeof row.origen_id === 'string'
    && (row.origen_tipo === 'pasajero' || row.origen_tipo === 'chofer')
    && typeof row.lat === 'number'
    && typeof row.lng === 'number'
    && typeof row.descripcion !== 'undefined'
    && ['abierto', 'en_proceso', 'cancelacion_solicitada', 'resuelto', 'cancelado'].includes(String(row.estado))
    && (row.resuelto_por === null || typeof row.resuelto_por === 'string')
    && (row.fecha_resolucion === null || typeof row.fecha_resolucion === 'string')
    && (row.notas_soporte === null || typeof row.notas_soporte === 'string')
    && typeof row.creado_en === 'string';
}

export const soporteService = {
  async crearIncidencia(
    origenId: string,
    origenTipo: 'pasajero' | 'chofer' | 'comercio' | 'repartidor',
    tipo: 'viaje' | 'pedido' | 'seguridad' | 'otro',
    descripcion: string,
    urgencia: 'baja' | 'media' | 'alta' | 'critica' = 'media',
    referencias: { viajeId?: string | null; pedidoId?: string | null; fotos?: string[] } = {},
  ) {
    if (!descripcion.trim()) throw new Error('La descripción de la incidencia es obligatoria');
    const { data, error } = await supabase.from('incidencias').insert({
      origen_id: origenId,
      origen_tipo: origenTipo,
      tipo,
      descripcion: descripcion.trim(),
      urgencia,
      estado: 'abierta',
      viaje_id: referencias.viajeId ?? null,
      pedido_id: referencias.pedidoId ?? null,
      fotos: referencias.fotos ?? [],
    });

    if (error) throw error;
    return data;
  },

  async obtenerIncidenciasPropias(origenId: string): Promise<Incidencia[]> {
    const { data, error } = await supabase
      .from('incidencias')
      .select('*')
      .eq('origen_id', origenId)
      .order('creado_en', { ascending: false });

    if (error) throw error;
    return data ?? [];
  },

  async obtenerIncidenciaPropia(incidenciaId: string, origenId: string): Promise<Incidencia | null> {
    const { data, error } = await supabase
      .from('incidencias')
      .select('*')
      .eq('id', incidenciaId)
      .eq('origen_id', origenId)
      .maybeSingle();

    if (error) throw error;
    return data;
  },

  async obtenerUrlFotoIncidencia(ruta: string): Promise<string> {
    const { data, error } = await supabase.storage
      .from('fotos-incidencia')
      .createSignedUrl(ruta, 300);

    if (error) throw error;
    return data.signedUrl;
  },

  async registrarSOS(
    origenId: string,
    origenTipo: 'pasajero' | 'chofer',
    lat: number,
    lng: number,
    descripcion?: string
  ) {
    const { data: sosEvento, error: sosError } = await supabase
      .from('sos_eventos')
      .insert({
        origen_id: origenId,
        origen_tipo: origenTipo,
        lat,
        lng,
        descripcion: descripcion || null,
        estado: 'abierto',
      })
      .select()
      .single();

    if (sosError) throw sosError;
    if (!sosEvento) throw new Error('No se pudo registrar el evento SOS');

    // Crear incidencia asociada
    await this.crearIncidencia(origenId, origenTipo, 'seguridad', 'SOS: ' + (descripcion || 'Emergencia'), 'critica');

    return sosEvento;
  },

  async transicionarSOS(
    sosId: string,
    accion: 'cancelar' | 'atender' | 'resolver',
    motivo?: string,
  ): Promise<SosEvento> {
    const { data, error } = await supabase.rpc('transicionar_sos', {
      p_sos_id: sosId,
      p_accion: accion,
      p_motivo: motivo?.trim() || null,
    });

    if (error) throw error;
    if (!isSosEvento(data)) throw new Error('La transición del evento SOS no devolvió un evento válido');
    return data;
  },

  async obtenerIncidenciasPorRegion(regionId: string, estado?: string) {
    let query = supabase
      .from('incidencias')
      .select('*, perfiles!origen_id(*)')
      .eq('perfiles.region_id', regionId);

    if (estado) {
      query = query.eq('estado', estado);
    }

    const { data, error } = await query.order('urgencia', { ascending: false });

    if (error) throw error;
    return data;
  },

  async agregarNotaIncidencia(incidenciaId: string, contenido: string) {
    if (!contenido.trim()) throw new Error('La nota no puede estar vacía');
    const { data, error } = await supabase.rpc('agregar_nota_incidencia', {
      p_incidencia_id: incidenciaId,
      p_contenido: contenido.trim(),
    });

    if (error) throw error;
    return data;
  },

  async obtenerNotasInternas(incidenciaId: string) {
    const { data, error } = await supabase
      .from('notas_incidencia_internas')
      .select('id, usuario_id, contenido, creado_en')
      .eq('incidencia_id', incidenciaId)
      .order('creado_en', { ascending: true });

    if (error) throw error;
    return data ?? [];
  },

  async agregarNotaInternaIncidencia(incidenciaId: string, contenido: string) {
    if (!contenido.trim()) throw new Error('La nota no puede estar vacía');
    const { data, error } = await supabase.rpc('agregar_nota_incidencia_interna', {
      p_incidencia_id: incidenciaId,
      p_contenido: contenido.trim(),
    });

    if (error) throw error;
    return data;
  },

  async asignarIncidencia(incidenciaId: string, soporteId: string) {
    const { data, error } = await supabase
      .from('incidencias')
      .update({
        asignado_a: soporteId,
        estado: 'en_revision',
      })
      .eq('id', incidenciaId);

    if (error) throw error;
    return data;
  },

  async resolverIncidencia(incidenciaId: string, notas: string) {
    const { data, error } = await supabase
      .from('incidencias')
      .update({
        estado: 'resuelta',
        resolucion: notas.trim() || null,
      })
      .eq('id', incidenciaId);

    if (error) throw error;
    return data;
  },

  async cerrarIncidencia(incidenciaId: string) {
    const { data, error } = await supabase
      .from('incidencias')
      .update({ estado: 'cerrada' })
      .eq('id', incidenciaId);

    if (error) throw error;
    return data;
  },

  async obtenerHistorialCancelaciones(pasajeroId: string, diasAtras = 30) {
    const fechaLimite = new Date();
    fechaLimite.setDate(fechaLimite.getDate() - diasAtras);

    const { data, error } = await supabase
      .from('viajes')
      .select('*')
      .eq('pasajero_id', pasajeroId)
      .eq('estado', 'cancelado')
      .eq('quien_cancelo', 'pasajero')
      .gte('creado_en', fechaLimite.toISOString())
      .order('creado_en', { ascending: false });

    if (error) throw error;
    return data;
  },

  async verificarCancelacionesRecientes(pasajeroId: string, diasAtras = 30) {
    const historial = await this.obtenerHistorialCancelaciones(pasajeroId, diasAtras);
    return {
      total: historial?.length || 0,
      accion: this.determinarAccion(historial?.length || 0),
    };
  },

  determinarAccion(cancelaciones: number) {
    if (cancelaciones <= 3) {
      return { tipo: 'aviso', mensaje: `${cancelaciones} cancelación(es)` };
    } else if (cancelaciones === 4) {
      return { tipo: 'advertencia', mensaje: 'Advertencia por múltiples cancelaciones' };
    } else if (cancelaciones >= 5) {
      return { tipo: 'pausa_24h', mensaje: 'Tu cuenta está pausada por 24 horas' };
    }
    return { tipo: 'ninguno', mensaje: '' };
  },

  async crearCompartirViaje(viajeId: string) {
    const { data, error } = await supabase.rpc('crear_compartir_viaje', {
      p_viaje_id: viajeId,
    });

    if (error) throw error;
    if (!data) throw new Error('No se pudo crear el enlace para compartir el viaje');
    return { ...data, enlace: `${window.location.origin}/viaje/compartido/${data.token_acceso}` };
  },

  async revocarCompartirViaje(compartirViajeId: string, motivo?: string) {
    const { data, error } = await supabase.rpc('revocar_compartir_viaje', {
      p_compartir_viaje_id: compartirViajeId,
      p_motivo: motivo?.trim() || null,
    });

    if (error) throw error;
    if (!data) throw new Error('No se confirmó la revocación del enlace');
    return data;
  },

  async validarTokenCompartirViaje(token: string): Promise<ViajeCompartidoPublico> {
    const { data, error } = await supabase.rpc('obtener_viaje_compartido', {
      p_token: token,
    });

    if (error) throw error;
    const viaje = Array.isArray(data) ? data[0] : data;
    if (!isViajeCompartidoPublico(viaje)) {
      throw new Error('El enlace no devolvió información válida');
    }
    return viaje;
  },
};
