import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { supabaseMock } = vi.hoisted(() => ({
  supabaseMock: { from: vi.fn(), rpc: vi.fn(), storage: { from: vi.fn() } },
}));
vi.mock('../../../src/config/supabase', () => ({ supabase: supabaseMock }));

import { soporteService } from '../../../src/services/soporte';
import { queuePostgrestResponses } from '../../helpers/postgrest-mock';

const ok = (data: unknown = null) => ({ data, error: null });
const failed = (message: string, code = 'XX000') => ({ data: null, error: { message, code } });

beforeEach(() => {
  vi.clearAllMocks();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('soporteService', () => {
  it('crea incidencias y rechaza descripciones vacías o errores de inserción', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [ok({ id: 'incident-1' })]);

    await expect(soporteService.crearIncidencia('passenger-1', 'pasajero', 'viaje', 'Necesito ayuda'))
      .resolves.toEqual({ id: 'incident-1' });
    expect(postgrest.calls).toContainEqual({
      table: 'incidencias',
      method: 'insert',
      args: [expect.objectContaining({
        origen_id: 'passenger-1',
        origen_tipo: 'pasajero',
        urgencia: 'media',
        estado: 'abierta',
        viaje_id: null,
        pedido_id: null,
        fotos: [],
      })],
    });

    await expect(soporteService.crearIncidencia('passenger-1', 'pasajero', 'viaje', '  '))
      .rejects.toThrow('La descripción de la incidencia es obligatoria');
    queuePostgrestResponses(supabaseMock, [failed('incident insert denied')]);
    await expect(soporteService.crearIncidencia('passenger-1', 'pasajero', 'viaje', 'Ayuda'))
      .rejects.toThrow('incident insert denied');
  });

  it('lista y abre solo incidencias propias, propaga errores y firma fotos privadas', async () => {
    const incident = { id: 'incident-1', origen_id: 'passenger-1', fotos: ['passenger-1/incidents/photo.png'] };
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok([incident]),
      ok(incident),
      ok(null),
      failed('incident access denied', '42501'),
    ]);

    await expect(soporteService.obtenerIncidenciasPropias('passenger-1')).resolves.toEqual([incident]);
    await expect(soporteService.obtenerIncidenciaPropia('incident-1', 'passenger-1')).resolves.toEqual(incident);
    await expect(soporteService.obtenerIncidenciaPropia('incident-2', 'passenger-1')).resolves.toBeNull();
    await expect(soporteService.obtenerIncidenciaPropia('incident-3', 'passenger-1'))
      .rejects.toThrow('incident access denied');
    expect(postgrest.calls).toContainEqual({
      table: 'incidencias',
      method: 'eq',
      args: ['origen_id', 'passenger-1'],
    });
    expect(postgrest.calls).toContainEqual({
      table: 'incidencias',
      method: 'eq',
      args: ['id', 'incident-1'],
    });

    const bucket = {
      createSignedUrl: vi.fn().mockResolvedValue({
        data: { signedUrl: 'http://local.test/signed-photo' },
        error: null,
      }),
    };
    supabaseMock.storage.from.mockReturnValue(bucket);
    await expect(soporteService.obtenerUrlFotoIncidencia(incident.fotos[0]))
      .resolves.toBe('http://local.test/signed-photo');
    expect(bucket.createSignedUrl).toHaveBeenCalledWith(incident.fotos[0], 300);
  });

  it('registra SOS y falla explícitamente si no puede crear la incidencia asociada', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok({ id: 'sos-1' }),
      ok({ id: 'incident-1' }),
    ]);

    await expect(soporteService.registrarSOS('passenger-1', 'pasajero', 18, -98, 'Emergencia'))
      .resolves.toEqual({ id: 'sos-1' });
    expect(postgrest.calls).toContainEqual({
      table: 'sos_eventos',
      method: 'insert',
      args: [expect.objectContaining({ origen_id: 'passenger-1', lat: 18, lng: -98 })],
    });

    queuePostgrestResponses(supabaseMock, [ok({ id: 'sos-2' }), failed('incident insert failed')]);
    await expect(soporteService.registrarSOS('passenger-1', 'pasajero', 18, -98))
      .rejects.toThrow('incident insert failed');

    queuePostgrestResponses(supabaseMock, [failed('SOS insert failed')]);
    await expect(soporteService.registrarSOS('passenger-1', 'pasajero', 18, -98))
      .rejects.toThrow('SOS insert failed');
  });

  it('consulta incidencias regionales con estado opcional y propaga RLS/SQL errors', async () => {
    const rows = [{ id: 'incident-1', estado: 'abierta' }];
    const postgrest = queuePostgrestResponses(supabaseMock, [ok(rows), ok([])]);

    await expect(soporteService.obtenerIncidenciasPorRegion('region-jona', 'abierta')).resolves.toEqual(rows);
    await expect(soporteService.obtenerIncidenciasPorRegion('region-jona')).resolves.toEqual([]);
    expect(postgrest.calls).toContainEqual({
      table: 'incidencias',
      method: 'eq',
      args: ['perfiles.region_id', 'region-jona'],
    });
    expect(postgrest.calls).toContainEqual({ table: 'incidencias', method: 'eq', args: ['estado', 'abierta'] });

    queuePostgrestResponses(supabaseMock, [failed('regional access denied', '42501')]);
    await expect(soporteService.obtenerIncidenciasPorRegion('region-tepoztlan'))
      .rejects.toThrow('regional access denied');
  });

  it('agrega notas de soporte de forma atómica y rechaza texto vacío', async () => {
    supabaseMock.rpc.mockResolvedValue({ data: [{ contenido: 'Se contactó al usuario' }], error: null });

    await expect(soporteService.agregarNotaIncidencia('incident-1', '  Se contactó al usuario  '))
      .resolves.toEqual([{ contenido: 'Se contactó al usuario' }]);
    expect(supabaseMock.rpc).toHaveBeenCalledWith('agregar_nota_incidencia', {
      p_incidencia_id: 'incident-1',
      p_contenido: 'Se contactó al usuario',
    });

    await expect(soporteService.agregarNotaIncidencia('incident-1', ' '))
      .rejects.toThrow('La nota no puede estar vacía');
    supabaseMock.rpc.mockResolvedValueOnce({ data: null, error: new Error('regional denial') });
    await expect(soporteService.agregarNotaIncidencia('incident-1', 'Nota'))
      .rejects.toThrow('regional denial');
  });

  it('asigna, resuelve y cierra incidencias con sus errores explícitos', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok({ id: 'incident-1', estado: 'en_revision' }),
      ok({ id: 'incident-1', estado: 'resuelta', resolucion: 'Atendida' }),
      ok({ id: 'incident-1', estado: 'cerrada' }),
    ]);

    await expect(soporteService.asignarIncidencia('incident-1', 'support-1'))
      .resolves.toMatchObject({ estado: 'en_revision' });
    await expect(soporteService.resolverIncidencia('incident-1', 'Atendida'))
      .resolves.toMatchObject({ resolucion: 'Atendida' });
    await expect(soporteService.cerrarIncidencia('incident-1'))
      .resolves.toMatchObject({ estado: 'cerrada' });
    expect(postgrest.calls).toContainEqual({
      table: 'incidencias',
      method: 'update',
      args: [{ estado: 'resuelta', resolucion: 'Atendida' }],
    });

    queuePostgrestResponses(supabaseMock, [failed('assign denied')]);
    await expect(soporteService.asignarIncidencia('incident-1', 'support-1')).rejects.toThrow('assign denied');
    queuePostgrestResponses(supabaseMock, [failed('resolve denied')]);
    await expect(soporteService.resolverIncidencia('incident-1', 'Note')).rejects.toThrow('resolve denied');
    queuePostgrestResponses(supabaseMock, [failed('close denied')]);
    await expect(soporteService.cerrarIncidencia('incident-1')).rejects.toThrow('close denied');
  });

  it('limita el historial de cancelaciones a la ventana indicada y calcula acciones', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-29T12:00:00Z'));
    const postgrest = queuePostgrestResponses(supabaseMock, [ok([{ id: 'ride-1' }]), ok([])]);

    await expect(soporteService.obtenerHistorialCancelaciones('passenger-1', 30))
      .resolves.toEqual([{ id: 'ride-1' }]);
    const cutoff = postgrest.calls.find(call => call.table === 'viajes' && call.method === 'gte');
    expect(cutoff?.args[0]).toBe('creado_en');
    expect(cutoff?.args[1]).toBe(new Date('2026-10-30T12:00:00Z').toISOString());

    await expect(soporteService.verificarCancelacionesRecientes('passenger-1')).resolves.toEqual({
      total: 0,
      accion: { tipo: 'aviso', mensaje: '0 cancelación(es)' },
    });
    expect(soporteService.determinarAccion(3).tipo).toBe('aviso');
    expect(soporteService.determinarAccion(4).tipo).toBe('advertencia');
    expect(soporteService.determinarAccion(5).tipo).toBe('pausa_24h');

    queuePostgrestResponses(supabaseMock, [failed('history denied')]);
    await expect(soporteService.obtenerHistorialCancelaciones('passenger-1')).rejects.toThrow('history denied');
  });

  it('crea y revoca enlaces mediante RPC y propaga errores explícitamente', async () => {
    const enlace = {
      id: 'share-1',
      token_acceso: 'random-local-token',
      expire_en: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    };
    supabaseMock.rpc.mockResolvedValueOnce(ok(enlace));

    await expect(soporteService.crearCompartirViaje('ride-1'))
      .resolves.toMatchObject({
        id: 'share-1',
        enlace: `${window.location.origin}/viaje/compartido/random-local-token`,
      });
    expect(supabaseMock.rpc).toHaveBeenLastCalledWith('crear_compartir_viaje', { p_viaje_id: 'ride-1' });

    supabaseMock.rpc.mockResolvedValueOnce(failed('share creation denied', '42501'));
    await expect(soporteService.crearCompartirViaje('ride-1')).rejects.toThrow('share creation denied');
    supabaseMock.rpc.mockResolvedValueOnce(ok(null));
    await expect(soporteService.crearCompartirViaje('ride-1'))
      .rejects.toThrow('No se pudo crear el enlace para compartir el viaje');

    supabaseMock.rpc.mockResolvedValueOnce(ok('share-1'));
    await expect(soporteService.revocarCompartirViaje('share-1', 'Ya no compartir'))
      .resolves.toBe('share-1');
    expect(supabaseMock.rpc).toHaveBeenLastCalledWith('revocar_compartir_viaje', {
      p_compartir_viaje_id: 'share-1',
      p_motivo: 'Ya no compartir',
    });
  });

  it('valida enlaces públicos mediante RPC y rechaza respuestas inválidas', async () => {
    const sharedTrip = {
      viaje_id: 'ride-1',
      estado: 'iniciado',
      origen_lat: 18.7,
      origen_lng: -98.9,
      origen_referencia: 'Origen sintético',
      destino_lat: 18.8,
      destino_lng: -98.8,
      destino_referencia: 'Destino sintético',
      compartido_hasta: new Date(Date.now() + 60_000).toISOString(),
    };
    supabaseMock.rpc.mockResolvedValueOnce(ok([sharedTrip]));
    await expect(soporteService.validarTokenCompartirViaje('secure-token')).resolves.toEqual(sharedTrip);
    expect(supabaseMock.rpc).toHaveBeenLastCalledWith('obtener_viaje_compartido', { p_token: 'secure-token' });

    supabaseMock.rpc.mockResolvedValueOnce(failed('Enlace no encontrado, expirado o revocado', 'P0002'));
    await expect(soporteService.validarTokenCompartirViaje('revoked-token'))
      .rejects.toThrow('Enlace no encontrado, expirado o revocado');
    supabaseMock.rpc.mockResolvedValueOnce(ok([{}]));
    await expect(soporteService.validarTokenCompartirViaje('invalid-response'))
      .rejects.toThrow('El enlace no devolvió información válida');
  });

  it('transiciona SOS mediante RPC y valida la respuesta devuelta', async () => {
    const evento = {
      id: 'sos-1',
      origen_id: 'passenger-1',
      origen_tipo: 'pasajero',
      lat: 18.7,
      lng: -98.9,
      descripcion: 'Emergencia',
      estado: 'cancelado',
      resuelto_por: null,
      fecha_resolucion: null,
      notas_soporte: null,
      creado_en: '2026-11-01T12:00:00Z',
    };
    supabaseMock.rpc.mockResolvedValueOnce(ok(evento));

    await expect(soporteService.transicionarSOS('sos-1', 'cancelar', 'Ya estoy a salvo'))
      .resolves.toEqual(evento);
    expect(supabaseMock.rpc).toHaveBeenLastCalledWith('transicionar_sos', {
      p_sos_id: 'sos-1',
      p_accion: 'cancelar',
      p_motivo: 'Ya estoy a salvo',
    });

    supabaseMock.rpc.mockResolvedValueOnce(failed('fuera de región', '42501'));
    await expect(soporteService.transicionarSOS('sos-1', 'resolver')).rejects.toThrow('fuera de región');
    supabaseMock.rpc.mockResolvedValueOnce(ok({ id: 'invalid' }));
    await expect(soporteService.transicionarSOS('sos-1', 'resolver'))
      .rejects.toThrow('La transición del evento SOS no devolvió un evento válido');
  });
});
