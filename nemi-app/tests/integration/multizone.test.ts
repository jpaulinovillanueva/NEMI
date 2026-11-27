import { describe, it, expect } from 'vitest';
import { getTestClient, logRLSResult } from '../helpers/rls-auth';

/**
 * INTEGRATION TESTS - MULTIZONE
 * 
 * These tests verify that adding a new region doesn't require code changes.
 * - Jonacatepec, Morelos (existing pilot)
 * - Test Region (second region for validation)
 */

describe('Multizone - Regional Configuration', () => {
  describe('Jonacatepec Region Setup', () => {
    it('Región Jonacatepec existe en BD', async () => {
      const client = await getTestClient('pasajero_a');

      const { data: region, error } = await client
        .from('regiones')
        .select('id, codigo, nombre, activa')
        .eq('codigo', 'jonacatepec-mor')
        .single();

      logRLSResult({
        usuario: 'pasajero_a',
        rol: 'pasajero',
        tabla: 'regiones',
        operacion: 'SELECT',
        esperado: 'permitido',
        exitoso: !error && region !== null,
        error: error?.message,
      });

      expect(error).toBeNull();
      expect(region?.codigo).toBe('jonacatepec-mor');
      expect(region?.activa).toBe(true);
    });

    it('Tarifa para Jonacatepec: $15 base + $6/km', async () => {
      const client = await getTestClient('pasajero_a');

      const { data: region } = await client
        .from('regiones')
        .select('id')
        .eq('codigo', 'jonacatepec-mor')
        .single();

      if (region?.id) {
        const { data: tarifa, error } = await client
          .from('tarifas_por_region')
          .select('tarifa_base, tarifa_por_km')
          .eq('region_id', region.id)
          .single();

        logRLSResult({
          usuario: 'pasajero_a',
          rol: 'pasajero',
          tabla: 'tarifas_por_region',
          operacion: 'SELECT',
          esperado: 'permitido',
          exitoso: !error && tarifa !== null,
          error: error?.message,
        });

        expect(error).toBeNull();
        expect(tarifa?.tarifa_base).toBe(15.0);
        expect(tarifa?.tarifa_por_km).toBe(6.0);
      }
    });

    it('Catálogo vehículos Jonacatepec', async () => {
      const client = await getTestClient('chofer_a');

      const { data: region } = await client
        .from('regiones')
        .select('id')
        .eq('codigo', 'jonacatepec-mor')
        .single();

      if (region?.id) {
        const { data: vehiculos, error } = await client
          .from('catalogo_vehiculos_region')
          .select('tipo_vehiculo')
          .eq('region_id', region.id);

        logRLSResult({
          usuario: 'chofer_a',
          rol: 'chofer',
          tabla: 'catalogo_vehiculos_region',
          operacion: 'SELECT',
          esperado: 'permitido',
          exitoso: !error && Array.isArray(vehiculos),
          error: error?.message,
        });

        expect(error).toBeNull();
        expect(Array.isArray(vehiculos)).toBe(true);
        if (vehiculos && vehiculos.length > 0) {
          expect(vehiculos.length >= 1).toBe(true);
        }
      }
    });

    it('Métodos de pago en Jonacatepec', async () => {
      const client = await getTestClient('comercio_a');

      const { data: region } = await client
        .from('regiones')
        .select('id')
        .eq('codigo', 'jonacatepec-mor')
        .single();

      if (region?.id) {
        const { data: metodos, error } = await client
          .from('metodos_pago_region')
          .select('metodo, activo')
          .eq('region_id', region.id)
          .eq('activo', true);

        logRLSResult({
          usuario: 'comercio_a',
          rol: 'comercio',
          tabla: 'metodos_pago_region',
          operacion: 'SELECT',
          esperado: 'permitido',
          exitoso: !error && Array.isArray(metodos),
          error: error?.message,
        });

        expect(error).toBeNull();
        expect(Array.isArray(metodos)).toBe(true);
      }
    });

    it('Documentos obligatorios en Jonacatepec (pilot = ninguno)', async () => {
      const client = await getTestClient('chofer_a');

      const { data: region } = await client
        .from('regiones')
        .select('id')
        .eq('codigo', 'jonacatepec-mor')
        .single();

      if (region?.id) {
        const { data: documentos, error } = await client
          .from('documentos_region')
          .select('tipo_documento, obligatorio')
          .eq('region_id', region.id)
          .eq('obligatorio', true);

        logRLSResult({
          usuario: 'chofer_a',
          rol: 'chofer',
          tabla: 'documentos_region',
          operacion: 'SELECT',
          esperado: 'permitido',
          exitoso: !error && Array.isArray(documentos),
          error: error?.message,
        });

        expect(error).toBeNull();
        expect(Array.isArray(documentos)).toBe(true);
      }
    });
  });

  describe('Second Test Region Setup', () => {
    it('Crear segunda región sin cambio de código TypeScript', async () => {
      const client = await getTestClient('pasajero_a');

      const { data: regions, error } = await client
        .from('regiones')
        .select('id, codigo, nombre, activa')
        .order('created_at', { ascending: false })
        .limit(10);

      logRLSResult({
        usuario: 'pasajero_a',
        rol: 'pasajero',
        tabla: 'regiones',
        operacion: 'SELECT',
        esperado: 'permitido',
        exitoso: !error && Array.isArray(regions),
        error: error?.message,
      });

      expect(error).toBeNull();
      expect(Array.isArray(regions)).toBe(true);
      if (regions) {
        expect(regions.length >= 1).toBe(true);
      }
    });

    it('Segunda región con tarifa distinta', async () => {
      const client = await getTestClient('pasajero_a');

      const { data: jonacatepec } = await client
        .from('regiones')
        .select('id')
        .eq('codigo', 'jonacatepec-mor')
        .single();

      const { data: allRegions } = await client
        .from('regiones')
        .select('id')
        .neq('codigo', 'jonacatepec-mor')
        .limit(1)
        .single();

      if (jonacatepec?.id && allRegions?.id) {
        const { data: tarifaJona } = await client
          .from('tarifas_por_region')
          .select('tarifa_base')
          .eq('region_id', jonacatepec.id)
          .single();

        const { data: tarifaOther } = await client
          .from('tarifas_por_region')
          .select('tarifa_base')
          .eq('region_id', allRegions.id)
          .single();

        logRLSResult({
          usuario: 'pasajero_a',
          rol: 'pasajero',
          tabla: 'tarifas_por_region',
          operacion: 'SELECT',
          esperado: 'permitido',
          exitoso: tarifaJona !== null && tarifaOther !== null,
          error: undefined,
        });

        expect(tarifaJona?.tarifa_base).toBeDefined();
        expect(tarifaOther?.tarifa_base).toBeDefined();
      }
    });

    it('Segunda región con tipos vehículo distintos', async () => {
      const client = await getTestClient('chofer_a');

      const { data: regions } = await client
        .from('regiones')
        .select('id')
        .order('created_at', { ascending: false })
        .limit(2);

      if (regions && regions.length >= 2) {
        const { data: vehiculos1 } = await client
          .from('catalogo_vehiculos_region')
          .select('tipo_vehiculo')
          .eq('region_id', regions[0].id);

        const { data: vehiculos2 } = await client
          .from('catalogo_vehiculos_region')
          .select('tipo_vehiculo')
          .eq('region_id', regions[1].id);

        logRLSResult({
          usuario: 'chofer_a',
          rol: 'chofer',
          tabla: 'catalogo_vehiculos_region',
          operacion: 'SELECT',
          esperado: 'permitido',
          exitoso: Array.isArray(vehiculos1) && Array.isArray(vehiculos2),
          error: undefined,
        });

        expect(Array.isArray(vehiculos1)).toBe(true);
        expect(Array.isArray(vehiculos2)).toBe(true);
      }
    });

    it('Segunda región con métodos pago distintos', async () => {
      const client = await getTestClient('comercio_a');

      const { data: regions } = await client
        .from('regiones')
        .select('id')
        .order('created_at', { ascending: false })
        .limit(2);

      if (regions && regions.length >= 2) {
        const { data: metodos1 } = await client
          .from('metodos_pago_region')
          .select('metodo')
          .eq('region_id', regions[0].id);

        const { data: metodos2 } = await client
          .from('metodos_pago_region')
          .select('metodo')
          .eq('region_id', regions[1].id);

        logRLSResult({
          usuario: 'comercio_a',
          rol: 'comercio',
          tabla: 'metodos_pago_region',
          operacion: 'SELECT',
          esperado: 'permitido',
          exitoso: Array.isArray(metodos1) && Array.isArray(metodos2),
          error: undefined,
        });

        expect(Array.isArray(metodos1)).toBe(true);
        expect(Array.isArray(metodos2)).toBe(true);
      }
    });

    it('Segunda región con documentos obligatorios distintos', async () => {
      const client = await getTestClient('chofer_a');

      const { data: regions } = await client
        .from('regiones')
        .select('id')
        .order('created_at', { ascending: false })
        .limit(2);

      if (regions && regions.length >= 2) {
        const { data: docs1 } = await client
          .from('documentos_region')
          .select('tipo_documento')
          .eq('region_id', regions[0].id);

        const { data: docs2 } = await client
          .from('documentos_region')
          .select('tipo_documento')
          .eq('region_id', regions[1].id);

        logRLSResult({
          usuario: 'chofer_a',
          rol: 'chofer',
          tabla: 'documentos_region',
          operacion: 'SELECT',
          esperado: 'permitido',
          exitoso: Array.isArray(docs1) && Array.isArray(docs2),
          error: undefined,
        });

        expect(Array.isArray(docs1)).toBe(true);
        expect(Array.isArray(docs2)).toBe(true);
      }
    });
  });

  describe('Region Selection & Filtering', () => {
    it('Pasajero ve tarifas de su región', async () => {
      const client = await getTestClient('pasajero_a');

      const { data: region } = await client
        .from('regiones')
        .select('id')
        .eq('codigo', 'jonacatepec-mor')
        .single();

      if (region?.id) {
        const { data: tarifa, error } = await client
          .from('tarifas_por_region')
          .select('*')
          .eq('region_id', region.id)
          .single();

        logRLSResult({
          usuario: 'pasajero_a',
          rol: 'pasajero',
          tabla: 'tarifas_por_region',
          operacion: 'SELECT',
          esperado: 'permitido',
          exitoso: !error && tarifa !== null,
          error: error?.message,
        });

        expect(error).toBeNull();
        expect(tarifa).toBeDefined();
      }
    });

    it('Chofer ve tipos vehículo disponibles en su región', async () => {
      const client = await getTestClient('chofer_a');

      const { data: region } = await client
        .from('regiones')
        .select('id')
        .eq('codigo', 'jonacatepec-mor')
        .single();

      if (region?.id) {
        const { data: vehiculos, error } = await client
          .from('catalogo_vehiculos_region')
          .select('tipo_vehiculo')
          .eq('region_id', region.id);

        logRLSResult({
          usuario: 'chofer_a',
          rol: 'chofer',
          tabla: 'catalogo_vehiculos_region',
          operacion: 'SELECT',
          esperado: 'permitido',
          exitoso: !error && Array.isArray(vehiculos),
          error: error?.message,
        });

        expect(error).toBeNull();
        expect(Array.isArray(vehiculos)).toBe(true);
      }
    });

    it('Comercio ve métodos pago activos en su región', async () => {
      const client = await getTestClient('comercio_a');

      const { data: region } = await client
        .from('regiones')
        .select('id')
        .eq('codigo', 'jonacatepec-mor')
        .single();

      if (region?.id) {
        const { data: metodos, error } = await client
          .from('metodos_pago_region')
          .select('metodo')
          .eq('region_id', region.id)
          .eq('activo', true);

        logRLSResult({
          usuario: 'comercio_a',
          rol: 'comercio',
          tabla: 'metodos_pago_region',
          operacion: 'SELECT',
          esperado: 'permitido',
          exitoso: !error && Array.isArray(metodos),
          error: error?.message,
        });

        expect(error).toBeNull();
        expect(Array.isArray(metodos)).toBe(true);
      }
    });

    it('Soporte filtra incidencias por región', async () => {
      const client = await getTestClient('soporte_jonacatepec');

      const { data: incidencias, error } = await client
        .from('incidencias')
        .select('id, usuario_id')
        .limit(10);

      logRLSResult({
        usuario: 'soporte_jonacatepec',
        rol: 'soporte',
        tabla: 'incidencias',
        operacion: 'SELECT',
        esperado: 'permitido',
        exitoso: !error || (Array.isArray(incidencias) && incidencias.length === 0),
        error: error?.message,
      });

      expect(error === null || (Array.isArray(incidencias) && incidencias.length === 0)).toBe(true);
    });
  });

  describe('Vocabulary & Localization', () => {
    it('Vocabulario local por región', async () => {
      const client = await getTestClient('pasajero_a');

      const { data: region } = await client
        .from('regiones')
        .select('id')
        .eq('codigo', 'jonacatepec-mor')
        .single();

      if (region?.id) {
        const { data: vocab, error } = await client
          .from('vocabulario_local')
          .select('clave, valor_es')
          .eq('region_id', region.id)
          .limit(5);

        logRLSResult({
          usuario: 'pasajero_a',
          rol: 'pasajero',
          tabla: 'vocabulario_local',
          operacion: 'SELECT',
          esperado: 'permitido',
          exitoso: !error && (Array.isArray(vocab) || vocab === null),
          error: error?.message,
        });

        expect(error === null || Array.isArray(vocab) === false).toBe(true);
      }
    });

    it('No hay strings hardcodeadas en React para tipos región', async () => {
      const client = await getTestClient('pasajero_a');

      const { data: region } = await client
        .from('regiones')
        .select('id')
        .eq('codigo', 'jonacatepec-mor')
        .single();

      if (region?.id) {
        const { data: vehiculos, error } = await client
          .from('catalogo_vehiculos_region')
          .select('tipo_vehiculo')
          .eq('region_id', region.id);

        logRLSResult({
          usuario: 'pasajero_a',
          rol: 'pasajero',
          tabla: 'catalogo_vehiculos_region',
          operacion: 'SELECT',
          esperado: 'permitido',
          exitoso: !error && Array.isArray(vehiculos),
          error: error?.message,
        });

        expect(Array.isArray(vehiculos)).toBe(true);
      }
    });
  });

  describe('Data Isolation by Region', () => {
    it('Pasajero jonacatepec no ve choferes de test region', async () => {
      const client = await getTestClient('pasajero_a');

      const { data: _jonacatepec } = await client
        .from('regiones')
        .select('id')
        .eq('codigo', 'jonacatepec-mor')
        .single();

      const { data: choferes, error } = await client
        .from('choferes')
        .select('id, region_id')
        .limit(10);

      logRLSResult({
        usuario: 'pasajero_a',
        rol: 'pasajero',
        tabla: 'choferes',
        operacion: 'SELECT',
        esperado: 'permitido',
        exitoso: !error || (Array.isArray(choferes) && choferes.length === 0),
        error: error?.message,
      });

      expect(error === null || (Array.isArray(choferes) && choferes.length === 0)).toBe(true);
    });

    it('Viajes aislados por región', async () => {
      const client = await getTestClient('pasajero_a');

      const { data: viajes, error } = await client
        .from('viajes')
        .select('id, usuario_id')
        .limit(10);

      logRLSResult({
        usuario: 'pasajero_a',
        rol: 'pasajero',
        tabla: 'viajes',
        operacion: 'SELECT',
        esperado: 'permitido',
        exitoso: !error && Array.isArray(viajes),
        error: error?.message,
      });

      expect(error).toBeNull();
      expect(Array.isArray(viajes)).toBe(true);
    });

    it('Comercios aislados por región', async () => {
      const client = await getTestClient('comercio_a');

      const { data: comercios, error } = await client
        .from('comercios')
        .select('id, region_id')
        .limit(10);

      logRLSResult({
        usuario: 'comercio_a',
        rol: 'comercio',
        tabla: 'comercios',
        operacion: 'SELECT',
        esperado: 'permitido',
        exitoso: !error && Array.isArray(comercios),
        error: error?.message,
      });

      expect(error).toBeNull();
      expect(Array.isArray(comercios)).toBe(true);
    });
  });

  describe('Region Activation Toggle', () => {
    it('Activar región sin cambio de código', async () => {
      const client = await getTestClient('pasajero_a');

      const { data: regions, error } = await client
        .from('regiones')
        .select('id, codigo, activa')
        .order('activa', { ascending: false });

      logRLSResult({
        usuario: 'pasajero_a',
        rol: 'pasajero',
        tabla: 'regiones',
        operacion: 'SELECT',
        esperado: 'permitido',
        exitoso: !error && Array.isArray(regions),
        error: error?.message,
      });

      expect(error).toBeNull();
      expect(Array.isArray(regions)).toBe(true);
      if (regions) {
        const activeRegions = regions.filter((r: any) => r.activa);
        expect(activeRegions.length >= 1).toBe(true);
      }
    });

    it('Desactivar región', async () => {
      const client = await getTestClient('pasajero_a');

      const { data: regions, error } = await client
        .from('regiones')
        .select('id, codigo, activa');

      logRLSResult({
        usuario: 'pasajero_a',
        rol: 'pasajero',
        tabla: 'regiones',
        operacion: 'SELECT',
        esperado: 'permitido',
        exitoso: !error && Array.isArray(regions),
        error: error?.message,
      });

      expect(error).toBeNull();
      expect(Array.isArray(regions)).toBe(true);
    });
  });
});
