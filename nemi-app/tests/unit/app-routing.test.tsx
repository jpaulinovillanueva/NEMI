import { act, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore, useNotificacionStore } from '../../src/stores';
import type { Perfil } from '../../src/types/database';

const { hooksMock, authServiceMock, notificationServiceMock, offlineMock, syncMock } = vi.hoisted(() => ({
  hooksMock: {
    useAuth: vi.fn(),
  },
  authServiceMock: {
    obtenerPerfil: vi.fn(),
    obtenerSesionRecuperacion: vi.fn(),
  },
  notificationServiceMock: {
    inicializarNotificaciones: vi.fn(),
    obtenerHistorial: vi.fn(),
    obtenerEstadoPermisoNavegador: vi.fn(() => 'no_disponible'),
    obtenerHistorialLocal: vi.fn(() => []),
    solicitarPermisoNavegador: vi.fn(),
    marcarAvisoLocalComoLeido: vi.fn(),
  },
  offlineMock: {
    inicializar: vi.fn(),
  },
  syncMock: {
    iniciar: vi.fn(),
    detener: vi.fn(),
  },
}));

vi.mock('../../src/hooks', () => hooksMock);
vi.mock('../../src/services/auth', () => ({ authService: authServiceMock }));
vi.mock('../../src/services/notifications/notification', () => ({ notificationService: notificationServiceMock }));
vi.mock('../../src/services/offline/database', () => ({ offlineDb: offlineMock }));
vi.mock('../../src/services/sync', () => ({ syncManager: syncMock }));
vi.mock('../../src/components/pasajero/Dashboard', () => ({
  PasajeroDashboard: () => <p>Dashboard pasajero de prueba</p>,
}));

import App from '../../src/App';

const profile: Perfil = {
  id: 'app-user-1',
  email: 'pasajero@nemi.test',
  tipo_usuario: 'pasajero',
  nombre: 'Pasajero local',
  telefono: '5550100',
  foto_perfil: null,
  activo: true,
  region_id: 'region-jona',
  creado_en: '2026-01-01T00:00:00Z',
  actualizado_en: '2026-01-01T00:00:00Z',
};

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState({}, '', '/login');
  useAuthStore.getState().limpiar();
  useNotificacionStore.getState().limpiar();
  hooksMock.useAuth.mockReturnValue({ usuario: null, cargando: false });
  notificationServiceMock.inicializarNotificaciones.mockResolvedValue({ estado: 'activo' });
  notificationServiceMock.obtenerHistorial.mockResolvedValue([]);
  authServiceMock.obtenerSesionRecuperacion.mockResolvedValue(null);
});

describe('App', () => {
  it('muestra el estado inicial y carga las rutas públicas', async () => {
    hooksMock.useAuth.mockReturnValue({ usuario: null, cargando: true });
    const { rerender, unmount } = render(<App />);
    expect(screen.getByRole('status')).toHaveTextContent('Iniciando Nemi...');

    hooksMock.useAuth.mockReturnValue({ usuario: null, cargando: false });
    rerender(<App />);
    expect(await screen.findByRole('heading', { name: 'Nemi' })).toBeInTheDocument();
    expect(offlineMock.inicializar).toHaveBeenCalledOnce();
    expect(syncMock.iniciar).toHaveBeenCalledOnce();
    unmount();
    expect(syncMock.detener).toHaveBeenCalledOnce();
  });

  it('mantiene accesibles las rutas públicas de recuperación de contraseña', async () => {
    window.history.replaceState({}, '', '/recuperar-contrasena');
    const { unmount } = render(<App />);
    expect(await screen.findByRole('heading', { name: 'Recupera tu contraseña' })).toBeInTheDocument();

    unmount();
    window.history.replaceState({}, '', '/nueva-contrasena');
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent('El enlace venció o no es válido');
  });

  it('hidrata perfil, inicializa notificaciones y redirige al dashboard del rol', async () => {
    hooksMock.useAuth.mockReturnValue({ usuario: { id: profile.id }, cargando: false });
    authServiceMock.obtenerPerfil.mockResolvedValue(profile);
    notificationServiceMock.obtenerHistorial.mockResolvedValue([{
      id: 'notice-1',
      leida: false,
    }]);
    window.history.replaceState({}, '', '/');

    render(<App />);

    await waitFor(() => expect(useAuthStore.getState().perfil).toEqual(profile));
    expect(await screen.findByText('Dashboard pasajero de prueba')).toBeInTheDocument();
    expect(useAuthStore.getState().regionId).toBe(profile.region_id);
    expect(notificationServiceMock.inicializarNotificaciones).toHaveBeenCalledWith(profile.id);
    expect(notificationServiceMock.obtenerHistorial).toHaveBeenCalledWith(profile.id, 20);
    expect(useNotificacionStore.getState().notificaciones).toHaveLength(1);
    expect(offlineMock.inicializar).toHaveBeenCalledOnce();
    expect(syncMock.iniciar).toHaveBeenCalledOnce();
  });

  it('limpia el perfil y las notificaciones al cerrar sesión sin reiniciar el sincronizador', async () => {
    hooksMock.useAuth.mockReturnValue({ usuario: { id: profile.id }, cargando: false });
    authServiceMock.obtenerPerfil.mockResolvedValue(profile);
    const { rerender } = render(<App />);
    await waitFor(() => expect(useAuthStore.getState().perfil).toEqual(profile));
    await waitFor(() => expect(useNotificacionStore.getState().notificaciones).toHaveLength(0));

    act(() => useNotificacionStore.getState().agregarNotificacion({ id: 'notice-1', leida: false }));
    hooksMock.useAuth.mockReturnValue({ usuario: null, cargando: false });
    rerender(<App />);

    await waitFor(() => expect(useAuthStore.getState().perfil).toBeNull());
    await waitFor(() => expect(useNotificacionStore.getState().notificaciones).toEqual([]));
    expect(syncMock.iniciar).toHaveBeenCalledOnce();
  });

  it('conserva el error cuando no logra cargar el perfil', async () => {
    const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    hooksMock.useAuth.mockReturnValue({ usuario: { id: profile.id }, cargando: false });
    authServiceMock.obtenerPerfil.mockRejectedValue(new Error('perfil no disponible'));
    window.history.replaceState({}, '', '/');
    render(<App />);

    await waitFor(() => expect(useAuthStore.getState().error).toBe('perfil no disponible'));
    expect(notificationServiceMock.inicializarNotificaciones).not.toHaveBeenCalled();
    expect(logError).toHaveBeenCalled();
    logError.mockRestore();
  });
});
