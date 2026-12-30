import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore, useNotificacionStore } from '../../src/stores';

const { hooksMock, supabaseMock, viajeServiceMock, comisionServiceMock, mandadoServiceMock } = vi.hoisted(() => ({
  hooksMock: {
    useAuth: vi.fn(),
  },
  supabaseMock: {
    from: vi.fn(),
    rpc: vi.fn(),
  },
  viajeServiceMock: {
    obtenerZonas: vi.fn(),
    obtenerSolicitudesPendientes: vi.fn(),
    obtenerRangoPrecio: vi.fn(),
    proponerPrecio: vi.fn(),
    obtenerViajePasajero: vi.fn(),
    obtenerIdentidadChoferViaje: vi.fn(),
    suscribirCambiosViaje: vi.fn(),
  },
  comisionServiceMock: { obtenerResumen: vi.fn() },
  mandadoServiceMock: {
    obtenerConfiguracion: vi.fn(),
    listarChofer: vi.fn(),
    listarDisponibles: vi.fn(),
    obtenerPrecioSugerido: vi.fn(),
  },
}));

vi.mock('../../src/hooks', () => hooksMock);
vi.mock('../../src/config/supabase', () => ({ supabase: supabaseMock }));
vi.mock('../../src/services/viaje', () => ({ viajeService: viajeServiceMock }));
vi.mock('../../src/services/comision', () => ({ comisionService: comisionServiceMock }));
vi.mock('../../src/services/mandado', () => ({ mandadoService: mandadoServiceMock }));

import { SolicitudesDisponibles } from '../../src/components/chofer/SolicitudesDisponibles';
import { RegistroVehiculo } from '../../src/components/chofer/RegistroVehiculo';
import { SeleccionVehiculo } from '../../src/components/chofer/SeleccionVehiculo';
import { TurnoChofer } from '../../src/components/chofer/TurnoChofer';
import { CalificarPasajero } from '../../src/components/chofer/CalificarPasajero';
import { CerrarTurno } from '../../src/components/chofer/CerrarTurno';
import { HistorialChofer } from '../../src/components/chofer/HistorialChofer';
import { ViajeEnProgreso } from '../../src/components/chofer/ViajeEnProgreso';
import { ViajeActivo } from '../../src/components/pasajero/ViajeActivo';
import { MandadoEnProgreso } from '../../src/components/common/MandadoEnProgreso';
import { queuePostgrestResponses } from '../helpers/postgrest-mock';

const ok = (data: unknown = null) => ({ data, error: null });

const request = {
  id: 'request-1',
  pasajero_id: 'passenger-1',
  origen_lat: 18.78,
  origen_lng: -98.9,
  origen_referencia: 'Centro',
  destino_lat: 18.79,
  destino_lng: -98.91,
  destino_referencia: 'Clínica',
  distancia_estimada: 3.2,
  zona_origen_id: 'zone-origin',
  zona_destino_id: 'zone-destination',
  plazas_ocupadas: 1,
  bebes_sin_plaza: 0,
};

const vehicle = {
  id: 'vehicle-1',
  placa: 'ABC123',
  tipo: 'mototaxi',
  chasis: 'CH123',
  foto_unidad: null,
};

function CurrentPath() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

function renderAt(path: string, page: ReactNode, route = path) {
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

function interceptInterval(periodMs: number) {
  let callback: (() => void) | null = null;
  vi.spyOn(window, 'setInterval').mockImplementation((handler, timeout) => {
    if (timeout === periodMs && typeof handler === 'function') callback = handler;
    return 0;
  });
  return () => {
    if (!callback) throw new Error(`No se registró el intervalo de ${periodMs} ms.`);
    callback();
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
  window.localStorage.clear();
  useNotificacionStore.getState().limpiar();
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
  useAuthStore.getState().limpiar();
  useAuthStore.getState().setPerfil({
    id: 'driver-1',
    email: 'chofer@nemi.test',
    tipo_usuario: 'chofer',
    nombre: 'Chofer Local',
    telefono: '5550100',
    foto_perfil: null,
    activo: true,
    region_id: 'region-jona',
    creado_en: '2026-01-01T00:00:00Z',
    actualizado_en: '2026-01-01T00:00:00Z',
  });
  hooksMock.useAuth.mockReturnValue({ usuario: { id: 'driver-1' } });
  viajeServiceMock.obtenerSolicitudesPendientes.mockResolvedValue([]);
  viajeServiceMock.obtenerViajePasajero.mockResolvedValue(null);
  viajeServiceMock.obtenerIdentidadChoferViaje.mockResolvedValue(null);
  viajeServiceMock.suscribirCambiosViaje.mockReturnValue({ unsubscribe: vi.fn() });
  viajeServiceMock.obtenerZonas.mockResolvedValue([
    { id: 'zone-origin', nombre: 'Centro' },
    { id: 'zone-destination', nombre: 'Clínica' },
  ]);
  viajeServiceMock.obtenerRangoPrecio.mockResolvedValue({
    cantidad_observaciones: 0,
    mediana: null,
    minimo: null,
    maximo: null,
    ultima_observacion: null,
    estado_rango: 'DATOS_INSUFICIENTES',
  });
  viajeServiceMock.proponerPrecio.mockResolvedValue(request);
  comisionServiceMock.obtenerResumen.mockResolvedValue({
    responsable_tipo: 'chofer',
    responsable_id: 'driver-role-1',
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
  });
  mandadoServiceMock.obtenerConfiguracion.mockResolvedValue({
    permitir_mandados: true,
    permitir_compra_adelanto: true,
    permitir_compra_chofer: true,
    permitir_transferencia_comercio: true,
    monto_maximo_compra_chofer: 500,
  });
  mandadoServiceMock.listarChofer.mockResolvedValue([]);
  mandadoServiceMock.listarDisponibles.mockResolvedValue([]);
  mandadoServiceMock.obtenerPrecioSugerido.mockResolvedValue({ observaciones: 0, mediana: null });
  useAuthStore.getState().setRegionId('region-jona');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('SolicitudesDisponibles', () => {
  it('muestra estado vacío cuando no hay solicitudes recientes', async () => {
    renderAt('/chofer/solicitudes-disponibles', <SolicitudesDisponibles />);

    expect(await screen.findByRole('heading', { name: 'Sin solicitudes' })).toBeInTheDocument();
    expect(screen.getByText(/El precio lo propones por plaza/)).toBeInTheDocument();
    expect(screen.getByText(/Cuota Nemi de este viaje/)).toBeInTheDocument();
    expect(viajeServiceMock.obtenerSolicitudesPendientes).toHaveBeenCalledWith('region-jona');
  });

  it('avisa al chofer de un viaje nuevo solo con turno activo', async () => {
    const actualizarSolicitudes = interceptInterval(5000);
    viajeServiceMock.obtenerSolicitudesPendientes
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([request]);
    renderAt('/chofer/solicitudes-disponibles', <SolicitudesDisponibles />);

    expect(await screen.findByRole('heading', { name: 'Sin solicitudes' })).toBeInTheDocument();
    queuePostgrestResponses(supabaseMock, [
      ok({ id: 'driver-role-1' }),
      ok({ id: 'shift-1', vehiculo_id: 'vehicle-1' }),
      ok({ tipo: 'mototaxi' }),
    ]);
    act(() => actualizarSolicitudes());

    await waitFor(() => expect(useNotificacionStore.getState().notificaciones).toEqual([
      expect.objectContaining({
        usuario_id: 'driver-1',
        tipo: 'nueva_solicitud',
        deep_link: '/chofer/solicitudes-disponibles',
      }),
    ]));
  });

  describe('MandadoEnProgreso', () => {
    it('muestra solicitudes de mandado con precio sugerido sin dirección ni contacto del cliente', async () => {
      mandadoServiceMock.listarDisponibles.mockResolvedValue([{
        id: 'mandado-1',
        region_id: 'region-jona',
        zona_origen_id: 'zone-origin',
        zona_destino_id: 'zone-destination',
        tipo_mandado: 'compra_chofer',
        descripcion: 'Compra de gas',
        pago_mercancia_metodo: 'chofer_pone',
        monto_mercancia_estimado: 250,
        comercio_nombre: 'Comercio fixture',
        monto_maximo_compra_chofer: 500,
        solicitado_en: '2026-12-01T10:00:00Z',
      }]);
      mandadoServiceMock.obtenerPrecioSugerido.mockResolvedValue({ observaciones: 4, mediana: null });
      queuePostgrestResponses(supabaseMock, [ok({ id: 'driver-role-1' })]);
      renderAt(
        '/chofer/mandados-disponibles',
        <MandadoEnProgreso modo="disponibles" />,
      );

      expect(await screen.findByText('Compra de gas')).toBeInTheDocument();
      expect(screen.getByText('Centro → Clínica')).toBeInTheDocument();
      expect(screen.getByText(/Mercancía estimada: \$250\.00/)).toBeInTheDocument();
      expect(screen.getByText(/4 de 10 mandados entregados y pagados/)).toBeInTheDocument();
      expect(screen.queryByText(/5550100/)).not.toBeInTheDocument();
      expect(screen.queryByText(/Punto de recolección/)).not.toBeInTheDocument();
    });

    it('avisa de un mandado nuevo después de cargar la lista elegible', async () => {
      const actualizarMandados = interceptInterval(7000);
      mandadoServiceMock.listarDisponibles
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{
          id: 'mandado-new',
          region_id: 'region-jona',
          zona_origen_id: 'zone-origin',
          zona_destino_id: 'zone-destination',
          tipo_mandado: 'solo_llevar',
          descripcion: 'Sobre para recoger',
          pago_mercancia_metodo: 'efectivo_adelantado',
          monto_mercancia_estimado: null,
          comercio_nombre: null,
          monto_maximo_compra_chofer: 500,
          solicitado_en: '2026-12-01T10:00:00Z',
        }]);
      queuePostgrestResponses(supabaseMock, [ok({ id: 'driver-role-1' })]);
      renderAt('/chofer/mandados-disponibles', <MandadoEnProgreso modo="disponibles" />);

      expect(await screen.findByRole('heading', { name: 'Sin mandados' })).toBeInTheDocument();
      queuePostgrestResponses(supabaseMock, [ok({ id: 'driver-role-1' })]);
      act(() => actualizarMandados());

      await waitFor(() => expect(useNotificacionStore.getState().notificaciones).toEqual([
        expect.objectContaining({
          usuario_id: 'driver-1',
          tipo: 'nuevo_mandado',
          deep_link: '/chofer/mandados-disponibles',
        }),
      ]));
    });
  });

  it('muestra la mediana como sugerencia editable y propone el total por plazas ocupadas', async () => {
    const requestWithSeats = { ...request, plazas_ocupadas: 2, bebes_sin_plaza: 1 };
    viajeServiceMock.obtenerSolicitudesPendientes.mockResolvedValue([requestWithSeats]);
    viajeServiceMock.obtenerRangoPrecio.mockResolvedValue({
      cantidad_observaciones: 12,
      mediana: 42,
      minimo: 30,
      maximo: 60,
      ultima_observacion: '2026-11-30T12:00:00Z',
      estado_rango: 'RANGO_PRELIMINAR',
    });
    queuePostgrestResponses(supabaseMock, [
      ok({ id: 'driver-role-1' }),
      ok({ id: 'shift-1', vehiculo_id: 'vehicle-1' }),
      ok({ tipo: 'mototaxi' }),
    ]);
    const user = userEvent.setup();
    renderAt('/chofer/solicitudes-disponibles', <SolicitudesDisponibles />);

    const route = await screen.findByRole('region', { name: 'Ruta y plazas de la solicitud' });
    expect(route).toHaveTextContent('Centro');
    expect(route).toHaveTextContent('Clínica');
    expect(route).toHaveTextContent('2 plazas ocupadas · 1 bebé sin plaza (no se cobran)');
    expect(screen.getByText('Distancia estimada: 3.2 km')).toBeInTheDocument();
    expect(await screen.findByText(/mediana de 12 viajes pagados/)).toBeInTheDocument();
    const priceInput = screen.getByLabelText('Tu precio por pasajero (MXN)');
    expect(priceInput).toHaveValue(42);
    const paymentSummary = screen.getByRole('region', { name: 'Total y pago de la solicitud' });
    expect(paymentSummary).toHaveTextContent('$84.00');
    expect(paymentSummary).toHaveTextContent('El pasajero paga en efectivo al chofer.');
    await user.clear(priceInput);
    await user.type(priceInput, '45');
    expect(paymentSummary).toHaveTextContent('$90.00');
    await user.click(screen.getByRole('button', { name: 'Proponer precio por plaza' }));

    expect(await screen.findByText('Oferta enviada al pasajero. El viaje solo se crea cuando confirme.'))
      .toBeInTheDocument();
    expect(viajeServiceMock.proponerPrecio).toHaveBeenCalledWith(request.id, 'shift-1', 45, false);
  });

  it('expone un error claro cuando el chofer no tiene turno activo', async () => {
    viajeServiceMock.obtenerSolicitudesPendientes.mockResolvedValue([request]);
    queuePostgrestResponses(supabaseMock, [
      ok({ id: 'driver-role-1' }),
      ok(null),
    ]);
    const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    renderAt('/chofer/solicitudes-disponibles', <SolicitudesDisponibles />);

    await screen.findByText('Centro');
    await userEvent.type(screen.getByLabelText('Tu precio por pasajero (MXN)'), '42');
    await userEvent.click(screen.getByRole('button', { name: 'Proponer precio por plaza' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No tienes un turno activo. Inicia turno antes de ofertar.');
    expect(viajeServiceMock.proponerPrecio).not.toHaveBeenCalled();
    expect(useNotificacionStore.getState().notificaciones).toEqual([]);
    logError.mockRestore();
  });
});

describe('identidad del chofer para el pasajero', () => {
  it('avisa al pasajero cuando asignan al chofer y cuando llega', async () => {
    hooksMock.useAuth.mockReturnValue({ usuario: { id: 'passenger-1' } });
    useAuthStore.getState().setPerfil({
      id: 'passenger-1',
      email: 'pasajero@nemi.test',
      tipo_usuario: 'pasajero',
      nombre: 'Pasajero',
      telefono: '5550100',
      foto_perfil: null,
      activo: true,
      region_id: 'region-jona',
      creado_en: '2026-01-01T00:00:00Z',
      actualizado_en: '2026-01-01T00:00:00Z',
    });
    let selectedTrip = {
      id: 'ride-notifications',
      estado: 'pendiente',
      creado_en: '2026-12-01T10:00:00Z',
      pasajero_id: 'passenger-1',
      chofer_id: null as string | null,
      turno_chofer_id: null,
      vehiculo_id: null,
      origen_referencia: 'Centro',
      destino_referencia: 'Clínica',
      distancia_km: 3.2,
      tarifa_base: 15,
      tarifa_por_km: 6,
      tarifa_total: 34.2,
      tarifa_chofer: 30,
      tarifa_plataforma: 4.2,
      total_acordado: 34.2,
      regla_precio_version: 'pasajero_v1',
      precio_por_pasajero: 34.2,
      plazas_ocupadas: 1,
      bebes_sin_plaza: 0,
      actualizado_en: '2026-12-01T10:00:00Z',
    };
    let actualizarViaje: (() => void) | null = null;
    viajeServiceMock.obtenerViajePasajero.mockImplementation(async () => selectedTrip);
    viajeServiceMock.suscribirCambiosViaje.mockImplementation((_id, onChange) => {
      actualizarViaje = onChange;
      return { unsubscribe: vi.fn() };
    });
    renderAt('/pasajero/viaje/ride-notifications', <ViajeActivo />, '/pasajero/viaje/:id');

    expect(await screen.findByText(/Buscando chofer/)).toBeInTheDocument();
    expect(useNotificacionStore.getState().notificaciones).toEqual([]);

    selectedTrip = { ...selectedTrip, estado: 'asignado', chofer_id: 'driver-role-1' };
    await act(async () => actualizarViaje?.());
    expect(await screen.findByText(/Chofer asignado/)).toBeInTheDocument();

    selectedTrip = { ...selectedTrip, estado: 'llegue' };
    await act(async () => actualizarViaje?.());
    expect(await screen.findByText(/Chofer en el punto de origen/)).toBeInTheDocument();
    expect(useNotificacionStore.getState().notificaciones.map(notification => notification.tipo))
      .toEqual(['chofer_llego', 'chofer_asignado']);
  });

  it('muestra foto, nombre, calificación y datos de vehículo reconocibles en su viaje asignado', async () => {
    hooksMock.useAuth.mockReturnValue({ usuario: { id: 'passenger-1' } });
    viajeServiceMock.obtenerViajePasajero.mockResolvedValue({
      id: 'ride-assigned-1',
      pasajero_id: 'passenger-1',
      chofer_id: 'driver-role-1',
      turno_chofer_id: 'shift-1',
      vehiculo_id: 'vehicle-1',
      estado: 'asignado',
      creado_en: '2026-12-01T10:00:00Z',
      origen_referencia: 'Centro',
      destino_referencia: 'Clínica',
      distancia_km: 3.2,
      tarifa_base: 15,
      tarifa_por_km: 6,
      tarifa_total: 34.2,
      tarifa_chofer: 30,
      tarifa_plataforma: 4.2,
      total_acordado: 34.2,
      regla_precio_version: 'pasajero_v1',
      precio_por_pasajero: 34.2,
      plazas_ocupadas: 1,
      bebes_sin_plaza: 0,
      actualizado_en: '2026-12-01T10:00:00Z',
    });
    viajeServiceMock.obtenerIdentidadChoferViaje.mockResolvedValue({
      nombre: 'Ana Chofer',
      foto_perfil: 'https://nemi.test/ana.jpg',
      calificacion_promedio: 4.8,
      cantidad_calificaciones: 12,
      numero_economico: 'N-204',
      color: 'Azul',
      placa: null,
    });
    renderAt('/pasajero/viaje/ride-assigned-1', <ViajeActivo />, '/pasajero/viaje/:id');

    const identity = await screen.findByRole('region', { name: 'Identificación del chofer' });
    expect(within(identity).getByRole('img', { name: 'Foto de Ana Chofer' })).toHaveAttribute(
      'src',
      'https://nemi.test/ana.jpg',
    );
    expect(identity).toHaveTextContent('Ana Chofer');
    expect(identity).toHaveTextContent('4.8 de 5 · 12 calificaciones');
    expect(identity).toHaveTextContent('N-204');
    expect(identity).toHaveTextContent('Azul');
    expect(identity).toHaveTextContent('Sin placa');
    expect(viajeServiceMock.obtenerIdentidadChoferViaje).toHaveBeenCalledWith('ride-assigned-1');
  });
});

describe('capacidad regional del vehículo', () => {
  it('ofrece solo las capacidades configuradas para la región y el tipo', async () => {
    queuePostgrestResponses(supabaseMock, [
      ok({ max_pasajeros_cobrables: 6 }),
      ok({ capacidad_minima_plazas: 2, capacidad_maxima_plazas: 3 }),
    ]);
    renderAt('/chofer/registro-vehiculo', <RegistroVehiculo />);

    expect(await screen.findByText('Rango permitido: 2-3 plazas')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '2' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: '3' })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '1' })).not.toBeInTheDocument();
    expect(screen.queryByRole('option', { name: '4' })).not.toBeInTheDocument();
  });
});

describe('SeleccionVehiculo', () => {
  it('ofrece registrar un vehículo cuando el usuario aún no tiene uno', async () => {
    queuePostgrestResponses(supabaseMock, [ok({ id: 'driver-role-1' }), ok([])]);
    const user = userEvent.setup();
    renderAt('/chofer/seleccionar-vehiculo', <SeleccionVehiculo />);

    expect(await screen.findByText(/No tienes vehículos registrados/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Registrar Vehículo' }));
    expect(screen.getByTestId('path')).toHaveTextContent('/chofer/registro-vehiculo');
  });

  it('transforma vehículos vinculados y guarda la selección si no existe turno activo', async () => {
    queuePostgrestResponses(supabaseMock, [
      ok({ id: 'driver-role-1' }),
      ok([{ vehiculo_id: vehicle.id, tipo_relacion: 'solo_yo', vehiculos: vehicle }]),
      ok(null),
    ]);
    const user = userEvent.setup();
    renderAt('/chofer/seleccionar-vehiculo', <SeleccionVehiculo />);

    expect(await screen.findByRole('heading', { name: 'ABC123' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '✅ Seleccionar' }));

    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/chofer/dashboard'));
    expect(sessionStorage.getItem('vehiculoSeleccionado')).toBe(vehicle.id);
  });

  it('bloquea cambio de vehículo si ya existe un turno y permite reintentar la consulta', async () => {
    queuePostgrestResponses(supabaseMock, [
      ok({ id: 'driver-role-1' }),
      ok([{ vehiculo_id: vehicle.id, tipo_relacion: 'familiar', vehiculos: vehicle }]),
      ok({ id: 'active-shift' }),
    ]);
    const user = userEvent.setup();
    renderAt('/chofer/seleccionar-vehiculo', <SeleccionVehiculo />);
    await screen.findByRole('heading', { name: 'ABC123' });
    await user.click(screen.getByRole('button', { name: '✅ Seleccionar' }));

    expect(await screen.findByText(/Ya tienes un turno activo. Ciérralo antes de cambiar de vehículo/))
      .toBeInTheDocument();
    expect(sessionStorage.getItem('vehiculoSeleccionado')).toBeNull();
  });
});

describe('TurnoChofer', () => {
  it('crea el turno con el rol de chofer y las columnas reales del esquema', async () => {
    sessionStorage.setItem('vehiculoSeleccionado', vehicle.id);
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok({ id: 'driver-role-1' }),
      ok({ region_id: 'region-jona' }),
      ok(vehicle),
      ok(null),
      ok(null),
      ok({ id: 'shift-1', estado: 'activo', inicio: '2026-11-30T12:00:00Z' }),
    ]);
    const user = userEvent.setup();
    renderAt('/chofer/turno', <TurnoChofer />);

    await screen.findByRole('button', { name: '🟢 Iniciar Turno' });
    await user.click(screen.getByRole('button', { name: '🟢 Iniciar Turno' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));

    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/chofer/dashboard'));
    const insert = postgrest.calls.find(call => call.table === 'turnos_chofer' && call.method === 'insert');
    expect(insert?.args[0]).toMatchObject({
      chofer_id: 'driver-role-1',
      vehiculo_id: vehicle.id,
      estado: 'activo',
    });
    expect(insert?.args[0]).toHaveProperty('inicio');
    expect(insert?.args[0]).not.toHaveProperty('usuario_id');
  });

  it('permite iniciar un turno dedicado a mandados sin ofrecer pasajeros', async () => {
    sessionStorage.setItem('vehiculoSeleccionado', vehicle.id);
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok({ id: 'driver-role-1' }),
      ok({ region_id: 'region-jona' }),
      ok(vehicle),
      ok(null),
      ok(null),
      ok({ id: 'shift-mandados', estado: 'activo', inicio: '2026-11-30T12:00:00Z' }),
    ]);
    const user = userEvent.setup();
    renderAt('/chofer/turno', <TurnoChofer />);

    await screen.findByRole('checkbox', { name: 'Pasajeros' });
    await user.click(screen.getByRole('checkbox', { name: 'Pasajeros' }));
    await user.click(screen.getByRole('checkbox', { name: 'Mandados' }));
    await user.click(screen.getByRole('button', { name: '🟢 Iniciar Turno' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));

    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/chofer/dashboard'));
    const insert = postgrest.calls.find(call => call.table === 'turnos_chofer' && call.method === 'insert');
    expect(insert?.args[0]).toMatchObject({
      acepta_pasajeros: false,
      acepta_mandados: true,
    });
  });
});

describe('CalificarPasajero', () => {
  it('pide confirmación antes de registrar la calificación del pasajero', async () => {
    const trip = {
      id: 'ride-1',
      pasajero_id: 'passenger-role-1',
      estado: 'completado',
      tarifa_total: 45,
      fin_viaje: '2026-11-30T12:30:00Z',
      pasajeros: [{
        perfil_id: 'passenger-profile-1',
        perfiles: [{ nombre: 'Pasajera A', foto_perfil_url: null }],
      }],
    };
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok({ id: 'driver-role-1' }),
      ok(trip),
      ok(null),
      ok(null),
    ]);
    const user = userEvent.setup();
    renderAt('/chofer/calificar/ride-1', <CalificarPasajero />, '/chofer/calificar/:id');

    expect(await screen.findByRole('heading', { name: 'Pasajera A' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Calificar con 4 estrellas' }));
    await user.type(screen.getByLabelText('Comentario (Opcional)'), 'Puntual y amable');
    await user.click(screen.getByRole('button', { name: '✅ Enviar Calificación' }));

    expect(screen.getByRole('button', { name: 'Confirmar' })).toBeInTheDocument();
    expect(postgrest.calls.some(call => call.table === 'calificaciones' && call.method === 'insert'))
      .toBe(false);

    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/chofer/dashboard'));
    const insert = postgrest.calls.find(call => call.table === 'calificaciones' && call.method === 'insert');
    expect(insert?.args[0]).toMatchObject({
      origen_tipo: 'chofer',
      origen_id: 'driver-1',
      destino_tipo: 'pasajero',
      destino_id: 'passenger-profile-1',
      puntuacion: 4,
      comentario: 'Puntual y amable',
      viaje_id: 'ride-1',
    });
  });
});

describe('CerrarTurno', () => {
  it('bloquea el cierre mientras el chofer tiene un viaje activo', async () => {
    queuePostgrestResponses(supabaseMock, [
      ok({ id: 'driver-role-1' }),
      ok({ id: 'shift-1', inicio: '2026-11-30T12:00:00Z' }),
      ok([{ id: 'ride-1' }]),
      ok([]),
      ok([]),
      ok([]),
    ]);
    renderAt('/chofer/cerrar-turno', <CerrarTurno />);

    expect(await screen.findByText('Finaliza o cancela el viaje o mandado activo antes de cerrar tu turno.'))
      .toHaveAttribute('role', 'status');
    expect(screen.getByRole('button', { name: '⏹️ Confirmar Cierre de Turno' })).toBeDisabled();
  });

  it('cierra el turno usando chofer_id, estado y fin del esquema', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok({ id: 'driver-role-1' }),
      ok({ id: 'shift-1', inicio: '2026-11-30T12:00:00Z' }),
      ok([]),
      ok([]),
      ok([{ tarifa_chofer: 80, calificacion_chofer: 5 }]),
      ok([]),
      ok([]),
      ok([]),
      ok(null),
    ]);
    const user = userEvent.setup();
    renderAt('/chofer/cerrar-turno', <CerrarTurno />);

    await user.click(await screen.findByRole('button', { name: '⏹️ Confirmar Cierre de Turno' }));
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/chofer/dashboard'));

    expect(postgrest.calls.find(call => call.table === 'choferes' && call.method === 'eq')?.args)
      .toEqual(['perfil_id', 'driver-1']);
    const shiftUpdate = postgrest.calls.find(
      call => call.table === 'turnos_chofer' && call.method === 'update',
    );
    expect(shiftUpdate?.args[0]).toMatchObject({ estado: 'finalizado' });
    expect(shiftUpdate?.args[0]).toHaveProperty('fin');
    expect(postgrest.calls.some(
      call => call.table === 'turnos_chofer' && call.method === 'eq' && call.args[0] === 'usuario_id',
    )).toBe(false);
  });
});

describe('HistorialChofer', () => {
  it('carga viajes del rol de chofer con columnas actuales y presenta sus totales', async () => {
    const ride = {
      id: 'ride-history-1',
      chofer_id: 'driver-role-1',
      pasajero_id: 'passenger-role-1',
      estado: 'completado',
      origen_referencia: 'Centro',
      destino_referencia: 'Clínica',
      distancia_km: 3.5,
      tarifa_base: 20,
      tarifa_total: 50,
      creado_en: '2026-11-30T12:00:00Z',
      inicio_viaje: '2026-11-30T12:05:00Z',
      fin_viaje: '2026-11-30T12:25:00Z',
      calificacion_chofer: 5,
      pasajeros: { perfiles: { nombre: 'Pasajera A' } },
    };
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok({ id: 'driver-role-1' }),
      ok([ride]),
    ]);
    renderAt('/chofer/historial', <HistorialChofer />);

    expect(await screen.findByText('Centro → Clínica')).toBeInTheDocument();
    expect(screen.getByText(/Pasajera A/)).toBeInTheDocument();
    expect(screen.getByText('3.50 km')).toBeInTheDocument();
    expect(screen.getAllByText('$50.00')).toHaveLength(2);
    expect(screen.getByText('20 min')).toBeInTheDocument();
    expect(postgrest.calls.some(
      call => call.table === 'viajes' && call.method === 'eq' &&
        call.args[0] === 'chofer_id' && call.args[1] === 'driver-role-1',
    )).toBe(true);
    expect(postgrest.calls.some(
      call => call.table === 'viajes' && call.method === 'order' && call.args[0] === 'creado_en',
    )).toBe(true);
  });
});

describe('ViajeEnProgreso', () => {
  it('filtra consulta y transición por el rol autenticado y registra el nuevo estado', async () => {
    const ride = {
      id: 'ride-1',
      chofer_id: 'driver-role-1',
      estado: 'asignado',
      actualizado_en: '2026-11-30T12:00:00Z',
      origen_referencia: 'Centro',
      destino_referencia: 'Clínica',
      distancia_km: 3.2,
      tarifa_chofer: 45,
    };
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok({ id: 'driver-role-1' }),
      ok(ride),
      ok({ id: 'driver-role-1' }),
      ok({ ...ride, estado: 'en_camino' }),
    ]);
    supabaseMock.rpc.mockResolvedValue({ data: { ...ride, estado: 'en_camino' }, error: null });
    const user = userEvent.setup();
    renderAt('/chofer/viaje/ride-1', <ViajeEnProgreso />, '/chofer/viaje/:id');

    expect(await screen.findByText('ASIGNADO')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '✅ EN_CAMINO' }));
    expect(await screen.findByText('EN_CAMINO')).toBeInTheDocument();

    const tripCalls = postgrest.calls.filter(call => call.table === 'viajes');
    expect(tripCalls.some(
      call => call.method === 'eq' && call.args[0] === 'chofer_id' && call.args[1] === 'driver-role-1',
    )).toBe(true);
    expect(tripCalls.some(call => call.method === 'update')).toBe(false);
    expect(supabaseMock.rpc).toHaveBeenCalledWith('transicionar_estado_viaje', {
      p_viaje_id: 'ride-1',
      p_nuevo_estado: 'en_camino',
    });
  });
});
