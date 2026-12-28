import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const { soporteServiceMock } = vi.hoisted(() => ({
  soporteServiceMock: { validarTokenCompartirViaje: vi.fn() },
}));

vi.mock('../../src/services/soporte', () => ({ soporteService: soporteServiceMock }));

import { ViajeCompartido } from '../../src/components/pasajero/ViajeCompartido';

const sharedTrip = {
  viaje_id: 'trip-1',
  estado: 'iniciado' as const,
  origen_lat: 18.7,
  origen_lng: -98.9,
  origen_referencia: 'Punto de origen',
  destino_lat: 18.8,
  destino_lng: -98.8,
  destino_referencia: 'Punto de destino',
  compartido_hasta: '2026-12-02T12:00:00Z',
};

function renderSharedTrip(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/viaje/compartido/:token" element={<ViajeCompartido />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ViajeCompartido', () => {
  it('muestra únicamente la ruta y el estado recibidos por el enlace', async () => {
    soporteServiceMock.validarTokenCompartirViaje.mockResolvedValueOnce(sharedTrip);
    renderSharedTrip('/viaje/compartido/synthetic-token');

    expect(await screen.findByText('Viaje en curso')).toBeInTheDocument();
    expect(screen.getByText('Punto de origen')).toBeInTheDocument();
    expect(screen.getByText('Punto de destino')).toBeInTheDocument();
    expect(soporteServiceMock.validarTokenCompartirViaje).toHaveBeenCalledWith('synthetic-token');
  });

  it('muestra un error público genérico para tokens vencidos o revocados', async () => {
    soporteServiceMock.validarTokenCompartirViaje.mockRejectedValueOnce(
      new Error('Enlace no encontrado, expirado o revocado'),
    );
    renderSharedTrip('/viaje/compartido/revoked-token');

    expect(await screen.findByRole('alert'))
      .toHaveTextContent('El enlace no es válido, expiró o fue revocado.');
  });
});
