import { beforeEach, describe, expect, it, vi } from 'vitest';

const { supabaseMock } = vi.hoisted(() => ({
  supabaseMock: {
    from: vi.fn(),
    storage: { from: vi.fn() },
  },
}));

vi.mock('../../../src/config/supabase', () => ({ supabase: supabaseMock }));

import { choferService } from '../../../src/services/chofer';
import { queuePostgrestResponses } from '../../helpers/postgrest-mock';

const ok = (data: unknown = null) => ({ data, error: null });
const failed = (message: string, code = 'XX000') => ({ data: null, error: { message, code } });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('choferService', () => {
  it('crea un turno si el chofer y el vehículo están disponibles', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok([]),
      ok([]),
      ok({ id: 'shift-1', activo: true }),
    ]);

    await expect(choferService.crearTurno('driver-1', 'vehicle-1'))
      .resolves.toMatchObject({ id: 'shift-1', activo: true });
    expect(postgrest.calls).toContainEqual({
      table: 'turnos_chofer',
      method: 'insert',
      args: [expect.objectContaining({ chofer_id: 'driver-1', vehiculo_id: 'vehicle-1', activo: true })],
    });
  });

  it('evita un segundo turno del mismo chofer o el uso del mismo vehículo', async () => {
    queuePostgrestResponses(supabaseMock, [ok([{ id: 'existing-shift' }])]);
    await expect(choferService.crearTurno('driver-1', 'vehicle-1'))
      .rejects.toThrow('Ya tienes un turno activo. Ciérralo antes de abrir otro.');

    queuePostgrestResponses(supabaseMock, [ok([]), ok([{ id: 'vehicle-shift' }])]);
    await expect(choferService.crearTurno('driver-2', 'vehicle-1'))
      .rejects.toThrow('Este vehículo está siendo usado por otro chofer.');
  });

  it('propaga errores al crear y cerrar turnos', async () => {
    queuePostgrestResponses(supabaseMock, [ok([]), ok([]), failed('turn insert denied')]);
    await expect(choferService.crearTurno('driver-1', 'vehicle-1')).rejects.toThrow('turn insert denied');

    queuePostgrestResponses(supabaseMock, [ok({ id: 'shift-1', activo: false })]);
    await expect(choferService.cerrarTurno('shift-1')).resolves.toMatchObject({ activo: false });
    queuePostgrestResponses(supabaseMock, [failed('turn close denied')]);
    await expect(choferService.cerrarTurno('shift-1')).rejects.toThrow('turn close denied');
  });

  it('distingue turno inexistente de errores de consulta', async () => {
    queuePostgrestResponses(supabaseMock, [ok({ id: 'shift-1' })]);
    await expect(choferService.obtenerTurnoActivo('driver-1')).resolves.toEqual({ id: 'shift-1' });
    queuePostgrestResponses(supabaseMock, [failed('no rows', 'PGRST116')]);
    await expect(choferService.obtenerTurnoActivo('driver-1')).resolves.toBeNull();
    queuePostgrestResponses(supabaseMock, [failed('turn lookup denied', '42501')]);
    await expect(choferService.obtenerTurnoActivo('driver-1')).rejects.toThrow('turn lookup denied');
  });

  it('registra vehículo sin fotos y propaga error de insert', async () => {
    const vehicle = { id: 'vehicle-1' };
    const postgrest = queuePostgrestResponses(supabaseMock, [ok(vehicle)]);
    await expect(choferService.registrarVehiculo('region-jona', 'moto', 'ABC123', 'CHASSIS1'))
      .resolves.toEqual(vehicle);
    expect(postgrest.calls).toContainEqual({
      table: 'vehiculos',
      method: 'insert',
      args: [expect.objectContaining({ foto_unidad: null, foto_chasis: null, activo: true })],
    });

    queuePostgrestResponses(supabaseMock, [failed('vehicle insert denied')]);
    await expect(choferService.registrarVehiculo('region-jona', 'moto', 'ABC123', 'CHASSIS1'))
      .rejects.toThrow('vehicle insert denied');
  });

  it('guarda ambas URL públicas y continúa cuando falla la carga de una foto', async () => {
    const bucket = {
      upload: vi.fn()
        .mockResolvedValueOnce({ error: null })
        .mockResolvedValueOnce({ error: null }),
      getPublicUrl: vi.fn()
        .mockReturnValueOnce({ data: { publicUrl: 'http://local.test/vehicle.jpg' } })
        .mockReturnValueOnce({ data: { publicUrl: 'http://local.test/chassis.jpg' } }),
    };
    supabaseMock.storage.from.mockReturnValue(bucket);
    const postgrest = queuePostgrestResponses(supabaseMock, [ok({ id: 'vehicle-2' })]);
    await choferService.registrarVehiculo(
      'region-jona',
      'moto',
      'ABC123',
      'CHASSIS2',
      new File(['vehicle'], 'vehicle.jpg'),
      new File(['chassis'], 'chassis.jpg'),
    );

    expect(bucket.upload).toHaveBeenCalledTimes(2);
    expect(postgrest.calls.find(call => call.table === 'vehiculos' && call.method === 'insert')?.args[0])
      .toMatchObject({
        foto_unidad: 'http://local.test/vehicle.jpg',
        foto_chasis: 'http://local.test/chassis.jpg',
      });

    const failedBucket = {
      upload: vi.fn().mockResolvedValue({ error: new Error('upload failed') }),
      getPublicUrl: vi.fn(),
    };
    supabaseMock.storage.from.mockReturnValue(failedBucket);
    const failedUploads = queuePostgrestResponses(supabaseMock, [ok({ id: 'vehicle-3' })]);
    await choferService.registrarVehiculo(
      'region-jona',
      'moto',
      'ABC123',
      'CHASSIS3',
      new File(['vehicle'], 'vehicle.jpg'),
      new File(['chassis'], 'chassis.jpg'),
    );
    expect(failedBucket.getPublicUrl).not.toHaveBeenCalled();
    expect(failedUploads.calls.find(call => call.table === 'vehiculos' && call.method === 'insert')?.args[0])
      .toMatchObject({ foto_unidad: null, foto_chasis: null });
  });

  it('asigna vehículos y aplana relaciones anidadas en uno o varios registros', async () => {
    queuePostgrestResponses(supabaseMock, [ok({ id: 'assignment-1' })]);
    await expect(choferService.asignarVehiculo('driver-1', 'vehicle-1', 'solo_yo'))
      .resolves.toEqual({ id: 'assignment-1' });

    const vehicles = [
      { vehiculos: [{ id: 'vehicle-1' }, { id: 'vehicle-2' }] },
      { vehiculos: { id: 'vehicle-3' } },
      { vehiculos: null },
    ];
    queuePostgrestResponses(supabaseMock, [ok(vehicles)]);
    await expect(choferService.obtenerVehiculos('driver-1')).resolves.toEqual([
      { id: 'vehicle-1' },
      { id: 'vehicle-2' },
      { id: 'vehicle-3' },
    ]);

    queuePostgrestResponses(supabaseMock, [failed('vehicle assignment denied')]);
    await expect(choferService.obtenerVehiculos('driver-1')).rejects.toThrow('vehicle assignment denied');
  });

  it('consulta solicitudes pendientes y propaga error de PostgREST', async () => {
    const requests = [{ id: 'request-1' }];
    const postgrest = queuePostgrestResponses(supabaseMock, [ok(requests)]);
    await expect(choferService.obtenerSolicitudesPendientes('region-jona')).resolves.toEqual(requests);
    expect(postgrest.calls).toContainEqual({
      table: 'solicitudes_viaje',
      method: 'eq',
      args: ['estado', 'pendiente'],
    });

    queuePostgrestResponses(supabaseMock, [failed('requests query denied')]);
    await expect(choferService.obtenerSolicitudesPendientes('region-jona')).rejects.toThrow('requests query denied');
  });

  it('actualiza disponibilidad del chofer y propaga fallo', async () => {
    queuePostgrestResponses(supabaseMock, [ok({ id: 'driver-1' })]);
    await expect(choferService.actualizarEstadoActivo('driver-1', true)).resolves.toBeUndefined();
    queuePostgrestResponses(supabaseMock, [failed('driver update denied')]);
    await expect(choferService.actualizarEstadoActivo('driver-1', false)).rejects.toThrow('driver update denied');
  });
});
