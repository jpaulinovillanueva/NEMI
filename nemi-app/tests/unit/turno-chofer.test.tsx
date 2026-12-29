import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { hooksMock, supabaseMock } = vi.hoisted(() => ({
  hooksMock: {
    useAuth: vi.fn(),
  },
  supabaseMock: {
    from: vi.fn(),
    rpc: vi.fn(),
  },
}));

vi.mock('../../src/hooks', () => hooksMock);
vi.mock('../../src/config/supabase', () => ({ supabase: supabaseMock }));

import { TurnoChofer } from '../../src/components/chofer/TurnoChofer';
import { queuePostgrestResponses } from '../helpers/postgrest-mock';

const ok = (data: unknown = null) => ({ data, error: null });
const vehicle = {
  id: 'vehicle-1',
  placa: 'ABC123',
  tipo: 'mototaxi',
  modelo: '2025',
  color: 'Rojo',
  capacidad_personas: 2,
};

function CurrentPath() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

function renderShift() {
  return render(
    <MemoryRouter initialEntries={['/chofer/turno/iniciar']}>
      <CurrentPath />
      <Routes>
        <Route path="/chofer/turno/iniciar" element={<TurnoChofer />} />
        <Route path="*" element={<p>Ruta destino</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  sessionStorage.clear();
  hooksMock.useAuth.mockReturnValue({ usuario: { id: 'driver-1' } });
  supabaseMock.rpc.mockResolvedValue({
    data: [{
      permitir_mandados: true,
      permitir_compra_adelanto: true,
      permitir_compra_chofer: true,
      permitir_transferencia_comercio: true,
      monto_maximo_compra_chofer: 500,
    }],
    error: null,
  });
});

describe('TurnoChofer', () => {
  it('redirige a selección de vehículo cuando no hay uno seleccionado', async () => {
    queuePostgrestResponses(supabaseMock, []);
    renderShift();

    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/chofer/seleccionar-vehiculo'));
    expect(supabaseMock.from).not.toHaveBeenCalled();
  });

  it('inicia un turno con el chofer y vehículo seleccionados', async () => {
    sessionStorage.setItem('vehiculoSeleccionado', vehicle.id);
    const user = userEvent.setup();
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok({ id: 'driver-1' }),
      ok({ region_id: 'region-jona' }),
      ok(vehicle),
      ok(null),
      ok(null),
      ok({ id: 'shift-1', estado: 'activo', inicio: new Date().toISOString() }),
    ]);
    renderShift();

    expect(await screen.findByText('¿Listo para trabajar?')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '🟢 Iniciar Turno' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));

    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/chofer/dashboard'));
    expect(postgrest.calls).toContainEqual({
      table: 'turnos_chofer',
      method: 'insert',
      args: [expect.objectContaining({
        chofer_id: 'driver-1',
        vehiculo_id: vehicle.id,
        estado: 'activo',
        inicio: expect.any(String),
        acepta_pasajeros: true,
        acepta_mandados: false,
      })],
    });
  });

  it('muestra turno activo y permite navegar a solicitudes', async () => {
    sessionStorage.setItem('vehiculoSeleccionado', vehicle.id);
    queuePostgrestResponses(supabaseMock, [
      ok({ id: 'driver-1' }),
      ok({ region_id: 'region-jona' }),
      ok(vehicle),
      ok({
        id: 'shift-active',
        estado: 'activo',
        inicio: new Date().toISOString(),
        acepta_pasajeros: true,
        acepta_mandados: false,
      }),
    ]);
    const user = userEvent.setup();
    renderShift();

    expect(await screen.findByText(/Aceptas: pasajeros/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Ver solicitudes de pasajeros/ }));
    expect(screen.getByTestId('path')).toHaveTextContent('/chofer/solicitudes-disponibles');
  });

  it('muestra un error recuperable si no se puede crear el turno', async () => {
    sessionStorage.setItem('vehiculoSeleccionado', vehicle.id);
    const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    queuePostgrestResponses(supabaseMock, [
      ok({ id: 'driver-1' }),
      ok({ region_id: 'region-jona' }),
      ok(vehicle),
      ok(null),
      ok(null),
      { data: null, error: new Error('No se pudo crear el turno') },
    ]);
    const user = userEvent.setup();
    renderShift();
    await screen.findByText('¿Listo para trabajar?');
    await user.click(screen.getByRole('button', { name: '🟢 Iniciar Turno' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));

    expect(await screen.findByText(/No se pudo crear el turno/)).toBeInTheDocument();
    expect(logError).toHaveBeenCalled();
    logError.mockRestore();
  });
});
