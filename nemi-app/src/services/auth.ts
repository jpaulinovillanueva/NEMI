import { supabase } from '../config/supabase';
import type { Perfil } from '../types/database';

export const authService = {
  async registrarse(email: string, password: string, nombre: string, telefono: string, tipoUsuario: string, regionId: string) {
    const { data, error: signUpError } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: {
          full_name: nombre,
          phone: telefono,
          user_type: tipoUsuario,
          region_id: regionId,
        },
      },
    });

    if (signUpError) throw signUpError;

    if (data.user) {
      const { error: profileError } = await supabase.from('perfiles').insert({
        email,
        nombre,
        telefono,
        tipo_usuario: tipoUsuario,
        region_id: regionId,
        activo: true,
      });

      if (profileError) throw profileError;
    }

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

  async cerrarSesion() {
    const { error } = await supabase.auth.signOut();
    if (error) throw error;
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

  async actualizarPerfil(userId: string, updates: Partial<Perfil>) {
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
