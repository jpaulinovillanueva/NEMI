import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore, useViajeStore } from '../../src/stores';
import { mensajeErrorSencillo } from '../../src/utils/userFacingError';

const {
  hooksMock,
  viajeServiceMock,
  mandadoServiceMock,
  lugarGuardadoServiceMock,
  supabaseMock,
} = vi.hoisted(() => ({
  hooksMock: {
    useAuth: vi.fn(),
  },
  viajeServiceMock: {
    crearSolicitud: vi.fn(),
    obtenerZonas: vi.fn(),
    obtenerSolicitud: vi.fn(),
  },
  mandadoServiceMock: {
    obtenerConfiguracion: vi.fn(),
    listarComercios: vi.fn(),
    crear: vi.fn(),
  },
  lugarGuardadoServiceMock: {
    listar: vi.fn(),
    crear: vi.fn(),
  },
  supabaseMock: {
    from: vi.fn(),
    rpc: vi.fn(),
  },
}));

vi.mock('../../src/hooks', () => hooksMock);
vi.mock('../../src/services/viaje', () => ({ viajeService: viajeServiceMock }));
vi.mock('../../src/services/mandado', () => ({ mandadoService: mandadoServiceMock }));
vi.mock('../../src/services/lugarGuardado', () => ({ lugarGuardadoService: lugarGuardadoServiceMock }));
vi.mock('../../src/config/supabase', () => ({ supabase: supabaseMock }));
vi.mock('../../src/components/common/MapPinSelector', () => ({
  default: ({
    titulo,
    lat,
    lng,
    referencia,
    onReferenciaChange,
    onUbicacionSeleccionada,
  }: {
    titulo: string;
    lat: number;
    lng: number;
    referencia: string;
    onReferenciaChange: (value: string) => void;
    onUbicacionSeleccionada: (lat: number, lng: number) => void;
  }) => (
    <fieldset>
      <legend>{titulo}</legend>
      <label>
        Referencia {titulo}
        <input value={referencia} onChange={event => onReferenciaChange(event.target.value)} />
      </label>
      <output data-testid={`map-center-${titulo}`}>{lat},{lng}</output>
      <button type="button" onClick={() => onUbicacionSeleccionada(18.79, -98.91)}>
        Elegir ubicación {titulo}
      </button>
    </fieldset>
  ),
}));

import { SolicitarViaje } from '../../src/components/pasajero/SolicitarViaje';
import { SolicitudCancelacion } from '../../src/components/pasajero/SolicitudCancelacion';
import { MandadoEnProgreso } from '../../src/components/common/MandadoEnProgreso';

const savedPlace = {
  id: 'place-home',
  perfil_id: 'pasajero-1',
  nombre: 'Casa',
  referencia_local: 'Portón verde frente a la farmacia',
  lat: 18.75,
  lng: -98.92,
  region_id: 'region-jona',
  zona_id: 'zone-saved',
  creado_en: '2026-12-01T10:00:00Z',
  actualizado_en: '2026-12-01T10:00:00Z',
};

function LocationOutput() {
  const { pathname } = useLocation();
  return <span data-testid="path">{pathname}</span>;
}

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.getState().limpiar();
  useViajeStore.getState().limpiar();
  useAuthStore.getState().setRegionId('region-jona');
  hooksMock.useAuth.mockReturnValue({ usuario: { id: 'pasajero-1' } });
  viajeServiceMock.obtenerZonas.mockResolvedValue([
    { id: 'zone-origin', region_id: 'region-jona', nombre: 'Centro', activa: true, operativa: true },
    { id: 'zone-destination', region_id: 'region-jona', nombre: 'Mercado', activa: true, operativa: true },
    { id: 'zone-saved', region_id: 'region-jona', nombre: 'Barrio Norte', activa: true, operativa: true },
  ]);
  viajeServiceMock.obtenerSolicitud.mockResolvedValue(null);
  mandadoServiceMock.obtenerConfiguracion.mockResolvedValue({
    permitir_mandados: true,
    permitir_compra_adelanto: true,
    permitir_compra_chofer: true,
    permitir_transferencia_comercio: true,
    monto_maximo_compra_chofer: 500,
  });
  mandadoServiceMock.listarComercios.mockResolvedValue([{
    id: 'commerce-closed',
    nombre: 'Comercio cerrado',
    direccion: 'Centro',
    abierto: false,
    horario_apertura: '08:00:00',
    horario_cierre: '18:00:00',
  }]);
  lugarGuardadoServiceMock.listar.mockResolvedValue([]);
  lugarGuardadoServiceMock.crear.mockResolvedValue(savedPlace);
  supabaseMock.rpc.mockResolvedValue({
    data: [{ exito: true, numero_cancelacion: 1, nivel: 'aviso', mensaje: 'Cancelación registrada como aviso' }],
    error: null,
  });
  supabaseMock.from.mockImplementation((table: string) => {
    const query = {
      select: vi.fn(() => query),
      eq: vi.fn(() => query),
      single: vi.fn().mockResolvedValue({
        data: table === 'configuracion_regional'
          ? { max_pasajeros_cobrables: 6 }
          : table === 'regiones'
            ? { lat_centro: 18.9, lng_centro: -99 }
            : null,
        error: null,
      }),
      insert: vi.fn().mockResolvedValue({ error: null }),
    };
    return query;
  });
});

describe('solicitar viaje', () => {
  function renderRequest() {
    return render(<SolicitarViaje />);
  }

  it('valida referencias locales antes de llamar al servicio', async () => {
    const user = userEvent.setup();
    renderRequest();
    await screen.findByRole('combobox', { name: 'Zona de origen' });
    expect(await screen.findByTestId('map-center-Punto de partida')).toHaveTextContent('18.9,-99');
    await user.click(screen.getByRole('button', { name: 'Solicitar viaje' }));

    expect(screen.getByText('Las referencias locales son obligatorias')).toBeInTheDocument();
    expect(viajeServiceMock.crearSolicitud).not.toHaveBeenCalled();
  });

  it('crea el viaje, actualiza el store y presenta confirmación', async () => {
    const solicitud = { id: 'request-1' };
    viajeServiceMock.crearSolicitud.mockResolvedValue(solicitud);
    const user = userEvent.setup();
    renderRequest();
    await screen.findByRole('combobox', { name: 'Zona de origen' });
    await user.clear(screen.getByLabelText(/Plazas ocupadas/));
    await user.type(screen.getByLabelText(/Plazas ocupadas/), '2');
    await user.clear(screen.getByLabelText(/Bebés sin plaza/));
    await user.type(screen.getByLabelText(/Bebés sin plaza/), '1');
    await user.type(screen.getByLabelText('Referencia Punto de partida'), 'Centro');
    await user.type(screen.getByLabelText('Referencia Destino'), 'Mercado');
    await user.click(screen.getByRole('button', { name: 'Elegir ubicación Punto de partida' }));
    await user.click(screen.getByRole('button', { name: 'Elegir ubicación Destino' }));
    const summary = screen.getByRole('region', { name: 'Resumen de precio y pago' });
    expect(summary).toHaveTextContent('Lo propone el chofer');
    expect(summary).toHaveTextContent(/Plazas ocupadas2/);
    expect(summary).toHaveTextContent('1 · no se cobran');
    expect(summary).toHaveTextContent('Total del viajePor definir');
    expect(summary).toHaveTextContent('Pagas en efectivo al chofer.');
    await user.click(screen.getByRole('button', { name: 'Solicitar viaje' }));

    expect(await screen.findByText(/Solicitud creada\. El chofer propone el precio por plaza/)).toBeInTheDocument();
    expect(viajeServiceMock.crearSolicitud).toHaveBeenCalledWith(expect.objectContaining({
      regionId: 'region-jona',
      zonaOrigenId: 'zone-origin',
      zonaDestinoId: 'zone-destination',
      origen: { lat: 18.79, lng: -98.91, referencia: 'Centro' },
      destino: { lat: 18.79, lng: -98.91, referencia: 'Mercado' },
      plazasOcupadas: 2,
      bebesSinPlaza: 1,
      idempotencyKey: expect.any(String),
    }));
    expect(useViajeStore.getState().viajeActivo).toEqual(solicitud);
  });

  it('muestra la oferta completa en grande antes de confirmarla', async () => {
    viajeServiceMock.crearSolicitud.mockResolvedValue({
      id: 'request-offer',
      estado: 'ofertada',
      precio_por_pasajero_propuesto: 45,
      tarifa_estimada: 90,
      plazas_ocupadas: 2,
      bebes_sin_plaza: 1,
      zona_origen_id: 'zone-origin',
      zona_destino_id: 'zone-destination',
    });
    const user = userEvent.setup();
    renderRequest();
    await screen.findByRole('combobox', { name: 'Zona de origen' });
    await user.clear(screen.getByLabelText('Referencia Punto de partida'));
    await user.type(screen.getByLabelText('Referencia Punto de partida'), 'Centro');
    await user.clear(screen.getByLabelText('Referencia Destino'));
    await user.type(screen.getByLabelText('Referencia Destino'), 'Mercado');
    await user.click(screen.getByRole('button', { name: 'Solicitar viaje' }));

    const offerSummary = screen.getByRole('heading', { name: 'Revisa el precio antes de confirmar' }).parentElement;
    expect(offerSummary).toHaveTextContent('Precio por plaza$45.00 MXN');
    expect(offerSummary).toHaveTextContent('Plazas ocupadas2');
    expect(offerSummary).toHaveTextContent('Bebés sin plaza1 · no se cobran');
    expect(offerSummary).toHaveTextContent('Total del viaje$90.00 MXN');
    expect(offerSummary).toHaveTextContent('Pagas en efectivo al chofer.');
    expect(screen.getByRole('button', { name: 'Confirmar oferta' })).toBeInTheDocument();
  });

  it('rellena los puntos del viaje con lugares guardados y permite editar y guardar una referencia', async () => {
    const customPlace = {
      ...savedPlace,
      id: 'place-custom',
      nombre: 'Casa de mamá',
      referencia_local: 'Casa, puerta azul y reja izquierda',
    };
    lugarGuardadoServiceMock.listar.mockResolvedValue([savedPlace]);
    lugarGuardadoServiceMock.crear.mockResolvedValue(customPlace);
    viajeServiceMock.crearSolicitud.mockResolvedValue({ id: 'request-saved-place' });
    const user = userEvent.setup();
    renderRequest();

    const originPlaces = await screen.findByRole('region', { name: 'Lugares guardados para Punto de partida' });
    await user.click(await within(originPlaces).findByRole('button', { name: /Casa/ }));
    const originReference = screen.getByLabelText('Referencia Punto de partida');
    expect(originReference).toHaveValue(savedPlace.referencia_local);
    expect(screen.getByTestId('map-center-Punto de partida')).toHaveTextContent('18.75,-98.92');

    await user.clear(originReference);
    await user.type(originReference, 'Casa, puerta azul y reja izquierda');
    await user.click(within(originPlaces).getByRole('button', { name: 'Guardar este lugar' }));
    await user.selectOptions(within(originPlaces).getByLabelText('Nombre del lugar'), 'Personalizado');
    await user.type(within(originPlaces).getByLabelText('Nombre personalizado'), 'Casa de mamá');
    await user.click(within(originPlaces).getByRole('button', { name: 'Guardar lugar' }));

    expect(lugarGuardadoServiceMock.crear).toHaveBeenCalledWith({
      nombre: 'Casa de mamá',
      referenciaLocal: 'Casa, puerta azul y reja izquierda',
      lat: savedPlace.lat,
      lng: savedPlace.lng,
      regionId: 'region-jona',
      zonaId: 'zone-saved',
    });

    const destinationPlaces = screen.getByRole('region', { name: 'Lugares guardados para Destino' });
    await user.click(await within(destinationPlaces).findByRole('button', { name: /Casa de mamá/ }));
    const destinationReference = screen.getByLabelText('Referencia Destino');
    expect(destinationReference).toHaveValue(customPlace.referencia_local);
    await user.clear(destinationReference);
    await user.type(destinationReference, 'Mercado, entrada principal');
    await user.click(screen.getByRole('button', { name: 'Solicitar viaje' }));

    expect(viajeServiceMock.crearSolicitud).toHaveBeenCalledWith(expect.objectContaining({
      regionId: 'region-jona',
      zonaOrigenId: 'zone-saved',
      zonaDestinoId: 'zone-saved',
      origen: {
        lat: savedPlace.lat,
        lng: savedPlace.lng,
        referencia: 'Casa, puerta azul y reja izquierda',
      },
      destino: {
        lat: savedPlace.lat,
        lng: savedPlace.lng,
        referencia: 'Mercado, entrada principal',
      },
    }));
  });

  it('ofrece guardar el primer lugar con un botón grande cuando no hay lugares guardados', async () => {
    lugarGuardadoServiceMock.listar.mockResolvedValue([]);
    const user = userEvent.setup();
    renderRequest();

    const originPlaces = await screen.findByRole('region', { name: 'Lugares guardados para Punto de partida' });
    const saveFirstPlace = within(originPlaces).getByRole('button', { name: 'Guardar tu primer lugar' });
    expect(saveFirstPlace).toHaveClass('min-h-14');
    await user.type(screen.getByLabelText('Referencia Punto de partida'), 'Casa junto a la plaza');
    await user.click(screen.getByRole('button', { name: 'Elegir ubicación Punto de partida' }));
    await user.click(saveFirstPlace);
    expect(within(originPlaces).getByRole('combobox', { name: 'Nombre del lugar' })).toBeInTheDocument();
  });

  it('muestra errores del servicio y desbloquea el formulario', async () => {
    viajeServiceMock.crearSolicitud.mockRejectedValue(new Error('Servicio no disponible'));
    const user = userEvent.setup();
    renderRequest();
    await screen.findByRole('combobox', { name: 'Zona de origen' });
    await user.type(screen.getByLabelText('Referencia Punto de partida'), 'Casa');
    await user.type(screen.getByLabelText('Referencia Destino'), 'Clínica');
    await user.click(screen.getByRole('button', { name: 'Solicitar viaje' }));

    expect(await screen.findByText('El servicio no está disponible por ahora. Espera un momento y vuelve a intentarlo.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Solicitar viaje' })).toBeEnabled();
  });

  it('permite reintentar cuando no hay choferes en línea', async () => {
    viajeServiceMock.crearSolicitud.mockRejectedValue(new Error('no drivers available'));
    const user = userEvent.setup();
    renderRequest();
    await screen.findByRole('combobox', { name: 'Zona de origen' });
    await user.type(screen.getByLabelText('Referencia Punto de partida'), 'Casa');
    await user.type(screen.getByLabelText('Referencia Destino'), 'Mercado');
    await user.click(screen.getByRole('button', { name: 'Solicitar viaje' }));

    expect(await screen.findByText('No hay choferes en línea por ahora. Espera un poco y vuelve a intentarlo.')).toBeInTheDocument();
    const retry = screen.getByRole('button', { name: 'Volver a intentar' });
    expect(retry).toHaveClass('min-h-14');
    await user.click(retry);
    await waitFor(() => expect(viajeServiceMock.crearSolicitud).toHaveBeenCalledTimes(2));
  });

  it('muestra solo el mensaje en español de un error PostgREST plano', async () => {
    viajeServiceMock.crearSolicitud.mockRejectedValue({
      message: 'Tu cuenta está en pausa temporal por cancelaciones.',
      code: 'P0001',
      details: 'SQL detail that must stay hidden',
    });
    const user = userEvent.setup();
    renderRequest();
    await screen.findByRole('combobox', { name: 'Zona de origen' });
    await user.type(screen.getByLabelText('Referencia Punto de partida'), 'Casa');
    await user.type(screen.getByLabelText('Referencia Destino'), 'Clínica');
    await user.click(screen.getByRole('button', { name: 'Solicitar viaje' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Tu cuenta está en pausa temporal por cancelaciones.',
    );
    expect(document.body.textContent).not.toContain('P0001');
    expect(document.body.textContent).not.toContain('SQL detail');
  });

  it('mantiene el mensaje genérico si el objeto de error no tiene mensaje útil', async () => {
    viajeServiceMock.crearSolicitud.mockRejectedValue({ message: '  ', code: 'P0001' });
    const user = userEvent.setup();
    renderRequest();
    await screen.findByRole('combobox', { name: 'Zona de origen' });
    await user.type(screen.getByLabelText('Referencia Punto de partida'), 'Casa');
    await user.type(screen.getByLabelText('Referencia Destino'), 'Clínica');
    await user.click(screen.getByRole('button', { name: 'Solicitar viaje' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No se pudo completar la solicitud. Revisa los datos e inténtalo de nuevo.',
    );
    expect(document.body.textContent).not.toContain('P0001');
  });

  it('deshabilita la solicitud cuando falta sesión o región', async () => {
    hooksMock.useAuth.mockReturnValue({ usuario: null });
    useAuthStore.getState().setRegionId('');
    renderRequest();
    expect(await screen.findByRole('button', { name: 'Solicitar viaje' })).toBeDisabled();
    expect(viajeServiceMock.crearSolicitud).not.toHaveBeenCalled();
  });
});

describe('mensajes sencillos para errores de la aplicación', () => {
  it('explica que no hay choferes disponibles y qué hacer', () => {
    expect(mensajeErrorSencillo(new Error('No hay choferes disponibles en la región.')))
      .toBe('No hay choferes en línea por ahora. Espera un poco y vuelve a intentarlo.');
  });

  it('orienta ante comercio cerrado, precio sin confirmar y falta de señal', () => {
    expect(mensajeErrorSencillo(new Error('El comercio seleccionado está cerrado.')))
      .toContain('Elige otro o inténtalo cuando abra.');
    expect(mensajeErrorSencillo(new Error('El precio está por confirmar.')))
      .toContain('Espera la propuesta y confírmala');
    expect(mensajeErrorSencillo(new TypeError('Failed to fetch')))
      .toBe('No hay señal. Revisa tu conexión y vuelve a intentarlo.');
  });

  it('explica la sesión vencida y no tapa una denegación de seguridad', () => {
    expect(mensajeErrorSencillo({ message: 'JWT expired', status: 401 }))
      .toBe('Tu sesión venció. Inicia sesión de nuevo para continuar.');
    expect(mensajeErrorSencillo({ message: 'permission denied', code: '42501' }))
      .toContain('No tienes permiso');
  });

  it('conserva la explicación clara del servidor sobre la pausa por cancelaciones', () => {
    const serverMessage = 'Tu cuenta tiene una pausa temporal para solicitar nuevos servicios. Puedes comunicarte con soporte.';
    expect(mensajeErrorSencillo({ message: serverMessage, code: 'P0001' })).toBe(serverMessage);
  });

  it('no muestra códigos ni detalles técnicos al usuario', () => {
    expect(mensajeErrorSencillo({ message: 'relation pedidos does not exist', code: '42P01' }))
      .toBe('No se pudo completar la acción. Revisa los datos e inténtalo de nuevo.');
  });
});

describe('disponibilidad de comercios en mandados', () => {
  it('muestra el comercio cerrado y evita que se seleccione para una compra', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <MandadoEnProgreso modo="solicitar" />
      </MemoryRouter>,
    );

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Tipo de mandado' }), 'compra_adelanto');
    const commerceSelector = await screen.findByLabelText('Comercio Nemi (opcional)');
    const closedOption = within(commerceSelector).getByRole('option', {
      name: /Comercio cerrado.*Cerrado.*08:00–18:00/,
    });

    expect(closedOption).toBeDisabled();
    expect(mandadoServiceMock.crear).not.toHaveBeenCalled();
  });

  it('usa el lugar guardado como origen del mandado y mantiene editable el punto', async () => {
    lugarGuardadoServiceMock.listar.mockResolvedValue([savedPlace]);
    mandadoServiceMock.crear.mockResolvedValue({ id: 'mandado-saved-place' });
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <MandadoEnProgreso modo="solicitar" />
      </MemoryRouter>,
    );

    const originPlaces = await screen.findByRole('region', { name: 'Lugares guardados para Punto de partida' });
    await user.click(await within(originPlaces).findByRole('button', { name: /Casa/ }));
    const originReference = screen.getByLabelText('Referencia Punto de partida');
    expect(originReference).toHaveValue(savedPlace.referencia_local);
    expect(screen.getByTestId('map-center-Punto de partida')).toHaveTextContent('18.75,-98.92');
    await user.clear(originReference);
    await user.type(originReference, 'Casa, entrada del lado norte');
    await user.type(screen.getByLabelText('Qué se lleva o compra'), 'Paquete de prueba');
    await user.type(screen.getByLabelText('Referencia Destino'), 'Mercado municipal');
    await user.click(screen.getByRole('button', { name: 'Solicitar mandado' }));

    expect(mandadoServiceMock.crear).toHaveBeenCalledWith(expect.objectContaining({
      regionId: 'region-jona',
      zonaOrigenId: 'zone-saved',
      origen: {
        lat: savedPlace.lat,
        lng: savedPlace.lng,
        referencia: 'Casa, entrada del lado norte',
      },
    }));
  });

  it('separa precio del servicio y mercancía, mostrando quién paga cada uno', async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter>
        <MandadoEnProgreso modo="solicitar" />
      </MemoryRouter>,
    );

    const summary = await screen.findByRole('region', { name: 'Resumen de precio y pago' });
    expect(summary).toHaveTextContent('Servicio del mandado');
    expect(summary).toHaveTextContent('Precio: por proponer');
    expect(summary).toHaveTextContent('Pagas al chofer en efectivo al entregar.');
    expect(summary).toHaveTextContent('No aplica: tú ya tienes el encargo.');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Tipo de mandado' }), 'compra_adelanto');
    await user.type(screen.getByLabelText('Monto estimado de mercancía'), '250');
    expect(summary).toHaveTextContent('Estimado: $250.00');
    expect(summary).toHaveTextContent('Tú entregas el efectivo al chofer antes de la compra.');

    await user.click(screen.getByLabelText(/Transferiré directamente al comercio/));
    expect(summary).toHaveTextContent('Tú pagas la mercancía por transferencia directamente al comercio.');
    expect(summary).toHaveTextContent('Pagas al chofer en efectivo al entregar.');

    await user.selectOptions(screen.getByRole('combobox', { name: 'Tipo de mandado' }), 'compra_chofer');
    expect(summary).toHaveTextContent('El chofer adelanta el dinero; tú le pagas el monto confirmado al entregar.');
    expect(summary).toHaveTextContent('Precio: por proponer');
  });
});

describe('cancelación de viaje', () => {
  // Responde por nombre de RPC; el resumen vigente se consulta al abrir la pantalla.
  function mockRpc(responses: Record<string, { data: unknown; error: unknown }>) {
    supabaseMock.rpc.mockImplementation((name: string) => Promise.resolve(
      responses[name] ?? (name === 'cancel_service'
        ? { data: [{ exito: true, numero_cancelacion: 1, nivel: 'aviso', pausa_activa: false, mensaje: 'Cancelación registrada como aviso' }], error: null }
        : { data: [], error: null }),
    ));
  }

  function renderCancellation() {
    return render(
      <MemoryRouter initialEntries={['/pasajero/viaje/ride-1/cancelar']}>
        <LocationOutput />
        <Routes>
          <Route path="/pasajero/viaje/:id/cancelar" element={<SolicitudCancelacion />} />
          <Route path="*" element={<p>Dashboard de pasajero</p>} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('confirma la cancelación, registra los detalles y navega al dashboard', async () => {
    const user = userEvent.setup();
    renderCancellation();
    await user.click(screen.getByLabelText('Cambio de planes'));
    await user.type(screen.getByPlaceholderText('Cuéntanos más sobre tu cancelación...'), 'Cambio de horario');
    await user.click(screen.getByRole('button', { name: 'Cancelar viaje' }));
    await user.click(screen.getByRole('button', { name: 'Sí, cancelar' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Tu servicio fue cancelado.');
    await user.click(screen.getByRole('button', { name: 'Volver al inicio' }));
    await waitFor(() => expect(screen.getByText('Dashboard de pasajero')).toBeInTheDocument());
    expect(supabaseMock.rpc).toHaveBeenCalledWith('cancel_service', expect.objectContaining({
      p_id_servicio: 'ride-1',
      p_tipo_servicio: 'viaje',
      p_motivo: 'Cambio de planes: Cambio de horario',
    }));
    expect(supabaseMock.rpc.mock.calls.find((call) => call[0] === 'cancel_service')?.[1]).not.toHaveProperty('p_atribuible');
    expect(supabaseMock.from).toHaveBeenCalledWith('incidencias');
    expect(screen.getByTestId('path')).toHaveTextContent('/pasajero/dashboard');
  });

  it('muestra error de persistencia traducido y conserva la pantalla para reintentar', async () => {
    mockRpc({ cancel_service: { data: null, error: new Error('conflicto SQL violates constraint cancelaciones_pkey') } });
    const user = userEvent.setup();
    renderCancellation();
    await user.click(screen.getByLabelText('Espera muy larga'));
    await user.click(screen.getByRole('button', { name: 'Cancelar viaje' }));
    await user.click(screen.getByRole('button', { name: 'Sí, cancelar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo completar la acción. Inténtalo de nuevo en unos momentos.');
    expect(document.body.textContent).not.toMatch(/SQL|constraint|cancelaciones_pkey|conflicto/);
    expect(screen.getByRole('button', { name: 'Cancelar viaje' })).toBeEnabled();
  });

  it('no cancela si el RPC informa que la cuenta está pausada', async () => {
    mockRpc({ cancel_service: { data: [{ exito: false, mensaje: 'Cuenta en pausa temporal' }], error: null } });
    const user = userEvent.setup();
    renderCancellation();
    await user.click(screen.getByLabelText('Espera muy larga'));
    await user.click(screen.getByRole('button', { name: 'Cancelar viaje' }));
    await user.click(screen.getByRole('button', { name: 'Sí, cancelar' }));

    expect(await screen.findByText('Cuenta en pausa temporal')).toBeInTheDocument();
    expect(screen.getByTestId('path')).toHaveTextContent('/pasajero/viaje/ride-1/cancelar');
    expect(supabaseMock.from).not.toHaveBeenCalled();
  });

  it('permite mantener el viaje sin efectuar cambios', async () => {
    const user = userEvent.setup();
    renderCancellation();
    await user.click(screen.getByRole('button', { name: 'Mantener viaje' }));
    expect(supabaseMock.from).not.toHaveBeenCalled();
    expect(supabaseMock.rpc).not.toHaveBeenCalledWith('cancel_service', expect.anything());
    expect(screen.getByTestId('path')).toHaveTextContent('/pasajero/viaje/ride-1/cancelar');
  });

  async function cancelWith(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByLabelText('Cambio de planes'));
    await user.click(screen.getByRole('button', { name: 'Cancelar viaje' }));
    await user.click(screen.getByRole('button', { name: 'Sí, cancelar' }));
  }

  it('exige un motivo antes de poder cancelar', async () => {
    renderCancellation();
    expect(screen.getByRole('button', { name: 'Cancelar viaje' })).toBeDisabled();
  });

  it.each([
    [1, 'aviso', 'Tu servicio fue cancelado. Recuerda que las cancelaciones frecuentes pueden generar restricciones temporales.'],
    [3, 'aviso', 'Tu servicio fue cancelado. Recuerda que las cancelaciones frecuentes pueden generar restricciones temporales.'],
    [4, 'advertencia', 'Has acumulado cuatro cancelaciones atribuibles en los últimos 30 días. Una nueva cancelación podría generar una pausa temporal.'],
  ])('muestra el mensaje real de la cancelación %i (%s)', async (numero, nivel, mensaje) => {
    mockRpc({ cancel_service: { data: [{ exito: true, numero_cancelacion: numero, nivel, pausa_activa: false, pausa_hasta: null, mensaje: 'x' }], error: null } });
    const user = userEvent.setup();
    renderCancellation();
    await cancelWith(user);
    expect(await screen.findByRole('status')).toHaveTextContent(mensaje);
    expect(screen.getByRole('heading', { name: 'Viaje cancelado' })).toHaveFocus();
  });

  it('la quinta cancelación informa la pausa de 24 horas con su vencimiento y opciones de ayuda', async () => {
    mockRpc({ cancel_service: { data: [{ exito: true, numero_cancelacion: 5, nivel: 'pausa', pausa_activa: true, pausa_hasta: '2026-12-16T18:00:00Z', mensaje: 'x' }], error: null } });
    const user = userEvent.setup();
    renderCancellation();
    await cancelWith(user);
    expect(await screen.findByRole('status')).toHaveTextContent('Tu cuenta tiene una pausa temporal de 24 horas para solicitar nuevos servicios.');
    expect(screen.getByRole('status')).toHaveTextContent('La pausa termina el');
    await user.click(screen.getByRole('button', { name: 'Consultar mi historial' }));
    expect(screen.getByTestId('path')).toHaveTextContent('/pasajero/viajes');
  });

  it('muestra la pausa activa y la pausa retirada según el resumen vigente del servidor', async () => {
    mockRpc({ obtener_resumen_cancelaciones: { data: [{ contador_vigente: 5, nivel_vigente: 'pausa', pausa_activa: true, pausa_hasta: '2026-12-16T18:00:00Z', ventana_dias: 30 }], error: null } });
    const first = renderCancellation();
    expect(await screen.findByText(/pausa temporal para solicitar nuevos servicios hasta el/)).toBeInTheDocument();
    first.unmount();

    mockRpc({ obtener_resumen_cancelaciones: { data: [{ contador_vigente: 4, nivel_vigente: 'advertencia', pausa_activa: false, pausa_hasta: null, ventana_dias: 30, pausa_levantada_reciente: true }], error: null } });
    renderCancellation();
    expect(await screen.findByText('Tu caso fue revisado y la pausa por cancelaciones fue retirada.')).toBeInTheDocument();
  });

  it('una pausa vencida sin reversión muestra solo el contador vigente real', async () => {
    mockRpc({ obtener_resumen_cancelaciones: { data: [{ contador_vigente: 2, nivel_vigente: 'aviso', pausa_activa: false, pausa_hasta: null, ventana_dias: 30, pausa_levantada_reciente: false }], error: null } });
    renderCancellation();
    expect(await screen.findByText(/Tienes 2 cancelaciones atribuibles en los últimos 30 días/i)).toBeInTheDocument();
  });

  it('traduce errores de red y de autorización sin mostrar detalles técnicos', async () => {
    const user = userEvent.setup();
    mockRpc({ cancel_service: { data: null, error: new TypeError('Failed to fetch') } });
    const first = renderCancellation();
    await cancelWith(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.');
    first.unmount();

    mockRpc({ cancel_service: { data: null, error: Object.assign(new Error('permission denied for function cancel_service'), { code: '42501' }) } });
    renderCancellation();
    await cancelWith(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('No tienes autorización para realizar esta acción.');
    expect(document.body.textContent).not.toMatch(/permission denied|cancel_service|42501/);
  });

  it('evita el doble envío mientras la cancelación está en curso', async () => {
    let resolveCancel: (value: unknown) => void = () => undefined;
    supabaseMock.rpc.mockImplementation((name: string) => name === 'cancel_service'
      ? new Promise(resolve => { resolveCancel = resolve; })
      : Promise.resolve({ data: [], error: null }));
    const user = userEvent.setup();
    renderCancellation();
    await user.click(screen.getByLabelText('Cambio de planes'));
    await user.click(screen.getByRole('button', { name: 'Cancelar viaje' }));
    const confirm = screen.getByRole('button', { name: 'Sí, cancelar' });
    await user.click(confirm);
    await user.click(confirm).catch(() => undefined);
    resolveCancel({ data: [{ exito: true, numero_cancelacion: 1, nivel: 'aviso', pausa_activa: false }], error: null });
    expect(await screen.findByText('Tu servicio fue cancelado. Recuerda que las cancelaciones frecuentes pueden generar restricciones temporales.')).toBeInTheDocument();
    expect(supabaseMock.rpc.mock.calls.filter(call => call[0] === 'cancel_service')).toHaveLength(1);
  });
});
