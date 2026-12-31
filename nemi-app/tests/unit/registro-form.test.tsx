import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const { authServiceMock, supabaseMock, regionQuery } = vi.hoisted(() => {
  const query = { select: vi.fn(), eq: vi.fn(), order: vi.fn() };
  query.select.mockReturnValue(query);
  query.eq.mockReturnValue(query);
  query.order.mockResolvedValue({
    data: [{ id: 'region-prueba', nombre: 'Región de prueba', estado: 'Estado de prueba', lat_centro: 18, lng_centro: -98 }],
    error: null,
  });
  return {
    authServiceMock: { registrarse: vi.fn(), obtenerPerfil: vi.fn() },
    supabaseMock: { from: vi.fn(() => query) },
    regionQuery: query,
  };
});

vi.mock('../../src/services/auth', () => ({ authService: authServiceMock }));
vi.mock('../../src/services/rol', () => ({
  rolService: { obtenerRutaDashboard: vi.fn(() => '/pasajero/dashboard') },
}));
vi.mock('../../src/config/supabase', () => ({ supabase: supabaseMock }));
vi.mock('../../src/components/common/MapPinSelector', () => ({
  default: () => <div>Mapa de ubicación del comercio</div>,
}));

import { RegistroForm } from '../../src/components/auth/RegistroForm';
import { useAuthStore } from '../../src/stores';

const profile = {
  id: 'auth-user-1',
  email: 'pasajero@nemi.test',
  nombre: 'Pasajero Uno',
  telefono: '5550101',
  tipo_usuario: 'pasajero' as const,
  region_id: 'region-prueba',
  zona_habitual_id: null,
  foto_perfil: null,
  activo: true,
  creado_en: '2026-01-01T00:00:00Z',
  actualizado_en: '2026-01-01T00:00:00Z',
};

function mostrarRegistro() {
  return render(
    <MemoryRouter initialEntries={['/registro']}>
      <Routes>
        <Route path="/registro" element={<RegistroForm />} />
        <Route path="/pasajero/dashboard" element={<p>Panel del pasajero</p>} />
        <Route path="/login" element={<p>Inicio de sesión</p>} />
      </Routes>
    </MemoryRouter>,
  );
}

async function avanzarHastaCrearCuenta() {
  fireEvent.change(screen.getByLabelText('Nombre completo'), { target: { value: 'Pasajero Uno' } });
  fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'pasajero@nemi.test' } });
  fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '5550101' } });
  fireEvent.change(screen.getByLabelText(/Contraseña/), { target: { value: 'synthetic-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));

  fireEvent.click(await screen.findByRole('button', { name: 'Elegir región manualmente' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Región de prueba, Estado de prueba' }));
  fireEvent.click(screen.getByRole('button', { name: 'Continuar con esta región' }));
}

describe('RegistroForm', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabaseMock.from.mockReturnValue(regionQuery);
    regionQuery.order.mockResolvedValue({
      data: [{ id: 'region-prueba', nombre: 'Región de prueba', estado: 'Estado de prueba', lat_centro: 18, lng_centro: -98 }],
      error: null,
    });
  });

  afterEach(() => {
    useAuthStore.getState().limpiar();
  });

  it('continúa al panel cuando Auth devuelve sesión y perfil', async () => {
    const user = { id: 'auth-user-1', email: 'pasajero@nemi.test' };
    authServiceMock.registrarse.mockResolvedValue({ user, session: { user } });
    authServiceMock.obtenerPerfil.mockResolvedValue(profile);
    mostrarRegistro();

    await avanzarHastaCrearCuenta();

    expect(await screen.findByText('Panel del pasajero')).toBeInTheDocument();
    expect(authServiceMock.obtenerPerfil).toHaveBeenCalledWith(user.id);
  });

  it('pide confirmar el correo y no consulta un perfil sin sesión', async () => {
    const user = { id: 'auth-user-1', email: 'pasajero@nemi.test' };
    authServiceMock.registrarse.mockResolvedValue({ user, session: null });
    mostrarRegistro();

    await avanzarHastaCrearCuenta();

    expect(await screen.findByRole('heading', { name: 'Revisa tu correo' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ir a iniciar sesión' })).toHaveAttribute('href', '/login');
    expect(authServiceMock.obtenerPerfil).not.toHaveBeenCalled();
  });
});
