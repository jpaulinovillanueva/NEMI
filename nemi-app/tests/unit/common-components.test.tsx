import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ConfirmModal } from '../../src/components/common/ConfirmModal';
import { NavBar } from '../../src/components/common/NavBar';
import { AccessDenied, EmptyState, ErrorState, Loading } from '../../src/components/common/States';

describe('estados comunes', () => {
  it('reserva espacio para un logo provisional en la navegación', () => {
    render(
      <MemoryRouter>
        <NavBar titulo="Mis viajes" />
      </MemoryRouter>,
    );

    expect(screen.getByLabelText('Espacio provisional para el logo')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Mis viajes' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ayuda' })).toBeInTheDocument();
  });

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
    const { rerender } = render(
      <MemoryRouter initialEntries={['/pasajero/viajes']}>
        <EmptyState titulo="Sin viajes" mensaje="Aún no tienes viajes" />
      </MemoryRouter>,
    );
    expect(screen.getByText('📭')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Sin viajes' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Volver al inicio' })).toBeInTheDocument();

    rerender(
      <MemoryRouter initialEntries={['/pasajero/viajes']}>
        <EmptyState icono="🚗" titulo="Sin viajes" mensaje="Aún no tienes viajes" />
      </MemoryRouter>,
    );
    expect(screen.getByText('🚗')).toBeInTheDocument();

    rerender(<AccessDenied />);
    expect(screen.getByRole('heading', { name: 'Acceso denegado' })).toBeInTheDocument();
  });

  it('lleva al panel del rol desde el estado vacío', () => {
    render(
      <MemoryRouter initialEntries={['/comercio/pedidos']}>
        <Routes>
          <Route path="/comercio/pedidos" element={<EmptyState titulo="Sin pedidos" mensaje="Aún no hay pedidos." />} />
          <Route path="/comercio/dashboard" element={<p>Panel del comercio</p>} />
        </Routes>
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Volver al inicio' }));
    expect(screen.getByText('Panel del comercio')).toBeInTheDocument();
  });

  it('usa la acción indicada por la pantalla', () => {
    const onAccion = vi.fn();
    render(
      <MemoryRouter initialEntries={['/pasajero/viajes']}>
        <EmptyState
          titulo="Sin viajes"
          mensaje="Aún no tienes viajes."
          accionLabel="Pedir viaje"
          onAccion={onAccion}
        />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Pedir viaje' }));
    expect(onAccion).toHaveBeenCalledOnce();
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
