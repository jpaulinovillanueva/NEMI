import { supabase } from '../config/supabase';
import type { LugarGuardado } from '../types/database';

export interface LugarGuardadoInput {
  nombre: string;
  referenciaLocal: string;
  lat: number;
  lng: number;
  regionId?: string | null;
  zonaId?: string | null;
}

function validarLugar(input: LugarGuardadoInput) {
  const nombre = input.nombre.trim();
  const referenciaLocal = input.referenciaLocal.trim();
  const regionId = input.regionId?.trim() || null;
  const zonaId = input.zonaId?.trim() || null;

  if (nombre.length < 1 || nombre.length > 80) {
    throw new Error('El nombre del lugar debe tener entre 1 y 80 caracteres.');
  }
  if (referenciaLocal.length < 2 || referenciaLocal.length > 500) {
    throw new Error('Escribe una referencia local de 2 a 500 caracteres.');
  }
  if (!Number.isFinite(input.lat) || input.lat < -90 || input.lat > 90) {
    throw new Error('La latitud debe estar entre -90 y 90.');
  }
  if (!Number.isFinite(input.lng) || input.lng < -180 || input.lng > 180) {
    throw new Error('La longitud debe estar entre -180 y 180.');
  }
  if (zonaId && !regionId) {
    throw new Error('Selecciona la región correspondiente a la zona.');
  }

  return {
    nombre,
    referencia_local: referenciaLocal,
    lat: input.lat,
    lng: input.lng,
    region_id: regionId,
    zona_id: zonaId,
  };
}

export const lugarGuardadoService = {
  async listar(): Promise<LugarGuardado[]> {
    const { data, error } = await supabase
      .from('lugares_guardados')
      .select('*')
      .order('creado_en', { ascending: false });

    if (error) throw error;
    return (data ?? []) as LugarGuardado[];
  },

  async crear(input: LugarGuardadoInput): Promise<LugarGuardado> {
    const values = validarLugar(input);
    const { data, error } = await supabase
      .from('lugares_guardados')
      .insert(values)
      .select('*')
      .single();

    if (error) throw error;
    if (!data) throw new Error('No se recibió el lugar guardado.');
    return data as LugarGuardado;
  },

  async actualizar(id: string, input: LugarGuardadoInput): Promise<LugarGuardado> {
    const values = validarLugar(input);
    const { data, error } = await supabase
      .from('lugares_guardados')
      .update(values)
      .eq('id', id)
      .select('*')
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new Error('No se encontró el lugar guardado.');
    return data as LugarGuardado;
  },

  async eliminar(id: string): Promise<void> {
    const { data, error } = await supabase
      .from('lugares_guardados')
      .delete()
      .eq('id', id)
      .select('id')
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new Error('No se encontró el lugar guardado.');
  },
};
