import { supabase } from '../../config/supabase';
import {
  getFirebaseMessagingToken,
  isFirebaseMessagingConfigured,
  isFirebaseMessagingSupported,
} from '../../config/firebase';
import { useNotificacionStore } from '../../stores';
import type { HistorialNotificacion } from '../../types/database';

export type NotificationInitialization =
  | { estado: 'no_configurado' }
  | { estado: 'pendiente_integracion' }
  | { estado: 'no_soportado' }
  | { estado: 'permiso_pendiente' }
  | { estado: 'activo' }
  | { estado: 'error_recuperable'; mensaje: string }
  | { estado: 'error_definitivo'; mensaje: string };

type Permission = 'default' | 'granted' | 'denied' | null;
export type TipoAvisoLocal =
  | 'nueva_solicitud'
  | 'nuevo_mandado'
  | 'chofer_asignado'
  | 'chofer_llego';
export type EstadoPermisoNavegador =
  | 'pendiente'
  | 'permitido'
  | 'bloqueado'
  | 'no_disponible';

const LOCAL_HISTORY_LIMIT = 50;
let audioContext: AudioContext | null = null;

function esHistorialNotificacion(value: unknown): value is HistorialNotificacion {
  if (typeof value !== 'object' || value === null) return false;
  const row = value as Record<string, unknown>;
  return typeof row.id === 'string'
    && typeof row.usuario_id === 'string'
    && typeof row.titulo === 'string'
    && typeof row.cuerpo === 'string'
    && typeof row.tipo === 'string'
    && (typeof row.viaje_id === 'string' || row.viaje_id === null)
    && (typeof row.pedido_id === 'string' || row.pedido_id === null)
    && (typeof row.incidencia_id === 'string' || row.incidencia_id === null)
    && typeof row.leida === 'boolean'
    && (typeof row.deep_link === 'string' || row.deep_link === null)
    && typeof row.creado_en === 'string';
}

function localHistoryKey(profileId: string) {
  return `nemi-notificaciones-local:${profileId}`;
}

function playNotificationTone() {
  if (typeof window === 'undefined' || typeof window.AudioContext === 'undefined') return;
  try {
    audioContext ??= new window.AudioContext();
    if (audioContext.state !== 'running') return;
    const oscillator = audioContext.createOscillator();
    const volume = audioContext.createGain();
    oscillator.frequency.value = 880;
    volume.gain.value = 0.12;
    oscillator.connect(volume);
    volume.connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + 0.18);
  } catch (error) {
    console.warn('No se pudo reproducir el sonido del aviso:', error);
  }
}

function showBrowserNotification(notificacion: HistorialNotificacion) {
  if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
    return;
  }
  try {
    const browserNotification = new Notification(notificacion.titulo, {
      body: notificacion.cuerpo,
      tag: notificacion.id,
    });
    browserNotification.onclick = () => {
      window.focus();
      if (notificacion.deep_link) window.location.assign(notificacion.deep_link);
    };
  } catch (error) {
    console.warn('No se pudo mostrar el aviso del navegador:', error);
  }
}

function announceLocalNotification(notificacion: HistorialNotificacion) {
  window.dispatchEvent(new CustomEvent('nemi:notification-arrived', { detail: notificacion }));
  showBrowserNotification(notificacion);
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate([140, 70, 140]);
    } catch (error) {
      console.warn('No se pudo activar la vibración del aviso:', error);
    }
  }
  playNotificationTone();
}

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

  async inicializarNotificaciones(_perfilId: string): Promise<NotificationInitialization> {
    return { estado: 'pendiente_integracion' };
  },

  async solicitarPermisoYActivar(_perfilId: string): Promise<NotificationInitialization> {
    return { estado: 'pendiente_integracion' };
  },

  obtenerEstadoPermisoNavegador(): EstadoPermisoNavegador {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'no_disponible';
    if (Notification.permission === 'granted') return 'permitido';
    if (Notification.permission === 'denied') return 'bloqueado';
    return 'pendiente';
  },

  async solicitarPermisoNavegador(): Promise<EstadoPermisoNavegador> {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'no_disponible';
    if (Notification.permission === 'denied') return 'bloqueado';
    if (Notification.permission === 'default') {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') return permission === 'denied' ? 'bloqueado' : 'pendiente';
    }
    if (typeof window.AudioContext !== 'undefined') {
      try {
        audioContext ??= new window.AudioContext();
        if (audioContext.state === 'suspended') await audioContext.resume();
      } catch (error) {
        console.warn('No se pudo activar el sonido de avisos:', error);
      }
    }
    return 'permitido';
  },

  obtenerHistorialLocal(perfilId: string): HistorialNotificacion[] {
    if (typeof window === 'undefined') return [];
    const serialized = window.localStorage.getItem(localHistoryKey(perfilId));
    if (!serialized) return [];
    let parsed: unknown;
    try {
      parsed = JSON.parse(serialized);
    } catch {
      throw new Error('El historial local de avisos no se pudo leer.');
    }
    if (!Array.isArray(parsed)
      || !parsed.every(esHistorialNotificacion)
      || parsed.some(notificacion => notificacion.usuario_id !== perfilId)) {
      throw new Error('El historial local de avisos tiene un formato inválido.');
    }
    return parsed;
  },

  registrarAvisoLocal(
    perfilId: string,
    tipoUsuario: string,
    tipo: TipoAvisoLocal,
    entidadId?: string,
  ): HistorialNotificacion {
    if (!perfilId.trim()) throw new Error('El perfil es obligatorio para guardar avisos.');
    const allowedTypes: Record<string, TipoAvisoLocal[]> = {
      chofer: ['nueva_solicitud', 'nuevo_mandado'],
      pasajero: ['chofer_asignado', 'chofer_llego'],
    };
    if (!allowedTypes[tipoUsuario]?.includes(tipo)) {
      throw new Error('Este aviso no corresponde al tipo de cuenta.');
    }

    const message = this.obtenerMensajePorTipo(tipo, tipoUsuario);
    const viajeId = tipo === 'chofer_asignado' || tipo === 'chofer_llego'
      ? entidadId ?? null
      : null;
    const deepLink = tipo === 'nueva_solicitud'
      ? '/chofer/solicitudes-disponibles'
      : tipo === 'nuevo_mandado'
        ? '/chofer/mandados-disponibles'
        : viajeId
          ? `/pasajero/viaje/${viajeId}`
          : '/pasajero/viajes';
    const notification: HistorialNotificacion = {
      id: `local-${crypto.randomUUID()}`,
      usuario_id: perfilId,
      titulo: message.titulo,
      cuerpo: message.cuerpo,
      tipo,
      viaje_id: viajeId,
      pedido_id: null,
      incidencia_id: null,
      leida: false,
      deep_link: deepLink,
      creado_en: new Date().toISOString(),
    };
    const store = useNotificacionStore.getState();
    const existingIds = new Set(store.notificaciones.map(item => item.id));
    const history = this.obtenerHistorialLocal(perfilId);
    try {
      window.localStorage.setItem(
        localHistoryKey(perfilId),
        JSON.stringify([notification, ...history].slice(0, LOCAL_HISTORY_LIMIT)),
      );
    } catch (error) {
      console.error('No se pudo guardar el historial local del aviso:', error);
      throw new Error('No se pudo guardar el historial local del aviso.', { cause: error });
    }
    if (!existingIds.has(notification.id)) store.agregarNotificacion(notification);
    announceLocalNotification(notification);
    return notification;
  },

  marcarAvisoLocalComoLeido(perfilId: string, notificationId: string) {
    const history = this.obtenerHistorialLocal(perfilId);
    const updated = history.map(notification => notification.id === notificationId
      ? { ...notification, leida: true }
      : notification);
    try {
      window.localStorage.setItem(localHistoryKey(perfilId), JSON.stringify(updated));
    } catch (error) {
      console.error('No se pudo guardar el estado leído del aviso local:', error);
      throw new Error('No se pudo guardar el estado leído del aviso local.', { cause: error });
    }
  },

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
      chofer_asignado: { titulo: 'Chofer asignado', cuerpo: 'Ya tienes chofer para el viaje. Revisa sus datos.' },
      chofer_en_camino: { titulo: 'En camino', cuerpo: 'Tu chofer viene hacia ti' },
      chofer_llego: { titulo: 'Tu chofer ya llegó', cuerpo: 'Ya llegó al punto de recogida. Puedes salir.' },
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
      nueva_solicitud: { titulo: '¡Nueva solicitud!', cuerpo: 'Hay un viaje nuevo para que propongas precio.' },
      nuevo_mandado: { titulo: 'Nuevo mandado disponible', cuerpo: 'Hay un mandado nuevo para que lo revises.' },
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
