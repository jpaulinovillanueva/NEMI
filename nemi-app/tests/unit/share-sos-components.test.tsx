import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { hooksMock, supabaseMock, soporteServiceMock } = vi.hoisted(() => ({
  hooksMock: {
    useAuth: vi.fn(),
  },
  supabaseMock: {
    from: vi.fn(),
    functions: {
      invoke: vi.fn(),
    },
  },
  soporteServiceMock: {
    crearCompartirViaje: vi.fn(),
    revocarCompartirViaje: vi.fn(),
    registrarSOS: vi.fn(),
    transicionarSOS: vi.fn(),
  },
}));

vi.mock('../../src/hooks', () => hooksMock);
vi.mock('../../src/config/supabase', () => ({ supabase: supabaseMock }));
vi.mock('../../src/services/soporte', () => ({ soporteService: soporteServiceMock }));

import { CompartirViaje } from '../../src/components/pasajero/CompartirViaje';
import { SOS } from '../../src/components/pasajero/SOS';

function makeQuery(data: unknown) {
  return {
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    is: vi.fn().mockReturnThis(),
    gt: vi.fn().mockReturnThis(),
    in: vi.fn().mockReturnThis(),
    order: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockResolvedValue({ data, error: null }),
  };
}

function renderShare() {
  return render(
    <MemoryRouter initialEntries={['/pasajero/viaje/ride-1/compartir']}>
      <Routes>
        <Route path="/pasajero/viaje/:id/compartir" element={<CompartirViaje />} />
      </Routes>
    </MemoryRouter>,
  );
}

function renderSOS() {
  return render(
    <MemoryRouter initialEntries={['/pasajero/sos']}>
      <Routes>
        <Route path="/pasajero/sos" element={<SOS />} />
      </Routes>
    </MemoryRouter>,
  );
}

const activeShare = {
  id: 'share-1',
  viaje_id: 'ride-1',
  pasajero_id: 'passenger-1',
  token_acceso: 'synthetic-share-token',
  expire_en: '2026-12-02T12:00:00Z',
};

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  hooksMock.useAuth.mockReturnValue({
    usuario: { id: 'passenger-1', email: 'pasajero.a@nemi.test' },
  });
  supabaseMock.from.mockImplementation(() => makeQuery(null));
  supabaseMock.functions.invoke.mockResolvedValue({ error: null });
  soporteServiceMock.crearCompartirViaje.mockResolvedValue({
    ...activeShare,
    enlace: `http://localhost/viaje/compartido/${activeShare.token_acceso}`,
  });
  soporteServiceMock.revocarCompartirViaje.mockResolvedValue(undefined);
  soporteServiceMock.registrarSOS.mockResolvedValue({ id: 'sos-1', estado: 'abierto' });
  soporteServiceMock.transicionarSOS.mockResolvedValue({ id: 'sos-1', estado: 'cancelado' });
});

describe('CompartirViaje', () => {
  it('genera un enlace temporal mediante el servicio autorizado', async () => {
    const user = userEvent.setup();
    renderShare();

    await user.click(await screen.findByRole('button', { name: '✨ Generar Enlace' }));

    expect(await screen.findByText('Enlace Activo')).toBeInTheDocument();
    expect(screen.getByText(`http://localhost/viaje/compartido/${activeShare.token_acceso}`))
      .toBeInTheDocument();
    expect(soporteServiceMock.crearCompartirViaje).toHaveBeenCalledWith('ride-1');
  });

  it('confirma la revocación y oculta el enlace activo', async () => {
    supabaseMock.from.mockImplementation(() => makeQuery(activeShare));
    const user = userEvent.setup();
    renderShare();

    await user.click(await screen.findByRole('button', { name: '🚫 Revocar Enlace' }));
    await user.click(screen.getByRole('button', { name: 'Sí, revocar' }));

    expect(soporteServiceMock.revocarCompartirViaje).toHaveBeenCalledWith('share-1');
    expect(await screen.findByText('No hay enlace activo')).toBeInTheDocument();
  });
});

describe('SOS', () => {
  it('registra la ubicación y activa SOS antes de notificar soporte', async () => {
    const geolocation = {
      getCurrentPosition: vi.fn((success: PositionCallback) => success({
        coords: { latitude: 18.79, longitude: -98.91 } as GeolocationCoordinates,
      } as GeolocationPosition)),
    };
    vi.stubGlobal('navigator', { geolocation });
    const user = userEvent.setup();
    renderSOS();

    await user.click(screen.getByRole('button', { name: '📍 Obtener Mi Ubicación' }));
    expect(await screen.findByText(/18\.7900, -98\.9100/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '🆘 ACTIVAR SOS' }));
    await user.click(screen.getByRole('button', { name: 'Sí, activar SOS' }));

    expect(await screen.findByRole('heading', { name: 'SOS ACTIVO' })).toBeInTheDocument();
    expect(soporteServiceMock.registrarSOS).toHaveBeenCalledWith(
      'passenger-1',
      'pasajero',
      18.79,
      -98.91,
      'SOS activado',
    );
    expect(supabaseMock.functions.invoke).toHaveBeenCalledWith(
      'enviar-notificacion-fcm',
      expect.objectContaining({ body: expect.objectContaining({ tipo: 'sos' }) }),
    );
  });

  it('cancela el evento abierto usando la transición autorizada', async () => {
    supabaseMock.from.mockImplementation(() => makeQuery({
      id: 'sos-1',
      estado: 'abierto',
      lat: 18.79,
      lng: -98.91,
    }));
    const user = userEvent.setup();
    renderSOS();

    await user.click(await screen.findByRole('button', { name: '❌ Solicitar cancelación del SOS' }));

    expect(soporteServiceMock.transicionarSOS).toHaveBeenCalledWith('sos-1', 'cancelar', '');
    expect(await screen.findByRole('heading', { name: 'BOTÓN DE EMERGENCIA' })).toBeInTheDocument();
  });
});
