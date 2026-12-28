import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { hooksMock, supabaseMock } = vi.hoisted(() => ({
  hooksMock: {
    useAuth: vi.fn(),
  },
  supabaseMock: {
    from: vi.fn(),
  },
}));

vi.mock('../../src/hooks', () => hooksMock);
vi.mock('../../src/config/supabase', () => ({ supabase: supabaseMock }));

import { CalificacionChofer } from '../../src/components/pasajero/CalificacionChofer';
import { queuePostgrestResponses } from '../helpers/postgrest-mock';

const trip = {
  id: 'ride-1',
  estado: 'completado',
  pasajero_id: 'passenger-1',
  chofer_id: 'driver-1',
};

function CurrentPath() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

function renderRating() {
  return render(
    <MemoryRouter initialEntries={['/pasajero/viaje/ride-1/calificar']}>
      <CurrentPath />
      <Routes>
        <Route path="/pasajero/viaje/:id/calificar" element={<CalificacionChofer />} />
        <Route path="*" element={<p>Dashboard de pasajero</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  hooksMock.useAuth.mockReturnValue({ usuario: { id: 'passenger-1' } });
});

describe('CalificacionChofer', () => {
  it('valida participante y viaje completado, y envía la puntuación elegida', async () => {
    const user = userEvent.setup();
    const postgrest = queuePostgrestResponses(supabaseMock, [
      { data: trip, error: null },
      { data: { id: 'rating-1' }, error: null },
    ]);
    renderRating();

    await user.click(screen.getAllByRole('button', { name: '★' })[1]);
    await user.type(screen.getByPlaceholderText('Cuéntale al chofer qué podría mejorar...'), 'Buen viaje');
    await user.click(screen.getByRole('button', { name: 'Enviar calificación' }));
    await user.click(screen.getByRole('button', { name: 'Sí, confirmar' }));

    expect(await screen.findByText('Dashboard de pasajero')).toBeInTheDocument();
    expect(postgrest.calls).toContainEqual({
      table: 'calificaciones',
      method: 'insert',
      args: [{
        origen_tipo: 'pasajero',
        origen_id: 'passenger-1',
        destino_tipo: 'chofer',
        destino_id: 'driver-1',
        puntuacion: 2,
        comentario: 'Buen viaje',
        viaje_id: 'ride-1',
      }],
    });
  });

  it.each([
    ['no completado', { ...trip, estado: 'asignado' }, 'El viaje debe estar completado para calificar.'],
    ['no participante', { ...trip, pasajero_id: 'passenger-2' }, 'No participaste en este viaje.'],
  ])('rechaza un viaje %s sin insertar una calificación', async (_case, data, message) => {
    const user = userEvent.setup();
    const postgrest = queuePostgrestResponses(supabaseMock, [{ data, error: null }]);
    renderRating();

    await user.click(screen.getByRole('button', { name: 'Enviar calificación' }));
    await user.click(screen.getByRole('button', { name: 'Sí, confirmar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(postgrest.calls.some(call => call.table === 'calificaciones')).toBe(false);
  });

  it('muestra errores de persistencia y permite reintentar', async () => {
    const user = userEvent.setup();
    const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    queuePostgrestResponses(supabaseMock, [
      { data: trip, error: null },
      { data: null, error: { message: 'write denied' } },
      { data: trip, error: null },
      { data: { id: 'rating-2' }, error: null },
    ]);
    renderRating();

    await user.click(screen.getByRole('button', { name: 'Enviar calificación' }));
    await user.click(screen.getByRole('button', { name: 'Sí, confirmar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Error al guardar calificación');

    await user.click(screen.getByRole('button', { name: 'Enviar calificación' }));
    await user.click(screen.getByRole('button', { name: 'Sí, confirmar' }));
    expect(await screen.findByText('Dashboard de pasajero')).toBeInTheDocument();
    expect(logError).toHaveBeenCalledOnce();
    logError.mockRestore();
  });
});
