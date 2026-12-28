import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { serviceMock } = vi.hoisted(() => ({
  serviceMock: {
    listarCancelacionesRegion: vi.fn(),
    listarViajesBloqueados: vi.fn(),
    listarAuditoria: vi.fn(),
    obtenerResumen: vi.fn(),
    revertir: vi.fn(),
    resolverViajeBloqueado: vi.fn(),
  },
}));

vi.mock('../../src/services/cancelaciones', async () => ({
  ...(await vi.importActual<typeof import('../../src/services/cancelaciones')>('../../src/services/cancelaciones')),
  cancelacionesService: serviceMock,
}));
vi.mock('../../src/hooks', () => ({ useAuth: () => ({ usuario: { id: 'support-1' } }) }));
vi.mock('../../src/components/common/NavBar', () => ({ NavBar: ({ titulo }: { titulo: string }) => <nav aria-label="Principal">{titulo}</nav> }));

import { GestionCasosCancelacion } from '../../src/components/soporte/GestionCasosCancelacion';

const cancelacion = {
  id: 'canc-1', usuario_id: 'user-1', tipo_servicio: 'viaje', motivo: 'Cambio de planes', atribuible: true,
  revertida: false, numero_en_30d: 2, nivel: 'aviso', creado_en: '2026-12-10T10:00:00Z', perfiles: { nombre: 'Ana Pasajera' },
};
const viaje = { viaje_id: 'abcdef12-0000-0000-0000-000000000000', estado: 'en_camino', motivo_bloqueo: 'turno_nulo', chofer_id: 'driver-1', creado_en: '2026-12-10T10:00:00Z' };
const pausado = { contador_vigente: 5, nivel_vigente: 'pausa', pausa_activa: true, pausa_hasta: '2026-12-16T18:00:00Z', ventana_dias: 30 };
const levantado = { contador_vigente: 4, nivel_vigente: 'advertencia', pausa_activa: false, pausa_hasta: null, ventana_dias: 30 };

function renderPage() {
  return render(<MemoryRouter><GestionCasosCancelacion /></MemoryRouter>);
}

beforeEach(() => {
  vi.clearAllMocks();
  serviceMock.listarCancelacionesRegion.mockResolvedValue([cancelacion, { ...cancelacion, id: 'canc-2', revertida: true }]);
  serviceMock.listarViajesBloqueados.mockResolvedValue([viaje]);
  serviceMock.listarAuditoria.mockResolvedValue([
    { id: 'a1', accion: 'cancelacion_revertida', registro_id: 'canc-0', creado_en: '2026-12-11T10:00:00Z', detalles: { motivo: 'Causa del servicio' } },
  ]);
  serviceMock.obtenerResumen.mockResolvedValue(pausado);
  serviceMock.revertir.mockResolvedValue({ id: 'canc-1', usuario_id: 'user-1', revertida: true });
  serviceMock.resolverViajeBloqueado.mockResolvedValue({ id: viaje.viaje_id, estado: 'cancelado' });
});

describe('soporte regional: casos de cancelación', () => {
  it('muestra cancelaciones, viajes bloqueados con su motivo y la auditoría sin identificadores técnicos', async () => {
    renderPage();
    expect(await screen.findByText('Cancelaciones de los últimos 30 días')).toBeInTheDocument();
    expect(screen.getByText('El chofer no tiene un turno asociado')).toBeInTheDocument();
    expect(screen.getByText(/Cancelación revertida · Causa del servicio/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Revisar cancelación/ })).toHaveLength(1);
    expect(document.body.textContent).not.toContain('abcdef12-0000');
  });

  it('exige motivo, pide confirmación, revierte y muestra contador y pausa retirada del servidor', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Revisar cancelación de Ana Pasajera' }));
    expect(await screen.findByText('Activa hasta', { exact: false })).toBeInTheDocument();
    const revertir = screen.getByRole('button', { name: 'Revertir atribución' });
    expect(revertir).toBeDisabled();

    await user.type(screen.getByLabelText('Motivo de la reversión *'), '  Cancelación por causa del servicio  ');
    serviceMock.obtenerResumen.mockResolvedValue(levantado);
    await user.click(revertir);
    expect(serviceMock.revertir).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Contador vigente: 4. La pausa por cancelaciones fue retirada.');
    expect(serviceMock.revertir).toHaveBeenCalledTimes(1);
    expect(serviceMock.revertir).toHaveBeenCalledWith('canc-1', '  Cancelación por causa del servicio  ');
    expect(serviceMock.listarCancelacionesRegion).toHaveBeenCalledTimes(2);
  });

  it('informa que la pausa permanece cuando el servidor aún cuenta cinco', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Revisar cancelación de Ana Pasajera' }));
    await user.type(await screen.findByLabelText('Motivo de la reversión *'), 'Revisión');
    await user.click(screen.getByRole('button', { name: 'Revertir atribución' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('La pausa permanece hasta su vencimiento.');
  });

  it('traduce el rechazo de autorización y el error de red sin mostrar detalles técnicos', async () => {
    const user = userEvent.setup();
    serviceMock.revertir.mockRejectedValueOnce(Object.assign(new Error('permission denied for function revertir'), { code: '42501' }));
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Revisar cancelación de Ana Pasajera' }));
    await user.type(await screen.findByLabelText('Motivo de la reversión *'), 'Revisión');
    await user.click(screen.getByRole('button', { name: 'Revertir atribución' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No tienes autorización para realizar esta acción.');
    expect(document.body.textContent).not.toMatch(/permission denied|revertir_/);

    serviceMock.revertir.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await user.click(screen.getByRole('button', { name: 'Revertir atribución' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor.'));
  });

  it('evita el doble envío de la reversión', async () => {
    const user = userEvent.setup();
    let release: (value: unknown) => void = () => undefined;
    serviceMock.revertir.mockReturnValue(new Promise(resolve => { release = resolve; }));
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Revisar cancelación de Ana Pasajera' }));
    await user.type(await screen.findByLabelText('Motivo de la reversión *'), 'Revisión');
    await user.click(screen.getByRole('button', { name: 'Revertir atribución' }));
    const confirmar = screen.getByRole('button', { name: 'Confirmar' });
    await user.click(confirmar);
    await user.click(confirmar);
    expect(serviceMock.revertir).toHaveBeenCalledTimes(1);
    release({ id: 'canc-1', usuario_id: 'user-1', revertida: true });
    expect(await screen.findByRole('status')).toBeInTheDocument();
  });

  it('resuelve un viaje bloqueado con razón obligatoria y confirmación', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: 'Resolver viaje abcdef12' }));
    const cancelar = screen.getByRole('button', { name: 'Cancelar viaje administrativamente' });
    expect(cancelar).toBeDisabled();
    await user.type(screen.getByLabelText('Razón de la resolución *'), 'Turno inválido verificado');
    await user.click(cancelar);
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByRole('status')).toHaveTextContent('El viaje bloqueado fue cancelado administrativamente.');
    expect(serviceMock.resolverViajeBloqueado).toHaveBeenCalledWith(viaje.viaje_id, 'Turno inválido verificado');
  });

  it('muestra un error traducido si no se pueden cargar los casos', async () => {
    serviceMock.listarCancelacionesRegion.mockRejectedValue(new TypeError('Failed to fetch'));
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor.');
  });
});
