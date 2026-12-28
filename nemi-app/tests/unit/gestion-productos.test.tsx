import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { hooksMock, comercioServiceMock } = vi.hoisted(() => ({
  hooksMock: {
    useAuth: vi.fn(),
  },
  comercioServiceMock: {
    obtenerComercioPorPerfil: vi.fn(),
    obtenerProductos: vi.fn(),
    crearProducto: vi.fn(),
    actualizarProducto: vi.fn(),
    desactivarProducto: vi.fn(),
    cambiarDisponibilidadProducto: vi.fn(),
  },
}));

vi.mock('../../src/hooks', () => hooksMock);
vi.mock('../../src/services/comercio', () => ({ comercioService: comercioServiceMock }));

import { GestionProductos } from '../../src/components/comercio/GestionProductos';

const producto = {
  id: 'product-1',
  comercio_id: 'commerce-1',
  nombre: 'Tacos',
  descripcion: 'De guisado',
  precio: 35,
  categoria: 'comida',
  disponible: true,
  fecha_registro: '2026-01-01T00:00:00Z',
  fecha_actualizacion: '2026-01-01T00:00:00Z',
};

function renderProducts() {
  return render(
    <MemoryRouter initialEntries={['/comercio/productos']}>
      <GestionProductos />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  hooksMock.useAuth.mockReturnValue({ usuario: { id: 'commerce-user-1' } });
  comercioServiceMock.obtenerComercioPorPerfil.mockResolvedValue({ id: 'commerce-1' });
  comercioServiceMock.obtenerProductos.mockResolvedValue([producto]);
});

describe('GestionProductos', () => {
  it('pide confirmación antes de crear un producto y guarda los datos validados', async () => {
    const user = userEvent.setup();
    renderProducts();
    await screen.findByText('Tacos');

    await user.type(screen.getByPlaceholderText('Ej: Tacos al pastor'), 'Quesadilla');
    await user.type(screen.getByPlaceholderText('Detalles del producto...'), 'Queso y flor');
    await user.clear(screen.getByPlaceholderText('0.00'));
    await user.type(screen.getByPlaceholderText('0.00'), '48.5');
    await user.click(screen.getByRole('button', { name: '➕ Agregar' }));

    expect(screen.getByRole('heading', { name: 'Confirmar' })).toBeInTheDocument();
    expect(comercioServiceMock.crearProducto).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Agregar producto' }));

    await waitFor(() => expect(comercioServiceMock.crearProducto).toHaveBeenCalledWith(
      'commerce-1',
      {
        nombre: 'Quesadilla',
        descripcion: 'Queso y flor',
        precio: 48.5,
        categoria: 'general',
        disponible: true,
      },
    ));
    expect(screen.getByPlaceholderText('Ej: Tacos al pastor')).toHaveValue('');
  });

  it('valida campos requeridos sin abrir la confirmación', async () => {
    const user = userEvent.setup();
    renderProducts();
    await screen.findByText('Tacos');

    await user.click(screen.getByRole('button', { name: '➕ Agregar' }));

    expect(await screen.findByText(/El nombre del producto es obligatorio/)).toBeInTheDocument();
    expect(comercioServiceMock.crearProducto).not.toHaveBeenCalled();
  });

  it('desactiva el producto elegido sin borrarlo ni perder su historial', async () => {
    const user = userEvent.setup();
    renderProducts();
    await screen.findByText('Tacos');

    await user.click(screen.getByRole('button', { name: 'Desactivar Tacos' }));
    expect(screen.getByRole('heading', { name: 'Desactivar producto' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Desactivar' }));

    await waitFor(() => expect(comercioServiceMock.desactivarProducto).toHaveBeenCalledWith('commerce-1', 'product-1'));
    expect(comercioServiceMock.obtenerProductos).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole('status')).toHaveTextContent('se marcó como no disponible');
  });

  it('muestra el error recibido al cargar el catálogo', async () => {
    comercioServiceMock.obtenerComercioPorPerfil.mockRejectedValueOnce(
      Object.assign(new Error('denegado'), { code: '42501' }),
    );
    renderProducts();
    expect(await screen.findByText(/denegado/)).toBeInTheDocument();
  });

  it('no convierte un precio borrado en NaN y bloquea el guardado inválido', async () => {
    const user = userEvent.setup();
    renderProducts();
    await screen.findByText('Tacos');

    await user.type(screen.getByLabelText('Nombre'), 'Producto nuevo');
    await user.clear(screen.getByLabelText('Precio ($)'));
    await user.click(screen.getByRole('button', { name: '➕ Agregar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('El precio debe ser mayor que 0');
    expect(comercioServiceMock.crearProducto).not.toHaveBeenCalled();
  });

  it('usa controles etiquetados y botones de acción accesibles', async () => {
    const user = userEvent.setup();
    renderProducts();
    await screen.findByText('Tacos');

    expect(screen.getByLabelText('Descripción')).toBeInTheDocument();
    expect(screen.getByLabelText('Categoría')).toBeInTheDocument();
    expect(screen.getByLabelText('Disponible')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Editar Tacos' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Marcar Tacos como no disponible' }));
    await waitFor(() => expect(comercioServiceMock.cambiarDisponibilidadProducto)
      .toHaveBeenCalledWith('commerce-1', 'product-1', false));
  });
});
