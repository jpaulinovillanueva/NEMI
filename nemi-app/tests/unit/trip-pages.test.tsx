import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../src/stores';

const { hooksMock, realtimeMock, supabaseMock, mandadoServiceMock } = vi.hoisted(() => ({
  hooksMock: {
    useAuth: vi.fn(),
  },
  realtimeMock: {
    onChange: null as null | (() => void),
    onStatus: null as null | ((status: string) => void),
  },
  supabaseMock: {
    from: vi.fn(),
    channel: vi.fn(),
  },
  mandadoServiceMock: {
    listarCliente: vi.fn(),
  },
}));

vi.mock('../../src/hooks', () => hooksMock);
vi.mock('../../src/config/supabase', () => ({ supabase: supabaseMock }));
vi.mock('../../src/services/mandado', () => ({ mandadoService: mandadoServiceMock }));

import { MisViajesPasajero } from '../../src/components/pasajero/MisViajes';
import { ViajeActivo } from '../../src/components/pasajero/ViajeActivo';
import { queuePostgrestResponses } from '../helpers/postgrest-mock';

const ok = (data: unknown = null) => ({ data, error: null });
const failed = (message: string) => ({ data: null, error: { message } });

const trip = {
  id: 'ride-1',
  estado: 'completado',
  creado_en: '2026-01-01T10:00:00Z',
  origen_referencia: 'Centro',
  destino_referencia: 'Clínica',
  origen_lat: 18.78,
  origen_lng: -98.9,
  destino_lat: 18.79,
  destino_lng: -98.91,
  distancia_km: 3.25,
  tarifa_base: 15,
  tarifa_por_km: 6,
  tarifa_total: 34.5,
  pasajero_id: 'passenger-1',
  chofer_id: null,
};

function CurrentPath() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

function renderHistory() {
  return render(
    <MemoryRouter initialEntries={['/pasajero/viajes']}>
      <CurrentPath />
      <MisViajesPasajero />
    </MemoryRouter>,
  );
}

function renderTrip(status = trip.estado, readTrip = () => ({ ...trip, estado: status })) {
  supabaseMock.from.mockImplementation(() => ({
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    maybeSingle: vi.fn().mockImplementation(async () => ({ data: readTrip(), error: null })),
  }));
  return render(
    <MemoryRouter initialEntries={['/pasajero/viaje/ride-1']}>
      <CurrentPath />
      <Routes>
        <Route path="/pasajero/viaje/:id" element={<ViajeActivo />} />
        <Route path="*" element={<p>Ruta destino</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  const channel = {
    on: vi.fn((_event, _filter, onChange) => {
      realtimeMock.onChange = onChange;
      return channel;
    }),
    subscribe: vi.fn(onStatus => {
      realtimeMock.onStatus = onStatus;
      onStatus?.('SUBSCRIBED');
      return channel;
    }),
    unsubscribe: vi.fn(async () => 'ok'),
  };
  supabaseMock.channel.mockReturnValue(channel);
  realtimeMock.onChange = null;
  realtimeMock.onStatus = null;
  useAuthStore.getState().limpiar();
  useAuthStore.getState().setPerfil({
    id: 'passenger-1',
    email: 'pasajero@nemi.test',
    tipo_usuario: 'pasajero',
    nombre: 'Pasajero',
    telefono: '5550100',
    foto_perfil: null,
    activo: true,
    region_id: 'region-jona',
    creado_en: '2026-01-01T00:00:00Z',
    actualizado_en: '2026-01-01T00:00:00Z',
  });
  hooksMock.useAuth.mockReturnValue({ usuario: { id: 'passenger-1' } });
  mandadoServiceMock.listarCliente.mockResolvedValue([]);
});

describe('MisViajesPasajero', () => {
  it('filtra viajes por estado y permite abrir el detalle', async () => {
    const canceledTrip = { ...trip, id: 'ride-canceled', estado: 'cancelado' };
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok([trip]),
      ok([canceledTrip]),
    ]);
    const user = userEvent.setup();
    renderHistory();

    expect(await screen.findByText('COMPLETADO')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancelados' }));
    expect(await screen.findByText('CANCELADO')).toBeInTheDocument();
    await user.click(screen.getByText(/Centro/));
    expect(screen.getByTestId('path')).toHaveTextContent('/pasajero/viaje/ride-canceled');
    expect(postgrest.calls).toContainEqual({
      table: 'viajes',
      method: 'eq',
      args: ['estado', 'cancelado'],
    });
  });

  it('muestra el estado vacío y permite reintentar tras un error', async () => {
    const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    queuePostgrestResponses(supabaseMock, [
      failed('network unavailable'),
      ok([]),
    ]);
    const user = userEvent.setup();
    renderHistory();

    expect(await screen.findByRole('alert')).toHaveTextContent('Error al cargar viajes. Intenta de nuevo.');
    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByRole('heading', { name: 'Sin viajes' })).toBeInTheDocument();
    logError.mockRestore();
  });
});

describe('ViajeActivo', () => {
  it('muestra ruta, tarifa y acciones del viaje en curso', async () => {
    const user = userEvent.setup();
    renderTrip('en_camino');

    expect(await screen.findByText(/Centro/)).toBeInTheDocument();
    expect(screen.getByText(/En camino a recogerte/)).toBeInTheDocument();
    expect(screen.getByText('3.25 km')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Cancelar viaje/ }));
    expect(screen.getByTestId('path')).toHaveTextContent('/pasajero/viaje/ride-1/cancelar');
  });

  it('muestra acción para calificar un viaje completado y estados desconocidos', async () => {
    const user = userEvent.setup();
    renderTrip('completado');

    expect(await screen.findByText(/Viaje completado/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cancelar viaje/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Calificar chofer/ }));
    expect(screen.getByTestId('path')).toHaveTextContent('/pasajero/viaje/ride-1/calificar');

    renderTrip('estado-nuevo');
    expect(await screen.findByText(/Estado actualizado/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Cancelar viaje/ })).not.toBeInTheDocument();
  });

  it('presenta error recuperable si no encuentra el viaje', async () => {
    const logError = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    supabaseMock.from.mockImplementation(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockResolvedValue({
        data: null,
        error: Object.assign(new Error('not found'), { code: 'PGRST116', status: 406 }),
      }),
    }));
    render(
      <MemoryRouter initialEntries={['/pasajero/viaje/ride-missing']}>
        <Routes>
          <Route path="/pasajero/viaje/:id" element={<ViajeActivo />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(await screen.findByRole('heading', { name: 'Viaje no disponible' })).toBeInTheDocument();
    expect(logError).toHaveBeenCalled();
    logError.mockRestore();
  });

  it('actualiza el estado desde Realtime y limpia la suscripción al desmontar', async () => {
    let selectedTrip = { ...trip, estado: 'en_camino' };
    supabaseMock.from.mockImplementation(() => ({
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      maybeSingle: vi.fn().mockImplementation(async () => ({ data: selectedTrip, error: null })),
    }));
    const { unmount } = renderTrip('en_camino', () => selectedTrip);
    expect(await screen.findByText(/En camino a recogerte/)).toBeInTheDocument();

    selectedTrip = { ...trip, estado: 'iniciado' };
    await act(async () => {
      realtimeMock.onChange?.();
    });
    expect(await screen.findByText(/Viaje en curso/)).toBeInTheDocument();

    unmount();
    expect(supabaseMock.channel).toHaveBeenCalledWith('viaje:ride-1');
    expect(supabaseMock.channel.mock.results[0].value.unsubscribe).toHaveBeenCalledOnce();
  });

  it('no ofrece calificación si el pasajero autenticado no participó en el viaje', async () => {
    hooksMock.useAuth.mockReturnValue({ usuario: { id: 'passenger-2' } });
    renderTrip('completado');

    expect(await screen.findByText(/Viaje completado/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Calificar chofer/ })).not.toBeInTheDocument();
  });
});
