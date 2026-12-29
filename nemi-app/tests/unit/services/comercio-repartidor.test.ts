import { beforeEach, describe, expect, it, vi } from 'vitest';

const { supabaseMock } = vi.hoisted(() => ({
  supabaseMock: {
    from: vi.fn(),
    rpc: vi.fn(),
    storage: { from: vi.fn() },
  },
}));
vi.mock('../../../src/config/supabase', () => ({ supabase: supabaseMock }));

import { comercioService } from '../../../src/services/comercio';
import { repartidorService } from '../../../src/services/repartidor';
import { queuePostgrestResponses } from '../../helpers/postgrest-mock';

const ok = (data: unknown = null) => ({ data, error: null });
const failed = (message: string, code = 'XX000') => ({ data: null, error: { message, code } });
const product = {
  nombre: 'Agua fresca',
  descripcion: 'Jamaica',
  precio: 25,
  categoria: 'bebidas',
  disponible: true,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('comercioService', () => {
  it('resuelve el comercio por el perfil autenticado y distingue el caso no registrado', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok({
        id: 'commerce-1',
        abierto: true,
        horario_apertura: '08:00:00',
        horario_cierre: '18:00:00',
      }),
      ok(null),
      failed('commerce lookup denied', '42501'),
    ]);

    await expect(comercioService.obtenerComercioPorPerfil('profile-1'))
      .resolves.toEqual({
        id: 'commerce-1',
        abierto: true,
        horario_apertura: '08:00:00',
        horario_cierre: '18:00:00',
      });
    await expect(comercioService.obtenerComercioPorPerfil('profile-2')).resolves.toBeNull();
    await expect(comercioService.obtenerComercioPorPerfil('profile-3'))
      .rejects.toThrow('commerce lookup denied');
    expect(postgrest.calls).toContainEqual({
      table: 'comercios',
      method: 'select',
      args: ['id, abierto, horario_apertura, horario_cierre'],
    });
    expect(postgrest.calls).toContainEqual({ table: 'comercios', method: 'eq', args: ['perfil_id', 'profile-1'] });
  });

  it('actualiza solamente abierto y propaga error o comercio inexistente', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok({ abierto: false }),
      ok(null),
      failed('availability update denied', '42501'),
    ]);

    await expect(comercioService.actualizarDisponibilidad('commerce-1', false)).resolves.toBe(false);
    await expect(comercioService.actualizarDisponibilidad('missing', true))
      .rejects.toThrow('No se encontró el comercio para actualizar su disponibilidad.');
    await expect(comercioService.actualizarDisponibilidad('commerce-1', true))
      .rejects.toThrow('availability update denied');
    expect(postgrest.calls).toContainEqual({
      table: 'comercios',
      method: 'update',
      args: [{ abierto: false }],
    });
    expect(postgrest.calls.some(call =>
      call.table === 'comercios'
      && call.method === 'update'
      && 'activo' in (call.args[0] as Record<string, unknown>),
    )).toBe(false);
  });

  it('detiene el alta del comercio si falla la carga de su foto', async () => {
    const uploadError = new Error('storage unavailable');
    const bucket = { upload: vi.fn().mockResolvedValue({ error: uploadError }), getPublicUrl: vi.fn() };
    supabaseMock.storage.from.mockReturnValue(bucket);

    await expect(comercioService.registrarComercio(
      'profile-1', 'Comercio Uno', 18, -98, 'Centro', '5550101', '08:00', '18:00', new File(['x'], 'shop.jpg'),
    )).rejects.toBe(uploadError);

    expect(supabaseMock.from).not.toHaveBeenCalled();
  });

  it('crea el comercio y persiste la URL pública cuando el upload funciona', async () => {
    const bucket = {
      upload: vi.fn().mockResolvedValue({ error: null }),
      getPublicUrl: vi.fn().mockReturnValue({ data: { publicUrl: 'http://local.test/shop.jpg' } }),
    };
    supabaseMock.storage.from.mockReturnValue(bucket);
    const postgrest = queuePostgrestResponses(supabaseMock, [ok([{ id: 'commerce-1' }])]);

    await expect(comercioService.registrarComercio(
      'profile-1', 'Comercio Uno', 18, -98, 'Centro', '5550101', '08:00', '18:00', new File(['x'], 'shop.jpg'),
    )).resolves.toEqual([{ id: 'commerce-1' }]);

    expect(postgrest.calls).toContainEqual({
      table: 'comercios',
      method: 'insert',
      args: [expect.objectContaining({ foto_establecimiento: 'http://local.test/shop.jpg' })],
    });
  });

  it('lista productos vacíos, crea, edita y activa/desactiva solo productos del comercio', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok([]),
      ok({ id: 'product-1', ...product }),
      ok({ id: 'product-1', ...product, nombre: 'Agua de jamaica' }),
      ok({ id: 'product-1', ...product, disponible: false }),
      ok({ id: 'product-1', ...product, disponible: true }),
      ok({ id: 'product-1', ...product, disponible: false }),
    ]);

    await expect(comercioService.obtenerProductos('commerce-1')).resolves.toEqual([]);
    await expect(comercioService.crearProducto('commerce-1', product))
      .resolves.toMatchObject({ id: 'product-1', nombre: 'Agua fresca' });
    await expect(comercioService.actualizarProducto('commerce-1', 'product-1', {
      ...product,
      nombre: 'Agua de jamaica',
    })).resolves.toMatchObject({ nombre: 'Agua de jamaica' });
    await expect(comercioService.cambiarDisponibilidadProducto('commerce-1', 'product-1', false))
      .resolves.toMatchObject({ disponible: false });
    await expect(comercioService.cambiarDisponibilidadProducto('commerce-1', 'product-1', true))
      .resolves.toMatchObject({ disponible: true });
    await expect(comercioService.desactivarProducto('commerce-1', 'product-1'))
      .resolves.toMatchObject({ id: 'product-1', disponible: false });

    expect(postgrest.calls).toContainEqual({ table: 'productos', method: 'eq', args: ['comercio_id', 'commerce-1'] });
    expect(postgrest.calls).toContainEqual({ table: 'productos', method: 'eq', args: ['id', 'product-1'] });
    expect(postgrest.calls.some(call => call.method === 'delete')).toBe(false);
  });

  it('rechaza productos inválidos y errores/no pertenencia al editar', async () => {
    await expect(comercioService.crearProducto('commerce-1', { ...product, precio: 0 }))
      .rejects.toThrow('Nombre, categoría y precio válido son obligatorios');
    expect(supabaseMock.from).not.toHaveBeenCalled();

    queuePostgrestResponses(supabaseMock, [ok(null)]);
    await expect(comercioService.actualizarProducto('commerce-1', 'other-product', product))
      .rejects.toThrow('Producto no encontrado para este comercio');

    queuePostgrestResponses(supabaseMock, [failed('product update denied', '42501')]);
    await expect(comercioService.cambiarDisponibilidadProducto('commerce-1', 'product-1', false))
      .rejects.toThrow('product update denied');

    queuePostgrestResponses(supabaseMock, [failed('product list unavailable')]);
    await expect(comercioService.obtenerProductos('commerce-1')).rejects.toThrow('product list unavailable');
    queuePostgrestResponses(supabaseMock, [ok(null)]);
    await expect(comercioService.desactivarProducto('commerce-1', 'missing'))
      .rejects.toThrow('Producto no encontrado para este comercio');
  });

  it('calcula el total del pedido y rechaza artículos ausentes o inválidos', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [ok({ id: 'order-1', total_pedido: 75 })]);

    await expect(comercioService.crearPedido(
      'commerce-1', 'Cliente', '5550101', 18, -98, 'Casa',
      [{ nombre: 'Agua', cantidad: 2, precio: 25 }, { nombre: 'Torta', cantidad: 1, precio: 25 }],
      'efectivo',
    )).resolves.toMatchObject({ total_pedido: 75 });
    expect(postgrest.calls).toContainEqual({
      table: 'pedidos',
      method: 'insert',
      args: [expect.objectContaining({ total_pedido: 75, estado: 'pendiente' })],
    });

    await expect(comercioService.crearPedido(
      'commerce-1', 'Cliente', '5550101', 18, -98, 'Casa', [], 'efectivo',
    )).rejects.toThrow('El pedido debe incluir artículos válidos');
    await expect(comercioService.crearPedido(
      'commerce-1', 'Cliente', '5550101', 18, -98, 'Casa',
      [{ nombre: 'Agua', cantidad: -1, precio: 25 }], 'efectivo',
    )).rejects.toThrow('El pedido debe incluir artículos válidos');
  });

  it('acepta, consulta, asigna y transiciona pedidos; propaga los fallos', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok({ id: 'order-1', estado: 'confirmado' }),
      ok([]),
      ok({ id: 'order-1', estado: 'asignado' }),
      ok({ id: 'order-1', estado: 'preparando' }),
      failed('order transition denied', '42501'),
    ]);

    await expect(comercioService.aceptarPedido('order-1')).resolves.toMatchObject({ estado: 'confirmado' });
    await expect(comercioService.obtenerPedidosComercio('commerce-1')).resolves.toEqual([]);
    await expect(comercioService.asignarRepartidor('order-1', 'courier-1')).resolves.toMatchObject({ estado: 'asignado' });
    await expect(comercioService.actualizarEstadoPedido('order-1', 'preparando')).resolves.toMatchObject({ estado: 'preparando' });
    await expect(comercioService.actualizarEstadoPedido('order-1', 'entregado')).rejects.toThrow('order transition denied');

    expect(postgrest.calls).toContainEqual({ table: 'pedidos', method: 'in', args: ['estado', ['pendiente']] });
    expect(postgrest.calls).toContainEqual({ table: 'pedidos', method: 'in', args: ['estado', ['listo']] });
  });

  it('rechaza transición sin origen válido y propaga error de lectura', async () => {
    await expect(comercioService.actualizarEstadoPedido('order-1', 'pendiente'))
      .rejects.toThrow('Transición de pedido no permitida');
    queuePostgrestResponses(supabaseMock, [failed('order query failed')]);
    await expect(comercioService.obtenerPedidosComercio('commerce-1')).rejects.toThrow('order query failed');
  });

  it('invita solo repartidores existentes y devuelve las relaciones activas', async () => {
    queuePostgrestResponses(supabaseMock, [failed('not found', 'PGRST116')]);
    await expect(comercioService.invitarRepartidor('commerce-1', 'missing@nemi.test'))
      .rejects.toThrow('Repartidor no encontrado');

    queuePostgrestResponses(supabaseMock, [failed('profile query unavailable')]);
    await expect(comercioService.invitarRepartidor('commerce-1', 'user@nemi.test'))
      .rejects.toThrow('profile query unavailable');

    queuePostgrestResponses(supabaseMock, [
      ok({ id: 'profile-courier' }),
      ok({ id: 'assignment-1' }),
      ok([{ repartidores: { id: 'courier-1' } }]),
    ]);
    await expect(comercioService.invitarRepartidor('commerce-1', 'courier@nemi.test'))
      .resolves.toEqual({ id: 'assignment-1' });
    await expect(comercioService.obtenerRepartidores('commerce-1')).resolves.toEqual([{ id: 'courier-1' }]);

    queuePostgrestResponses(supabaseMock, [failed('assignments query denied', '42501')]);
    await expect(comercioService.obtenerRepartidores('commerce-1')).rejects.toThrow('assignments query denied');
  });
});

describe('repartidorService', () => {
  it('reusa una relación existente y propaga fallos al buscar o crearla', async () => {
    queuePostgrestResponses(supabaseMock, [ok([{ id: 'assignment-1' }])]);
    await expect(repartidorService.vincularComercio('courier-1', 'commerce-1'))
      .resolves.toEqual({ id: 'assignment-1' });

    queuePostgrestResponses(supabaseMock, [failed('lookup denied')]);
    await expect(repartidorService.vincularComercio('courier-1', 'commerce-1')).rejects.toThrow('lookup denied');

    queuePostgrestResponses(supabaseMock, [ok([]), failed('insert denied')]);
    await expect(repartidorService.vincularComercio('courier-1', 'commerce-1')).rejects.toThrow('insert denied');
  });

  it('rechaza turnos duplicados y propaga errores de lookup/insert', async () => {
    queuePostgrestResponses(supabaseMock, [ok([{ id: 'active-shift' }])]);
    await expect(repartidorService.crearTurnoReparto('courier-1')).rejects.toThrow('Ya tienes un turno activo');

    queuePostgrestResponses(supabaseMock, [failed('shift lookup denied')]);
    await expect(repartidorService.crearTurnoReparto('courier-1')).rejects.toThrow('shift lookup denied');

    const postgrest = queuePostgrestResponses(supabaseMock, [ok([]), ok({ id: 'shift-1', estado: 'activo' })]);
    await expect(repartidorService.crearTurnoReparto('courier-1')).resolves.toEqual({ id: 'shift-1', estado: 'activo' });
    expect(postgrest.calls).toContainEqual({
      table: 'turnos_reparto',
      method: 'insert',
      args: [expect.objectContaining({ repartidor_id: 'courier-1', estado: 'activo' })],
    });
    expect(postgrest.calls).toContainEqual({ table: 'turnos_reparto', method: 'eq', args: ['estado', 'activo'] });

    queuePostgrestResponses(supabaseMock, [failed('shift insert denied')]);
    await expect(repartidorService.crearTurnoReparto('courier-1')).rejects.toThrow('shift insert denied');
  });

  it('cierra turnos y devuelve pedidos, comercios e historial vacíos', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok({ id: 'shift-1', estado: 'finalizado' }),
      ok([]),
      ok([{ comercios: null }]),
      ok([]),
    ]);

    await expect(repartidorService.cerrarTurnoReparto('shift-1')).resolves.toMatchObject({ estado: 'finalizado' });
    await expect(repartidorService.obtenerPedidosAsignados('courier-1')).resolves.toEqual([]);
    await expect(repartidorService.obtenerComerciosAsignados('courier-1')).resolves.toEqual([]);
    await expect(repartidorService.obtenerHistorialEntregas('courier-1')).resolves.toEqual([]);
    expect(postgrest.calls).toContainEqual({ table: 'pedidos', method: 'in', args: ['estado', ['asignado', 'recogido', 'en_camino']] });

    queuePostgrestResponses(supabaseMock, [failed('history query denied')]);
    await expect(repartidorService.obtenerHistorialEntregas('courier-1')).rejects.toThrow('history query denied');
  });

  it('usa transiciones válidas para recogida y entrega', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok({ id: 'order-1', estado: 'recogido' }),
      ok({ id: 'order-1', estado: 'entregado' }),
    ]);

    await expect(repartidorService.actualizarEstadoPedido('order-1', 'recogido')).resolves.toMatchObject({ estado: 'recogido' });
    await expect(repartidorService.actualizarEstadoPedido('order-1', 'entregado')).resolves.toMatchObject({ estado: 'entregado' });
    expect(postgrest.calls.filter(call => call.table === 'pedidos' && call.method === 'in')).toEqual([
      { table: 'pedidos', method: 'in', args: ['estado', ['asignado']] },
      { table: 'pedidos', method: 'in', args: ['estado', ['en_camino']] },
    ]);
  });

  it('registra cobro idempotente por RPC y calcula cambio, rechazando datos inválidos', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok({ total_pedido: 80, estado: 'en_camino' }),
      ok({ id: 'order-1', estado: 'entregado' }),
    ]);
    supabaseMock.rpc.mockResolvedValue({ error: null });

    await expect(repartidorService.registrarCobro('order-1', 100, 'efectivo', 'pay-key-1'))
      .resolves.toEqual({ cambio: 20, montoEntregado: 100, totalPedido: 80 });
    expect(supabaseMock.rpc).toHaveBeenCalledWith('registrar_cobro', {
      p_pedido_id: 'order-1',
      p_monto: 80,
      p_idempotency_key: 'pay-key-1',
    });
    expect(postgrest.calls).toContainEqual({
      table: 'pedidos',
      method: 'update',
      args: [{ estado: 'entregado', metodo_pago: 'efectivo' }],
    });

    await expect(repartidorService.registrarCobro('order-1', 0, 'efectivo', 'pay-key-2'))
      .rejects.toThrow('El monto debe ser mayor que cero');
    await expect(repartidorService.registrarCobro('order-1', 100, 'efectivo', ' '))
      .rejects.toThrow('idempotency_key es obligatoria');
  });

  it('rechaza pedidos inexistentes, montos menores y propaga errores de RPC/actualización', async () => {
    queuePostgrestResponses(supabaseMock, [failed('order query denied', '42501')]);
    await expect(repartidorService.registrarCobro('order-1', 100, 'efectivo', 'pay-key'))
      .rejects.toThrow('order query denied');

    queuePostgrestResponses(supabaseMock, [ok(null)]);
    await expect(repartidorService.registrarCobro('missing', 100, 'efectivo', 'pay-key'))
      .rejects.toThrow('Pedido no encontrado');

    queuePostgrestResponses(supabaseMock, [ok({ total_pedido: 80, estado: 'en_camino' })]);
    await expect(repartidorService.registrarCobro('order-1', 70, 'efectivo', 'pay-key'))
      .rejects.toThrow('El monto recibido es menor que el total');

    queuePostgrestResponses(supabaseMock, [ok({ total_pedido: 80, estado: 'en_camino' })]);
    supabaseMock.rpc.mockResolvedValueOnce({ error: new Error('payment rpc failed') });
    await expect(repartidorService.registrarCobro('order-1', 80, 'efectivo', 'pay-key'))
      .rejects.toThrow('payment rpc failed');

    queuePostgrestResponses(supabaseMock, [
      ok({ total_pedido: 80, estado: 'en_camino' }),
      failed('order update failed'),
    ]);
    supabaseMock.rpc.mockResolvedValueOnce({ error: null });
    await expect(repartidorService.registrarCobro('order-1', 80, 'efectivo', 'pay-key'))
      .rejects.toThrow('order update failed');
  });
});
