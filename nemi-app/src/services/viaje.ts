import { supabase } from '../config/supabase';
import type { RealtimeChannel } from '@supabase/supabase-js';
import type { SolicitudViaje, Viaje, Zona } from '../types/database';

export interface CrearSolicitudViajeInput {
  regionId: string;
  zonaOrigenId: string;
  zonaDestinoId: string | null;
  origen: { lat: number; lng: number; referencia: string };
  destino: { lat: number; lng: number; referencia: string };
  plazasOcupadas: number;
  bebesSinPlaza: number;
  idempotencyKey: string;
}

export interface CoincidenciaZona {
  zona_id: string;
  nombre: string;
  tipo_zona: Zona['tipo_zona'];
  coincidencia: 'zona' | 'alias';
}

export interface IdentidadChoferViaje {
  nombre: string;
  foto_perfil: string | null;
  calificacion_promedio: number | null;
  cantidad_calificaciones: number;
  numero_economico: string | null;
  color: string | null;
  placa: string | null;
}

export interface RangoPrecio {
  cantidad_observaciones: number;
  mediana: number | null;
  minimo: number | null;
  maximo: number | null;
  ultima_observacion: string | null;
  estado_rango: 'DATOS_INSUFICIENTES' | 'RANGO_PRELIMINAR' | 'RANGO_ORIENTATIVO' | 'RANGO_CON_MAYOR_ESTABILIDAD';
}

interface RangoPrecioRaw extends Omit<RangoPrecio, 'cantidad_observaciones' | 'mediana' | 'minimo' | 'maximo'> {
  cantidad_observaciones: number | string;
  mediana: number | string | null;
  minimo: number | string | null;
  maximo: number | string | null;
}

function parseOptionalPrice(value: number | string | null, field: string): number | null {
  if (value === null) return null;
  const price = Number(value);
  if (!Number.isFinite(price)) throw new Error(`El rango de precio contiene un valor inválido: ${field}`);
  return price;
}

function esIdentidadChoferViaje(value: unknown): value is IdentidadChoferViaje {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.nombre === 'string'
    && (typeof row.foto_perfil === 'string' || row.foto_perfil === null)
    && (typeof row.calificacion_promedio === 'number' || row.calificacion_promedio === null)
    && typeof row.cantidad_calificaciones === 'number'
    && (typeof row.numero_economico === 'string' || row.numero_economico === null)
    && (typeof row.color === 'string' || row.color === null)
    && (typeof row.placa === 'string' || row.placa === null);
}

const TRANSICIONES_VIAJE: Record<Viaje['estado'], readonly Viaje['estado'][]> = {
  pendiente: ['asignado', 'cancelado'],
  asignado: ['en_camino', 'cancelado'],
  en_camino: ['llegue', 'cancelado'],
  llegue: ['iniciado', 'cancelado'],
  iniciado: ['completado', 'cancelado'],
  completado: [],
  cancelado: [],
};

export const viajeService = {
  async obtenerViajePasajero(viajeId: string, pasajeroId: string): Promise<Viaje | null> {
    const { data, error } = await supabase
      .from('viajes')
      .select('*')
      .eq('id', viajeId)
      .eq('pasajero_id', pasajeroId)
      .maybeSingle();

    if (error) throw error;
    return data;
  },

  async obtenerIdentidadChoferViaje(viajeId: string): Promise<IdentidadChoferViaje | null> {
    const { data, error } = await supabase.rpc('obtener_identidad_chofer_viaje', {
      p_viaje_id: viajeId,
    });
    if (error) throw error;
    const payload: unknown = data;
    const identity = Array.isArray(payload) ? payload[0] : payload;
    if (identity == null) return null;
    if (!esIdentidadChoferViaje(identity)) {
      throw new Error('La respuesta de identidad del chofer tiene un formato inválido.');
    }
    return identity;
  },

  suscribirCambiosViaje(
    viajeId: string,
    onChange: () => void,
    onStatus?: (status: string) => void,
  ): RealtimeChannel {
    return supabase
      .channel(`viaje:${viajeId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'viajes',
        filter: `id=eq.${viajeId}`,
      }, onChange)
      .subscribe(status => onStatus?.(status));
  },

  async obtenerZonas(regionId: string): Promise<Zona[]> {
    const { data, error } = await supabase
      .from('zonas')
      .select('id, region_id, nombre, nombre_normalizado, tipo_zona, activa, operativa, es_sintetica')
      .eq('region_id', regionId)
      .eq('activa', true)
      .order('nombre');
    if (error) throw error;
    return data ?? [];
  },

  async buscarCoincidenciasZona(regionId: string, nombre: string): Promise<CoincidenciaZona[]> {
    const { data, error } = await supabase.rpc('buscar_coincidencias_zona', {
      p_region_id: regionId,
      p_nombre: nombre,
    });
    if (error) throw error;
    return data ?? [];
  },

  async crearPropuestaZona(regionId: string, nombre: string) {
    const { data, error } = await supabase.rpc('crear_propuesta_zona', {
      p_region_id: regionId,
      p_nombre: nombre,
    });
    if (error) throw error;
    if (!data) throw new Error('No se pudo registrar la propuesta de zona');
    return data;
  },

  async crearSolicitud(input: CrearSolicitudViajeInput): Promise<SolicitudViaje> {
    const distancia = this.calcularDistancia(
      input.origen.lat,
      input.origen.lng,
      input.destino.lat,
      input.destino.lng,
    );
    const { data, error } = await supabase.rpc('crear_solicitud_viaje', {
      p_region_id: input.regionId,
      p_zona_origen_id: input.zonaOrigenId,
      p_zona_destino_id: input.zonaDestinoId,
      p_origen_lat: input.origen.lat,
      p_origen_lng: input.origen.lng,
      p_origen_referencia: input.origen.referencia,
      p_destino_lat: input.destino.lat,
      p_destino_lng: input.destino.lng,
      p_destino_referencia: input.destino.referencia,
      p_distancia_estimada: distancia,
      p_plazas_ocupadas: input.plazasOcupadas,
      p_bebes_sin_plaza: input.bebesSinPlaza,
      p_idempotency_key: input.idempotencyKey,
    });
    if (error) throw error;
    if (!data) throw new Error('No se pudo crear la solicitud de viaje');
    return data;
  },

  async obtenerSolicitud(solicitudId: string): Promise<SolicitudViaje | null> {
    const { data, error } = await supabase
      .from('solicitudes_viaje')
      .select('*')
      .eq('id', solicitudId)
      .maybeSingle();
    if (error) throw error;
    return data;
  },

  async proponerPrecio(
    solicitudId: string,
    turnoChoferId: string,
    precioPorPasajero: number,
    guardarPrecioHabitual: boolean,
  ): Promise<SolicitudViaje> {
    const { data, error } = await supabase.rpc('proponer_precio_solicitud', {
      p_solicitud_id: solicitudId,
      p_turno_chofer_id: turnoChoferId,
      p_precio_por_pasajero: precioPorPasajero,
      p_guardar_precio_habitual: guardarPrecioHabitual,
    });
    if (error) throw error;
    if (!data) throw new Error('No se pudo enviar la oferta de precio');
    return data;
  },

  async confirmarOferta(solicitudId: string): Promise<Viaje> {
    const { data, error } = await supabase.rpc('confirmar_oferta_viaje', {
      p_solicitud_id: solicitudId,
    });
    if (error) throw error;
    if (!data) throw new Error('No se pudo confirmar la oferta');
    return data;
  },

  async rechazarOferta(solicitudId: string): Promise<boolean> {
    const { data, error } = await supabase.rpc('rechazar_oferta_viaje', {
      p_solicitud_id: solicitudId,
    });
    if (error) throw error;
    if (data !== true) throw new Error('No se pudo rechazar la oferta');
    return data;
  },

  async obtenerSolicitudesPendientes(regionId: string): Promise<SolicitudViaje[]> {
    const { data, error } = await supabase
      .from('solicitudes_viaje')
      .select('*')
      .eq('estado', 'pendiente')
      .eq('region_id', regionId)
      .order('creado_en', { ascending: false });

    if (error) throw error;
    return data ?? [];
  },

  async obtenerRangoPrecio(
    zonaOrigenId: string,
    zonaDestinoId: string | null,
    tipoVehiculo: string,
  ): Promise<RangoPrecio> {
    const { data, error } = await supabase.rpc('obtener_rango_precio', {
      p_zona_origen_id: zonaOrigenId,
      p_zona_destino_id: zonaDestinoId,
      p_tipo_vehiculo: tipoVehiculo,
    });
    if (error) throw error;
    const row = (Array.isArray(data) ? data[0] : data) as RangoPrecioRaw | null;
    if (!row) throw new Error('No se recibió el rango de precio de la ruta');
    const count = Number(row.cantidad_observaciones);
    if (!Number.isInteger(count) || count < 0) throw new Error('El rango de precio contiene un conteo inválido');
    if (![
      'DATOS_INSUFICIENTES',
      'RANGO_PRELIMINAR',
      'RANGO_ORIENTATIVO',
      'RANGO_CON_MAYOR_ESTABILIDAD',
    ].includes(row.estado_rango)) {
      throw new Error('El rango de precio contiene un estado inválido');
    }

    return {
      ...row,
      cantidad_observaciones: count,
      mediana: parseOptionalPrice(row.mediana, 'mediana'),
      minimo: parseOptionalPrice(row.minimo, 'minimo'),
      maximo: parseOptionalPrice(row.maximo, 'maximo'),
    };
  },

  async actualizarEstadoViaje(viajeId: string, nuevoEstado: Viaje['estado']) {
    const { data: viaje, error: lookupError } = await supabase
      .from('viajes')
      .select('estado')
      .eq('id', viajeId)
      .single();

    if (lookupError) throw lookupError;
    if (!viaje) throw new Error('Viaje no encontrado');
    if (!TRANSICIONES_VIAJE[viaje.estado as Viaje['estado']]?.includes(nuevoEstado)) {
      throw new Error(`Transición inválida: ${viaje.estado} -> ${nuevoEstado}`);
    }

    const { data, error } = await supabase.rpc('transicionar_estado_viaje', {
      p_viaje_id: viajeId,
      p_nuevo_estado: nuevoEstado,
    });

    if (error) throw error;
    if (!data) throw new Error('El estado del viaje cambió durante la actualización');
    return data;
  },

  async cancelarViaje(viajeId: string, razon: string, quienCancela: 'pasajero' | 'chofer') {
    if (!razon.trim()) throw new Error('La razón de cancelación es obligatoria');
    if (quienCancela === 'chofer') {
      const { data, error } = await supabase.rpc('transicionar_estado_viaje', {
        p_viaje_id: viajeId,
        p_nuevo_estado: 'cancelado',
        p_razon: razon,
      });
      if (error) throw error;
      if (!data) throw new Error('El viaje no está en un estado cancelable');
      return data;
    }

    const { data, error } = await supabase.rpc('cancel_service', {
      p_id_servicio: viajeId,
      p_tipo_servicio: 'viaje',
      p_motivo: razon,
    });
    if (error) throw error;
    const resultado = Array.isArray(data) ? data[0] : data;
    if (!resultado?.exito) throw new Error(resultado?.mensaje ?? 'El viaje no está en un estado cancelable');
    return resultado;
  },

  async obtenerViajesActivos(choferId: string) {
    const { data, error } = await supabase
      .from('viajes')
      .select('*')
      .eq('chofer_id', choferId)
      .in('estado', ['asignado', 'en_camino', 'llegue', 'iniciado']);

    if (error) throw error;
    return data as Viaje[];
  },

  calcularDistancia(lat1: number, lng1: number, lat2: number, lng2: number): number {
    const coordinates = [lat1, lng1, lat2, lng2];
    if (
      !coordinates.every(Number.isFinite)
      || Math.abs(lat1) > 90
      || Math.abs(lat2) > 90
      || Math.abs(lng1) > 180
      || Math.abs(lng2) > 180
    ) {
      throw new RangeError('Coordenadas fuera de rango');
    }

    const R = 6371;
    const dLat = ((lat2 - lat1) * Math.PI) / 180;
    const dLng = ((lng2 - lng1) * Math.PI) / 180;
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) * Math.sin(dLng / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return R * c;
  },
};
