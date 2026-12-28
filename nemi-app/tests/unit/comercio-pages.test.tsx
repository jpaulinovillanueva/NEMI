import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { hooksMock, supabaseMock, comercioServiceMock, transitionMock } = vi.hoisted(() => ({
  hooksMock: { useAuth: vi.fn() },
  supabaseMock: { from: vi.fn() },
  comercioServiceMock: { obtenerComercioPorPerfil: vi.fn() },
  transitionMock: vi.fn(),
}));

vi.mock('../../src/hooks', () => hooksMock);
vi.mock('../../src/config/supabase', () => ({ supabase: supabaseMock }));
vi.mock('../../src/services/comercio', () => ({ comercioService: comercioServiceMock }));
vi.mock('../../src/services/pedidos', () => ({ transicionarPedido: transitionMock }));

import { PedidoDetalle } from '../../src/components/comercio/PedidoDetalle';
import { PedidosRecibidos } from '../../src/components/comercio/PedidosRecibidos';
import { queuePostgrestResponses } from '../helpers/postgrest-mock';

const ok = (data: unknown = null) => ({ data, error: null });

const pedido = {
  id: 'pedido-12345678',
  comercio_id: 'commerce-role-1',
  cliente_nombre: 'Cliente A',
  cliente_telefono: '5550100',
  cliente_lat: 18.78,
  cliente_lng: -98.9,
  cliente_referencia: 'Centro',
  articulos: [{ nombre: 'Agua', cantidad: 2, precio: 10 }],
  total_pedido: 20,
  repartidor_id: null,
  estado: 'pendiente' as const,
  metodo_pago: 'efectivo' as const,
  creado_en: '2026-11-30T12:00:00Z',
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
  hooksMock.useAuth.mockReturnValue({ usuario: { id: 'commerce-profile-1' } });
  comercioServiceMock.obtenerComercioPorPerfil.mockResolvedValue({ id: 'commerce-role-1' });
  transitionMock.mockResolvedValue({ ...pedido, estado: 'confirmado' });
});

describe('PedidoDetalle', () => {
  it('limita el pedido al comercio autenticado y confirma una transición válida', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok(pedido),
      ok({ ...pedido, estado: 'confirmado' }),
    ]);
    const user = userEvent.setup();
    renderAt('/comercio/pedido/pedido-12345678', '/comercio/pedido/:id', <PedidoDetalle />);

    expect(await screen.findByText('Cliente A · 5550100')).toBeInTheDocument();
    expect(screen.getByText('Agua')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '✅ Confirmar Pedido' }));
    expect(screen.getByRole('heading', { name: '✅ Confirmar Pedido' })).toBeInTheDocument();
    expect(transitionMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(transitionMock).toHaveBeenCalledWith('pedido-12345678', 'confirmado'));
    expect(await screen.findByText('✅ Confirmado')).toBeInTheDocument();
    expect(postgrest.calls.some(
      call => call.table === 'pedidos' && call.method === 'eq' &&
        call.args[0] === 'comercio_id' && call.args[1] === 'commerce-role-1',
    )).toBe(true);
  });
});

describe('PedidosRecibidos', () => {
  it('filtra por comercio y estado y navega al detalle con un control accesible', async () => {
    queuePostgrestResponses(supabaseMock, [ok([pedido])]);
    const user = userEvent.setup();
    renderAt('/comercio/pedidos', '/comercio/pedidos', <PedidosRecibidos />);

    expect(await screen.findByText('Pedido #PEDIDO-1')).toBeInTheDocument();
    expect(screen.getByText(/Agua\s*x\s*2/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ver Detalle' }));

    expect(screen.getByTestId('path')).toHaveTextContent('/comercio/pedido/pedido-12345678');
    expect(comercioServiceMock.obtenerComercioPorPerfil).toHaveBeenCalledWith('commerce-profile-1');
    expect(supabaseMock.from).toHaveBeenCalledWith('pedidos');
  });
});
