import { describe, expect, it } from 'vitest';
import { getAnonTestClient, getTestClient, logRLSResult } from '../helpers/rls-auth';

describe('Regiones, catálogos y configuración visibles mediante JWT local', () => {
  it('anon solo ve la región operativa; cada pasajero autenticado ve su región autorizada', async () => {
    const anon = getAnonTestClient();
    const anonResult = await anon.from('regiones').select('id, nombre, activo, operativa').order('nombre');
    logRLSResult({
      usuario: 'anon',
      rol: 'anon',
      tabla: 'regiones',
      operacion: 'SELECT',
      esperado: 'permitido',
      exitoso: !anonResult.error && anonResult.data?.every(region => region.nombre === 'Jonacatepec'),
      status: anonResult.error?.status,
      error: anonResult.error?.message,
    });
    expect(anonResult.error).toBeNull();
    expect(anonResult.data?.map(region => region.nombre)).toEqual(['Jonacatepec']);

    for (const [userKey, expectedRegion] of [
      ['pasajero_a', 'Jonacatepec'],
      ['pasajero_b', 'Tepoztlán'],
    ] as const) {
      const client = await getTestClient(userKey);
      const { data, error } = await client.from('regiones')
        .select('id, nombre, activo, operativa, es_region_prueba')
        .order('nombre');
      const visibleRegion = data?.find(region => region.nombre === expectedRegion);
      const expectedVisibleRegions = expectedRegion === 'Jonacatepec'
        ? ['Jonacatepec']
        : ['Jonacatepec', 'Tepoztlán'];
      logRLSResult({
        usuario: userKey,
        rol: 'pasajero',
        region: expectedRegion,
        tabla: 'regiones',
        operacion: 'SELECT',
        esperado: 'región operativa pública y región de prueba propia',
        exitoso: !error && Boolean(visibleRegion)
          && data?.map(region => region.nombre).sort().join('|') === expectedVisibleRegions.join('|'),
        status: error?.status,
        error: error?.message,
      });
      expect(error).toBeNull();
      expect(visibleRegion?.activo).toBe(true);
      expect(data?.map(region => region.nombre).sort()).toEqual(expectedVisibleRegions);
      expect(visibleRegion?.operativa).toBe(expectedRegion === 'Jonacatepec');
      expect(visibleRegion?.es_region_prueba).toBe(expectedRegion === 'Tepoztlán');
      await client.auth.signOut();
    }
  });

  it('cada región expone solo su catálogo de zonas sintéticas de prueba', async () => {
    for (const [userKey, expectedRegion, expectedOperational] of [
      ['pasajero_a', 'Jonacatepec', true],
      ['pasajero_b', 'Tepoztlán', false],
    ] as const) {
      const client = await getTestClient(userKey);
      const { data: profile, error: profileError } = await client.from('perfiles')
        .select('region_id').eq('id', (await client.auth.getUser()).data.user!.id).single();
      expect(profileError).toBeNull();

      const { data: zones, error } = await client.from('zonas')
        .select('id, region_id, nombre, operativa, es_sintetica')
        .eq('region_id', profile!.region_id).order('nombre');
      logRLSResult({
        usuario: userKey,
        rol: 'pasajero',
        region: expectedRegion,
        tabla: 'zonas',
        operacion: 'SELECT',
        esperado: 'dos fixtures sintéticos de la región propia',
        exitoso: !error && zones?.length === 2 && zones.every(zone => zone.es_sintetica),
        status: error?.status,
        error: error?.message,
      });
      expect(error).toBeNull();
      expect(zones).toHaveLength(2);
      expect(zones?.every(zone => zone.es_sintetica && zone.operativa === expectedOperational)).toBe(true);

      const otherRegion = expectedRegion === 'Jonacatepec' ? 'Tepoztlán' : 'Jonacatepec';
      const { data: other, error: otherError } = await client.from('regiones')
        .select('id').eq('nombre', otherRegion).maybeSingle();
      logRLSResult({
        usuario: userKey,
        rol: 'pasajero',
        region: expectedRegion,
        tabla: `regiones:${otherRegion}`,
        operacion: 'SELECT',
        esperado: expectedRegion === 'Jonacatepec'
          ? 'Tepoztlán no visible fuera de su región de prueba'
          : 'Jonacatepec operativa visible públicamente',
        exitoso: !otherError && (expectedRegion === 'Jonacatepec' ? other === null : Boolean(other)),
        status: otherError?.status,
        error: otherError?.message,
      });
      expect(otherError).toBeNull();
      if (expectedRegion === 'Jonacatepec') {
        expect(other).toBeNull();
      } else {
        expect(other).not.toBeNull();
      }
      await client.auth.signOut();
    }
  });

  it('cada usuario solo consulta la configuración vigente de su región', async () => {
    for (const [userKey, expectedRegion, expectedFare] of [
      ['pasajero_a', 'Jonacatepec', 15],
      ['pasajero_b', 'Tepoztlán', 25],
    ] as const) {
      const client = await getTestClient(userKey);
      const { data: profile, error: profileError } = await client.from('perfiles')
        .select('region_id').eq('id', (await client.auth.getUser()).data.user!.id).single();
      expect(profileError).toBeNull();
      const { data: configs, error } = await client.from('configuracion_regional')
        .select('region_id, tarifa_base, tarifa_por_km, metodos_pago_permitidos, tipos_vehiculo_permitidos')
        .eq('region_id', profile!.region_id);
      logRLSResult({
        usuario: userKey,
        rol: 'pasajero',
        region: expectedRegion,
        tabla: 'configuracion_regional',
        operacion: 'SELECT',
        esperado: 'configuración de la propia región',
        exitoso: !error && configs?.length === 1,
        status: error?.status,
        error: error?.message,
      });
      expect(error).toBeNull();
      expect(configs).toHaveLength(1);
      expect(configs?.[0].tarifa_base).toBe(expectedFare);
      expect(configs?.[0].metodos_pago_permitidos.length).toBeGreaterThan(0);
      expect(configs?.[0].tipos_vehiculo_permitidos.length).toBeGreaterThan(0);
      await client.auth.signOut();
    }
  });
});
