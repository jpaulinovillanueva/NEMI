import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../../src/config/supabase', () => ({ supabase: {} }));

import {
  createNotificationInitializer,
  type NotificationInitialization,
} from '../../src/services/notifications/notification';

function createDependencies() {
  return {
    isLocalTestMode: vi.fn(() => false),
    isConfigured: vi.fn(() => true),
    hasSession: vi.fn(async () => true),
    isSupported: vi.fn(async () => true),
    getPermission: vi.fn(() => 'granted' as NotificationPermission),
    requestPermission: vi.fn(async () => 'granted' as NotificationPermission),
    getToken: vi.fn(async () => 'synthetic-fcm-token'),
    registerToken: vi.fn(async () => undefined),
    getDeviceType: vi.fn(() => 'web' as const),
  };
}

describe('Inicialización productiva de notificaciones', () => {
  let dependencies: ReturnType<typeof createDependencies>;

  beforeEach(() => {
    dependencies = createDependencies();
  });

  it('devuelve no_configurado en modo local/test sin consultar Firebase', async () => {
    dependencies.isLocalTestMode.mockReturnValue(true);
    const service = createNotificationInitializer(dependencies);

    await expect(service.inicializarNotificaciones('profile-1'))
      .resolves.toEqual<NotificationInitialization>({ estado: 'no_configurado' });
    expect(dependencies.isSupported).not.toHaveBeenCalled();
    expect(dependencies.getToken).not.toHaveBeenCalled();
    expect(dependencies.registerToken).not.toHaveBeenCalled();
  });

  it('devuelve no_configurado si faltan valores de Firebase', async () => {
    dependencies.isConfigured.mockReturnValue(false);
    const service = createNotificationInitializer(dependencies);

    await expect(service.inicializarNotificaciones('profile-1'))
      .resolves.toEqual({ estado: 'no_configurado' });
    expect(dependencies.getToken).not.toHaveBeenCalled();
  });

  it('devuelve no_soportado cuando el navegador no soporta messaging', async () => {
    dependencies.isSupported.mockResolvedValue(false);
    const service = createNotificationInitializer(dependencies);

    await expect(service.inicializarNotificaciones('profile-1'))
      .resolves.toEqual({ estado: 'no_soportado' });
    expect(dependencies.getToken).not.toHaveBeenCalled();
  });

  it('devuelve permiso_pendiente sin mostrar un prompt durante el login', async () => {
    dependencies.getPermission.mockReturnValue('default');
    const service = createNotificationInitializer(dependencies);

    await expect(service.inicializarNotificaciones('profile-1'))
      .resolves.toEqual({ estado: 'permiso_pendiente' });
    expect(dependencies.requestPermission).not.toHaveBeenCalled();
    expect(dependencies.registerToken).not.toHaveBeenCalled();
  });

  it('registra el token y devuelve activo cuando permiso y messaging están disponibles', async () => {
    const service = createNotificationInitializer(dependencies);

    await expect(service.inicializarNotificaciones('profile-1'))
      .resolves.toEqual({ estado: 'activo' });
    expect(dependencies.registerToken).toHaveBeenCalledWith(
      'profile-1',
      'synthetic-fcm-token',
      'web',
    );
  });

  it('clasifica errores permanentes y recuperables sin bloquear el llamador', async () => {
    dependencies.registerToken.mockRejectedValue(new Error('local database unavailable'));
    const service = createNotificationInitializer(dependencies);

    await expect(service.inicializarNotificaciones('profile-1'))
      .resolves.toEqual({ estado: 'error_definitivo', mensaje: 'local database unavailable' });

    dependencies.registerToken.mockRejectedValueOnce(new TypeError('network unavailable'));
    await expect(service.inicializarNotificaciones('profile-1'))
      .resolves.toEqual({ estado: 'error_recuperable', mensaje: 'network unavailable' });
  });

  it('solicita permiso solo a través de la acción explícita del usuario', async () => {
    dependencies.getPermission.mockReturnValue('default');
    dependencies.requestPermission.mockImplementation(async () => {
      dependencies.getPermission.mockReturnValue('granted');
      return 'granted';
    });
    const service = createNotificationInitializer(dependencies);

    await expect(service.solicitarPermisoYActivar('profile-1'))
      .resolves.toEqual({ estado: 'activo' });
    expect(dependencies.requestPermission).toHaveBeenCalledOnce();
    expect(dependencies.registerToken).toHaveBeenCalledOnce();
  });

  it('no solicita permiso ni token cuando falta sesión o el navegador no ofrece permiso', async () => {
    dependencies.hasSession.mockResolvedValue(false);
    dependencies.getPermission.mockReturnValue(null);
    const service = createNotificationInitializer(dependencies);

    await expect(service.inicializarNotificaciones('profile-1')).resolves.toEqual({
      estado: 'error_definitivo',
      mensaje: 'Se requiere una sesión autenticada.',
    });
    await expect(service.solicitarPermisoYActivar('profile-1')).resolves.toEqual({
      estado: 'error_definitivo',
      mensaje: 'Se requiere una sesión autenticada.',
    });
    expect(dependencies.requestPermission).not.toHaveBeenCalled();
    expect(dependencies.getToken).not.toHaveBeenCalled();

    dependencies.hasSession.mockResolvedValue(true);
    await expect(service.inicializarNotificaciones('profile-1')).resolves.toEqual({ estado: 'no_soportado' });
  });

  it('trata permisos denegados y tokens vacíos como estados definitivos', async () => {
    dependencies.getPermission.mockReturnValue('denied');
    const service = createNotificationInitializer(dependencies);
    await expect(service.inicializarNotificaciones('profile-1')).resolves.toMatchObject({
      estado: 'error_definitivo',
      mensaje: 'El permiso de notificaciones fue denegado.',
    });

    dependencies.getPermission.mockReturnValue('granted');
    dependencies.getToken.mockResolvedValue('   ');
    await expect(service.inicializarNotificaciones('profile-1')).resolves.toMatchObject({
      estado: 'error_definitivo',
      mensaje: 'Firebase no devolvió un token de dispositivo válido.',
    });
  });

  it('clasifica 5xx como recuperable y conserva no_configurado en modo local', async () => {
    dependencies.registerToken.mockRejectedValue({ message: 'service unavailable', status: 503 });
    const service = createNotificationInitializer(dependencies);
    await expect(service.inicializarNotificaciones('profile-1')).resolves.toEqual({
      estado: 'error_recuperable',
      mensaje: 'service unavailable',
    });

    dependencies.isLocalTestMode.mockReturnValue(true);
    await expect(service.solicitarPermisoYActivar('profile-1')).resolves.toEqual({ estado: 'no_configurado' });
  });

  it('muestra la denegación del permiso solicitado explícitamente', async () => {
    dependencies.getPermission.mockReturnValue('default');
    dependencies.requestPermission.mockResolvedValue('denied');
    const service = createNotificationInitializer(dependencies);

    await expect(service.solicitarPermisoYActivar('profile-1')).resolves.toEqual({
      estado: 'error_definitivo',
      mensaje: 'El permiso de notificaciones fue denegado.',
    });
  });

  it('reporta soporte y permisos ausentes, y clasifica errores al pedir permiso', async () => {
    const service = createNotificationInitializer(dependencies);
    dependencies.isSupported.mockResolvedValue(false);
    await expect(service.solicitarPermisoYActivar('profile-1'))
      .resolves.toEqual({ estado: 'no_soportado' });

    dependencies.isSupported.mockResolvedValue(true);
    dependencies.getPermission.mockReturnValue(null);
    await expect(service.solicitarPermisoYActivar('profile-1'))
      .resolves.toEqual({ estado: 'no_soportado' });

    dependencies.getPermission.mockReturnValue('default');
    dependencies.requestPermission.mockRejectedValue(new TypeError('permission request timeout'));
    await expect(service.solicitarPermisoYActivar('profile-1')).resolves.toEqual({
      estado: 'error_recuperable',
      mensaje: 'permission request timeout',
    });
  });

  it('usa mensaje seguro para errores desconocidos y clasifica límites temporales', async () => {
    dependencies.registerToken.mockRejectedValueOnce('opaque failure');
    const service = createNotificationInitializer(dependencies);
    await expect(service.inicializarNotificaciones('profile-1')).resolves.toEqual({
      estado: 'error_definitivo',
      mensaje: 'Error desconocido al activar notificaciones.',
    });

    dependencies.registerToken.mockRejectedValueOnce({ status: 429 });
    await expect(service.inicializarNotificaciones('profile-1')).resolves.toEqual({
      estado: 'error_recuperable',
      mensaje: 'Error desconocido al activar notificaciones.',
    });
  });
});
