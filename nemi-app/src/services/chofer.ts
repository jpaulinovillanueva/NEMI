import { supabase } from '../config/supabase';
import type { TurnoChofer, Vehiculo } from '../types/database';

export const choferService = {
  async crearTurno(choferId: string, vehiculoId: string) {
    // Verificar si hay turno activo
    const { data: turnosActivos } = await supabase
      .from('turnos_chofer')
      .select('*')
      .eq('chofer_id', choferId)
      .eq('activo', true);

    if (turnosActivos && turnosActivos.length > 0) {
      throw new Error('Ya tienes un turno activo. Ciérralo antes de abrir otro.');
    }

    // Verificar si el vehículo está disponible
    const { data: turnoVehiculo } = await supabase
      .from('turnos_chofer')
      .select('*')
      .eq('vehiculo_id', vehiculoId)
      .eq('activo', true);

    if (turnoVehiculo && turnoVehiculo.length > 0) {
      throw new Error('Este vehículo está siendo usado por otro chofer.');
    }

    // Crear turno
    const { data, error } = await supabase.from('turnos_chofer').insert({
      chofer_id: choferId,
      vehiculo_id: vehiculoId,
      inicio: new Date().toISOString(),
      activo: true,
    });

    if (error) throw error;
    return data;
  },

  async cerrarTurno(turnoId: string) {
    const { data, error } = await supabase
      .from('turnos_chofer')
      .update({
        fin: new Date().toISOString(),
        activo: false,
      })
      .eq('id', turnoId);

    if (error) throw error;
    return data;
  },

  async obtenerTurnoActivo(choferId: string): Promise<TurnoChofer | null> {
    const { data, error } = await supabase
      .from('turnos_chofer')
      .select('*')
      .eq('chofer_id', choferId)
      .eq('activo', true)
      .single();

    if (error && error.code === 'PGRST116') return null;
    if (error) throw error;
    return data;
  },

  async registrarVehiculo(
    regionId: string,
    tipo: string,
    placa: string,
    chasis: string,
    fotoUnidad?: File,
    fotoChasis?: File
  ) {
    let fotoUnidadUrl = null;
    let fotoChasIsUrl = null;

    // Subir fotos si existen
    if (fotoUnidad) {
      const filename = `${chasis}-unidad-${Date.now()}`;
      const { error: uploadError } = await supabase.storage
        .from('vehiculos')
        .upload(`${chasis}/${filename}`, fotoUnidad);

      if (!uploadError) {
        const { data: { publicUrl } } = supabase.storage
          .from('vehiculos')
          .getPublicUrl(`${chasis}/${filename}`);
        fotoUnidadUrl = publicUrl;
      }
    }

    if (fotoChasis) {
      const filename = `${chasis}-chasis-${Date.now()}`;
      const { error: uploadError } = await supabase.storage
        .from('vehiculos')
        .upload(`${chasis}/${filename}`, fotoChasis);

      if (!uploadError) {
        const { data: { publicUrl } } = supabase.storage
          .from('vehiculos')
          .getPublicUrl(`${chasis}/${filename}`);
        fotoChasIsUrl = publicUrl;
      }
    }

    // Crear registro del vehículo
    const { data, error } = await supabase.from('vehiculos').insert({
      region_id: regionId,
      tipo,
      placa,
      chasis,
      foto_unidad: fotoUnidadUrl,
      foto_chasis: fotoChasIsUrl,
      activo: true,
    });

    if (error) throw error;
    return data;
  },

  async asignarVehiculo(
    choferId: string,
    vehiculoId: string,
    tipoRelacion: 'solo_yo' | 'compartida' | 'rentada' | 'familiar' | 'trabajo' | 'temporal'
  ) {
    const { data, error } = await supabase.from('asignaciones_vehiculo').insert({
      chofer_id: choferId,
      vehiculo_id: vehiculoId,
      tipo_relacion: tipoRelacion,
      activo: true,
    });

    if (error) throw error;
    return data;
  },

  async obtenerVehiculos(choferId: string): Promise<Vehiculo[]> {
    const { data, error } = await supabase
      .from('asignaciones_vehiculo')
      .select('vehiculos(*)')
      .eq('chofer_id', choferId)
      .eq('activo', true);

    if (error) throw error;
    return data?.flatMap(a => Array.isArray(a.vehiculos) ? a.vehiculos : (a.vehiculos ? [a.vehiculos] : [])) || [];
  },

  async obtenerSolicitudesPendientes(_regionId: string) {
    const { data, error } = await supabase
      .from('solicitudes_viaje')
      .select('*, pasajeros(*)')
      .eq('estado', 'pendiente');

    if (error) throw error;
    return data;
  },

  async actualizarEstadoActivo(choferId: string, activoEnApp: boolean) {
    const { error } = await supabase
      .from('choferes')
      .update({ activo_en_app: activoEnApp })
      .eq('id', choferId);

    if (error) throw error;
  },
};
