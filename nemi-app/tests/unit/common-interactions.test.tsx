import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CentroNotificaciones } from '../../src/components/common/CentroNotificaciones';
import { ErrorBoundary } from '../../src/components/common/ErrorBoundary';
import { useNotificacionStore } from '../../src/stores';

function ThrowingComponent(): never {
  throw new Error('render fallido de prueba');
}

beforeEach(() => {
  useNotificacionStore.getState().limpiar();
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

    fireEvent.click(screen.getByRole('button', { name: '✕' }));
    rerender(<CentroNotificaciones />);
    expect(screen.queryByRole('heading', { name: 'Notificaciones' })).not.toBeInTheDocument();
  });

  it('muestra estado vacío cuando se abre sin notificaciones', () => {
    render(<CentroNotificaciones />);
    fireEvent.click(screen.getByRole('button', { name: /🔔/ }));
    expect(screen.getByText('No tienes notificaciones')).toBeInTheDocument();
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
