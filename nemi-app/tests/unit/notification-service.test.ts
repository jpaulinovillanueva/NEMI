import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { supabaseMock } = vi.hoisted(() => ({
  supabaseMock: {
    from: vi.fn(),
    rpc: vi.fn(),
    auth: { getSession: vi.fn() },
  },
}));
vi.mock('../../src/config/supabase', () => ({ supabase: supabaseMock }));

import { notificationService } from '../../src/services/notifications/notification';
import { useNotificacionStore } from '../../src/stores';
import { queuePostgrestResponses } from '../helpers/postgrest-mock';

const ok = (data: unknown = null) => ({ data, error: null });
const failed = (message: string, code = 'XX000') => ({ data: null, error: { message, code } });

beforeEach(() => {
  vi.clearAllMocks();
  window.localStorage.clear();
  useNotificacionStore.getState().limpiar();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('notificationService local', () => {
  it('guarda avisos locales por perfil, los publica y evita roles no autorizados', async () => {
    const listener = vi.fn();
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { userAgent: 'Mozilla Desktop', vibrate });
    window.addEventListener('nemi:notification-arrived', listener);
    const notification = notificationService.registrarAvisoLocal(
      'profile-1',
      'chofer',
      'nuevo_mandado',
    );

    expect(notification.titulo).toBe('Nuevo mandado disponible');
    expect(listener).toHaveBeenCalledOnce();
    expect(vibrate).toHaveBeenCalledWith([140, 70, 140]);
    expect(useNotificacionStore.getState().notificaciones).toContainEqual(notification);
    expect(notificationService.obtenerHistorialLocal('profile-1')).toEqual([notification]);
    expect(notificationService.obtenerHistorialLocal('profile-2')).toEqual([]);
    expect(() => notificationService.registrarAvisoLocal(
      'profile-1',
      'comercio',
      'nuevo_mandado',
    )).toThrow('Este aviso no corresponde al tipo de cuenta.');

    await expect(notificationService.inicializarNotificaciones('profile-1'))
      .resolves.toEqual({ estado: 'pendiente_integracion' });
    expect(supabaseMock.auth.getSession).not.toHaveBeenCalled();
    window.removeEventListener('nemi:notification-arrived', listener);
  });

  it('solicita permiso del navegador únicamente a través de su método explícito', async () => {
    const requestPermission = vi.fn().mockResolvedValue('granted');
    vi.stubGlobal('Notification', { permission: 'default', requestPermission });

    await expect(notificationService.solicitarPermisoNavegador()).resolves.toBe('permitido');
    expect(requestPermission).toHaveBeenCalledOnce();
  });

  it('registra tokens nuevos, renueva los existentes y rechaza duplicados ajenos', async () => {
    const newTokenCalls = queuePostgrestResponses(supabaseMock, [
      ok(null),
      ok(null),
      ok(null),
    ]);
    await expect(notificationService.registrarTokenDispositivo('profile-1', 'token-new', 'web'))
      .resolves.toBeUndefined();
    expect(newTokenCalls.calls).toContainEqual({
      table: 'tokens_dispositivo',
      method: 'insert',
      args: [{
        perfil_id: 'profile-1',
        fcm_token: 'token-new',
        tipo_dispositivo: 'web',
        activo: true,
      }],
    });

    const renewal = queuePostgrestResponses(supabaseMock, [
      ok({ id: 'token-row', perfil_id: 'profile-1' }),
      ok(null),
    ]);
    await expect(notificationService.registrarTokenDispositivo('profile-1', 'token-existing', 'android'))
      .resolves.toBeUndefined();
    expect(renewal.calls).toContainEqual({
      table: 'tokens_dispositivo',
      method: 'update',
      args: [expect.objectContaining({ tipo_dispositivo: 'android', activo: true })],
    });

    queuePostgrestResponses(supabaseMock, [ok({ id: 'token-row', perfil_id: 'other-profile' })]);
    await expect(notificationService.registrarTokenDispositivo('profile-1', 'token-owned-elsewhere', 'web'))
      .rejects.toThrow('El token ya está asociado a otra cuenta');
  });

  it('propaga errores al consultar, reemplazar o insertar el token y rechaza tokens vacíos', async () => {
    await expect(notificationService.registrarTokenDispositivo('profile-1', ' ', 'web'))
      .rejects.toThrow('El token de notificaciones es obligatorio');

    queuePostgrestResponses(supabaseMock, [failed('token lookup failed')]);
    await expect(notificationService.registrarTokenDispositivo('profile-1', 'token', 'web'))
      .rejects.toThrow('token lookup failed');

    queuePostgrestResponses(supabaseMock, [ok(null), failed('old token delete failed')]);
    await expect(notificationService.registrarTokenDispositivo('profile-1', 'token', 'web'))
      .rejects.toThrow('old token delete failed');

    queuePostgrestResponses(supabaseMock, [ok(null), ok(null), failed('token insert failed')]);
    await expect(notificationService.registrarTokenDispositivo('profile-1', 'token', 'web'))
      .rejects.toThrow('token insert failed');
  });

  it('guarda notificaciones y falla explícitamente cuando PostgREST no las persiste', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [ok(null)]);
    await expect(notificationService.guardarNotificacion(
      'profile-1', 'viaje', 'Chofer asignado', 'Tu chofer viene', { viaje_id: 'ride-1' }, '/viajes/ride-1',
    )).resolves.toBeUndefined();
    expect(postgrest.calls).toContainEqual({
      table: 'historial_notificaciones',
      method: 'insert',
      args: [expect.objectContaining({
        perfil_id: 'profile-1',
        datos: { viaje_id: 'ride-1' },
        leida: false,
        url_accion: '/viajes/ride-1',
      })],
    });

    queuePostgrestResponses(supabaseMock, [failed('notification insert failed')]);
    await expect(notificationService.guardarNotificacion('profile-1', 'viaje', 'Titulo', 'Cuerpo'))
      .rejects.toThrow('notification insert failed');
  });

  it('marca como leída y consulta historial y no leídas, devolviendo errores', async () => {
    const notifications = [{ id: 'notification-1', leida: false }];
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok(null),
      ok(notifications),
      ok(notifications),
    ]);

    await expect(notificationService.marcarComoLeida('notification-1')).resolves.toBeUndefined();
    await expect(notificationService.obtenerHistorial('profile-1', 10)).resolves.toEqual(notifications);
    await expect(notificationService.obtenerNotificacionesNoLeidas('profile-1')).resolves.toEqual(notifications);
    expect(postgrest.calls).toContainEqual({
      table: 'historial_notificaciones',
      method: 'order',
      args: ['creado_en', { ascending: false }],
    });
    expect(postgrest.calls).toContainEqual({
      table: 'historial_notificaciones',
      method: 'eq',
      args: ['leida', false],
    });

    queuePostgrestResponses(supabaseMock, [failed('read update failed')]);
    await expect(notificationService.marcarComoLeida('notification-1')).rejects.toThrow('read update failed');
    queuePostgrestResponses(supabaseMock, [failed('history query failed')]);
    await expect(notificationService.obtenerHistorial('profile-1')).rejects.toThrow('history query failed');
    queuePostgrestResponses(supabaseMock, [failed('unread query failed')]);
    await expect(notificationService.obtenerNotificacionesNoLeidas('profile-1')).rejects.toThrow('unread query failed');
  });

  it('actualiza preferencias, lee las existentes y trata PGRST116 como estado vacío', async () => {
    const preferences = { perfil_id: 'profile-1', notificaciones_push: false };
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok(preferences),
      ok(preferences),
      { data: null, error: { code: 'PGRST116', message: 'not found' } },
    ]);

    await expect(notificationService.actualizarPreferencias('profile-1', 'pasajero', {
      notificaciones_push: false,
    })).resolves.toEqual(preferences);
    await expect(notificationService.obtenerPreferencias('profile-1')).resolves.toEqual(preferences);
    await expect(notificationService.obtenerPreferencias('profile-2')).resolves.toBeNull();
    expect(postgrest.calls).toContainEqual({
      table: 'preferencias_notificacion',
      method: 'upsert',
      args: [
        { perfil_id: 'profile-1', tipo_usuario: 'pasajero', notificaciones_push: false },
        { onConflict: 'perfil_id' },
      ],
    });

    queuePostgrestResponses(supabaseMock, [failed('preferences query failed')]);
    await expect(notificationService.obtenerPreferencias('profile-1')).rejects.toThrow('preferences query failed');
  });

  it('detecta el dispositivo y selecciona mensaje según tipo y rol con fallback', () => {
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla Android' });
    expect(notificationService.detectarTipoDispositivo()).toBe('android');
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla iPhone' });
    expect(notificationService.detectarTipoDispositivo()).toBe('ios');
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: 'Mozilla Desktop' });
    expect(notificationService.detectarTipoDispositivo()).toBe('web');

    expect(notificationService.obtenerMensajePorTipo('chofer_asignado', 'pasajero').titulo)
      .toBe('Chofer asignado');
    expect(notificationService.obtenerMensajePorTipo('nueva_solicitud', 'chofer').titulo)
      .toBe('¡Nueva solicitud!');
    expect(notificationService.obtenerMensajePorTipo('nuevo_pedido', 'comercio').titulo)
      .toBe('¡Nuevo pedido!');
    expect(notificationService.obtenerMensajePorTipo('nueva_asignacion', 'repartidor').titulo)
      .toBe('Nueva asignación');
    expect(notificationService.obtenerMensajePorTipo('unknown', 'soporte'))
      .toEqual({ titulo: 'Notificación', cuerpo: 'Tienes una notificación' });
  });
});
