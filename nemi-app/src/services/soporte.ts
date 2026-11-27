import { supabase } from '../config/supabase';

export const soporteService = {
  async crearIncidencia(
    origenId: string,
    origenTipo: 'pasajero' | 'chofer' | 'comercio' | 'repartidor',
    tipo: 'viaje' | 'pedido' | 'seguridad' | 'otro',
    descripcion: string,
    urgencia: 'baja' | 'media' | 'alta' | 'critica' = 'media'
  ) {
    const { data, error } = await supabase.from('incidencias').insert({
      origen_id: origenId,
      origen_tipo: origenTipo,
      tipo,
      descripcion,
      urgencia,
      estado: 'abierta',
    });

    if (error) throw error;
    return data;
  },

  async registrarSOS(
    origenId: string,
    origenTipo: 'pasajero' | 'chofer',
    lat: number,
    lng: number,
    descripcion?: string
  ) {
    const { data: sosEvento, error: sosError } = await supabase.from('sos_eventos').insert({
      origen_id: origenId,
      origen_tipo: origenTipo,
      lat,
      lng,
      descripcion: descripcion || null,
    });

    if (sosError) throw sosError;

    // Crear incidencia asociada
    await this.crearIncidencia(origenId, origenTipo, 'seguridad', 'SOS: ' + (descripcion || 'Emergencia'), 'critica');

    return sosEvento;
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

  async resolverIncidencia(incidenciaId: string, _notas: string) {
    const { data, error } = await supabase
      .from('incidencias')
      .update({
        estado: 'resuelta',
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

  async crearCompartirViaje(viajeId: string, pasajeroId: string) {
    const token = Math.random().toString(36).substring(2, 15);
    const expireEn = new Date();
    expireEn.setHours(expireEn.getHours() + 2);

    const { data, error } = await supabase.from('compartir_viaje').insert({
      viaje_id: viajeId,
      pasajero_id: pasajeroId,
      token_acceso: token,
      expire_en: expireEn.toISOString(),
      accesos: 0,
    }).select().single();

    if (error) throw error;
    return { ...(data || {}), enlace: `${window.location.origin}/viaje/${token}` };
  },

  async validarTokenCompartirViaje(token: string) {
    const { data, error } = await supabase
      .from('compartir_viaje')
      .select('*')
      .eq('token_acceso', token)
      .single();

    if (error) throw error;

    if (new Date(data.expire_en) < new Date()) {
      throw new Error('El enlace ha expirado');
    }

    // Incrementar accesos
    await supabase
      .from('compartir_viaje')
      .update({ accesos: data.accesos + 1 })
      .eq('id', data.id);

    // Obtener detalles del viaje
    const { data: viaje } = await supabase
      .from('viajes')
      .select('*')
      .eq('id', data.viaje_id)
      .single();

    return viaje;
  },
};
