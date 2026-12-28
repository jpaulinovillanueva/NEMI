import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { hooksMock, supabaseMock, repartidorServiceMock } = vi.hoisted(() => ({
  hooksMock: { useAuth: vi.fn() },
  supabaseMock: { from: vi.fn() },
  repartidorServiceMock: {
    obtenerPedidosAsignados: vi.fn(),
    obtenerHistorialEntregas: vi.fn(),
    actualizarEstadoPedido: vi.fn(),
    registrarCobro: vi.fn(),
    crearTurnoReparto: vi.fn(),
    cerrarTurnoReparto: vi.fn(),
  },
}));

vi.mock('../../src/hooks', () => hooksMock);
vi.mock('../../src/config/supabase', () => ({ supabase: supabaseMock }));
vi.mock('../../src/services/repartidor', () => ({ repartidorService: repartidorServiceMock }));

import { AsignacionesReparto } from '../../src/components/repartidor/AsignacionesReparto';
import { HistorialRepartidor } from '../../src/components/repartidor/HistorialRepartidor';
import { MisRelaciones } from '../../src/components/repartidor/MisRelaciones';
import { TurnoReparto } from '../../src/components/repartidor/TurnoReparto';
import { queuePostgrestResponses } from '../helpers/postgrest-mock';

const ok = (data: unknown = null) => ({ data, error: null });

const order = {
  id: 'pedido-12345678',
  comercio_id: 'commerce-role-1',
  cliente_nombre: 'Cliente B',
  cliente_telefono: '5550101',
  cliente_lat: 18.78,
  cliente_lng: -98.9,
  cliente_referencia: 'Centro',
  articulos: [{ nombre: 'Agua', cantidad: 2, precio: 10 }],
  total_pedido: 20,
  repartidor_id: 'courier-role-1',
  estado: 'asignado' as const,
  metodo_pago: 'efectivo' as const,
  creado_en: '2026-11-30T12:00:00Z',
  actualizado_en: '2026-11-30T12:00:00Z',
};

function CurrentPath() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

function renderAt(path: string, page: ReactNode) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <CurrentPath />
      <Routes>
        <Route path={path} element={page} />
        <Route path="*" element={<p>Ruta destino</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  hooksMock.useAuth.mockReturnValue({ usuario: { id: 'courier-profile-1' } });
  repartidorServiceMock.obtenerPedidosAsignados.mockResolvedValue([]);
  repartidorServiceMock.obtenerHistorialEntregas.mockResolvedValue([]);
  repartidorServiceMock.actualizarEstadoPedido.mockResolvedValue(order);
  repartidorServiceMock.registrarCobro.mockResolvedValue({
    cambio: 5,
    montoEntregado: 25,
    totalPedido: 20,
  });
  repartidorServiceMock.crearTurnoReparto.mockResolvedValue({
    id: 'shift-1',
    estado: 'activo',
    inicio: '2026-11-30T12:00:00Z',
  });
  repartidorServiceMock.cerrarTurnoReparto.mockResolvedValue({});
});

describe('AsignacionesReparto', () => {
  it('cambia el estado de una entrega tras confirmación', async () => {
    queuePostgrestResponses(supabaseMock, [ok({ id: 'courier-role-1' }), ok({ id: 'courier-role-1' })]);
    repartidorServiceMock.obtenerPedidosAsignados.mockResolvedValue([order]);
    const user = userEvent.setup();
    renderAt('/repartidor/asignaciones', <AsignacionesReparto />);

    expect(await screen.findByText('Cliente B')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /→.*Recogido/ }));
    expect(screen.getByRole('heading', { name: 'Actualizar estado del pedido' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));

    await waitFor(() => expect(repartidorServiceMock.actualizarEstadoPedido)
      .toHaveBeenCalledWith('pedido-12345678', 'recogido'));
  });

  it('valida y registra un cobro con idempotency key por pedido', async () => {
    const inTransitOrder = { ...order, estado: 'en_camino' as const };
    queuePostgrestResponses(supabaseMock, [ok({ id: 'courier-role-1' }), ok({ id: 'courier-role-1' })]);
    repartidorServiceMock.obtenerPedidosAsignados.mockResolvedValue([inTransitOrder]);
    const user = userEvent.setup();
    renderAt('/repartidor/asignaciones', <AsignacionesReparto />);

    const amount = await screen.findByLabelText('Monto recibido');
    await user.clear(amount);
    await user.type(amount, '25');
    await user.selectOptions(screen.getByLabelText('Método de pago'), 'transferencia');
    await user.click(screen.getByRole('button', { name: '💳 Cobrar y marcar entregado' }));

    expect(await screen.findByText(/Cobro registrado\. Cambio: \$5\.00/)).toBeInTheDocument();
    expect(repartidorServiceMock.registrarCobro).toHaveBeenCalledWith(
      'pedido-12345678',
      25,
      'transferencia',
      'nemi-cobro-pedido-12345678',
    );
  });
});

describe('HistorialRepartidor', () => {
  it('consulta pedidos del rol de repartidor y suma los entregados', async () => {
    const delivered = {
      ...order,
      estado: 'entregado',
      comercios: { nombre_establecimiento: 'Comercio Centro' },
    };
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok({ id: 'courier-role-1' }),
      ok([delivered]),
    ]);
    renderAt('/repartidor/historial', <HistorialRepartidor />);

    expect(await screen.findByText('Comercio Centro')).toBeInTheDocument();
    expect(screen.getByText(/Pedido #PEDIDO-1/)).toBeInTheDocument();
    expect(screen.getAllByText('$20.00')).toHaveLength(2);
    expect(postgrest.calls.some(
      call => call.table === 'pedidos' && call.method === 'eq' &&
        call.args[0] === 'repartidor_id' && call.args[1] === 'courier-role-1',
    )).toBe(true);
    expect(postgrest.calls.some(
      call => call.table === 'pedidos' && call.method === 'order' && call.args[0] === 'creado_en',
    )).toBe(true);
  });
});

describe('MisRelaciones', () => {
  it('consulta la tabla real, lista comercios disponibles y registra la relación activa', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok([]),
      ok([{ perfil_id: 'commerce-profile-1', nombre_establecimiento: 'Comercio Centro', activo: true }]),
      ok(null),
      ok([{
        comercio_id: 'commerce-profile-1',
        fecha_inicio: '2026-11-30T12:00:00Z',
      }]),
      ok([{ perfil_id: 'commerce-profile-1', nombre_establecimiento: 'Comercio Centro', activo: true }]),
    ]);
    const user = userEvent.setup();
    renderAt('/repartidor/mis-relaciones', <MisRelaciones />);

    await user.click(await screen.findByRole('button', { name: /Vincular Nuevo Comercio/ }));
    await user.click(await screen.findByRole('button', { name: /Comercio Centro/ }));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));

    await screen.findByText(/Vinculado:/);
    const insert = postgrest.calls.find(
      call => call.table === 'relaciones_repartidor_comercio' && call.method === 'insert',
    );
    expect(insert?.args[0]).toEqual([{
      repartidor_id: 'courier-profile-1',
      comercio_id: 'commerce-profile-1',
      estado: 'activa',
    }]);
  });
});

describe('TurnoReparto', () => {
  it('inicia un turno con el perfil de repartidor y navega al dashboard', async () => {
    queuePostgrestResponses(supabaseMock, [
      ok({ id: 'courier-role-1' }),
      ok(null),
      ok({ id: 'courier-role-1' }),
    ]);
    const user = userEvent.setup();
    renderAt('/repartidor/turno', <TurnoReparto />);

    await user.click(await screen.findByRole('button', { name: '🟢 Iniciar Turno de Reparto' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));

    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/repartidor/dashboard'));
    expect(repartidorServiceMock.crearTurnoReparto).toHaveBeenCalledWith('courier-role-1');
  });

  it('muestra la sesión activa y permite cerrarla tras confirmación', async () => {
    queuePostgrestResponses(supabaseMock, [
      ok({ id: 'courier-role-1' }),
      ok({ id: 'shift-1', estado: 'activo', inicio: new Date().toISOString() }),
    ]);
    const user = userEvent.setup();
    renderAt('/repartidor/turno', <TurnoReparto />);

    expect(await screen.findByText('Estás disponible para recibir entregas')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '⏹️ Cerrar Turno' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));

    await waitFor(() => expect(repartidorServiceMock.cerrarTurnoReparto).toHaveBeenCalledWith('shift-1'));
  });
});
