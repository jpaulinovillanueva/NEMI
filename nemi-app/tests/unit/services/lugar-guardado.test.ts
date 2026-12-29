import { beforeEach, describe, expect, it, vi } from 'vitest';

const { supabaseMock } = vi.hoisted(() => ({
  supabaseMock: { from: vi.fn() },
}));
vi.mock('../../../src/config/supabase', () => ({ supabase: supabaseMock }));

import { lugarGuardadoService } from '../../../src/services/lugarGuardado';
import { queuePostgrestResponses } from '../../helpers/postgrest-mock';

const ok = (data: unknown = null) => ({ data, error: null });
const failed = (message: string, code = 'XX000') => ({ data: null, error: { message, code } });

const input = {
  nombre: '  Casa  ',
  referenciaLocal: '  Portón verde, frente a la tienda  ',
  lat: 18.9,
  lng: -99,
  regionId: 'region-1',
  zonaId: 'zone-1',
};

const savedPlace = {
  id: 'place-1',
  perfil_id: 'profile-1',
  nombre: 'Casa',
  referencia_local: 'Portón verde, frente a la tienda',
  lat: 18.9,
  lng: -99,
  region_id: 'region-1',
  zona_id: 'zone-1',
  creado_en: '2026-01-01T00:00:00Z',
  actualizado_en: '2026-01-01T00:00:00Z',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('lugarGuardadoService', () => {
  it('lista lugares visibles por RLS en orden reciente', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [ok([savedPlace])]);

    await expect(lugarGuardadoService.listar()).resolves.toEqual([savedPlace]);
    expect(postgrest.calls).toContainEqual({
      table: 'lugares_guardados',
      method: 'order',
      args: ['creado_en', { ascending: false }],
    });
  });

  it('crea y actualiza datos normalizados sin aceptar un dueño desde el cliente', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok(savedPlace),
      ok({ ...savedPlace, nombre: 'Trabajo' }),
    ]);

    await expect(lugarGuardadoService.crear(input)).resolves.toEqual(savedPlace);
    await expect(lugarGuardadoService.actualizar('place-1', {
      ...input,
      nombre: 'Trabajo',
    })).resolves.toMatchObject({ nombre: 'Trabajo' });

    expect(postgrest.calls).toContainEqual({
      table: 'lugares_guardados',
      method: 'insert',
      args: [{
        nombre: 'Casa',
        referencia_local: 'Portón verde, frente a la tienda',
        lat: 18.9,
        lng: -99,
        region_id: 'region-1',
        zona_id: 'zone-1',
      }],
    });
    expect(postgrest.calls.some(call =>
      (call.method === 'insert' || call.method === 'update')
      && 'perfil_id' in (call.args[0] as Record<string, unknown>),
    )).toBe(false);
  });

  it('elimina solo el registro devuelto por la política del dueño y reporta errores', async () => {
    const postgrest = queuePostgrestResponses(supabaseMock, [
      ok({ id: 'place-1' }),
      ok(null),
      failed('delete denied', '42501'),
    ]);

    await expect(lugarGuardadoService.eliminar('place-1')).resolves.toBeUndefined();
    await expect(lugarGuardadoService.eliminar('missing'))
      .rejects.toThrow('No se encontró el lugar guardado.');
    await expect(lugarGuardadoService.eliminar('place-1')).rejects.toThrow('delete denied');
    expect(postgrest.calls).toContainEqual({
      table: 'lugares_guardados',
      method: 'eq',
      args: ['id', 'place-1'],
    });
  });

  it('rechaza nombres, referencias, coordenadas y zonas inválidas antes de consultar la base', async () => {
    await expect(lugarGuardadoService.crear({ ...input, nombre: '  ' }))
      .rejects.toThrow('El nombre del lugar debe tener entre 1 y 80 caracteres.');
    await expect(lugarGuardadoService.crear({ ...input, referenciaLocal: ' ' }))
      .rejects.toThrow('Escribe una referencia local de 2 a 500 caracteres.');
    await expect(lugarGuardadoService.crear({ ...input, lat: 91 }))
      .rejects.toThrow('La latitud debe estar entre -90 y 90.');
    await expect(lugarGuardadoService.crear({ ...input, lng: -181 }))
      .rejects.toThrow('La longitud debe estar entre -180 y 180.');
    await expect(lugarGuardadoService.crear({ ...input, regionId: null }))
      .rejects.toThrow('Selecciona la región correspondiente a la zona.');
    expect(supabaseMock.from).not.toHaveBeenCalled();
  });
});
