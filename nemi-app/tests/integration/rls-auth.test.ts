import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY;

function anonClient() {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new Error('Las pruebas requieren URL y anon key de Supabase local.');
  }
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
      storageKey: `nemi-test-anon-${randomUUID()}`,
    },
  });
}

describe('Supabase anon: permisos mínimos locales', () => {
  it.each(['perfiles', 'viajes', 'cancelaciones', 'tokens_dispositivo', 'preferencias_notificacion'])(
    'anon no lee filas privadas de %s',
    async (table) => {
      const { data, error, status } = await anonClient().from(table).select('*').limit(1);
      const denied = Boolean(error) || data?.length === 0;
      console.log(JSON.stringify({
        actor: 'anon',
        rol: 'anon',
        region: null,
        tablaRpc: table,
        resultadoEsperado: 'sin acceso a datos privados',
        resultadoReal: denied ? 'denegado o sin filas' : 'datos expuestos',
        statusHttp: status ?? error?.status ?? null,
        errorPostgres: error?.code ?? error?.message ?? null,
      }));
      expect(denied).toBe(true);
    },
  );

  it.each(['fotos-perfil', 'fotos-vehiculo', 'fotos-incidencia', 'comprobantes'])(
    'anon no descarga objetos de %s',
    async (bucket) => {
      const { error, status } = await anonClient().storage.from(bucket).download('missing-object.txt');
      console.log(JSON.stringify({
        actor: 'anon',
        rol: 'anon',
        region: null,
        tablaRpc: `storage.objects:${bucket}`,
        resultadoEsperado: 'rechazado',
        resultadoReal: error ? 'rechazado' : 'permitido',
        statusHttp: status ?? error?.statusCode ?? null,
        errorPostgres: error?.message ?? null,
      }));
      expect(error).toBeTruthy();
    },
  );

  it('anon puede consultar solo configuración pública de regiones', async () => {
    const { data, error, status } = await anonClient().from('regiones').select('id, nombre').limit(1);
    console.log(JSON.stringify({
      actor: 'anon',
      rol: 'anon',
      region: null,
      tablaRpc: 'regiones',
      resultadoEsperado: 'permitido',
      resultadoReal: !error && data?.length ? 'permitido' : 'incorrecto',
      statusHttp: status ?? error?.status ?? null,
      errorPostgres: error?.code ?? error?.message ?? null,
    }));
    expect(error).toBeNull();
    expect(data?.length).toBeGreaterThan(0);
  });
});
