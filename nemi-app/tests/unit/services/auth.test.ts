import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { supabaseMock } = vi.hoisted(() => ({
  supabaseMock: {
    from: vi.fn(),
    auth: {
      signUp: vi.fn(),
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
      getUser: vi.fn(),
      getSession: vi.fn(),
      resetPasswordForEmail: vi.fn(),
      updateUser: vi.fn(),
    },
    storage: { from: vi.fn() },
  },
}));

vi.mock('../../../src/config/supabase', () => ({ supabase: supabaseMock }));

import { authService } from '../../../src/services/auth';
import { useAuthStore, useNotificacionStore, useUbicacionStore, useViajeStore } from '../../../src/stores';
import { queuePostgrestResponses } from '../../helpers/postgrest-mock';

const user = { id: 'auth-user-1', email: 'passenger@nemi.test' };
const session = { access_token: 'test-access-token', refresh_token: 'test-refresh-token', user };
const profile = {
  id: user.id,
  email: user.email,
  nombre: 'Pasajero Uno',
  telefono: '5550101',
  tipo_usuario: 'pasajero' as const,
  region_id: 'region-jona',
  foto_perfil: null,
  activo: true,
  creado_en: '2026-01-01T00:00:00Z',
  actualizado_en: '2026-01-01T00:00:00Z',
};

const ok = (data: unknown = null) => ({ data, error: null });
const failed = (message: string, code = 'XX000') => ({ data: null, error: { message, code } });

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  useAuthStore.getState().limpiar();
  useViajeStore.getState().limpiar();
  useUbicacionStore.setState({ ubicacion: null, rastreando: false, error: null });
  useNotificacionStore.getState().limpiar();
});

describe('authService', () => {
  it.each(['pasajero', 'chofer', 'comercio', 'repartidor'] as const)(
    'solicita registro público completo para %s sin insertar el perfil desde el cliente',
    async (role) => {
      const datosComercio = role === 'comercio'
        ? {
          nombre_establecimiento: 'Tienda del Pueblo',
          lat: 18.7,
          lng: -98.9,
          direccion_local: 'Frente a la plaza',
          horario_apertura: '09:00',
          horario_cierre: '18:00',
        }
        : undefined;
      supabaseMock.auth.signUp.mockResolvedValue({ data: { user, session }, error: null });

      await expect(authService.registrarse(
        user.email,
        'synthetic-password',
        'Pasajero Uno',
        '5550101',
        role,
        'region-dinamica',
        null,
        datosComercio,
      )).resolves.toEqual({ user, session });

      expect(supabaseMock.auth.signUp).toHaveBeenCalledWith({
        email: user.email,
        password: 'synthetic-password',
        options: {
          data: {
            full_name: 'Pasajero Uno',
            phone: '5550101',
            user_type: role,
            region_id: 'region-dinamica',
            zona_habitual_id: null,
            nemi_public_signup: true,
            ...(datosComercio ? { comercio: datosComercio } : {}),
          },
        },
      });
      expect(supabaseMock.from).not.toHaveBeenCalled();
    },
  );

  it.each(['soporte', 'admin', 'unexpected'])(
    'rechaza el registro con rol privilegiado o inválido (%s) antes de llamar Auth',
    async (role) => {
      await expect(authService.registrarse(
        user.email,
        'synthetic-password',
        'Pasajero Uno',
        '5550101',
        role,
        'region-jona',
      )).rejects.toThrow('Rol no permitido para registro público');

      expect(supabaseMock.auth.signUp).not.toHaveBeenCalled();
      expect(supabaseMock.from).not.toHaveBeenCalled();
    },
  );

  it('propaga el fallo de signUp y no crea un perfil huérfano', async () => {
    supabaseMock.auth.signUp.mockResolvedValue({ data: { user: null }, error: new Error('network down') });

    await expect(authService.registrarse(
      user.email,
      'synthetic-password',
      'Pasajero Uno',
      '5550101',
      'pasajero',
      'region-jona',
    )).rejects.toThrow('network down');

    expect(supabaseMock.from).not.toHaveBeenCalled();
  });

  it('no intenta registrar un comercio sin datos obligatorios ni agrega datos de comercio a otro rol', async () => {
    await expect(authService.registrarse(
      user.email,
      'synthetic-password',
      'Comercio Uno',
      '5550101',
      'comercio',
      'region-dinamica',
    )).rejects.toThrow('Completa los datos del comercio para continuar');

    await expect(authService.registrarse(
      user.email,
      'synthetic-password',
      'Pasajero Uno',
      '5550101',
      'pasajero',
      'region-dinamica',
      null,
      {
        nombre_establecimiento: 'Tienda del Pueblo',
        lat: 18.7,
        lng: -98.9,
        direccion_local: 'Frente a la plaza',
        horario_apertura: '09:00',
        horario_cierre: '18:00',
      },
    )).rejects.toThrow('Los datos del comercio solo se permiten al registrar un comercio');

    expect(supabaseMock.auth.signUp).not.toHaveBeenCalled();
    expect(supabaseMock.from).not.toHaveBeenCalled();
  });

  it('propaga errores de Auth y de inicio de sesión', async () => {
    supabaseMock.auth.signUp.mockResolvedValue({ data: { user: null, session: null }, error: new Error('signup failed') });
    await expect(authService.registrarse(
      user.email,
      'synthetic-password',
      'Pasajero Uno',
      '5550101',
      'pasajero',
      'region-dinamica',
    )).rejects.toThrow('signup failed');
    expect(supabaseMock.from).not.toHaveBeenCalled();

    const credentialsError = new Error('Invalid login credentials');
    supabaseMock.auth.signInWithPassword.mockResolvedValue({ data: null, error: credentialsError });
    await expect(authService.iniciarSesion(user.email, 'wrong-password')).rejects.toBe(credentialsError);
  });

  it('envía recuperación al callback indicado y propaga fallos', async () => {
    supabaseMock.auth.resetPasswordForEmail.mockResolvedValue({ error: null });
    await expect(authService.solicitarRecuperacion(
      user.email,
      'http://localhost:5173/nueva-contrasena',
    )).resolves.toBeUndefined();
    expect(supabaseMock.auth.resetPasswordForEmail).toHaveBeenCalledWith(
      user.email,
      { redirectTo: 'http://localhost:5173/nueva-contrasena' },
    );

    const error = new Error('request failed');
    supabaseMock.auth.resetPasswordForEmail.mockResolvedValue({ error });
    await expect(authService.solicitarRecuperacion(user.email, 'http://localhost:5173/nueva-contrasena'))
      .rejects.toBe(error);
  });

  it('consulta la sesión y actualiza la contraseña mediante Auth', async () => {
    const session = { user };
    supabaseMock.auth.getSession.mockResolvedValue({ data: { session }, error: null });
    supabaseMock.auth.updateUser.mockResolvedValue({ data: { user }, error: null });

    await expect(authService.obtenerSesionRecuperacion()).resolves.toBe(session);
    await expect(authService.actualizarContrasena('new-synthetic-password')).resolves.toEqual({ user });
    expect(supabaseMock.auth.updateUser).toHaveBeenCalledWith({ password: 'new-synthetic-password' });
  });

  it('recupera y devuelve el usuario y el perfil autenticados', async () => {
    supabaseMock.auth.getUser.mockResolvedValue({ data: { user }, error: null });
    const postgrest = queuePostgrestResponses(supabaseMock, [ok(profile)]);

    await expect(authService.obtenerUsuarioActual()).resolves.toEqual(user);
    await expect(authService.obtenerPerfil(user.id)).resolves.toEqual(profile);
    expect(postgrest.calls).toContainEqual({ table: 'perfiles', method: 'eq', args: ['id', user.id] });
  });

  it('expone errores de recuperación de sesión y perfil inexistente', async () => {
    supabaseMock.auth.getUser.mockResolvedValue({ data: { user: null }, error: new Error('session expired') });
    await expect(authService.obtenerUsuarioActual()).rejects.toThrow('session expired');

    queuePostgrestResponses(supabaseMock, [failed('profile not found', 'PGRST116')]);
    await expect(authService.obtenerPerfil(user.id)).rejects.toThrow('profile not found');
  });

  it('permite actualizar datos de perfil no privilegiados', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [ok([{ nombre: 'Nombre actualizado' }])]);

    await expect(authService.actualizarPerfil(user.id, { nombre: 'Nombre actualizado', telefono: '5550199' }))
      .resolves.toEqual([{ nombre: 'Nombre actualizado' }]);

    expect(postgrest.calls).toContainEqual({
      table: 'perfiles',
      method: 'update',
      args: [{ nombre: 'Nombre actualizado', telefono: '5550199' }],
    });
  });

  it('rechaza mutaciones de rol, región o campos no permitidos', async () => {
    await expect(authService.actualizarPerfil(user.id, { tipo_usuario: 'admin' } as never))
      .rejects.toThrow('El perfil solo permite actualizar nombre, teléfono o foto');
    await expect(authService.actualizarPerfil(user.id, { region_id: 'privileged-region' } as never))
      .rejects.toThrow('El perfil solo permite actualizar nombre, teléfono o foto');

    expect(supabaseMock.from).not.toHaveBeenCalled();
  });

  it('cierra sesión y limpia el estado sensible de usuario solo después de cerrar Auth', async () => {
    useAuthStore.getState().setUsuario(user);
    useAuthStore.getState().setPerfil(profile);
    useAuthStore.getState().setTipoUsuario('pasajero');
    useAuthStore.getState().setRegionId('region-jona');
    useViajeStore.getState().setSolicitudActiva({ id: 'request-1' });
    useUbicacionStore.getState().setUbicacion({ lat: 18.7, lng: -98.9 });
    useNotificacionStore.getState().agregarNotificacion({ id: 'notice-1', leida: false });
    supabaseMock.auth.signOut.mockResolvedValue({ error: null });

    await authService.cerrarSesion();

    expect(useAuthStore.getState()).toMatchObject({
      usuario: null,
      perfil: null,
      tipoUsuario: null,
      regionId: null,
    });
    expect(useViajeStore.getState().solicitudActiva).toBeNull();
    expect(useUbicacionStore.getState().ubicacion).toBeNull();
    expect(useNotificacionStore.getState().notificaciones).toEqual([]);
  });

  it('mantiene el estado local si Supabase no confirmó el cierre de sesión', async () => {
    useAuthStore.getState().setUsuario(user);
    const error = new Error('sign out unavailable');
    supabaseMock.auth.signOut.mockResolvedValue({ error });

    await expect(authService.cerrarSesion()).rejects.toBe(error);
    expect(useAuthStore.getState().usuario).toEqual(user);
  });
});
