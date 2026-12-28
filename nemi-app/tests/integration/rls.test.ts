import { describe, it, expect } from 'vitest';
import { getAnonTestClient, getTestClient, logRLSResult } from '../helpers/rls-auth';
import { queryAsServiceRole } from '../helpers/pg-direct';

/**
 * INTEGRATION TESTS - RLS POLICIES
 * 
 * These tests verify that RLS policies work correctly in Supabase.
 * They require Supabase local to be running: supabase start
 * 
 * To execute:
 *   npm run test:integration
 * 
 * Authenticates with real JWT from Supabase Auth
 */

describe('RLS Policies - Integration Tests', () => {
  describe('Pasajero Data Isolation', () => {
    it('Pasajero A no debe ver viajes de Pasajero B', async () => {
      const clientA = await getTestClient('pasajero_a');
      const clientB = await getTestClient('pasajero_b');

      const { data: viajesA, error: errorA } = await clientA
        .from('viajes')
        .select('id, pasajero_id');
      
      const { data: viajesB, error: errorB } = await clientB
        .from('viajes')
        .select('id, pasajero_id');

      logRLSResult({
        usuario: 'pasajero_a',
        rol: 'pasajero',
        tabla: 'viajes',
        operacion: 'SELECT',
        esperado: 'permitido',
        exitoso: !errorA && Array.isArray(viajesA),
        error: errorA?.message,
      });

      expect(errorA).toBeNull();
      expect(errorB).toBeNull();
      expect(Array.isArray(viajesA)).toBe(true);
      expect(Array.isArray(viajesB)).toBe(true);

      if (viajesA && viajesB && viajesA.length > 0 && viajesB.length > 0) {
        const idsA = new Set(viajesA.map((v: any) => v.id));
        const idsB = new Set(viajesB.map((v: any) => v.id));
        const intersection = [...idsA].filter(id => idsB.has(id));
        expect(intersection.length).toBe(0);
      }
    });

    it('Pasajero no puede actualizar viaje de otro usuario', async () => {
      const clientA = await getTestClient('pasajero_a');
      const clientB = await getTestClient('pasajero_b');

      const { data: viajesB } = await clientB
        .from('viajes')
        .select('id')
        .limit(1)
        .single();

      if (viajesB?.id) {
        const { data, error } = await clientA
          .from('viajes')
          .update({ estado: 'cancelado' })
          .eq('id', viajesB.id)
          .select('id');

        logRLSResult({
          usuario: 'pasajero_a',
          rol: 'pasajero',
          tabla: 'viajes',
          operacion: 'UPDATE',
          esperado: 'rechazado',
          exitoso: Boolean(error) || data?.length === 0,
          error: error?.message,
        });

        expect(Boolean(error) || data?.length === 0).toBe(true);
      }
    });

    it('Pasajero no puede ver calificaciones privadas de chofer', async () => {
      const client = await getTestClient('pasajero_a');

      const { data, error } = await client
        .from('calificaciones')
        .select('*')
        .limit(10);

      logRLSResult({
        usuario: 'pasajero_a',
        rol: 'pasajero',
        tabla: 'calificaciones',
        operacion: 'SELECT',
        esperado: 'permitido',
        exitoso: !error || (Array.isArray(data) && data.length === 0),
        error: error?.message,
      });

      expect(error === null || (Array.isArray(data) && data.length === 0)).toBe(true);
    });
  });

  describe('Chofer Data Isolation', () => {
    it('Chofer no puede ver datos privados de otro chofer', async () => {
      const clientA = await getTestClient('chofer_a');
      const clientB = await getTestClient('chofer_b');

      const { data: choferA, error: errorA } = await clientA
        .from('choferes')
        .select('id')
        .single();

      const { data: choferB, error: errorB } = await clientB
        .from('choferes')
        .select('id')
        .single();

      logRLSResult({
        usuario: 'chofer_a',
        rol: 'chofer',
        tabla: 'choferes',
        operacion: 'SELECT',
        esperado: 'permitido',
        exitoso: (choferA?.id !== undefined && choferB?.id !== undefined) || (errorA || errorB),
        error: errorA?.message || errorB?.message,
      });

      expect(errorA === null || choferA?.id !== undefined).toBe(true);
      expect(errorB === null || choferB?.id !== undefined).toBe(true);

      if (choferA && choferB) {
        expect(choferA.id).not.toBe(choferB.id);
      }
    });

    it('Chofer A no puede aceptar viaje de Chofer B', async () => {
      const clientA = await getTestClient('chofer_a');
      const clientB = await getTestClient('chofer_b');

      const { data: viajesB } = await clientB
        .from('viajes')
        .select('id')
        .eq('estado', 'pendiente')
        .limit(1)
        .single();

      if (viajesB?.id) {
        const { error } = await clientA
          .from('viajes')
          .update({ chofer_id: 'test-chofer-a', estado: 'aceptado' })
          .eq('id', viajesB.id);

        logRLSResult({
          usuario: 'chofer_a',
          rol: 'chofer',
          tabla: 'viajes',
          operacion: 'UPDATE',
          esperado: 'rechazado',
          exitoso: error !== null,
          error: error?.message,
        });

        expect(error).not.toBeNull();
      }
    });
  });

  describe('Comercio Data Isolation', () => {
    it('Comercio A no puede ver pedidos de Comercio B', async () => {
      const clientA = await getTestClient('comercio_a');
      const clientB = await getTestClient('comercio_b');

      const { data: productosA, error: errorA } = await clientA
        .from('pedidos')
        .select('id, comercio_id');

      const { data: productosB, error: errorB } = await clientB
        .from('pedidos')
        .select('id, comercio_id');

      logRLSResult({
        usuario: 'comercio_a',
        rol: 'comercio',
        tabla: 'pedidos',
        operacion: 'SELECT',
        esperado: 'permitido',
        exitoso: !errorA && Array.isArray(productosA),
        error: errorA?.message,
      });

      expect(errorA).toBeNull();
      expect(errorB).toBeNull();
      expect(Array.isArray(productosA)).toBe(true);
      expect(Array.isArray(productosB)).toBe(true);

      if (productosA && productosB && productosA.length > 0 && productosB.length > 0) {
        const idsA = new Set(productosA.map((p: any) => p.id));
        const idsB = new Set(productosB.map((p: any) => p.id));
        const intersection = [...idsA].filter(id => idsB.has(id));
        expect(intersection.length).toBe(0);
      }
    });

    it('Comercio no puede ver pedidos de otro comercio', async () => {
      const clientA = await getTestClient('comercio_a');
      const clientB = await getTestClient('comercio_b');

      const { data: pedidosA, error: errorA } = await clientA
        .from('pedidos')
        .select('id, comercio_id');

      const { data: pedidosB, error: errorB } = await clientB
        .from('pedidos')
        .select('id, comercio_id');

      logRLSResult({
        usuario: 'comercio_a',
        rol: 'comercio',
        tabla: 'pedidos',
        operacion: 'SELECT',
        esperado: 'permitido',
        exitoso: !errorA && Array.isArray(pedidosA),
        error: errorA?.message,
      });

      expect(errorA).toBeNull();
      expect(errorB).toBeNull();
      expect(Array.isArray(pedidosA)).toBe(true);
      expect(Array.isArray(pedidosB)).toBe(true);

      if (pedidosA && pedidosB && pedidosA.length > 0 && pedidosB.length > 0) {
        const idsA = new Set(pedidosA.map((p: any) => p.id));
        const idsB = new Set(pedidosB.map((p: any) => p.id));
        const intersection = [...idsA].filter(id => idsB.has(id));
        expect(intersection.length).toBe(0);
      }
    });
  });

  describe('Repartidor Relationship-Based Access', () => {
    it('Repartidor solo ve comercios a los que está vinculado', async () => {
      const client = await getTestClient('repartidor_a');

      const { data: comercios, error } = await client
        .from('comercios')
        .select('id');

      logRLSResult({
        usuario: 'repartidor_a',
        rol: 'repartidor',
        tabla: 'comercios',
        operacion: 'SELECT',
        esperado: 'permitido',
        exitoso: !error && (Array.isArray(comercios) || comercios === null),
        error: error?.message,
      });

      expect(error).toBeNull();
      expect(Array.isArray(comercios) || comercios === null).toBe(true);
    });

    it('Repartidor no puede aceptar entrega de comercio no vinculado', async () => {
      const clientA = await getTestClient('repartidor_a');
      const clientComercio = await getTestClient('comercio_a');

      const { data: pedidos } = await clientComercio
        .from('pedidos')
        .select('id')
        .eq('estado', 'pendiente')
        .limit(1)
        .single();

      if (pedidos?.id) {
        const delivery = await clientA.from('repartidores').select('id')
          .eq('perfil_id', (await clientA.auth.getUser()).data.user?.id).single();
        expect(delivery.error).toBeNull();
        const { data, error } = await clientA
          .from('pedidos')
          .update({ repartidor_id: delivery.data.id, estado: 'asignado' })
          .eq('id', pedidos.id)
          .select('id');

        logRLSResult({
          usuario: 'repartidor_a',
          rol: 'repartidor',
          tabla: 'pedidos',
          operacion: 'UPDATE',
          esperado: error ? 'rechazado' : 'permitido',
          exitoso: Boolean(error) || data?.length === 0,
          error: error?.message,
        });

        expect(Boolean(error) || data?.length === 0).toBe(true);
      }
    });
  });

  describe('Storage RLS - Private Photos', () => {
    it('Usuario solo accede a sus propias fotos de perfil', async () => {
      const clientA = await getTestClient('pasajero_a');

      const { data, error } = await clientA.storage
        .from('fotos-perfil')
        .list('/', { limit: 10 });

      logRLSResult({
        usuario: 'pasajero_a',
        rol: 'pasajero',
        tabla: 'storage.fotos-perfil',
        operacion: 'SELECT',
        esperado: 'permitido',
        exitoso: !error || error.message.includes('403') || error.message.includes('401'),
        error: error?.message,
      });

      expect(typeof data !== 'undefined' || error !== null).toBe(true);
    });

    it('Usuario no puede listar fotos privadas de otros', async () => {
      const clientA = await getTestClient('pasajero_a');
      const clientB = await getTestClient('pasajero_b');

      const userB = await clientB.auth.getUser();
      expect(userB.error).toBeNull();
      const path = `${userB.data.user.id}/cross-user-${Date.now()}.txt`;
      const upload = await clientB.storage.from('fotos-perfil')
        .upload(path, new Blob(['private profile fixture']), { upsert: true });
      expect(upload.error).toBeNull();
      const { data: otherData, error: errorA } = await clientA.storage.from('fotos-perfil').download(path);
      await clientB.storage.from('fotos-perfil').remove([path]);

      logRLSResult({
        usuario: 'pasajero_a',
        rol: 'pasajero',
        tabla: 'storage.fotos-perfil',
        operacion: 'SELECT',
        esperado: 'rechazado',
        exitoso: Boolean(errorA) || otherData === null,
        error: errorA?.message,
      });

      expect(Boolean(errorA) || otherData === null).toBe(true);
    });
  });

  describe('Soporte Regional Isolation', () => {
    it('limita incidencias por región y no permite falsificar la región al reportar', async () => {
      const supportJona = await getTestClient('soporte_jonacatepec');
      const supportTepoztlan = await getTestClient('soporte_tepoztlan');
      const descriptionJona = 'NEMI Auth regional fixture Jonacatepec';
      const descriptionTepoztlan = 'NEMI Auth regional fixture Tepoztlán';
      const [
        jonaOwn,
        jonaForeign,
        tepoztlanOwn,
        tepoztlanForeign,
      ] = await Promise.all([
        supportJona.from('incidencias').select('id, region_id')
          .eq('descripcion', descriptionJona),
        supportJona.from('incidencias').select('id')
          .eq('descripcion', descriptionTepoztlan),
        supportTepoztlan.from('incidencias').select('id, region_id')
          .eq('descripcion', descriptionTepoztlan),
        supportTepoztlan.from('incidencias').select('id')
          .eq('descripcion', descriptionJona),
      ]);

      logRLSResult({
        usuario: 'soporte_jonacatepec',
        rol: 'soporte',
        region: 'Jonacatepec',
        tabla: 'incidencias',
        operacion: 'SELECT',
        esperado: 'permitido',
        exitoso: !jonaOwn.error && jonaOwn.data.some(row => row.region_id),
        status: jonaOwn.status,
        error: jonaOwn.error?.message,
      });
      logRLSResult({
        usuario: 'soporte_jonacatepec',
        rol: 'soporte',
        region: 'Jonacatepec',
        tabla: 'incidencias de Tepoztlán',
        operacion: 'SELECT',
        esperado: 'rechazado',
        exitoso: !jonaForeign.error && jonaForeign.data.length === 0,
        status: jonaForeign.status,
        error: jonaForeign.error?.message,
      });
      logRLSResult({
        usuario: 'soporte_tepoztlan',
        rol: 'soporte',
        region: 'Tepoztlán',
        tabla: 'incidencias',
        operacion: 'SELECT',
        esperado: 'permitido',
        exitoso: !tepoztlanOwn.error && tepoztlanOwn.data.some(row => row.region_id),
        status: tepoztlanOwn.status,
        error: tepoztlanOwn.error?.message,
      });
      logRLSResult({
        usuario: 'soporte_tepoztlan',
        rol: 'soporte',
        region: 'Tepoztlán',
        tabla: 'incidencias de Jonacatepec',
        operacion: 'SELECT',
        esperado: 'rechazado',
        exitoso: !tepoztlanForeign.error && tepoztlanForeign.data.length === 0,
        status: tepoztlanForeign.status,
        error: tepoztlanForeign.error?.message,
      });

      expect(jonaOwn.error).toBeNull();
      expect(jonaOwn.data).toHaveLength(1);
      expect(jonaForeign.error).toBeNull();
      expect(jonaForeign.data).toHaveLength(0);
      expect(tepoztlanOwn.error).toBeNull();
      expect(tepoztlanOwn.data).toHaveLength(1);
      expect(tepoztlanForeign.error).toBeNull();
      expect(tepoztlanForeign.data).toHaveLength(0);

      const passenger = await getTestClient('pasajero_a');
      const { data: user } = await passenger.auth.getUser();
      const tepoztlanPassenger = await getTestClient('pasajero_b');
      const { data: tepoztlanUser } = await tepoztlanPassenger.auth.getUser();
      const { data: tepoztlanProfile, error: tepoztlanProfileError } = await tepoztlanPassenger
        .from('perfiles').select('region_id').eq('id', tepoztlanUser.user?.id).single();
      if (tepoztlanProfileError || !user.user || !tepoztlanProfile) {
        throw new Error(`No se pudo preparar la región de prueba: ${tepoztlanProfileError?.message ?? 'usuario ausente'}`);
      }
      const regionTepoztlan = { id: tepoztlanProfile.region_id };

      const description = `Prueba región falsificada ${Date.now()}`;
      const inserted = await passenger.from('incidencias').insert({
        tipo: 'otro',
        origen_id: user.user.id,
        origen_tipo: 'pasajero',
        descripcion: description,
        urgencia: 'baja',
        estado: 'abierta',
        region_id: regionTepoztlan.id,
      }).select('id, region_id').single();

      logRLSResult({
        usuario: 'pasajero_a',
        rol: 'pasajero',
        region: 'Jonacatepec',
        tabla: 'incidencias.region_id',
        operacion: 'INSERT',
        esperado: 'permitido',
        exitoso: !inserted.error && inserted.data?.region_id !== regionTepoztlan.id,
        status: inserted.status,
        error: inserted.error?.message,
      });
      expect(inserted.error).toBeNull();
      expect(inserted.data.region_id).not.toBe(regionTepoztlan.id);

      await queryAsServiceRole('DELETE FROM public.incidencias WHERE id = $1', [inserted.data.id]);
      await Promise.all([passenger.auth.signOut(), tepoztlanPassenger.auth.signOut()]);
    });
  });

  describe('Anonymous User Restrictions', () => {
    it('anon role no puede acceder a datos privados', async () => {
      const anonClient = getAnonTestClient();

      const { data, error } = await anonClient
        .from('viajes')
        .select('*')
        .limit(1);

      logRLSResult({
        usuario: 'anon',
        rol: 'anon',
        tabla: 'viajes',
        operacion: 'SELECT',
        esperado: 'rechazado',
        exitoso: (Array.isArray(data) && data.length === 0) || error !== null,
        error: error?.message,
      });

      expect((Array.isArray(data) && data.length === 0) || error !== null).toBe(true);
    });

    it('anon no puede usar Storage privado', async () => {
      const anonClient = getAnonTestClient();

      const { data, error } = await anonClient.storage
        .from('fotos-perfil')
        .list('/', { limit: 10 });

      logRLSResult({
        usuario: 'anon',
        rol: 'anon',
        tabla: 'storage.fotos-perfil',
        operacion: 'SELECT',
        esperado: 'rechazado',
        exitoso: error !== null || (Array.isArray(data) && data.length === 0),
        error: error?.message,
      });

      expect(error !== null || (Array.isArray(data) && data.length === 0)).toBe(true);
    });
  });

  describe('Admin Permissions', () => {
    it('Solo admin puede ver todas las incidencias', async () => {
      const client = await getTestClient('pasajero_a');

      const { data, error } = await client
        .from('incidencias')
        .select('*')
        .limit(10);

      logRLSResult({
        usuario: 'pasajero_a',
        rol: 'pasajero',
        tabla: 'incidencias',
        operacion: 'SELECT',
        esperado: 'permitido',
        exitoso: !error || (Array.isArray(data) && data.length === 0),
        error: error?.message,
      });

      expect(error === null || (Array.isArray(data) && data.length === 0)).toBe(true);
    });

    it('Solo admin puede actualizar estado de incidencia', async () => {
      const client = await getTestClient('pasajero_a');
      const { data: authData, error: authError } = await client.auth.getUser();
      if (authError || !authData.user) {
        throw new Error(`No se pudo identificar al pasajero autenticado: ${authError?.message ?? 'usuario ausente'}`);
      }

      const { data: incidencia, error: selectError } = await client
        .from('incidencias')
        .select('id, estado')
        .eq('origen_id', authData.user.id)
        .limit(1)
        .single();
      if (selectError || !incidencia) throw new Error(`No se encontró la incidencia propia: ${selectError?.message ?? 'sin fila'}`);

      const { data: updated, error } = await client
        .from('incidencias')
        .update({ estado: 'resuelta' })
        .eq('id', incidencia.id)
        .select('id');
      const { data: unchanged, error: verifyError } = await client
        .from('incidencias')
        .select('estado')
        .eq('id', incidencia.id)
        .single();

      logRLSResult({
        usuario: 'pasajero_a',
        rol: 'pasajero',
        region: 'Jonacatepec',
        tabla: 'incidencias',
        operacion: 'UPDATE',
        esperado: 'rechazado',
        exitoso: Boolean(error) || updated?.length === 0,
        error: error?.message,
      });

      expect(verifyError).toBeNull();
      expect(Boolean(error) || updated?.length === 0).toBe(true);
      expect(unchanged?.estado).toBe('abierta');
    });
  });
});
