import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { authServiceMock, supabaseMock } = vi.hoisted(() => ({
  authServiceMock: {
    iniciarSesion: vi.fn(),
    obtenerPerfil: vi.fn(),
    registrarse: vi.fn(),
  },
  supabaseMock: {
    from: vi.fn(),
  },
}));

vi.mock('../../src/services/auth', () => ({ authService: authServiceMock }));
vi.mock('../../src/config/supabase', () => ({ supabase: supabaseMock }));

import { InicioSesion } from '../../src/components/auth/InicioSesion';
import { RegistroForm } from '../../src/components/auth/RegistroForm';
import {
  useAuthStore,
  useNotificacionStore,
  useUbicacionStore,
  useViajeStore,
} from '../../src/stores';
import type { Perfil } from '../../src/types/database';

const profile: Perfil = {
  id: 'auth-user-1',
  email: 'pasajero@nemi.test',
  tipo_usuario: 'pasajero',
  nombre: 'Pasajero Prueba',
  telefono: '5550100',
  foto_perfil: null,
  activo: true,
  region_id: 'region-jona',
  creado_en: '2026-01-01T00:00:00Z',
  actualizado_en: '2026-01-01T00:00:00Z',
};

function CurrentPath() {
  const location = useLocation();
  return <output data-testid="current-path">{location.pathname}</output>;
}

function renderAt(path: string, page: ReactNode) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <CurrentPath />
      <Routes>
        <Route path={path} element={page} />
        <Route path="*" element={<p>Ruta destino</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  supabaseMock.from.mockImplementation((table: string) => {
    const data = table === 'regiones'
      ? [{ id: 'region-jona', nombre: 'Jonacatepec', estado: 'Morelos' }]
      : [{ id: 'zone-centro', nombre: 'Centro' }];
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      order: vi.fn().mockResolvedValue({ data, error: null }),
    };
    return query;
  });
  useAuthStore.getState().limpiar();
  useNotificacionStore.getState().limpiar();
  useViajeStore.getState().limpiar();
  useUbicacionStore.setState({ ubicacion: null, rastreando: false, error: null });
});

describe('InicioSesion y RegistroForm con stores y servicios aislados', () => {
  it('inicia sesión, hidrata perfil y navega al dashboard del rol', async () => {
    const user = userEvent.setup();
    authServiceMock.iniciarSesion.mockResolvedValue({ user: { id: profile.id } });
    authServiceMock.obtenerPerfil.mockResolvedValue(profile);
    renderAt('/login', <InicioSesion />);

    await user.type(screen.getByLabelText('Correo electrónico'), profile.email);
    await user.type(screen.getByLabelText('Contraseña'), 'synthetic-password');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    await waitFor(() => expect(screen.getByTestId('current-path')).toHaveTextContent('/pasajero/dashboard'));
    expect(authServiceMock.iniciarSesion).toHaveBeenCalledWith(profile.email, 'synthetic-password');
    expect(authServiceMock.obtenerPerfil).toHaveBeenCalledWith(profile.id);
    expect(useAuthStore.getState()).toMatchObject({
      usuario: { id: profile.id },
      perfil: { id: profile.id },
      tipoUsuario: 'pasajero',
      regionId: profile.region_id,
      error: null,
    });
  });

  it('mantiene el botón bloqueado durante login y muestra errores recuperables', async () => {
    const user = userEvent.setup();
    let rejectLogin!: (error: Error) => void;
    authServiceMock.iniciarSesion.mockReturnValue(new Promise((_, reject) => { rejectLogin = reject; }));
    renderAt('/login', <InicioSesion />);

    await user.type(screen.getByLabelText('Correo electrónico'), profile.email);
    await user.type(screen.getByLabelText('Contraseña'), 'bad-password');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    const pendingButton = screen.getByRole('button', { name: 'Iniciando sesión...' });
    expect(pendingButton).toBeDisabled();
    rejectLogin(new Error('Credenciales inválidas'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Credenciales inválidas');
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeEnabled();
  });

  it('presenta error si Auth no devuelve usuario y no consulta perfil', async () => {
    const user = userEvent.setup();
    authServiceMock.iniciarSesion.mockResolvedValue({ user: null });
    renderAt('/login', <InicioSesion />);

    await user.type(screen.getByLabelText('Correo electrónico'), profile.email);
    await user.type(screen.getByLabelText('Contraseña'), 'synthetic-password');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Supabase Auth no devolvió un usuario.');
    expect(authServiceMock.obtenerPerfil).not.toHaveBeenCalled();
  });

  it.each([
    ['pasajero', '/pasajero/dashboard'],
    ['chofer', '/chofer/dashboard'],
    ['comercio', '/comercio/dashboard'],
    ['repartidor', '/repartidor/dashboard'],
  ] as const)('registra %s y llega a su panel real', async (role, expectedPath) => {
    const user = userEvent.setup();
    const registeredUser = { id: 'new-user-1' };
    const email = `${role}@nemi.test`;
    const name = `${role} local`;
    const registeredProfile = { ...profile, id: registeredUser.id, tipo_usuario: role };
    authServiceMock.registrarse.mockResolvedValue({ user: registeredUser });
    authServiceMock.obtenerPerfil.mockResolvedValue(registeredProfile);
    renderAt('/registro', <RegistroForm />);

    await screen.findByRole('option', { name: 'Jonacatepec, Morelos' });
    await user.type(screen.getByPlaceholderText('Tu nombre'), name);
    await user.type(screen.getByPlaceholderText('tu@correo.com'), email);
    await user.type(screen.getByPlaceholderText('+52 ...'), '5550101');
    await user.type(screen.getByPlaceholderText('••••••••'), 'synthetic-password');
    await user.selectOptions(screen.getAllByRole('combobox')[0], role);
    await user.click(screen.getByRole('button', { name: 'Registrarse' }));

    await waitFor(() => expect(screen.getByTestId('current-path')).toHaveTextContent(expectedPath));
    expect(screen.getByTestId('current-path').textContent).not.toMatch(/^\/dashboard\//);
    expect(authServiceMock.registrarse).toHaveBeenCalledWith(
      email,
      'synthetic-password',
      name,
      '5550101',
      role,
      'region-jona',
      null,
    );
    expect(useAuthStore.getState()).toMatchObject({
      usuario: registeredUser,
      perfil: registeredProfile,
      error: null,
    });
  });

  it('usa el rol guardado en el perfil aunque difiera de lo elegido en el formulario', async () => {
    const user = userEvent.setup();
    const registeredUser = { id: 'new-user-2' };
    const registeredProfile = { ...profile, id: registeredUser.id, tipo_usuario: 'repartidor' as const };
    authServiceMock.registrarse.mockResolvedValue({ user: registeredUser });
    authServiceMock.obtenerPerfil.mockResolvedValue(registeredProfile);
    renderAt('/registro', <RegistroForm />);

    await screen.findByRole('option', { name: 'Jonacatepec, Morelos' });
    await user.type(screen.getByPlaceholderText('Tu nombre'), 'Pasajero local');
    await user.type(screen.getByPlaceholderText('tu@correo.com'), 'pasajero@nemi.test');
    await user.type(screen.getByPlaceholderText('+52 ...'), '5550102');
    await user.type(screen.getByPlaceholderText('••••••••'), 'synthetic-password');
    await user.selectOptions(screen.getAllByRole('combobox')[0], 'pasajero');
    await user.click(screen.getByRole('button', { name: 'Registrarse' }));

    await waitFor(() => expect(screen.getByTestId('current-path')).toHaveTextContent('/repartidor/dashboard'));
  });

  it.each([
    [{ user: null }, null, 'No pudimos confirmar tu cuenta. Inténtalo de nuevo.'],
    [{ user: { id: 'new-user-3' } }, null, 'No pudimos encontrar tu perfil. Inténtalo de nuevo o contacta a soporte.'],
    [{ user: { id: 'new-user-4' } }, new Error('profile fetch failed'), 'No pudimos cargar tu perfil. Inténtalo de nuevo o contacta a soporte.'],
  ])('no navega si el registro no devuelve un usuario o perfil', async (registrationResult, profileError, message) => {
    const user = userEvent.setup();
    authServiceMock.registrarse.mockResolvedValue(registrationResult);
    authServiceMock.obtenerPerfil.mockResolvedValue(null);
    if (profileError) authServiceMock.obtenerPerfil.mockRejectedValue(profileError);
    renderAt('/registro', <RegistroForm />);

    await screen.findByRole('option', { name: 'Jonacatepec, Morelos' });
    await user.type(screen.getByPlaceholderText('Tu nombre'), 'Pasajero local');
    await user.type(screen.getByPlaceholderText('tu@correo.com'), 'pasajero@nemi.test');
    await user.type(screen.getByPlaceholderText('+52 ...'), '5550102');
    await user.type(screen.getByPlaceholderText('••••••••'), 'synthetic-password');
    await user.click(screen.getByRole('button', { name: 'Registrarse' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByTestId('current-path')).toHaveTextContent('/registro');
    expect(useAuthStore.getState().perfil).toBeNull();
    if (registrationResult.user) expect(authServiceMock.obtenerPerfil).toHaveBeenCalledWith(registrationResult.user.id);
    else expect(authServiceMock.obtenerPerfil).not.toHaveBeenCalled();
  });

  it('rechaza un rol privilegiado enviado al formulario y muestra el error del registro', async () => {
    const user = userEvent.setup();
    renderAt('/registro', <RegistroForm />);

    await screen.findByRole('option', { name: 'Jonacatepec, Morelos' });
    const roleSelect = screen.getAllByRole('combobox')[0];
    fireEvent.change(roleSelect, { target: { value: 'admin' } });
    expect(useAuthStore.getState().error).toBe('El tipo de usuario seleccionado no es válido');
    expect(roleSelect).toHaveValue('pasajero');

    authServiceMock.registrarse.mockRejectedValue(new Error('No fue posible crear la cuenta'));
    await user.type(screen.getByPlaceholderText('Tu nombre'), 'Pasajero');
    await user.type(screen.getByPlaceholderText('tu@correo.com'), 'pasajero@nemi.test');
    await user.type(screen.getByPlaceholderText('+52 ...'), '5550102');
    await user.type(screen.getByPlaceholderText('••••••••'), 'synthetic-password');
    await user.click(screen.getByRole('button', { name: 'Registrarse' }));

    await waitFor(() => expect(useAuthStore.getState().error).toBe('No fue posible crear la cuenta'));
  });
});

describe('stores de sesión, viaje, ubicación y notificaciones', () => {
  it('actualiza y limpia el estado Auth completo', () => {
    const store = useAuthStore.getState();
    store.setUsuario({ id: profile.id });
    store.setPerfil(profile);
    store.setTipoUsuario(profile.tipo_usuario);
    store.setRegionId(profile.region_id);
    store.setCargando(true);
    store.setError('fallo');

    expect(useAuthStore.getState()).toMatchObject({
      usuario: { id: profile.id },
      perfil: profile,
      tipoUsuario: 'pasajero',
      regionId: 'region-jona',
      cargando: true,
      error: 'fallo',
    });

    useAuthStore.getState().limpiar();
    expect(useAuthStore.getState()).toMatchObject({
      usuario: null,
      perfil: null,
      tipoUsuario: null,
      regionId: null,
      cargando: false,
      error: null,
    });
  });

  it('actualiza ubicación y estado de viaje y limpia las entidades', () => {
    const ubicacion = { lat: 18.78, lng: -98.9 };
    useUbicacionStore.getState().setUbicacion(ubicacion);
    useUbicacionStore.getState().setRastreando(true);
    useUbicacionStore.getState().setError('GPS pausado');
    useViajeStore.getState().setViajeActivo({ id: 'ride-1' });
    useViajeStore.getState().setSolicitudActiva({ id: 'request-1' });
    useViajeStore.getState().setHistorialViajes([{ id: 'ride-old' }]);
    useViajeStore.getState().setCargando(true);
    useViajeStore.getState().setError('error viaje');

    expect(useUbicacionStore.getState()).toMatchObject({
      ubicacion,
      rastreando: true,
      error: 'GPS pausado',
    });
    expect(useViajeStore.getState()).toMatchObject({
      viajeActivo: { id: 'ride-1' },
      solicitudActiva: { id: 'request-1' },
      historialViajes: [{ id: 'ride-old' }],
      cargando: true,
      error: 'error viaje',
    });

    useViajeStore.getState().limpiar();
    expect(useViajeStore.getState()).toMatchObject({
      viajeActivo: null,
      solicitudActiva: null,
      historialViajes: [],
      error: null,
    });
  });

  it('cuenta notificaciones no leídas y evita decrementos al repetir lectura', () => {
    const store = useNotificacionStore.getState();
    store.agregarNotificacion({ id: 'n-1', leida: false });
    store.agregarNotificacion({ id: 'n-2', leida: true });
    store.setMostrarCentro(true);
    expect(useNotificacionStore.getState()).toMatchObject({
      noLeidas: 1,
      mostrarCentro: true,
    });

    store.marcarComoLeida('n-1');
    expect(useNotificacionStore.getState().noLeidas).toBe(0);
    const stateAfterRead = useNotificacionStore.getState();
    stateAfterRead.marcarComoLeida('n-1');
    stateAfterRead.marcarComoLeida('missing');
    expect(useNotificacionStore.getState().noLeidas).toBe(0);

    useNotificacionStore.getState().limpiar();
    expect(useNotificacionStore.getState()).toMatchObject({
      notificaciones: [],
      noLeidas: 0,
      mostrarCentro: false,
    });
  });
});
