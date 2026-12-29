import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { hooksMock, supabaseMock } = vi.hoisted(() => ({
  hooksMock: {
    useAuth: vi.fn(),
  },
  supabaseMock: {
    from: vi.fn(),
    rpc: vi.fn(),
    storage: {
      from: vi.fn(),
    },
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
  const storageBucket = {
    upload: vi.fn().mockResolvedValue(ok()),
    createSignedUrl: vi.fn().mockResolvedValue({ data: { signedUrl: 'https://storage.local/fotos/unidad.jpg' }, error: null }),
    remove: vi.fn().mockResolvedValue(ok()),
  };
  supabaseMock.storage.from.mockReturnValue(storageBucket);
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    blob: async () => new Blob(['fixture-image'], { type: 'image/jpeg' }),
  }));
  useAuthStore.getState().limpiar();
  useAuthStore.getState().setRegionId('region-jona');
});

afterEach(() => {
  vi.unstubAllGlobals();
});

async function uploadUnitPhoto(user: ReturnType<typeof userEvent.setup>) {
  await user.upload(
    screen.getByLabelText('Foto de la unidad'),
    new File(['fixture-image'], 'unidad.jpg', { type: 'image/jpeg' }),
  );
  await screen.findByAltText('Vista previa del vehículo');
}

describe('RegistroVehiculo', () => {
  it('rechaza no tener placa ni número económico y no requiere chasis', async () => {
    queuePostgrestResponses(supabaseMock, [
      ok({ max_pasajeros_cobrables: 6 }),
      ok({ capacidad_maxima_plazas: 4 }),
    ]);
    const user = userEvent.setup();
    renderRegistration();

    expect(await screen.findByText('Máximo permitido: 4')).toBeInTheDocument();
    await user.click(screen.getByLabelText('Sin placa'));
    await user.click(screen.getByRole('button', { name: 'Registrar vehículo' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Si tu unidad no tiene placa, escribe su número económico.');
    expect(screen.getByLabelText('Número de chasis (opcional)')).not.toBeRequired();
    expect(supabaseMock.rpc).not.toHaveBeenCalled();
  });

  it('registra sin placa ni chasis con número económico, color y foto', async () => {
    queuePostgrestResponses(supabaseMock, [
      ok({ max_pasajeros_cobrables: 6 }),
      ok({ capacidad_maxima_plazas: 4 }),
    ]);
    supabaseMock.rpc.mockResolvedValue(ok({ id: 'vehicle-1' }));
    const user = userEvent.setup();
    renderRegistration();

    await screen.findByText('Máximo permitido: 4');
    await user.type(screen.getByLabelText('Placa (opcional)'), 'ABC123');
    await user.click(screen.getByLabelText('Sin placa'));
    expect(screen.getByLabelText('Placa (opcional)')).toHaveValue('');
    expect(screen.getByLabelText('Placa (opcional)')).toBeDisabled();
    await user.type(screen.getByLabelText('Número económico (el número pintado en la unidad, ej. 12)'), '12');
    await user.type(screen.getByLabelText('Color de la unidad'), 'Azul');
    await uploadUnitPhoto(user);
    await user.selectOptions(screen.getByLabelText(/Capacidad de plazas cobrables/), '3');
    await user.click(screen.getByLabelText('Compartida (turnos)'));
    await user.click(screen.getByRole('button', { name: 'Registrar vehículo' }));

    await waitFor(() => expect(screen.getByText('Vehículo seleccionado')).toBeInTheDocument());
    expect(screen.getByTestId('path')).toHaveTextContent('/chofer/seleccionar-vehiculo');
    expect(supabaseMock.rpc).toHaveBeenCalledWith('registrar_vehiculo_chofer', {
      p_region_id: 'region-jona',
      p_tipo: 'mototaxi',
      p_placa: null,
      p_chasis: null,
      p_capacidad_plazas: 3,
      p_tipo_relacion: 'compartida',
      p_foto_unidad: 'https://storage.local/fotos/unidad.jpg',
      p_foto_chasis: null,
      p_numero_economico: '12',
      p_color: 'Azul',
    });
  });

  it('registra con placa sin número económico y conserva capacidad y relación', async () => {
    queuePostgrestResponses(supabaseMock, [
      ok({ max_pasajeros_cobrables: 6 }),
      ok({ capacidad_maxima_plazas: 4 }),
    ]);
    supabaseMock.rpc.mockResolvedValue(ok({ id: 'vehicle-2' }));
    const user = userEvent.setup();
    renderRegistration();

    await screen.findByText('Máximo permitido: 4');
    await user.type(screen.getByLabelText('Placa (opcional)'), 'abc-1234');
    await user.type(screen.getByLabelText('Número de chasis (opcional)'), 'CHASSIS001');
    await user.type(screen.getByLabelText('Color de la unidad'), 'Rojo');
    await uploadUnitPhoto(user);
    await user.selectOptions(screen.getByLabelText(/Capacidad de plazas cobrables/), '3');
    await user.click(screen.getByLabelText('Compartida (turnos)'));
    await user.click(screen.getByRole('button', { name: 'Registrar vehículo' }));

    await waitFor(() => expect(screen.getByText('Vehículo seleccionado')).toBeInTheDocument());
    expect(supabaseMock.rpc).toHaveBeenCalledWith('registrar_vehiculo_chofer', expect.objectContaining({
      p_placa: 'ABC-1234',
      p_chasis: 'CHASSIS001',
      p_numero_economico: null,
      p_color: 'Rojo',
      p_capacidad_plazas: 3,
      p_tipo_relacion: 'compartida',
    }));
  });

  it.each([
    ['color de la unidad', 'color'],
    ['foto de la unidad', 'foto'],
  ] as const)('no llama a la RPC si falta %s', async (_missing, missing) => {
    queuePostgrestResponses(supabaseMock, [
      ok({ max_pasajeros_cobrables: 6 }),
      ok({ capacidad_maxima_plazas: 4 }),
    ]);
    const user = userEvent.setup();
    renderRegistration();
    await screen.findByText('Máximo permitido: 4');
    await user.type(screen.getByLabelText('Número económico (el número pintado en la unidad, ej. 12)'), '12');
    if (missing !== 'color') await user.type(screen.getByLabelText('Color de la unidad'), 'Azul');
    if (missing !== 'foto') await uploadUnitPhoto(user);
    await user.click(screen.getByRole('button', { name: 'Registrar vehículo' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      missing === 'color' ? 'Escribe el color de la unidad.' : 'Agrega una foto de la unidad.',
    );
    expect(supabaseMock.rpc).not.toHaveBeenCalled();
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
    await user.type(screen.getByLabelText('Placa (opcional)'), 'ABC123');
    await user.type(screen.getByLabelText('Color de la unidad'), 'Verde');
    await uploadUnitPhoto(user);
    await user.click(screen.getByRole('button', { name: 'Registrar vehículo' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('vehicle unavailable');
  });
});
