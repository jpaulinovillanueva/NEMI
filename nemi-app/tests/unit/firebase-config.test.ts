import { beforeEach, describe, expect, it, vi } from 'vitest';

const firebaseMocks = vi.hoisted(() => ({
  getApps: vi.fn(),
  getApp: vi.fn(),
  initializeApp: vi.fn(),
  getMessaging: vi.fn(),
  isSupported: vi.fn(),
  getToken: vi.fn(),
  onMessage: vi.fn(),
}));

vi.mock('firebase/app', () => ({
  getApps: firebaseMocks.getApps,
  getApp: firebaseMocks.getApp,
  initializeApp: firebaseMocks.initializeApp,
}));

vi.mock('firebase/messaging', () => ({
  getMessaging: firebaseMocks.getMessaging,
  isSupported: firebaseMocks.isSupported,
  getToken: firebaseMocks.getToken,
  onMessage: firebaseMocks.onMessage,
}));

const requiredEnv = {
  VITE_FIREBASE_API_KEY: 'synthetic-api-key',
  VITE_FIREBASE_AUTH_DOMAIN: 'nemi.test',
  VITE_FIREBASE_PROJECT_ID: 'nemi-test',
  VITE_FIREBASE_STORAGE_BUCKET: 'nemi-test.appspot.com',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '123456789',
  VITE_FIREBASE_APP_ID: '1:123456789:web:test',
  VITE_FIREBASE_VAPID_KEY: 'synthetic-vapid-key',
};

async function loadFirebaseConfig() {
  vi.resetModules();
  return import('../../src/config/firebase');
}

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  firebaseMocks.getApps.mockReturnValue([]);
  firebaseMocks.initializeApp.mockReturnValue({ name: 'local-test-app' });
  firebaseMocks.getApp.mockReturnValue({ name: 'existing-test-app' });
  firebaseMocks.getMessaging.mockReturnValue({ name: 'mock-messaging' });
  firebaseMocks.isSupported.mockResolvedValue(true);
  firebaseMocks.getToken.mockResolvedValue('synthetic-token');
  firebaseMocks.onMessage.mockReturnValue(vi.fn());
});

describe('configuración Firebase Messaging local', () => {
  it('desactiva Firebase en modo de pruebas y no inicializa servicios', async () => {
    vi.stubEnv('VITE_NEMI_TEST_MODE', 'true');
    Object.entries(requiredEnv).forEach(([key, value]) => vi.stubEnv(key, value));
    const firebase = await loadFirebaseConfig();

    expect(firebase.isFirebaseMessagingConfigured()).toBe(false);
    const cleanup = await firebase.handlePushNotification(vi.fn());
    expect(firebaseMocks.getMessaging).not.toHaveBeenCalled();
    expect(firebaseMocks.onMessage).not.toHaveBeenCalled();
    expect(cleanup()).toBeUndefined();
    await expect(firebase.getFirebaseMessagingToken()).rejects.toThrow('Firebase Messaging no está configurado.');
  });

  it('reporta configuración ausente y no importa mensajería al obtener token', async () => {
    Object.keys(requiredEnv).forEach(key => vi.stubEnv(key, ''));
    const firebase = await loadFirebaseConfig();
    expect(firebase.isFirebaseMessagingConfigured()).toBe(false);
    await expect(firebase.getFirebaseMessagingToken()).rejects.toThrow('Firebase Messaging no está configurado.');
    expect(firebaseMocks.getMessaging).not.toHaveBeenCalled();
  });

  it('retorna no soportado si falta ventana, Notification o service worker', async () => {
    const firebase = await loadFirebaseConfig();

    vi.stubGlobal('window', undefined);
    expect(await firebase.isFirebaseMessagingSupported()).toBe(false);

    vi.stubGlobal('window', {});
    expect(await firebase.isFirebaseMessagingSupported()).toBe(false);

    vi.stubGlobal('window', { Notification: class Notification {} });
    vi.stubGlobal('navigator', {});
    expect(await firebase.isFirebaseMessagingSupported()).toBe(false);
    expect(firebaseMocks.isSupported).not.toHaveBeenCalled();
  });

  it('obtiene token local con configuración sintética e inicializa la app una sola vez', async () => {
    Object.entries(requiredEnv).forEach(([key, value]) => vi.stubEnv(key, value));
    const firebase = await loadFirebaseConfig();

    expect(firebase.isFirebaseMessagingConfigured()).toBe(true);
    await expect(firebase.getFirebaseMessagingToken()).resolves.toBe('synthetic-token');
    expect(firebaseMocks.initializeApp).toHaveBeenCalledOnce();
    expect(firebaseMocks.getToken).toHaveBeenCalledWith(
      { name: 'mock-messaging' },
      { vapidKey: requiredEnv.VITE_FIREBASE_VAPID_KEY },
    );
  });

  it('suscribe el callback cuando el navegador soporta push y permite limpiar la suscripción', async () => {
    Object.entries(requiredEnv).forEach(([key, value]) => vi.stubEnv(key, value));
    vi.stubGlobal('window', { Notification: class Notification {} });
    vi.stubGlobal('navigator', { serviceWorker: {} });
    firebaseMocks.getApps.mockReturnValue([{ name: 'existing-test-app' }]);
    const firebase = await loadFirebaseConfig();
    const callback = vi.fn();
    const unsubscribe = vi.fn();
    firebaseMocks.onMessage.mockReturnValue(unsubscribe);

    const cleanup = await firebase.handlePushNotification(callback);
    expect(firebaseMocks.isSupported).toHaveBeenCalledOnce();
    expect(firebaseMocks.getApp).toHaveBeenCalledOnce();
    expect(firebaseMocks.onMessage).toHaveBeenCalledWith({ name: 'mock-messaging' }, callback);
    expect(cleanup).toBe(unsubscribe);
  });
});
