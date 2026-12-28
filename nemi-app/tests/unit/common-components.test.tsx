import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmModal } from '../../src/components/common/ConfirmModal';
import { AccessDenied, EmptyState, ErrorState, Loading } from '../../src/components/common/States';

describe('estados comunes', () => {
  it('muestra la carga con mensaje predeterminado o personalizado', () => {
    const { rerender } = render(<Loading />);
    expect(screen.getByRole('status')).toHaveTextContent('Cargando...');

    rerender(<Loading mensaje="Cargando viajes" />);
    expect(screen.getByRole('status')).toHaveTextContent('Cargando viajes');
  });

  it('permite reintentar solo cuando se proporciona una acción', () => {
    const retry = vi.fn();
    const { rerender } = render(<ErrorState titulo="Error" mensaje="No se pudo cargar" />);
    expect(screen.getByRole('alert')).toHaveTextContent('No se pudo cargar');
    expect(screen.queryByRole('button', { name: 'Reintentar' })).not.toBeInTheDocument();

    rerender(<ErrorState titulo="Error" mensaje="No se pudo cargar" onReintentar={retry} />);
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it('muestra el estado vacío y el aviso de acceso denegado', () => {
    const { rerender } = render(<EmptyState titulo="Sin viajes" mensaje="Aún no tienes viajes" />);
    expect(screen.getByText('📭')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Sin viajes' })).toBeInTheDocument();

    rerender(<EmptyState icono="🚗" titulo="Sin viajes" mensaje="Aún no tienes viajes" />);
    expect(screen.getByText('🚗')).toBeInTheDocument();

    rerender(<AccessDenied />);
    expect(screen.getByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument();
  });
});

describe('ConfirmModal', () => {
  it('no renderiza si está cerrado y respeta alias de apertura y textos', () => {
    const props = {
      titulo: 'Confirmar acción',
      mensaje: '¿Deseas continuar?',
      onConfirmar: vi.fn(),
      onCancelar: vi.fn(),
    };
    const { rerender } = render(<ConfirmModal {...props} isOpen={false} />);
    expect(screen.queryByRole('heading', { name: props.titulo })).not.toBeInTheDocument();

    rerender(
      <ConfirmModal
        {...props}
        mostrar
        textoBtnConfirmar="Sí, continuar"
        textoBtnCancelar="Volver"
        tipo="peligroso"
      />,
    );
    expect(screen.getByRole('heading', { name: props.titulo })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sí, continuar' }));
    fireEvent.click(screen.getByRole('button', { name: 'Volver' }));
    expect(props.onConfirmar).toHaveBeenCalledOnce();
    expect(props.onCancelar).toHaveBeenCalledOnce();
  });

  it('usa textos predeterminados y deshabilita acciones mientras carga', () => {
    render(
      <ConfirmModal
        titulo="Guardar"
        mensaje="Confirmar guardado"
        isOpen
        cargando
        tipo="exito"
        onConfirmar={vi.fn()}
        onCancelar={vi.fn()}
      />,
    );

    expect(screen.getByRole('button', { name: /Confirmar/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeDisabled();
    expect(screen.getByText('⏳')).toBeInTheDocument();
  });
});
