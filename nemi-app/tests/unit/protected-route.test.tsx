import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';

const { authState } = vi.hoisted(() => ({
  authState: { usuario: null as { id: string } | null, cargando: true, error: null as string | null },
}));
vi.mock('../../src/hooks', () => ({ useAuth: () => authState }));

import { ProtectedRoute } from '../../src/components/common/ProtectedRoute';
import { useAuthStore } from '../../src/stores';

const profile = {
  id: 'user-1',
  email: 'user@nemi.test',
  nombre: 'Cuenta local',
  telefono: '5550101',
  tipo_usuario: 'chofer' as const,
  region_id: 'region-jona',
  foto_perfil: null,
  activo: true,
  creado_en: '2026-01-01T00:00:00Z',
  actualizado_en: '2026-01-01T00:00:00Z',
};

function LoginRoute() {
  const state = useLocation().state;
  const mensajeAuth = typeof state === 'object'
    && state !== null
    && 'mensajeAuth' in state
    && typeof state.mensajeAuth === 'string'
    ? state.mensajeAuth
    : '';
  return <p>Pantalla de inicio de sesión {mensajeAuth}</p>;
}

function renderProtectedRoute() {
  return render(
    <MemoryRouter initialEntries={['/protected']}>
      <Routes>
        <Route
          path="/protected"
          element={(
            <ProtectedRoute rolesPermitidos={['chofer']}>
              <p>Panel de chofer</p>
            </ProtectedRoute>
          )}
        />
        <Route path="/login" element={<LoginRoute />} />
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  authState.usuario = null;
  authState.cargando = true;
  authState.error = null;
  useAuthStore.getState().limpiar();
});

describe('ProtectedRoute: autorización visible', () => {
  it('muestra la carga hasta resolver la restauración de Auth', () => {
    renderProtectedRoute();
    expect(screen.getByRole('status')).toHaveTextContent('Verificando acceso...');
    expect(screen.queryByText('Panel de chofer')).not.toBeInTheDocument();
  });

  it('redirige al login cuando la sesión restaurada no tiene usuario', () => {
    authState.cargando = false;
    renderProtectedRoute();
    expect(screen.getByText(/Pantalla de inicio de sesión/)).toBeInTheDocument();
  });

  it('explica que la sesión venció y permite volver a iniciar sesión', () => {
    authState.cargando = false;
    authState.error = 'JWT expired';
    renderProtectedRoute();
    expect(screen.getByText(/Tu sesión venció\. Inicia sesión de nuevo para continuar\./)).toBeInTheDocument();
  });

  it('espera el perfil del usuario actual sin mostrar el contenido protegido', () => {
    authState.usuario = { id: 'user-1' };
    authState.cargando = false;
    renderProtectedRoute();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando perfil...');
    expect(screen.queryByText('Panel de chofer')).not.toBeInTheDocument();
  });

  it('muestra un error recuperable en lugar de un spinner infinito si el perfil falla', () => {
    authState.usuario = { id: 'user-1' };
    authState.cargando = false;
    useAuthStore.getState().setError('profile query failed');
    renderProtectedRoute();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'No se pudo cargar tu perfil. Revisa tu conexión o inicia sesión de nuevo.',
    );
    expect(document.body.textContent).not.toContain('profile query failed');
  });

  it('mantiene visible una denegación de seguridad con instrucciones claras', () => {
    authState.usuario = { id: 'user-1' };
    authState.cargando = false;
    useAuthStore.getState().setError('permission denied for profile');
    renderProtectedRoute();
    expect(screen.getByRole('alert')).toHaveTextContent('No tienes permiso');
    expect(document.body.textContent).not.toContain('permission denied');
  });

  it('renderiza contenido solo cuando el perfil del usuario tiene el rol permitido', () => {
    authState.usuario = { id: 'user-1' };
    authState.cargando = false;
    useAuthStore.getState().setPerfil(profile);
    renderProtectedRoute();
    expect(screen.getByText('Panel de chofer')).toBeInTheDocument();
  });

  it('deniega un rol incorrecto sin renderizar el contenido protegido', () => {
    authState.usuario = { id: 'user-1' };
    authState.cargando = false;
    useAuthStore.getState().setPerfil({ ...profile, tipo_usuario: 'pasajero' });
    renderProtectedRoute();
    expect(screen.getByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument();
    expect(screen.queryByText('Panel de chofer')).not.toBeInTheDocument();
  });
});
