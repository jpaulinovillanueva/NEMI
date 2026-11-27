import { supabase } from '../../config/supabase';

async function requestNotificationPermission(): Promise<string | null> {
  try {
    if (!('serviceWorker' in navigator)) {
      console.log('Service Workers no soportados');
      return null;
    }

    if (!('Notification' in window)) {
      console.log('Notifications API no soportada');
      return null;
    }

    if (Notification.permission === 'default') {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        return null;
      }
    }

    // Retornar un token simulado para dev
    return 'web-token-' + Date.now();
  } catch (error) {
    console.error('Error solicitando permiso:', error);
    return null;
  }
}

export const notificationService = {
  async registrarTokenDispositivo(perfilId: string, fcmToken: string, tipoDispositivo: 'android' | 'ios' | 'web') {
    // Eliminar tokens anteriores del mismo dispositivo
    await supabase
      .from('tokens_dispositivo')
      .delete()
      .eq('perfil_id', perfilId)
      .eq('tipo_dispositivo', tipoDispositivo);

    // Insertar nuevo token
    const { error } = await supabase.from('tokens_dispositivo').insert({
      perfil_id: perfilId,
      fcm_token: fcmToken,
      tipo_dispositivo: tipoDispositivo,
      activo: true,
    });

    if (error) throw error;
  },

  async inicializarNotificaciones(perfilId: string) {
    try {
      const token = await requestNotificationPermission();
      if (token) {
        const tipoDispositivo = this.detectarTipoDispositivo();
        await this.registrarTokenDispositivo(perfilId, token, tipoDispositivo);
        return token;
      }
    } catch (error) {
      console.error('Error inicializando notificaciones:', error);
    }
  },

  async guardarNotificacion(
    perfilId: string,
    tipo: string,
    titulo: string,
    cuerpo: string,
    datos?: Record<string, any>,
    urlAccion?: string
  ) {
    const { error } = await supabase.from('historial_notificaciones').insert({
      perfil_id: perfilId,
      tipo,
      titulo,
      cuerpo,
      datos: datos || null,
      leida: false,
      url_accion: urlAccion || null,
    });

    if (error) {
      console.error('Error guardando notificación:', error);
    }
  },

  async marcarComoLeida(notificacionId: string) {
    const { error } = await supabase
      .from('historial_notificaciones')
      .update({ leida: true })
      .eq('id', notificacionId);

    if (error) throw error;
  },

  async obtenerHistorial(perfilId: string, limite = 50) {
    const { data, error } = await supabase
      .from('historial_notificaciones')
      .select('*')
      .eq('perfil_id', perfilId)
      .order('creado_en', { ascending: false })
      .limit(limite);

    if (error) throw error;
    return data;
  },

  async obtenerNotificacionesNoLeidas(perfilId: string) {
    const { data, error } = await supabase
      .from('historial_notificaciones')
      .select('*')
      .eq('perfil_id', perfilId)
      .eq('leida', false);

    if (error) throw error;
    return data;
  },

  async actualizarPreferencias(perfilId: string, tipoUsuario: string, preferencias: {
    notificaciones_push?: boolean;
    notificaciones_whatsapp?: boolean;
    notificaciones_operativas?: boolean;
  }) {
    const { data, error } = await supabase
      .from('preferencias_notificacion')
      .upsert({
        perfil_id: perfilId,
        tipo_usuario: tipoUsuario,
        ...preferencias,
      }, {
        onConflict: 'perfil_id',
      });

    if (error) throw error;
    return data;
  },

  async obtenerPreferencias(perfilId: string) {
    const { data, error } = await supabase
      .from('preferencias_notificacion')
      .select('*')
      .eq('perfil_id', perfilId)
      .single();

    if (error && error.code !== 'PGRST116') {
      throw error;
    }
    return data;
  },

  detectarTipoDispositivo(): 'android' | 'ios' | 'web' {
    const ua = navigator.userAgent.toLowerCase();
    if (/android/.test(ua)) return 'android';
    if (/iphone|ipad|ipod/.test(ua)) return 'ios';
    return 'web';
  },

  // Mapeo de notificaciones por rol
  obtenerMensajePorTipo(tipo: string, tipoUsuario: string): { titulo: string; cuerpo: string } {
    const mensajesPasajero: Record<string, { titulo: string; cuerpo: string }> = {
      chofer_asignado: { titulo: 'Chofer asignado', cuerpo: 'Tu viaje ha sido asignado' },
      chofer_en_camino: { titulo: 'En camino', cuerpo: 'Tu chofer viene hacia ti' },
      chofer_llego: { titulo: 'Llegó', cuerpo: 'Tu chofer ha llegado al lugar' },
      viaje_iniciado: { titulo: 'Viaje iniciado', cuerpo: 'Tu viaje ha comenzado' },
      viaje_completado: { titulo: 'Viaje completado', cuerpo: 'Gracias por usar Nemi' },
      viaje_cancelado: { titulo: 'Viaje cancelado', cuerpo: 'Tu viaje ha sido cancelado' },
      pedido_confirmado: { titulo: 'Pedido confirmado', cuerpo: 'El comercio confirmó tu pedido' },
      pedido_preparando: { titulo: 'Preparando', cuerpo: 'Tu pedido se está preparando' },
      pedido_listo: { titulo: 'Pedido listo', cuerpo: 'Tu pedido está listo para recoger' },
      repartidor_en_camino: { titulo: 'En camino', cuerpo: 'Tu repartidor viene hacia ti' },
      pedido_entregado: { titulo: 'Entregado', cuerpo: 'Tu pedido ha sido entregado' },
    };

    const mensajesChofer: Record<string, { titulo: string; cuerpo: string }> = {
      nueva_solicitud: { titulo: '¡Nueva solicitud!', cuerpo: 'Tienes una nueva solicitud de viaje' },
      pasajero_cancelo: { titulo: 'Cancelado', cuerpo: 'El pasajero canceló el viaje' },
      pedido_listo: { titulo: 'Pedido listo', cuerpo: 'Tu pedido está listo para recoger' },
    };

    const mensajesComercios: Record<string, { titulo: string; cuerpo: string }> = {
      nuevo_pedido: { titulo: '¡Nuevo pedido!', cuerpo: 'Tienes un nuevo pedido' },
      repartidor_asignado: { titulo: 'Repartidor asignado', cuerpo: 'Se asignó un repartidor' },
      pedido_recogido: { titulo: 'Recogido', cuerpo: 'Tu pedido ha sido recogido' },
    };

    const mensajesRepartidor: Record<string, { titulo: string; cuerpo: string }> = {
      nueva_asignacion: { titulo: 'Nueva asignación', cuerpo: 'Se te asignó un nuevo pedido' },
      pedido_listo: { titulo: 'Listo', cuerpo: 'El pedido está listo para recoger' },
    };

    if (tipoUsuario === 'pasajero') {
      return mensajesPasajero[tipo] || { titulo: 'Notificación', cuerpo: 'Tienes una notificación' };
    } else if (tipoUsuario === 'chofer') {
      return mensajesChofer[tipo] || { titulo: 'Notificación', cuerpo: 'Tienes una notificación' };
    } else if (tipoUsuario === 'comercio') {
      return mensajesComercios[tipo] || { titulo: 'Notificación', cuerpo: 'Tienes una notificación' };
    } else if (tipoUsuario === 'repartidor') {
      return mensajesRepartidor[tipo] || { titulo: 'Notificación', cuerpo: 'Tienes una notificación' };
    }

    return { titulo: 'Notificación', cuerpo: 'Tienes una notificación' };
  },
};
