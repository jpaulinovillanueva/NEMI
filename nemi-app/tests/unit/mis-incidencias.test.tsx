import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Incidencia } from '../../src/types/database';

const { hooksMock, soporteServiceMock } = vi.hoisted(() => ({
  hooksMock: { useAuth: vi.fn() },
  soporteServiceMock: {
    obtenerIncidenciasPropias: vi.fn(),
    obtenerIncidenciaPropia: vi.fn(),
    obtenerUrlFotoIncidencia: vi.fn(),
  },
}));

vi.mock('../../src/hooks', () => hooksMock);
vi.mock('../../src/services/soporte', () => ({ soporteService: soporteServiceMock }));

import { MisIncidencias } from '../../src/components/pasajero/MisIncidencias';

const incident: Incidencia = {
  id: 'incident-1',
  region_id: 'region-jona',
  origen_id: 'passenger-1',
  origen_tipo: 'pasajero',
  tipo: 'viaje',
  descripcion: 'El vehículo tomó una ruta distinta.',
  viaje_id: 'ride-1',
  pedido_id: null,
  fotos: ['passenger-1/incidents/photo.png'],
  estado: 'en_revision',
  asignado_a: null,
  resolucion: 'Estamos revisando tu reporte.',
  urgencia: 'media',
  notas_soporte: [{
    usuario_id: 'support-1',
    usuario: 'Soporte local',
    fecha: '2026-02-01T10:00:00Z',
    contenido: 'Gracias por avisarnos.',
  }],
  creado_en: '2026-02-01T09:00:00Z',
  actualizado_en: '2026-02-01T10:00:00Z',
};

function CurrentPath() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

function renderIncidents(path = '/pasajero/incidencias') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <CurrentPath />
      <Routes>
        <Route path="/pasajero/incidencias" element={<MisIncidencias />} />
        <Route path="/pasajero/incidencias/reportar" element={<p>Formulario de reporte</p>} />
        <Route path="/pasajero/incidencias/:id" element={<MisIncidencias />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  hooksMock.useAuth.mockReturnValue({ usuario: { id: 'passenger-1' } });
  soporteServiceMock.obtenerIncidenciasPropias.mockResolvedValue([incident]);
  soporteServiceMock.obtenerIncidenciaPropia.mockResolvedValue(incident);
  soporteServiceMock.obtenerUrlFotoIncidencia.mockResolvedValue('http://local.test/photo-signed');
});

describe('MisIncidencias', () => {
  it('lista reportes del usuario, abre formulario propio y no expone acciones administrativas', async () => {
    const user = userEvent.setup();
    renderIncidents();

    expect(await screen.findByText('El vehículo tomó una ruta distinta.')).toBeInTheDocument();
    expect(soporteServiceMock.obtenerIncidenciasPropias).toHaveBeenCalledWith('passenger-1');
    expect(screen.getByText('En revisión')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /cambiar estado|agregar nota/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Reportar una incidencia' }));
    expect(await screen.findByText('Formulario de reporte')).toBeInTheDocument();
  });

  it('muestra detalle, respuesta de soporte, foto firmada y enlace al viaje relacionado', async () => {
    renderIncidents('/pasajero/incidencias/incident-1');

    expect(await screen.findByRole('heading', { name: 'Seguimiento de incidencia' })).toBeInTheDocument();
    expect(screen.getByText('Estamos revisando tu reporte.')).toBeInTheDocument();
    expect(screen.getByText('Gracias por avisarnos.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver viaje relacionado' })).toHaveAttribute(
      'href',
      '/pasajero/viaje/ride-1',
    );
    expect(await screen.findByRole('img', { name: 'Foto adjunta a la incidencia' })).toHaveAttribute(
      'src',
      'http://local.test/photo-signed',
    );
    expect(soporteServiceMock.obtenerIncidenciaPropia).toHaveBeenCalledWith('incident-1', 'passenger-1');
  });

  it('muestra estado vacío y permite reintentar un fallo de lectura', async () => {
    soporteServiceMock.obtenerIncidenciasPropias
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error('database unavailable'))
      .mockResolvedValueOnce([incident]);
    const { rerender } = renderIncidents();
    expect(await screen.findByText('Aún no tienes incidencias')).toBeInTheDocument();

    rerender(
      <MemoryRouter initialEntries={['/pasajero/incidencias']}>
        <MisIncidencias />
      </MemoryRouter>,
    );
    await waitFor(() => expect(soporteServiceMock.obtenerIncidenciasPropias).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('alert')).toHaveTextContent('database unavailable');
    await userEvent.setup().click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(await screen.findByText('El vehículo tomó una ruta distinta.')).toBeInTheDocument();
  });

  it('no revela detalle inexistente o ajeno y presenta un mensaje de acceso seguro', async () => {
    soporteServiceMock.obtenerIncidenciaPropia.mockResolvedValue(null);
    renderIncidents('/pasajero/incidencias/private-incident');

    expect(await screen.findByRole('heading', { name: 'Incidencia no disponible' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('No encontramos esta incidencia o no tienes permiso');
    expect(screen.queryByText(incident.descripcion)).not.toBeInTheDocument();
  });
});
