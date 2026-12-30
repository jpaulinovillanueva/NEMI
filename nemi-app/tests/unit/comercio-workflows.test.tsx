import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../../src/stores';

const { hooksMock, supabaseMock, soporteServiceMock, navigateMock } = vi.hoisted(() => ({
  hooksMock: {
    useAuth: vi.fn(),
  },
  supabaseMock: {
    from: vi.fn(),
  },
  soporteServiceMock: {
    crearIncidencia: vi.fn(),
  },
  navigateMock: vi.fn(),
}));

vi.mock('../../src/hooks', () => hooksMock);
vi.mock('../../src/config/supabase', () => ({ supabase: supabaseMock }));
vi.mock('../../src/services/soporte', () => ({ soporteService: soporteServiceMock }));
vi.mock('react-router-dom', async importOriginal => {
  const actual = await importOriginal<typeof import('react-router-dom')>();
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

import { RegistroComercio } from '../../src/components/comercio/RegistroComercio';
import { ReportarIncidencia } from '../../src/components/pasajero/ReportarIncidencia';

beforeEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  useAuthStore.setState({ perfil: null });
  hooksMock.useAuth.mockReturnValue({ usuario: { id: 'commerce-user-1' } });
  soporteServiceMock.crearIncidencia.mockResolvedValue({});
  supabaseMock.from.mockImplementation((table: string) => {
    if (table === 'comercios') {
      return {
        insert: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        single: vi.fn().mockResolvedValue({ data: { id: 'commerce-1' }, error: null }),
      };
    }

    return { insert: vi.fn().mockResolvedValue({ error: null }) };
  });
});

describe('RegistroComercio', () => {
  function renderRegistration() {
    return render(
      <MemoryRouter initialEntries={['/comercio/registro']}>
        <RegistroComercio />
      </MemoryRouter>,
    );
  }

  it('solo envía el formulario después de confirmar y valida los campos requeridos', async () => {
    const user = userEvent.setup();
    renderRegistration();

    await user.click(screen.getByRole('button', { name: '✅ Registrar Comercio' }));
    expect(screen.getByRole('heading', { name: 'Confirmar Registro' })).toBeInTheDocument();
    expect(supabaseMock.from).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Confirmar' }));
    expect(await screen.findByText(/El nombre del comercio es obligatorio/)).toBeInTheDocument();
    expect(supabaseMock.from).not.toHaveBeenCalled();
  });

  it('captura ubicación, guarda comercio y establecimiento y navega al dashboard', async () => {
    const user = userEvent.setup();
    const geolocation = {
      getCurrentPosition: vi.fn((success: PositionCallback) => success({
        coords: { latitude: 18.79, longitude: -98.91 } as GeolocationCoordinates,
      } as GeolocationPosition)),
    };
    vi.stubGlobal('navigator', { geolocation });
    renderRegistration();

    await user.type(screen.getByPlaceholderText("Ej: Don Pancho's"), 'Cocina local');
    await user.type(screen.getByPlaceholderText('Describe tu comercio...'), 'Comida preparada en casa');
    await user.type(screen.getByPlaceholderText('Calle principal No. 123'), 'Calle Centro 10');
    await user.click(screen.getByRole('button', { name: '📍 Usar Mi Ubicación Actual' }));
    expect(await screen.findByText('✅ Ubicación capturada')).toBeInTheDocument();
    await user.type(screen.getAllByPlaceholderText('777-123-4567')[0], '777-123-4567');
    await user.click(screen.getByText('Domingo'));
    await user.click(screen.getByRole('button', { name: '✅ Registrar Comercio' }));
    expect(supabaseMock.from).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Confirmar' }));

    await waitFor(() => expect(navigateMock).toHaveBeenCalledWith('/comercio/dashboard'));
    expect(geolocation.getCurrentPosition).toHaveBeenCalledOnce();
    expect(supabaseMock.from).toHaveBeenCalledWith('comercios');
    expect(supabaseMock.from).toHaveBeenCalledWith('establecimientos');
    expect(supabaseMock.from).toHaveBeenCalledWith('auditoria');
  });

  it('informa que la ubicación no está disponible en el navegador', async () => {
    vi.stubGlobal('navigator', {});
    const user = userEvent.setup();
    renderRegistration();

    await user.click(screen.getByRole('button', { name: '📍 Usar Mi Ubicación Actual' }));
    expect(await screen.findByText(/Tu navegador no soporta geolocalización/)).toBeInTheDocument();
  });
});

describe('ReportarIncidencia', () => {
  function renderIncident() {
    hooksMock.useAuth.mockReturnValue({ usuario: { id: 'passenger-1' } });
    return render(
      <MemoryRouter initialEntries={['/pasajero/viaje/ride-1/reportar']}>
        <Routes>
          <Route path="/pasajero/viaje/:id/reportar" element={<ReportarIncidencia />} />
        </Routes>
      </MemoryRouter>,
    );
  }

  it('valida descripción mínima y crea una incidencia de seguridad tras confirmar', async () => {
    const user = userEvent.setup();
    renderIncident();
    await user.click(screen.getByRole('button', { name: /Acoso o conducta inapropiada/ }));
    await user.type(screen.getByPlaceholderText('Escribe aquí tu descripción...'), 'Descripción corta');
    expect(screen.getByRole('button', { name: /Enviar Reporte/ })).toBeDisabled();
    await user.type(screen.getByPlaceholderText('Escribe aquí tu descripción...'), ' con detalles suficientes');
    expect(screen.getByRole('button', { name: /Enviar Reporte/ })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: /Enviar Reporte/ }));
    expect(screen.getByRole('heading', { name: 'Confirmar Reporte' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Sí, reportar' }));

    expect(await screen.findByRole('heading', { name: 'Incidencia Reportada' })).toBeInTheDocument();
    expect(soporteServiceMock.crearIncidencia).toHaveBeenCalledWith(
      'passenger-1',
      'pasajero',
      'seguridad',
      'Descripción corta con detalles suficientes',
      'alta',
      { viajeId: 'ride-1', fotos: [] },
    );
  });

  it('presenta error recuperable si no se puede guardar la incidencia', async () => {
    soporteServiceMock.crearIncidencia.mockRejectedValueOnce(new Error('denegado'));
    const user = userEvent.setup();
    renderIncident();
    await user.click(screen.getByRole('button', { name: /Otro motivo/ }));
    await user.type(screen.getByPlaceholderText('Escribe aquí tu descripción...'), 'Detalles suficientes para explicar el problema');
    await user.click(screen.getByRole('button', { name: /Enviar Reporte/ }));
    await user.click(screen.getByRole('button', { name: 'Sí, reportar' }));

    expect(await screen.findByText('No se pudo enviar la incidencia: denegado')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Enviar Reporte/ })).toBeEnabled();
  });

  it('muestra ayuda y agrega al reporte los datos del pedido ya cargados', async () => {
    useAuthStore.setState({
      perfil: {
        id: 'commerce-user-1',
        email: 'comercio@example.test',
        tipo_usuario: 'comercio',
        nombre: 'Comercio',
        telefono: '7770000000',
        foto_perfil: null,
        activo: true,
        region_id: 'region-1',
        zona_habitual_id: null,
        creado_en: '2026-01-01T00:00:00Z',
        actualizado_en: '2026-01-01T00:00:00Z',
      },
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[{
        pathname: '/ayuda',
        state: { contexto: { tipo: 'pedido', id: 'order-42', resumen: 'En camino; total $125.00' } },
      }]}>
        <Routes>
          <Route path="/ayuda" element={<ReportarIncidencia />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole('button', { name: 'Ayuda' })).toBeInTheDocument();
    expect(screen.getByText('¿Cómo pago?')).toBeInTheDocument();
    expect(screen.getByText(/Ya agregamos pedido #order-42: En camino; total \$125.00/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Otro motivo/ }));
    await user.type(screen.getByPlaceholderText('Escribe aquí tu descripción...'), 'El pedido tiene un problema y necesito ayuda');
    await user.click(screen.getByRole('button', { name: /Enviar Reporte/ }));
    await user.click(screen.getByRole('button', { name: 'Sí, reportar' }));

    await waitFor(() => expect(soporteServiceMock.crearIncidencia).toHaveBeenCalledWith(
      'commerce-user-1',
      'comercio',
      'otro',
      'El pedido tiene un problema y necesito ayuda\n\nContexto: pedido #order-42 — En camino; total $125.00',
      'media',
      { pedidoId: 'order-42', fotos: [] },
    ));
  });

  it('incluye la referencia del mandado sin inventar un vínculo de pedido', async () => {
    hooksMock.useAuth.mockReturnValue({ usuario: { id: 'passenger-1' } });
    useAuthStore.setState({
      perfil: {
        id: 'passenger-1',
        email: 'pasajero@example.test',
        tipo_usuario: 'pasajero',
        nombre: 'Cliente',
        telefono: '7770000000',
        foto_perfil: null,
        activo: true,
        region_id: 'region-1',
        zona_habitual_id: null,
        creado_en: '2026-01-01T00:00:00Z',
        actualizado_en: '2026-01-01T00:00:00Z',
      },
    });
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={[{
        pathname: '/ayuda',
        state: { contexto: { tipo: 'mandado', id: 'errand-17', resumen: 'En camino; Casa → Mercado' } },
      }]}>
        <Routes>
          <Route path="/ayuda" element={<ReportarIncidencia />} />
        </Routes>
      </MemoryRouter>,
    );

    await user.click(screen.getByRole('button', { name: /Otro motivo/ }));
    await user.type(screen.getByPlaceholderText('Escribe aquí tu descripción...'), 'No encuentro el mandado y requiero ayuda');
    await user.click(screen.getByRole('button', { name: /Enviar Reporte/ }));
    await user.click(screen.getByRole('button', { name: 'Sí, reportar' }));

    await waitFor(() => expect(soporteServiceMock.crearIncidencia).toHaveBeenCalledWith(
      'passenger-1',
      'pasajero',
      'otro',
      'No encuentro el mandado y requiero ayuda\n\nContexto: mandado #errand-17 — En camino; Casa → Mercado',
      'media',
      { fotos: [] },
    ));
  });
});
