import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../src/stores';

const { hooksMock, supabaseMock, queryData, mandadoServiceMock } = vi.hoisted(() => ({
  hooksMock: {
    useAuth: vi.fn(),
  },
  supabaseMock: {
    from: vi.fn(),
    rpc: vi.fn(),
  },
  queryData: {
    single: {} as Record<string, unknown>,
    lists: {} as Record<string, unknown[]>,
    ranged: {} as Record<string, unknown[]>,
  },
  mandadoServiceMock: {
    listarTransferenciasComercio: vi.fn(),
    confirmarTransferencia: vi.fn(),
  },
}));

vi.mock('../../src/hooks', () => hooksMock);
vi.mock('../../src/config/supabase', () => ({ supabase: supabaseMock }));
vi.mock('../../src/services/mandado', () => ({ mandadoService: mandadoServiceMock }));

import { ChoferDashboard } from '../../src/components/chofer/Dashboard';
import { ComercialoDashboard } from '../../src/components/comercio/Dashboard';
import { PasajeroDashboard } from '../../src/components/pasajero/Dashboard';
import { RepartidorDashboard } from '../../src/components/repartidor/Dashboard';
import { SoporteDashboard } from '../../src/components/soporte/Dashboard';

const profile = {
  id: 'profile-1',
  email: 'user@nemi.test',
  tipo_usuario: 'pasajero' as const,
  nombre: 'Usuario local',
  telefono: '5550100',
  foto_perfil: null,
  activo: true,
  region_id: 'region-jona',
  creado_en: '2026-01-01T00:00:00Z',
  actualizado_en: '2026-01-01T00:00:00Z',
};

const activeTrip = {
  id: 'ride-active',
  origen_referencia: 'Centro',
  destino_referencia: 'Clínica',
  estado: 'asignado',
  tarifa_total: 120,
  tarifa_chofer: 96,
  creado_en: '2026-01-01T10:00:00Z',
};

const historyTrip = {
  ...activeTrip,
  id: 'ride-old',
  estado: 'completado',
  creado_en: '2025-12-01T10:00:00Z',
};

const availableRequest = {
  id: 'request-1',
  origen_referencia: 'Centro',
  destino_referencia: 'Clínica',
  tarifa_estimada: 120,
};

const activeOrder = {
  id: 'order-active',
  cliente_nombre: 'Cliente',
  cliente_telefono: '5550200',
  cliente_referencia: 'Calle Centro 3',
  estado: 'en_camino',
  total_pedido: 240,
  creado_en: '2026-01-01T10:00:00Z',
};

function CurrentPath() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

function renderDashboard(dashboard: ReactNode, path = '/dashboard') {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <CurrentPath />
      {dashboard}
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.getState().limpiar();
  useAuthStore.getState().setPerfil(profile);
  hooksMock.useAuth.mockReturnValue({ usuario: { id: profile.id } });
  queryData.single = {};
  queryData.lists = {};
  queryData.ranged = {};
  queryData.single.choferes = { id: 'driver-role-1' };
  queryData.single.comercios = {
    id: 'commerce-role-1',
    abierto: true,
    horario_apertura: '08:00:00',
    horario_cierre: '18:00:00',
  };
  queryData.single.repartidores = { id: 'courier-role-1' };
  supabaseMock.rpc.mockResolvedValue({
    data: [{
      responsable_tipo: 'comercio',
      responsable_id: 'commerce-role-1',
      saldo_simulado: 0,
      saldo_pendiente: 0,
      proximo_vencimiento: null,
      cuota_viaje: 1,
      cuota_mandado: 1,
      cuota_pedido: 2,
      tope_deuda: 50,
      cobro_habilitado: false,
      simulacion_activa: true,
      configuracion_disponible: true,
    }],
    error: null,
  });
  supabaseMock.from.mockImplementation((table: string) => {
    let hasDateRange = false;
    let updateValues: Record<string, unknown> | null = null;
    const builder = {
      select: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis(),
      in: vi.fn().mockReturnThis(),
      or: vi.fn().mockReturnThis(),
      order: vi.fn().mockReturnThis(),
      gte: vi.fn().mockImplementation(() => {
        hasDateRange = true;
        return builder;
      }),
      limit: vi.fn().mockImplementation(async () => ({
        data: queryData.lists[table] ?? [],
        error: null,
      })),
      then: (resolve: (result: { data: unknown[]; error: null }) => unknown, reject: (error: unknown) => unknown) =>
        Promise.resolve({
          data: (hasDateRange ? queryData.ranged : queryData.lists)[table] ?? [],
          error: null,
        }).then(resolve, reject),
      maybeSingle: vi.fn().mockImplementation(async () => ({
        data: queryData.single[table]
          ? { ...queryData.single[table], ...updateValues }
          : null,
        error: null,
      })),
      single: vi.fn().mockImplementation(async () => ({
        data: queryData.single[table] ?? null,
        error: null,
      })),
      update: vi.fn((values?: Record<string, unknown>) => {
        updateValues = values ?? null;
        return builder;
      }),
    };
    return builder;
  });
  mandadoServiceMock.listarTransferenciasComercio.mockResolvedValue([]);
  mandadoServiceMock.confirmarTransferencia.mockResolvedValue({});
});

describe('dashboards por rol', () => {
  it('muestra pedir viaje y pedir mandado como acciones principales del pasajero', async () => {
    const user = userEvent.setup();
    renderDashboard(<PasajeroDashboard />);

    expect(await screen.findByRole('heading', { name: 'Sin viajes' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Pedir viaje' }));
    expect(screen.getByTestId('path')).toHaveTextContent('/pasajero/solicitar-viaje');
    await user.click(screen.getByRole('button', { name: 'Pedir mandado' }));
    expect(screen.getByTestId('path')).toHaveTextContent('/pasajero/mandados');
    expect(supabaseMock.from).toHaveBeenCalledWith('viajes');
  });

  it('muestra viaje activo e histórico con acciones de navegación', async () => {
    queryData.single.viajes = activeTrip;
    queryData.lists.viajes = [historyTrip];
    const user = userEvent.setup();
    renderDashboard(<PasajeroDashboard />);

    expect(await screen.findByText(/Viaje en progreso/)).toBeInTheDocument();
    expect(screen.getByText(/Centro → Clínica/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(screen.getByTestId('path')).toHaveTextContent('/pasajero/viaje/ride-active/cancelar');
  });

  it('muestra el estado No disponible del chofer y abre el flujo existente para ponerse en línea', async () => {
    const user = userEvent.setup();
    renderDashboard(<ChoferDashboard />);

    const availability = await screen.findByRole('region', { name: 'Disponibilidad y resumen del chofer' });
    expect(within(availability).getByRole('status')).toHaveTextContent('No disponible');
    expect(screen.getByText('Modo del turno').parentElement).toHaveTextContent('Se elige al iniciar el turno');
    await user.click(screen.getByRole('button', { name: 'Cambiar a en línea' }));
    expect(screen.getByTestId('path')).toHaveTextContent('/chofer/turno');
  });

  it('muestra modo, vehículo y ganancias del día en el resumen del chofer', async () => {
    queryData.single.turnos_chofer = {
      id: 'shift-1',
      vehiculo_id: 'vehicle-1',
      estado: 'activo',
      inicio: '2026-01-01T08:00:00Z',
      acepta_pasajeros: true,
      acepta_mandados: true,
    };
    queryData.single.vehiculos = {
      tipo: 'mototaxi',
      numero_economico: '12',
      color: 'Rojo',
      placa: null,
    };
    queryData.ranged.viajes = [{ tarifa_chofer: 80 }];
    queryData.ranged.mandados = [{ precio_mandado: 20 }];
    renderDashboard(<ChoferDashboard />);

    const availability = await screen.findByRole('region', { name: 'Disponibilidad y resumen del chofer' });
    expect(within(availability).getByRole('status')).toHaveTextContent('En línea');
    expect(screen.getByText('Pasajeros y Mandados')).toBeInTheDocument();
    expect(screen.getByText('mototaxi · N.º 12 · Rojo · Sin placa')).toBeInTheDocument();
    expect(screen.getByText('Ganancia de hoy').parentElement).toHaveTextContent(
      new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(100),
    );
  });

  it('lista solicitudes de chofer y dirige a la pantalla de ofertas por plaza', async () => {
    queryData.single.turnos_chofer = {
      id: 'shift-1',
      estado: 'activo',
      inicio: '2026-01-01T08:00:00Z',
    };
    queryData.single.viajes = null;
    queryData.lists.solicitudes_viaje = [availableRequest];
    const user = userEvent.setup();
    renderDashboard(<ChoferDashboard />);

    expect(await screen.findByText(/1 Solicitudes disponibles/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Proponer precio' }));
    expect(screen.getByTestId('path')).toHaveTextContent('/chofer/solicitudes-disponibles');
    expect(supabaseMock.rpc).not.toHaveBeenCalled();
  });

  it('muestra el estado vacío de pedidos para comercio y habilita acceso a catálogo', async () => {
    const user = userEvent.setup();
    renderDashboard(<ComercialoDashboard />);

    expect(await screen.findByRole('heading', { name: 'Sin pedidos' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '📋 Catálogo' }));
    expect(screen.getByTestId('path')).toHaveTextContent('/comercio/productos');
  });

  it('muestra pedido activo y permite abrir su detalle', async () => {
    queryData.single.pedidos = activeOrder;
    queryData.lists.pedidos = [activeOrder];
    const user = userEvent.setup();
    renderDashboard(<ComercialoDashboard />);

    expect(await screen.findByText(/Pedido en progreso/)).toBeInTheDocument();
    expect(screen.getByLabelText('Saldo de comisión')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Ver detalles' }));
    expect(screen.getByTestId('path')).toHaveTextContent('/comercio/pedido/order-active');
  });

  it('muestra disponibilidad, pedidos nuevos y ventas de hoy, y permite cerrar el comercio', async () => {
    queryData.lists.pedidos = [
      { ...activeOrder, id: 'order-new', estado: 'pendiente' },
      {
        ...activeOrder,
        id: 'order-delivered-today',
        estado: 'entregado',
        total_pedido: 125,
        actualizado_en: new Date().toISOString(),
      },
      {
        ...activeOrder,
        id: 'order-delivered-yesterday',
        estado: 'entregado',
        total_pedido: 300,
        actualizado_en: new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString(),
      },
    ];
    const user = userEvent.setup();
    renderDashboard(<ComercialoDashboard />);

    const availability = await screen.findByRole('region', { name: 'Disponibilidad del comercio' });
    expect(within(availability).getByRole('status')).toHaveTextContent('Abierto');
    expect(within(availability).getByText(/Horario habitual/)).toHaveTextContent('Horario habitual: 08:00–18:00');
    expect(screen.getByLabelText('Resumen de hoy')).toHaveTextContent('Pedidos nuevos1');
    expect(screen.getByLabelText('Resumen de hoy')).toHaveTextContent(
      new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(125),
    );

    await user.click(within(availability).getByRole('button', { name: 'Cerrar comercio' }));
    expect(await within(availability).findByRole('status')).toHaveTextContent('Cerrado');
    expect(within(availability).getByRole('button', { name: 'Abrir comercio' })).toBeInTheDocument();
  });

  it('presenta repartidor no disponible y abre el flujo existente para ponerse disponible', async () => {
    const user = userEvent.setup();
    renderDashboard(<RepartidorDashboard />);

    const availability = await screen.findByRole('region', { name: 'Disponibilidad y entregas de hoy' });
    expect(within(availability).getByRole('status')).toHaveTextContent('No disponible');
    expect(await screen.findByRole('heading', { name: 'Sin asignaciones' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cambiar a disponible' }));
    expect(screen.getByTestId('path')).toHaveTextContent('/repartidor/turno');
  });

  it('muestra al repartidor disponible y el conteo de entregas de hoy', async () => {
    queryData.single.turnos_reparto = {
      id: 'delivery-shift-1',
      estado: 'activo',
      inicio: '2026-01-01T08:00:00Z',
    };
    queryData.ranged.pedidos = [{ id: 'delivered-1' }, { id: 'delivered-2' }];
    queryData.lists.pedidos = [activeOrder];
    renderDashboard(<RepartidorDashboard />);

    const availability = await screen.findByRole('region', { name: 'Disponibilidad y entregas de hoy' });
    expect(availability).toHaveTextContent('Disponible');
    expect(availability).toHaveTextContent('Entregas de hoy');
    expect(availability).toHaveTextContent('2');
  });

  it('muestra asignaciones de reparto y navega a comercios relacionados', async () => {
    queryData.single.turnos_reparto = {
      id: 'delivery-shift-1',
      estado: 'activo',
      inicio: '2026-01-01T08:00:00Z',
    };
    queryData.lists.pedidos = [activeOrder];
    const user = userEvent.setup();
    renderDashboard(<RepartidorDashboard />);

    expect(await screen.findByText('Calle Centro 3')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '🏪 Mis comercios' }));
    expect(screen.getByTestId('path')).toHaveTextContent('/repartidor/comercios');
  });

  it('cuenta incidencias abiertas y eventos SOS de soporte', async () => {
    queryData.lists.incidencias = [{
      id: 'incident-1',
      tipo: 'seguridad',
      urgencia: 'alta',
      descripcion: 'Requiere seguimiento',
      estado: 'abierta',
      creado_en: '2026-01-01T10:00:00Z',
    }];
    queryData.lists.sos_eventos = [{
      id: 'sos-1',
      origen_id: profile.id,
      origen_tipo: 'pasajero',
      lat: 18.79,
      lng: -98.91,
      descripcion: 'Ayuda',
      creado_en: '2026-01-01T10:00:00Z',
    }];
    renderDashboard(<SoporteDashboard />);

    expect(await screen.findByText(/Incidencias \(1\)/)).toBeInTheDocument();
    expect(screen.getByText(/Eventos SOS/)).toBeInTheDocument();
    expect(screen.getByText('Requiere seguimiento')).toBeInTheDocument();
    expect(screen.getByText('SOS activos').parentElement).toHaveTextContent('1');
  });
});
