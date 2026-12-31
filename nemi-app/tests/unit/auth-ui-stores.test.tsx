import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { authServiceMock, supabaseMock } = vi.hoisted(() => ({
  authServiceMock: {
    iniciarSesion: vi.fn(),
    obtenerPerfil: vi.fn(),
    registrarse: vi.fn(),
    solicitarRecuperacion: vi.fn(),
    obtenerSesionRecuperacion: vi.fn(),
    actualizarContrasena: vi.fn(),
    cerrarSesion: vi.fn(),
  },
  supabaseMock: {
    from: vi.fn(),
  },
}));

let geolocationDescriptor: PropertyDescriptor | undefined;

vi.mock('../../src/services/auth', () => ({ authService: authServiceMock }));
vi.mock('../../src/config/supabase', () => ({ supabase: supabaseMock }));
vi.mock('../../src/components/common/MapPinSelector', () => ({
  default: ({
    onUbicacionSeleccionada,
    onReferenciaChange,
  }: {
    onUbicacionSeleccionada: (lat: number, lng: number) => void;
    onReferenciaChange: (referencia: string) => void;
  }) => (
    <div>
      <button type="button" onClick={() => onUbicacionSeleccionada(18.9, -99)}>Marcar el local</button>
      <label>
        Referencia local
        <input onChange={event => onReferenciaChange(event.target.value)} />
      </label>
    </div>
  ),
}));

import { InicioSesion } from '../../src/components/auth/InicioSesion';
import { RegistroForm } from '../../src/components/auth/RegistroForm';
import { RecuperarContrasena } from '../../src/components/auth/RecuperarContrasena';
import { NuevaContrasena } from '../../src/components/auth/NuevaContrasena';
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

async function fillRegistration(user: ReturnType<typeof userEvent.setup>, role: string = 'pasajero') {
  const roleLabels: Record<string, string> = {
    pasajero: 'Pasajero',
    chofer: 'Chofer',
    comercio: 'Comercio',
    repartidor: 'Repartidor',
  };
  await user.type(screen.getByLabelText('Nombre completo'), `${roleLabels[role]} local`);
  await user.type(screen.getByLabelText('Correo electrónico'), `${role}@nemi.test`);
  await user.type(screen.getByLabelText('Teléfono'), '5550101');
  await user.type(screen.getByLabelText(/Contraseña/), 'synthetic-password');
  await user.click(screen.getByRole('button', { name: roleLabels[role] }));
}

async function chooseRegistrationRegion(user: ReturnType<typeof userEvent.setup>, role: string = 'pasajero') {
  await user.click(screen.getByRole('button', { name: 'Continuar' }));
  await user.click(screen.getByRole('button', { name: 'Elegir región manualmente' }));
  await user.click(await screen.findByRole('button', { name: 'Región Centro, Morelos' }));
  await user.click(screen.getByRole('button', {
    name: role === 'comercio' ? 'Continuar con los datos del comercio' : 'Continuar con esta región',
  }));
  if (role === 'comercio') {
    await user.type(screen.getByLabelText('Nombre del comercio'), 'Tienda del Pueblo');
    await user.click(screen.getByRole('button', { name: 'Marcar el local' }));
    await user.type(screen.getByLabelText('Referencia local'), 'Frente a la plaza');
    fireEvent.change(screen.getByLabelText('Abre a las'), { target: { value: '09:00' } });
    fireEvent.change(screen.getByLabelText('Cierra a las'), { target: { value: '18:00' } });
    await user.click(screen.getByRole('button', { name: 'Crear cuenta de comercio' }));
  }
}

beforeEach(() => {
  geolocationDescriptor = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
  vi.clearAllMocks();
  supabaseMock.from.mockImplementation((table: string) => {
    const data = table === 'regiones'
      ? [{
        id: 'region-jona',
        nombre: 'Región Centro',
        estado: 'Morelos',
        lat_centro: 18.9,
        lng_centro: -99,
      }]
      : [];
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

afterEach(() => {
  if (geolocationDescriptor) {
    Object.defineProperty(navigator, 'geolocation', geolocationDescriptor);
  } else {
    delete (navigator as { geolocation?: Geolocation }).geolocation;
  }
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
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos iniciar sesión. Revisa tu correo y contraseña e inténtalo otra vez.',
    );
    expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeEnabled();
  });

  it('presenta error si Auth no devuelve usuario y no consulta perfil', async () => {
    const user = userEvent.setup();
    authServiceMock.iniciarSesion.mockResolvedValue({ user: null });
    renderAt('/login', <InicioSesion />);

    await user.type(screen.getByLabelText('Correo electrónico'), profile.email);
    await user.type(screen.getByLabelText('Contraseña'), 'synthetic-password');
    await user.click(screen.getByRole('button', { name: 'Iniciar sesión' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos iniciar sesión. Revisa tu correo y contraseña e inténtalo otra vez.',
    );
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
    const name = `${role[0].toUpperCase()}${role.slice(1)} local`;
    const registeredProfile = { ...profile, id: registeredUser.id, tipo_usuario: role };
    authServiceMock.registrarse.mockResolvedValue({ user: registeredUser, session: { user: registeredUser } });
    authServiceMock.obtenerPerfil.mockResolvedValue(registeredProfile);
    renderAt('/registro', <RegistroForm />);

    await screen.findByRole('button', { name: 'Pasajero' });
    await fillRegistration(user, role);
    await chooseRegistrationRegion(user, role);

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
      role === 'comercio'
        ? {
          nombre_establecimiento: 'Tienda del Pueblo',
          lat: 18.9,
          lng: -99,
          direccion_local: 'Frente a la plaza',
          horario_apertura: '09:00',
          horario_cierre: '18:00',
        }
        : undefined,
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
    authServiceMock.registrarse.mockResolvedValue({ user: registeredUser, session: { user: registeredUser } });
    authServiceMock.obtenerPerfil.mockResolvedValue(registeredProfile);
    renderAt('/registro', <RegistroForm />);

    await screen.findByRole('button', { name: 'Pasajero' });
    await fillRegistration(user);
    await chooseRegistrationRegion(user);

    await waitFor(() => expect(screen.getByTestId('current-path')).toHaveTextContent('/repartidor/dashboard'));
  });

  it.each([
    [{ user: null, session: null }, null, 'No pudimos crear tu cuenta. Revisa tus datos e inténtalo de nuevo.'],
    [
      { user: { id: 'new-user-3' }, session: { user: { id: 'new-user-3' } } },
      null,
      'No pudimos crear tu cuenta. Revisa tus datos e inténtalo de nuevo.',
    ],
    [
      { user: { id: 'new-user-4' }, session: { user: { id: 'new-user-4' } } },
      new Error('profile fetch failed'),
      'No pudimos crear tu cuenta. Revisa tus datos e inténtalo de nuevo.',
    ],
  ])('no navega si el registro no devuelve un usuario o perfil', async (registrationResult, profileError, message) => {
    const user = userEvent.setup();
    authServiceMock.registrarse.mockResolvedValue(registrationResult);
    authServiceMock.obtenerPerfil.mockResolvedValue(null);
    if (profileError) authServiceMock.obtenerPerfil.mockRejectedValue(profileError);
    renderAt('/registro', <RegistroForm />);

    await screen.findByRole('button', { name: 'Pasajero' });
    await fillRegistration(user);
    await chooseRegistrationRegion(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(screen.getByTestId('current-path')).toHaveTextContent('/registro');
    expect(useAuthStore.getState().perfil).toBeNull();
    if (registrationResult.user) expect(authServiceMock.obtenerPerfil).toHaveBeenCalledWith(registrationResult.user.id);
    else expect(authServiceMock.obtenerPerfil).not.toHaveBeenCalled();
  });

  it('muestra errores sencillos si no se puede crear el registro', async () => {
    const user = userEvent.setup();
    authServiceMock.registrarse.mockRejectedValue(new Error('database connection detail'));
    renderAt('/registro', <RegistroForm />);

    await screen.findByRole('button', { name: 'Pasajero' });
    await fillRegistration(user);
    await chooseRegistrationRegion(user);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No pudimos crear tu cuenta. Revisa tus datos e inténtalo de nuevo.',
    );
    expect(screen.getByRole('alert')).not.toHaveTextContent('database connection detail');
  });

  it('elige la región operativa más cercana y no conserva las coordenadas del registro', async () => {
    const user = userEvent.setup();
    const geolocation = {
      getCurrentPosition: vi.fn((success: PositionCallback) => {
        success({
          coords: { latitude: 19, longitude: -99 },
        } as GeolocationPosition);
      }),
    };
    Object.defineProperty(navigator, 'geolocation', { configurable: true, value: geolocation });
    supabaseMock.from.mockImplementation(() => {
      const data = [
        { id: 'region-far', nombre: 'Región Lejana', estado: 'Estado A', lat_centro: 17, lng_centro: -98 },
        { id: 'region-near', nombre: 'Región Cercana', estado: 'Estado B', lat_centro: 19, lng_centro: -99 },
      ];
      const query = {
        select: vi.fn(() => query),
        eq: vi.fn(() => query),
        order: vi.fn().mockResolvedValue({ data, error: null }),
      };
      return query;
    });
    authServiceMock.registrarse.mockResolvedValue({
      user: { id: 'new-user-gps' },
      session: { user: { id: 'new-user-gps' } },
    });
    authServiceMock.obtenerPerfil.mockResolvedValue({ ...profile, id: 'new-user-gps' });
    renderAt('/registro', <RegistroForm />);

    await screen.findByRole('button', { name: 'Pasajero' });
    await fillRegistration(user);
    await user.click(screen.getByRole('button', { name: 'Continuar' }));
    await user.click(screen.getByRole('button', { name: 'Usar mi ubicación' }));
    expect(await screen.findByRole('heading', { name: 'Estás en Región Cercana, ¿correcto?' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sí, es correcto' }));

    await waitFor(() => expect(authServiceMock.registrarse).toHaveBeenCalledWith(
      'pasajero@nemi.test',
      'synthetic-password',
      'Pasajero local',
      '5550101',
      'pasajero',
      'region-near',
      null,
      undefined,
    ));
    expect(authServiceMock.registrarse.mock.calls[0]).not.toContainEqual({ latitude: 19, longitude: -99 });
  });

  it('muestra respuesta genérica al solicitar recuperación por correo', async () => {
    const user = userEvent.setup();
    authServiceMock.solicitarRecuperacion.mockResolvedValue(undefined);
    renderAt('/recuperar-contrasena', <RecuperarContrasena />);

    await user.type(screen.getByLabelText('Correo electrónico'), 'persona@nemi.test');
    await user.click(screen.getByRole('button', { name: 'Enviar enlace' }));

    expect(await screen.findByText(
      'Si tu correo está registrado, te enviamos un enlace para crear una contraseña nueva.',
    )).toBeInTheDocument();
    expect(authServiceMock.solicitarRecuperacion).toHaveBeenCalledWith(
      'persona@nemi.test',
      `${window.location.origin}/nueva-contrasena`,
    );
  });

  it('valida coincidencia, actualiza contraseña y regresa al login', async () => {
    const user = userEvent.setup();
    authServiceMock.obtenerSesionRecuperacion.mockResolvedValue({ user: { id: 'auth-user-1' } });
    authServiceMock.actualizarContrasena.mockResolvedValue({ user: { id: 'auth-user-1' } });
    authServiceMock.cerrarSesion.mockResolvedValue(undefined);
    renderAt('/nueva-contrasena', <NuevaContrasena />);

    await screen.findByLabelText(/Nueva contraseña/);
    await user.type(screen.getByLabelText(/Nueva contraseña/), 'new-password-123');
    await user.type(screen.getByLabelText('Repite la contraseña'), 'different-password');
    await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Las contraseñas no coinciden');
    expect(authServiceMock.actualizarContrasena).not.toHaveBeenCalled();

    await user.clear(screen.getByLabelText('Repite la contraseña'));
    await user.type(screen.getByLabelText('Repite la contraseña'), 'new-password-123');
    await user.click(screen.getByRole('button', { name: 'Guardar contraseña' }));
    expect(await screen.findByText('Tu contraseña se actualizó. Ya puedes volver a iniciar sesión.'))
      .toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Volver a iniciar sesión' }));

    await waitFor(() => expect(screen.getByTestId('current-path')).toHaveTextContent('/login'));
    expect(authServiceMock.actualizarContrasena).toHaveBeenCalledWith('new-password-123');
    expect(authServiceMock.cerrarSesion).toHaveBeenCalledOnce();
  });

  it('pide otro enlace si la sesión de recuperación no existe', async () => {
    const user = userEvent.setup();
    authServiceMock.obtenerSesionRecuperacion.mockResolvedValue(null);
    renderAt('/nueva-contrasena', <NuevaContrasena />);

    expect(await screen.findByRole('alert')).toHaveTextContent('El enlace venció o no es válido');
    await user.click(screen.getByRole('link', { name: 'Pedir otro enlace' }));
    await waitFor(() => expect(screen.getByTestId('current-path')).toHaveTextContent('/recuperar-contrasena'));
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
