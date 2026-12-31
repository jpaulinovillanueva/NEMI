import { supabase } from '../config/supabase';
import type { Perfil } from '../types/database';
import {
  useAuthStore,
  useNotificacionStore,
  useUbicacionStore,
  useViajeStore,
} from '../stores';

export type RolRegistroPublico = Extract<Perfil['tipo_usuario'], 'pasajero' | 'chofer' | 'comercio' | 'repartidor'>;
type PerfilEditable = Partial<Pick<Perfil, 'nombre' | 'telefono' | 'foto_perfil'>>;

export interface DatosComercioRegistro {
  nombre_establecimiento: string;
  lat: number;
  lng: number;
  direccion_local: string;
  horario_apertura: string;
  horario_cierre: string;
}

const ROLES_REGISTRO_PUBLICO: readonly RolRegistroPublico[] = [
  'pasajero',
  'chofer',
  'comercio',
  'repartidor',
];
const CAMPOS_PERFIL_EDITABLES = new Set(['nombre', 'telefono', 'foto_perfil']);

export const authService = {
  async registrarse(
    email: string,
    password: string,
    nombre: string,
    telefono: string,
    tipoUsuario: RolRegistroPublico,
    regionId: string,
    zonaHabitualId: string | null = null,
    datosComercio?: DatosComercioRegistro,
  ) {
    if (!ROLES_REGISTRO_PUBLICO.includes(tipoUsuario)) {
      throw new Error('Rol no permitido para registro público');
    }
    if (tipoUsuario === 'comercio' && (
      !datosComercio
      || !datosComercio.nombre_establecimiento.trim()
      || !datosComercio.direccion_local.trim()
      || !Number.isFinite(datosComercio.lat)
      || !Number.isFinite(datosComercio.lng)
      || datosComercio.lat < -90
      || datosComercio.lat > 90
      || datosComercio.lng < -180
      || datosComercio.lng > 180
      || !datosComercio.horario_apertura
      || !datosComercio.horario_cierre
    )) {
      throw new Error('Completa los datos del comercio para continuar');
    }
    if (tipoUsuario !== 'comercio' && datosComercio) {
      throw new Error('Los datos del comercio solo se permiten al registrar un comercio');
    }

    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: nombre,
          phone: telefono,
          user_type: tipoUsuario,
          region_id: regionId,
          zona_habitual_id: zonaHabitualId,
          nemi_public_signup: true,
          ...(datosComercio ? { comercio: datosComercio } : {}),
        },
      },
    });

    if (signUpError) throw signUpError;
    return data;
  },

  async iniciarSesion(email: string, password: string) {
    const { data, error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (error) throw error;
    return data;
  },

  async solicitarRecuperacion(email: string, redirectTo: string) {
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw error;
  },

  async obtenerSesionRecuperacion() {
    const { data, error } = await supabase.auth.getSession();
    if (error) throw error;
    return data.session;
  },

  async actualizarContrasena(password: string) {
    const { data, error } = await supabase.auth.updateUser({ password });
    if (error) throw error;
    return data;
  },

  async cerrarSesion() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;

    useAuthStore.getState().limpiar();
    useViajeStore.getState().limpiar();
    useUbicacionStore.setState({ ubicacion: null, rastreando: false, error: null });
    useNotificacionStore.getState().limpiar();
  },

  async obtenerUsuarioActual() {
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error) throw error;
    return user;
  },

  async obtenerPerfil(userId: string): Promise<Perfil> {
    const { data, error } = await supabase
      .from('perfiles')
      .select('*')
      .eq('id', userId)
      .single();

    if (error) throw error;
    return data;
  },

  async actualizarPerfil(userId: string, updates: PerfilEditable) {
    const campos = Object.keys(updates);
    if (!campos.length || campos.some(campo => !CAMPOS_PERFIL_EDITABLES.has(campo))) {
      throw new Error('El perfil solo permite actualizar nombre, teléfono o foto');
    }

    const { data, error } = await supabase
      .from('perfiles')
      .update(updates)
      .eq('id', userId);

    if (error) throw error;
    return data;
  },

  async subirFotoPerfil(userId: string, file: File) {
    const filename = `${userId}-${Date.now()}`;
    const { error: uploadError } = await supabase.storage
      .from('perfiles')
      .upload(`${userId}/${filename}`, file);

    if (uploadError) throw uploadError;

    const { data: { publicUrl } } = supabase.storage
      .from('perfiles')
      .getPublicUrl(`${userId}/${filename}`);

    await this.actualizarPerfil(userId, { foto_perfil: publicUrl });
    return publicUrl;
  },
};
