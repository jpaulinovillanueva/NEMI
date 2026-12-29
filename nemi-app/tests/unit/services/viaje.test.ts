import { beforeEach, describe, expect, it, vi } from 'vitest';

const { supabaseMock } = vi.hoisted(() => ({ supabaseMock: { from: vi.fn(), rpc: vi.fn() } }));
vi.mock('../../../src/config/supabase', () => ({ supabase: supabaseMock }));

import { viajeService } from '../../../src/services/viaje';
import { queuePostgrestResponses } from '../../helpers/postgrest-mock';

const ok = (data: unknown = null) => ({ data, error: null });
const failed = (message: string, code = 'XX000') => ({ data: null, error: { message, code } });
const coords = {
  origin: { lat: 18.8, lng: -98.9, referencia: 'Plaza' },
  destination: { lat: 18.81, lng: -98.91, referencia: 'Mercado' },
};

beforeEach(() => vi.clearAllMocks());

describe('viajeService', () => {
  it('crea solicitudes mediante RPC con zonas, ocupación e idempotencia sin calcular tarifa', async () => {
    const request = { id: 'request-1', estado: 'pendiente', tarifa_estimada: null };
    supabaseMock.rpc.mockResolvedValue(ok(request));

    await expect(viajeService.crearSolicitud({
      regionId: 'region-jona',
      zonaOrigenId: 'zone-origin',
      zonaDestinoId: 'zone-destination',
      origen: coords.origin,
      destino: coords.destination,
      plazasOcupadas: 2,
      bebesSinPlaza: 1,
      idempotencyKey: 'request-key-123',
    })).resolves.toEqual(request);

    expect(supabaseMock.from).not.toHaveBeenCalled();
    expect(supabaseMock.rpc).toHaveBeenCalledWith('crear_solicitud_viaje', expect.objectContaining({
      p_region_id: 'region-jona',
      p_zona_origen_id: 'zone-origin',
      p_zona_destino_id: 'zone-destination',
      p_plazas_ocupadas: 2,
      p_bebes_sin_plaza: 1,
      p_idempotency_key: 'request-key-123',
    }));
    const args = supabaseMock.rpc.mock.calls[0][1] as Record<string, unknown>;
    expect(args.p_distancia_estimada).toBeCloseTo(
      viajeService.calcularDistancia(coords.origin.lat, coords.origin.lng, coords.destination.lat, coords.destination.lng),
    );
    expect(args).not.toHaveProperty('tarifa_estimada');
    expect(args).not.toHaveProperty('precio_total');
  });

  it('propaga errores de creación y rechaza respuestas vacías', async () => {
    supabaseMock.rpc.mockResolvedValue(failed('request denied', '42501'));
    await expect(viajeService.crearSolicitud({
      regionId: 'region-jona',
      zonaOrigenId: 'zone-origin',
      zonaDestinoId: null,
      origen: coords.origin,
      destino: coords.destination,
      plazasOcupadas: 1,
      bebesSinPlaza: 0,
      idempotencyKey: 'request-key-123',
    })).rejects.toThrow('request denied');

    supabaseMock.rpc.mockResolvedValue(ok(null));
    await expect(viajeService.crearSolicitud({
      regionId: 'region-jona',
      zonaOrigenId: 'zone-origin',
      zonaDestinoId: null,
      origen: coords.origin,
      destino: coords.destination,
      plazasOcupadas: 1,
      bebesSinPlaza: 0,
      idempotencyKey: 'request-key-123',
    })).rejects.toThrow('No se pudo crear la solicitud de viaje');
  });

  it('consulta zonas por región y evita leer catálogos de otras regiones', async () => {
    const zones = [{ id: 'zone-1', region_id: 'region-jona', nombre: 'Zona sintética' }];
    const postgrest = queuePostgrestResponses(supabaseMock, [ok(zones)]);

    await expect(viajeService.obtenerZonas('region-jona')).resolves.toEqual(zones);
    expect(postgrest.calls).toContainEqual({ table: 'zonas', method: 'eq', args: ['region_id', 'region-jona'] });
    expect(postgrest.calls).toContainEqual({ table: 'zonas', method: 'eq', args: ['activa', true] });
  });

  it('propone precios por plaza, confirma y rechaza ofertas exclusivamente por RPC', async () => {
    const offer = { id: 'request-1', estado: 'ofertada', precio_por_pasajero_propuesto: 50 };
    const trip = { id: 'trip-1', regla_precio_version: 'pasajero_v1' };
    supabaseMock.rpc
      .mockResolvedValueOnce(ok(offer))
      .mockResolvedValueOnce(ok(trip))
      .mockResolvedValueOnce(ok(true));

    await expect(viajeService.proponerPrecio('request-1', 'shift-1', 50, true)).resolves.toEqual(offer);
    await expect(viajeService.confirmarOferta('request-1')).resolves.toEqual(trip);
    await expect(viajeService.rechazarOferta('request-1')).resolves.toBe(true);

    expect(supabaseMock.rpc).toHaveBeenNthCalledWith(1, 'proponer_precio_solicitud', {
      p_solicitud_id: 'request-1',
      p_turno_chofer_id: 'shift-1',
      p_precio_por_pasajero: 50,
      p_guardar_precio_habitual: true,
    });
    expect(supabaseMock.rpc).toHaveBeenNthCalledWith(2, 'confirmar_oferta_viaje', {
      p_solicitud_id: 'request-1',
    });
    expect(supabaseMock.rpc).toHaveBeenNthCalledWith(3, 'rechazar_oferta_viaje', {
      p_solicitud_id: 'request-1',
    });
  });

  it('propaga fallos en propuestas y confirma que no se convierten en éxito vacío', async () => {
    supabaseMock.rpc.mockResolvedValueOnce(failed('offer rejected', '42501'));
    await expect(viajeService.proponerPrecio('request-1', 'shift-1', 40, false))
      .rejects.toThrow('offer rejected');

    supabaseMock.rpc.mockResolvedValueOnce(ok(null));
    await expect(viajeService.confirmarOferta('request-1'))
      .rejects.toThrow('No se pudo confirmar la oferta');

    supabaseMock.rpc.mockResolvedValueOnce(ok(false));
    await expect(viajeService.rechazarOferta('request-1'))
      .rejects.toThrow('No se pudo rechazar la oferta');
  });

  it('devuelve una distancia geográfica y rechaza coordenadas inválidas', () => {
    expect(viajeService.calcularDistancia(0, 0, 0, 1)).toBeCloseTo(111.19, 1);
    expect(() => viajeService.calcularDistancia(91, 0, 0, 0)).toThrow('Coordenadas fuera de rango');
    expect(() => viajeService.calcularDistancia(Number.NaN, 0, 0, 0)).toThrow('Coordenadas fuera de rango');
  });

  it('consulta solicitudes pendientes filtradas por región y propaga errores de PostgREST', async () => {
    const requests = [{ id: 'request-1', estado: 'pendiente' }];
    const postgrest = queuePostgrestResponses(supabaseMock, [ok(requests)]);

    await expect(viajeService.obtenerSolicitudesPendientes('region-jona')).resolves.toEqual(requests);
    expect(postgrest.calls).toContainEqual({ table: 'solicitudes_viaje', method: 'eq', args: ['estado', 'pendiente'] });
    expect(postgrest.calls).toContainEqual({ table: 'solicitudes_viaje', method: 'eq', args: ['region_id', 'region-jona'] });

    queuePostgrestResponses(supabaseMock, [failed('query denied', '42501')]);
    await expect(viajeService.obtenerSolicitudesPendientes('region-jona')).rejects.toThrow('query denied');
  });

  it('consulta el rango aprendido por ruta y convierte los valores numéricos de la RPC', async () => {
    supabaseMock.rpc.mockResolvedValue(ok([{
      cantidad_observaciones: '12',
      mediana: '42.50',
      minimo: '30.00',
      maximo: '60.00',
      ultima_observacion: '2026-11-30T12:00:00Z',
      estado_rango: 'RANGO_PRELIMINAR',
    }]));

    await expect(viajeService.obtenerRangoPrecio('zone-origin', 'zone-destination', 'mototaxi'))
      .resolves.toEqual({
        cantidad_observaciones: 12,
        mediana: 42.5,
        minimo: 30,
        maximo: 60,
        ultima_observacion: '2026-11-30T12:00:00Z',
        estado_rango: 'RANGO_PRELIMINAR',
      });
    expect(supabaseMock.rpc).toHaveBeenCalledWith('obtener_rango_precio', {
      p_zona_origen_id: 'zone-origin',
      p_zona_destino_id: 'zone-destination',
      p_tipo_vehiculo: 'mototaxi',
    });

    supabaseMock.rpc.mockResolvedValue(failed('range denied', '42501'));
    await expect(viajeService.obtenerRangoPrecio('zone-origin', null, 'mototaxi'))
      .rejects.toThrow('range denied');
  });

  it('permite solo transiciones de viaje válidas y delega el cambio en la RPC transaccional', async () => {
    queuePostgrestResponses(supabaseMock, [ok({ estado: 'asignado' })]);
    supabaseMock.rpc.mockResolvedValueOnce(ok({ id: 'ride-1', estado: 'en_camino' }));

    await expect(viajeService.actualizarEstadoViaje('ride-1', 'en_camino'))
      .resolves.toEqual({ id: 'ride-1', estado: 'en_camino' });
    expect(supabaseMock.rpc).toHaveBeenCalledWith('transicionar_estado_viaje', {
      p_viaje_id: 'ride-1',
      p_nuevo_estado: 'en_camino',
    });

    queuePostgrestResponses(supabaseMock, [ok({ estado: 'completado' })]);
    await expect(viajeService.actualizarEstadoViaje('ride-1', 'iniciado'))
      .rejects.toThrow('Transición inválida');

    queuePostgrestResponses(supabaseMock, [ok({ estado: 'asignado' })]);
    supabaseMock.rpc.mockResolvedValueOnce(ok(null));
    await expect(viajeService.actualizarEstadoViaje('ride-1', 'en_camino'))
      .rejects.toThrow('El estado del viaje cambió durante la actualización');

    queuePostgrestResponses(supabaseMock, [ok({ estado: 'asignado' })]);
    supabaseMock.rpc.mockResolvedValueOnce(failed('transition denied', '42501'));
    await expect(viajeService.actualizarEstadoViaje('ride-1', 'en_camino')).rejects.toThrow('transition denied');
  });

  it('cancela con RPC: cancel_service para el pasajero y transición para el chofer', async () => {
    supabaseMock.rpc.mockResolvedValueOnce(ok([{ exito: true, nivel: 'aviso' }]));
    await expect(viajeService.cancelarViaje('ride-1', 'Cambio de planes', 'pasajero'))
      .resolves.toEqual({ exito: true, nivel: 'aviso' });
    expect(supabaseMock.rpc).toHaveBeenCalledWith('cancel_service', {
      p_id_servicio: 'ride-1',
      p_tipo_servicio: 'viaje',
      p_motivo: 'Cambio de planes',
    });
    expect(supabaseMock.rpc.mock.calls.at(-1)?.[1]).not.toHaveProperty('p_atribuible');

    supabaseMock.rpc.mockResolvedValueOnce(ok([{ exito: false, mensaje: 'El viaje ya no es cancelable' }]));
    await expect(viajeService.cancelarViaje('ride-1', 'reason', 'pasajero'))
      .rejects.toThrow('El viaje ya no es cancelable');

    supabaseMock.rpc.mockResolvedValueOnce(ok({ id: 'ride-1', estado: 'cancelado' }));
    await expect(viajeService.cancelarViaje('ride-1', 'Pasajero no se presentó', 'chofer'))
      .resolves.toEqual({ id: 'ride-1', estado: 'cancelado' });
    expect(supabaseMock.rpc).toHaveBeenLastCalledWith('transicionar_estado_viaje', {
      p_viaje_id: 'ride-1',
      p_nuevo_estado: 'cancelado',
      p_razon: 'Pasajero no se presentó',
    });

    supabaseMock.rpc.mockResolvedValueOnce(failed('cancel denied'));
    await expect(viajeService.cancelarViaje('ride-1', 'reason', 'pasajero')).rejects.toThrow('cancel denied');
    expect(supabaseMock.from).not.toHaveBeenCalled();
  });});
