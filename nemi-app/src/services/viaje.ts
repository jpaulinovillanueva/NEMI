import { supabase } from '../config/supabase';
import type { SolicitudViaje, Viaje } from '../types/database';

export const viajeService = {
  async crearSolicitud(
    pasajeroId: string,
    origen: { lat: number; lng: number; referencia: string },
    destino: { lat: number; lng: number; referencia: string },
    regionId: string
  ) {
    const { data: config } = await supabase
      .from('configuracion_regional')
      .select('tarifa_base, tarifa_por_km')
      .eq('region_id', regionId)
      .single();

    // Calcular distancia (simplificado - usar librería real en producción)
    const distancia = this.calcularDistancia(origen.lat, origen.lng, destino.lat, destino.lng);
    const tarifaEstimada = config ? (config.tarifa_base + distancia * config.tarifa_por_km) : 0;

    const { data, error } = await supabase.from('solicitudes_viaje').insert({
      pasajero_id: pasajeroId,
      origen_lat: origen.lat,
      origen_lng: origen.lng,
      origen_referencia: origen.referencia,
      destino_lat: destino.lat,
      destino_lng: destino.lng,
      destino_referencia: destino.referencia,
      distancia_estimada: distancia,
      tarifa_estimada: tarifaEstimada,
      estado: 'pendiente',
    });

    if (error) throw error;
    return data;
  },

  async obtenerSolicitudesPendientes(_regionId: string) {
    const { data, error } = await supabase
      .from('solicitudes_viaje')
      .select('*')
      .eq('estado', 'pendiente');

    if (error) throw error;
    return data as SolicitudViaje[];
  },

  async aceptarSolicitud(solicitudId: string, choferTurnoId: string, choferId: string) {
    const { data: solicitud } = await supabase
      .from('solicitudes_viaje')
      .select('*')
      .eq('id', solicitudId)
      .single();

    if (!solicitud) throw new Error('Solicitud no encontrada');

    const { data: config } = await supabase
      .from('configuracion_regional')
      .select('tarifa_base, tarifa_por_km')
      .single();

    const distancia = this.calcularDistancia(
      solicitud.origen_lat,
      solicitud.origen_lng,
      solicitud.destino_lat,
      solicitud.destino_lng
    );

    const tarifaBase = config?.tarifa_base || 15;
    const tarifaPorKm = config?.tarifa_por_km || 6;
    const tarifaTotal = tarifaBase + distancia * tarifaPorKm;

    // Crear viaje
    const { data: viaje, error: viajeError } = await supabase.from('viajes').insert({
      solicitud_id: solicitudId,
      pasajero_id: solicitud.pasajero_id,
      chofer_id: choferId,
      turno_chofer_id: choferTurnoId,
      origen_lat: solicitud.origen_lat,
      origen_lng: solicitud.origen_lng,
      origen_referencia: solicitud.origen_referencia,
      destino_lat: solicitud.destino_lat,
      destino_lng: solicitud.destino_lng,
      destino_referencia: solicitud.destino_referencia,
      distancia_km: distancia,
      tarifa_base: tarifaBase,
      tarifa_por_km: tarifaPorKm,
      tarifa_total: tarifaTotal,
      tarifa_chofer: tarifaTotal * 0.8,
      tarifa_plataforma: tarifaTotal * 0.2,
      estado: 'asignado',
    });

    if (viajeError) throw viajeError;

    // Actualizar solicitud
    await supabase.from('solicitudes_viaje').update({ estado: 'aceptada' }).eq('id', solicitudId);

    return viaje;
  },

  async actualizarEstadoViaje(viajeId: string, nuevoEstado: string) {
    const { data, error } = await supabase
      .from('viajes')
      .update({ estado: nuevoEstado })
      .eq('id', viajeId);

    if (error) throw error;
    return data;
  },

  async cancelarViaje(viajeId: string, razon: string, quienCancela: 'pasajero' | 'chofer') {
    const { data, error } = await supabase
      .from('viajes')
      .update({
        estado: 'cancelado',
        razon_cancelacion: razon,
        quien_cancelo: quienCancela,
      })
      .eq('id', viajeId);

    if (error) throw error;
    return data;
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
