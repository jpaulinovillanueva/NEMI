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

import { RegistroVehiculo } from '../../src/components/chofer/RegistroVehiculo';
import { queuePostgrestResponses } from '../helpers/postgrest-mock';
import { useAuthStore } from '../../src/stores';

const ok = (data: unknown = null) => ({ data, error: null });

function CurrentPath() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

function renderRegistration() {
  return render(
    <MemoryRouter initialEntries={['/chofer/registro-vehiculo']}>
      <CurrentPath />
      <Routes>
        <Route path="/chofer/registro-vehiculo" element={<RegistroVehiculo />} />
        <Route path="*" element={<p>Vehículo seleccionado</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  hooksMock.useAuth.mockReturnValue({ usuario: { id: 'driver-1' } });
  useAuthStore.getState().limpiar();
  useAuthStore.getState().setRegionId('region-jona');
});

describe('RegistroVehiculo', () => {
  it('requiere placa y chasis antes de enviar el registro', async () => {
    queuePostgrestResponses(supabaseMock, [
      ok({ max_pasajeros_cobrables: 6 }),
      ok({ capacidad_maxima_plazas: 4 }),
    ]);
    const user = userEvent.setup();
    renderRegistration();

    expect(await screen.findByText('Máximo permitido: 4')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Registrar vehículo' }));
    expect(screen.getByLabelText('Placa')).toBeRequired();
    expect(screen.getByLabelText('Número de chasis')).toBeRequired();
    expect(supabaseMock.rpc).not.toHaveBeenCalled();
  });

  it('registra el vehículo mediante RPC con capacidad y relación elegidas', async () => {
    queuePostgrestResponses(supabaseMock, [
      ok({ max_pasajeros_cobrables: 6 }),
      ok({ capacidad_maxima_plazas: 4 }),
    ]);
    supabaseMock.rpc.mockResolvedValue(ok({ id: 'vehicle-1' }));
    const user = userEvent.setup();
    renderRegistration();

    await screen.findByText('Máximo permitido: 4');
    await user.type(screen.getByLabelText('Placa'), 'abc-1234');
    await user.type(screen.getByLabelText('Número de chasis'), 'CHASSIS001');
    await user.selectOptions(screen.getByLabelText(/Capacidad de plazas cobrables/), '3');
    await user.click(screen.getByLabelText('Compartida (turnos)'));
    await user.click(screen.getByRole('button', { name: 'Registrar vehículo' }));

    await waitFor(() => expect(screen.getByText('Vehículo seleccionado')).toBeInTheDocument());
    expect(screen.getByTestId('path')).toHaveTextContent('/chofer/seleccionar-vehiculo');
    expect(supabaseMock.rpc).toHaveBeenCalledWith('registrar_vehiculo_chofer', {
      p_region_id: 'region-jona',
      p_tipo: 'mototaxi',
      p_placa: 'ABC-1234',
      p_chasis: 'CHASSIS001',
      p_capacidad_plazas: 3,
      p_tipo_relacion: 'compartida',
      p_foto_unidad: null,
      p_foto_chasis: null,
    });
  });

  it('muestra el error de persistencia del registro', async () => {
    queuePostgrestResponses(supabaseMock, [
      ok({ max_pasajeros_cobrables: 6 }),
      ok({ capacidad_maxima_plazas: 4 }),
    ]);
    supabaseMock.rpc.mockResolvedValue({ data: null, error: new Error('vehicle unavailable') });
    const user = userEvent.setup();
    renderRegistration();
    await screen.findByText('Máximo permitido: 4');
    await user.type(screen.getByLabelText('Placa'), 'ABC123');
    await user.type(screen.getByLabelText('Número de chasis'), 'CHASSIS002');
    await user.click(screen.getByRole('button', { name: 'Registrar vehículo' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('vehicle unavailable');
  });
});
