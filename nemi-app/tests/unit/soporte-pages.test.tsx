import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../src/stores';

const { hooksMock, supabaseMock, soporteServiceMock } = vi.hoisted(() => ({
  hooksMock: { useAuth: vi.fn() },
  supabaseMock: { from: vi.fn() },
  soporteServiceMock: {
    obtenerNotasInternas: vi.fn(),
    agregarNotaInternaIncidencia: vi.fn(),
    agregarNotaIncidencia: vi.fn(),
    transicionarSOS: vi.fn(),
  },
}));

vi.mock('../../src/hooks', () => hooksMock);
vi.mock('../../src/config/supabase', () => ({ supabase: supabaseMock }));
vi.mock('../../src/services/soporte', () => ({ soporteService: soporteServiceMock }));

import { AnalizadorCancelaciones } from '../../src/components/soporte/AnalizadorCancelaciones';
import { IncidenciaDetalle } from '../../src/components/soporte/IncidenciaDetalle';
import { ListaIncidencias } from '../../src/components/soporte/ListaIncidencias';
import { ManejadorSOS } from '../../src/components/soporte/ManejadorSOS';
import type { Incidencia } from '../../src/types/database';
import { queuePostgrestResponses } from '../helpers/postgrest-mock';

const ok = (data: unknown = null) => ({ data, error: null });

const incident: Incidencia = {
  id: 'incident-12345678',
  region_id: 'region-jona',
  origen_id: 'passenger-1',
  origen_tipo: 'pasajero',
  tipo: 'viaje',
  descripcion: 'El pasajero informa un problema con su viaje.',
  viaje_id: 'ride-1',
  pedido_id: null,
  fotos: [],
  estado: 'abierta',
  asignado_a: null,
  resolucion: null,
  urgencia: 'alta',
  notas_soporte: [{
    usuario_id: 'support-1',
    usuario: 'Soporte local',
    fecha: '2026-11-30T12:00:00Z',
    contenido: 'Respuesta visible para el reportante.',
  }],
  creado_en: '2026-11-30T10:00:00Z',
  actualizado_en: '2026-11-30T12:00:00Z',
};

function CurrentPath() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

function renderAt(path: string, route: string, page: ReactNode) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <CurrentPath />
      <Routes>
        <Route path={route} element={page} />
        <Route path="*" element={<p>Ruta destino</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  hooksMock.useAuth.mockReturnValue({ usuario: { id: 'support-1' } });
  useAuthStore.getState().setPerfil({
    id: 'support-1',
    email: 'support@nemi.test',
    tipo_usuario: 'soporte',
    nombre: 'Soporte local',
    telefono: '5550100',
    foto_perfil: null,
    activo: true,
    region_id: 'region-jona',
    creado_en: '2026-01-01T00:00:00Z',
    actualizado_en: '2026-01-01T00:00:00Z',
  });
  soporteServiceMock.obtenerNotasInternas.mockResolvedValue([]);
  soporteServiceMock.agregarNotaInternaIncidencia.mockResolvedValue('note-1');
  soporteServiceMock.agregarNotaIncidencia.mockResolvedValue([]);
});

describe('AnalizadorCancelaciones', () => {
  it('usa columnas reales y clasifica cuentas con cinco cancelaciones', async () => {
    const cancellations = Array.from({ length: 5 }, (_, index) => ({
      id: `cancellation-${index}`,
      usuario_id: 'passenger-1',
      tipo_servicio: 'viaje',
      motivo: index < 3 ? 'Cambio de planes' : 'Demora',
      creado_en: '2026-11-30T12:00:00Z',
      perfiles: { nombre: 'Pasajero A', tipo_usuario: 'pasajero' },
    }));
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok(cancellations),
      ok(cancellations),
    ]);
    const user = userEvent.setup();
    renderAt('/soporte/analisis-cancelaciones', '/soporte/analisis-cancelaciones', <AnalizadorCancelaciones />);

    expect(await screen.findByText('Pausa 24h')).toBeInTheDocument();
    expect(screen.getByText('Pasajero A')).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText('Tipo de Usuario'), 'chofer');
    await waitFor(() => expect(postgrest.calls.some(
      call => call.table === 'cancelaciones' && call.method === 'eq' &&
        call.args[0] === 'perfiles.tipo_usuario' && call.args[1] === 'chofer',
    )).toBe(true));
    expect(postgrest.calls.some(
      call => call.table === 'cancelaciones' && call.method === 'gte' && call.args[0] === 'creado_en',
    )).toBe(true);
    expect(postgrest.calls.some(
      call => call.table === 'cancelaciones' && call.method === 'order' && call.args[0] === 'creado_en',
    )).toBe(true);
  });
});

describe('IncidenciaDetalle', () => {
  it('separa notas internas de las respuestas públicas y oculta el UUID completo', async () => {
    queuePostgrestResponses(supabaseMock, [ok(incident), ok(incident)]);
    soporteServiceMock.obtenerNotasInternas
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{
        id: 'private-note-1',
        usuario_id: 'support-1',
        contenido: 'Nota para el equipo de soporte.',
        creado_en: '2026-11-30T13:00:00Z',
      }]);
    const user = userEvent.setup();
    renderAt('/soporte/incidencia/incident-12345678', '/soporte/incidencia/:id', <IncidenciaDetalle />);

    expect(await screen.findByText('Folio: INCIDENT')).toBeInTheDocument();
    expect(screen.queryByText(`ID: ${incident.id}`)).not.toBeInTheDocument();
    expect(screen.getByText('Respuesta visible para el reportante.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Nota de soporte'), 'Nota para el equipo de soporte.');
    await user.click(screen.getByRole('button', { name: 'Agregar nota' }));

    expect(await screen.findByText(/Nota interna/)).toBeInTheDocument();
    expect(screen.getByText('Nota para el equipo de soporte.')).toBeInTheDocument();
    expect(soporteServiceMock.agregarNotaInternaIncidencia).toHaveBeenCalledWith(
      incident.id,
      'Nota para el equipo de soporte.',
    );
  });
});

describe('ListaIncidencias', () => {
  it('filtra por estado y urgencia y abre el detalle mediante teclado/click', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok([incident]),
      ok([incident]),
    ]);
    const user = userEvent.setup();
    renderAt('/soporte/incidencias', '/soporte/incidencias', <ListaIncidencias />);

    expect(await screen.findByText(incident.descripcion)).toBeInTheDocument();
    const card = screen.getByRole('button', { name: /El pasajero informa un problema/ });
    card.focus();
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('path')).toHaveTextContent('/soporte/incidencia/incident-12345678');
    expect(postgrest.calls.some(
      call => call.table === 'incidencias' && call.method === 'in' &&
        call.args[0] === 'estado' && call.args[1] instanceof Array,
    )).toBe(true);
  });
});

describe('ManejadorSOS', () => {
  it('resuelve un SOS mediante RPC y no actualiza la tabla directamente', async () => {
    const sos = {
      id: 'sos-12345678',
      origen_id: 'passenger-1',
      origen_tipo: 'pasajero',
      estado: 'en_proceso',
      lat: 18.78,
      lng: -98.9,
      creado_en: '2026-11-30T12:00:00Z',
      resuelto_por: null,
      fecha_resolucion: null,
      notas_soporte: null,
    };
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok([sos]),
      ok([{ ...sos, estado: 'resuelto', notas_soporte: 'Ambulancia notificada' }]),
    ]);
    soporteServiceMock.transicionarSOS.mockResolvedValue({
      ...sos,
      estado: 'resuelto',
      notas_soporte: 'Ambulancia notificada',
    });
    const user = userEvent.setup();
    renderAt('/soporte/sos', '/soporte/sos', <ManejadorSOS />);

    expect(await screen.findByText('18.780000, -98.900000')).toBeInTheDocument();
    expect(postgrest.calls.some(
      call => call.table === 'sos_eventos' && call.method === 'order' && call.args[0] === 'creado_en',
    )).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Resolver emergencia' }));
    await user.type(screen.getByLabelText('Notas de Resolución (Opcional)'), 'Ambulancia notificada');
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));

    await waitFor(() => expect(screen.getByText('RESUELTO')).toBeInTheDocument());
    expect(soporteServiceMock.transicionarSOS).toHaveBeenCalledWith(
      sos.id,
      'resolver',
      'Ambulancia notificada',
    );
    expect(postgrest.calls.some(call => call.table === 'sos_eventos' && call.method === 'update')).toBe(false);
  });
});
