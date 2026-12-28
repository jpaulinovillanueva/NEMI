import { supabase } from '../../config/supabase';
import {
  getFirebaseMessagingToken,
  isFirebaseMessagingConfigured,
  isFirebaseMessagingSupported,
} from '../../config/firebase';

export type NotificationInitialization =
  | { estado: 'no_configurado' }
  | { estado: 'no_soportado' }
  | { estado: 'permiso_pendiente' }
  | { estado: 'activo' }
  | { estado: 'error_recuperable'; mensaje: string }
  | { estado: 'error_definitivo'; mensaje: string };

type Permission = 'default' | 'granted' | 'denied' | null;

export interface NotificationInitializerDependencies {
  isLocalTestMode: () => boolean;
  isConfigured: () => boolean;
  hasSession: () => Promise<boolean>;
  isSupported: () => Promise<boolean>;
  getPermission: () => Permission;
  requestPermission: () => Promise<Permission>;
  getToken: () => Promise<string>;
  registerToken: (
    profileId: string,
    token: string,
    deviceType: 'android' | 'ios' | 'web',
  ) => Promise<void>;
  getDeviceType: () => 'android' | 'ios' | 'web';
}

export function createNotificationInitializer(dependencies: NotificationInitializerDependencies) {
  function toFailure(error: unknown, fallback: string): NotificationInitialization {
    const message = error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string'
        ? error.message
        : fallback;
    const status = typeof error === 'object' && error !== null && 'status' in error
      ? Number(error.status)
      : undefined;
    const recoverable = error instanceof TypeError
      || status === 408
      || status === 429
      || (status !== undefined && status >= 500)
      || /network|fetch|timeout|temporar/i.test(message);

    return {
      estado: recoverable ? 'error_recuperable' : 'error_definitivo',
      mensaje: message,
    };
  }

  async function activate(profileId: string): Promise<NotificationInitialization> {
    if (dependencies.isLocalTestMode() || !dependencies.isConfigured()) {
      return { estado: 'no_configurado' };
    }

    try {
      if (!(await dependencies.hasSession())) {
        return { estado: 'error_definitivo', mensaje: 'Se requiere una sesión autenticada.' };
      }
      if (!(await dependencies.isSupported())) return { estado: 'no_soportado' };

      const permission = dependencies.getPermission();
      if (permission === null) return { estado: 'no_soportado' };
      if (permission === 'default') return { estado: 'permiso_pendiente' };
      if (permission === 'denied') {
        return { estado: 'error_definitivo', mensaje: 'El permiso de notificaciones fue denegado.' };
      }

      const token = await dependencies.getToken();
      if (!token.trim()) {
        return { estado: 'error_definitivo', mensaje: 'Firebase no devolvió un token de dispositivo válido.' };
      }
      await dependencies.registerToken(profileId, token, dependencies.getDeviceType());
      return { estado: 'activo' };
    } catch (error) {
      return toFailure(error, 'Error desconocido al activar notificaciones.');
    }
  }

  return {
    inicializarNotificaciones: activate,

    async solicitarPermisoYActivar(profileId: string): Promise<NotificationInitialization> {
      if (dependencies.isLocalTestMode() || !dependencies.isConfigured()) {
        return { estado: 'no_configurado' };
      }

      try {
        if (!(await dependencies.hasSession())) {
          return { estado: 'error_definitivo', mensaje: 'Se requiere una sesión autenticada.' };
        }
        if (!(await dependencies.isSupported())) return { estado: 'no_soportado' };
        if (dependencies.getPermission() === null) return { estado: 'no_soportado' };
        const permission = await dependencies.requestPermission();
        if (permission !== 'granted') {
          return permission === 'default'
            ? { estado: 'permiso_pendiente' }
            : { estado: 'error_definitivo', mensaje: 'El permiso de notificaciones fue denegado.' };
        }
        return activate(profileId);
      } catch (error) {
        return toFailure(error, 'Error desconocido al solicitar permiso.');
      }
    },
  };
}

const initializer = createNotificationInitializer({
  isLocalTestMode: () => import.meta.env.VITE_NEMI_TEST_MODE === 'true',
  isConfigured: isFirebaseMessagingConfigured,
  hasSession: async () => {
    const { data: { session }, error } = await supabase.auth.getSession();
    if (error) throw error;
    return Boolean(session);
  },
  isSupported: isFirebaseMessagingSupported,
  getPermission: () => typeof Notification === 'undefined' ? null : Notification.permission,
  requestPermission: async () => {
    if (typeof Notification === 'undefined') return null;
    return Notification.requestPermission();
  },
  getToken: getFirebaseMessagingToken,
  registerToken: (perfilId, token, deviceType) =>
    notificationService.registrarTokenDispositivo(perfilId, token, deviceType),
  getDeviceType: () => notificationService.detectarTipoDispositivo(),
});

export const notificationService = {
  ...initializer,

  async registrarTokenDispositivo(perfilId: string, fcmToken: string, tipoDispositivo: 'android' | 'ios' | 'web') {
    if (!fcmToken.trim()) throw new Error('El token de notificaciones es obligatorio');

    const { data: existingToken, error: lookupError } = await supabase
      .from('tokens_dispositivo')
      .select('id, perfil_id')
      .eq('fcm_token', fcmToken)
      .maybeSingle();
    if (lookupError) throw lookupError;
    if (existingToken && existingToken.perfil_id !== perfilId) {
      throw new Error('El token ya está asociado a otra cuenta');
    }

    if (existingToken) {
      const { error: updateError } = await supabase
        .from('tokens_dispositivo')
        .update({ tipo_dispositivo: tipoDispositivo, activo: true, actualizado_en: new Date().toISOString() })
        .eq('id', existingToken.id)
        .eq('perfil_id', perfilId);
      if (updateError) throw updateError;
      return;
    }

    const { error: deleteError } = await supabase
      .from('tokens_dispositivo')
      .delete()
      .eq('perfil_id', perfilId)
      .eq('tipo_dispositivo', tipoDispositivo);
    if (deleteError) throw deleteError;

    const { error } = await supabase.from('tokens_dispositivo').insert({
      perfil_id: perfilId,
      fcm_token: fcmToken,
      tipo_dispositivo: tipoDispositivo,
      activo: true,
    });
    if (error) throw error;
  },

  async guardarNotificacion(
    perfilId: string,
    tipo: string,
    titulo: string,
    cuerpo: string,
    datos?: Record<string, any>,
    urlAccion?: string,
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

    if (error) throw error;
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

    if (error && error.code !== 'PGRST116') throw error;
    return data;
  },

  detectarTipoDispositivo(): 'android' | 'ios' | 'web' {
    const ua = navigator.userAgent.toLowerCase();
    if (/android/.test(ua)) return 'android';
    if (/iphone|ipad|ipod/.test(ua)) return 'ios';
    return 'web';
  },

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
      pedido_entregado: { titulo: 'Entregado', cuerpo: 'Gracias por tu pedido' },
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

    const mensajesPorRol = {
      pasajero: mensajesPasajero,
      chofer: mensajesChofer,
      comercio: mensajesComercios,
      repartidor: mensajesRepartidor,
    };
    const mensajes = mensajesPorRol[tipoUsuario as keyof typeof mensajesPorRol];
    return mensajes?.[tipo] ?? { titulo: 'Notificación', cuerpo: 'Tienes una notificación' };
  },
};
