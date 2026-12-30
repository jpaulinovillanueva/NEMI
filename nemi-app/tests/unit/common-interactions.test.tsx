import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CentroNotificaciones } from '../../src/components/common/CentroNotificaciones';
import { ErrorBoundary } from '../../src/components/common/ErrorBoundary';
import { notificationService } from '../../src/services/notifications/notification';
import { useAuthStore, useNotificacionStore } from '../../src/stores';

function ThrowingComponent(): never {
  throw new Error('render fallido de prueba');
}

beforeEach(() => {
  useNotificacionStore.getState().limpiar();
  useAuthStore.getState().limpiar();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('CentroNotificaciones', () => {
  it('abre y cierra el centro y permite marcar una notificación como leída', () => {
    const store = useNotificacionStore.getState();
    store.agregarNotificacion({
      id: 'notice-1',
      titulo: 'Pedido listo',
      cuerpo: 'Tu pedido está listo para recoger',
      creado_en: '2026-01-01T10:00:00Z',
      leida: false,
    });
    const { rerender } = render(<CentroNotificaciones />);

    expect(screen.getByRole('button', { name: /🔔/ })).toHaveTextContent('1');
    fireEvent.click(screen.getByRole('button', { name: /🔔/ }));
    rerender(<CentroNotificaciones />);
    expect(screen.getByRole('heading', { name: 'Notificaciones' })).toBeInTheDocument();

    fireEvent.click(screen.getByText('Pedido listo'));
    expect(useNotificacionStore.getState().noLeidas).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'Cerrar notificaciones' }));
    rerender(<CentroNotificaciones />);
    expect(screen.queryByRole('heading', { name: 'Notificaciones' })).not.toBeInTheDocument();
  });

  it('muestra estado vacío cuando se abre sin notificaciones', () => {
    render(<CentroNotificaciones />);
    fireEvent.click(screen.getByRole('button', { name: /🔔/ }));
    expect(screen.getByText('No tienes notificaciones')).toBeInTheDocument();
  });

  it('solicita permiso del navegador solo después de abrir el centro y tocar el botón', async () => {
    const requestPermission = vi.fn().mockResolvedValue('granted');
    vi.stubGlobal('Notification', { permission: 'default', requestPermission });

    render(<CentroNotificaciones />);
    expect(requestPermission).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /🔔/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Activar avisos en este navegador' }));

    await waitFor(() => {
      expect(screen.getByRole('status')).toHaveTextContent('Listo. Los avisos del navegador están activados.');
    });
    expect(requestPermission).toHaveBeenCalledOnce();
  });

  it('muestra un aviso nuevo en pantalla y en el centro', async () => {
    useAuthStore.getState().setPerfil({
      id: 'profile-1',
      email: 'pasajero@nemi.test',
      tipo_usuario: 'pasajero',
      nombre: 'Pasajero de prueba',
      telefono: '5550100',
      foto_perfil: null,
      activo: true,
      region_id: 'region-test',
      creado_en: '2026-01-01T00:00:00Z',
      actualizado_en: '2026-01-01T00:00:00Z',
    });
    const firstView = render(<CentroNotificaciones />);

    let notification;
    act(() => {
      notification = notificationService.registrarAvisoLocal(
        'profile-1',
        'pasajero',
        'chofer_llego',
        'ride-1',
      );
    });

    expect(await screen.findByRole('status')).toHaveTextContent('Tu chofer ya llegó');
    expect(notificationService.obtenerHistorialLocal('profile-1')).toEqual([notification]);
    fireEvent.click(screen.getByRole('button', { name: /🔔/ }));
    expect(screen.getByRole('heading', { name: 'Notificaciones' })).toBeInTheDocument();
    expect(screen.getAllByText('Ya llegó al punto de recogida. Puedes salir.')).toHaveLength(2);

    firstView.unmount();
    useNotificacionStore.getState().limpiar();
    render(<CentroNotificaciones />);
    fireEvent.click(screen.getByRole('button', { name: /🔔/ }));
    expect(await screen.findByText('Tu chofer ya llegó')).toBeInTheDocument();
  });
});

describe('ErrorBoundary', () => {
  it('reemplaza el contenido que falla con una pantalla de recuperación', () => {
    const logError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(
      <ErrorBoundary>
        <ThrowingComponent />
      </ErrorBoundary>,
    );

    expect(screen.getByRole('heading', { name: 'Algo salió mal' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Recargar página' })).toBeInTheDocument();
    expect(logError).toHaveBeenCalled();
    logError.mockRestore();
  });
});
