import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getAnonTestClient, getTestClient } from '../helpers/rls-auth';
import type { SupabaseClient, User } from '@supabase/supabase-js';

const INCIDENT_ID = 'a3333333-3333-4333-8333-333333333333';
const clients: SupabaseClient[] = [];
const createdProductIds: string[] = [];
let commerceA: SupabaseClient;
let commerceB: SupabaseClient;
let passengerA: SupabaseClient;
let supportJona: SupabaseClient;
let supportTepoztlan: SupabaseClient;
let anon: SupabaseClient;
let commerceId: string;
let passengerUser: User;

async function getCurrentUser(client: SupabaseClient): Promise<User> {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user) throw new Error(`No se pudo recuperar el usuario de la sesión local: ${error?.message}`);
  return data.user;
}

describe('Servicios críticos con Supabase local y JWT reales', () => {
  beforeAll(async () => {
    commerceA = await getTestClient('comercio_a');
    commerceB = await getTestClient('comercio_b');
    passengerA = await getTestClient('pasajero_a');
    supportJona = await getTestClient('soporte_jonacatepec');
    supportTepoztlan = await getTestClient('soporte_tepoztlan');
    anon = getAnonTestClient();
    clients.push(commerceA, commerceB, passengerA, supportJona, supportTepoztlan);
    passengerUser = await getCurrentUser(passengerA);

    const owner = await getCurrentUser(commerceA);
    const { data: existingCommerce, error: commerceLookupError } = await commerceA
      .from('comercios')
      .select('id')
      .eq('perfil_id', owner.id)
      .maybeSingle();
    if (commerceLookupError) throw commerceLookupError;

    if (existingCommerce) {
      commerceId = existingCommerce.id;
    } else {
      const { data, error } = await commerceA
        .from('comercios')
        .insert({
          perfil_id: owner.id,
          nombre_establecimiento: 'Catálogo de pruebas locales',
          lat: 18.78,
          lng: -98.9,
          direccion_local: 'Local test address',
          telefono_negocio: '5550101',
          horario_apertura: '08:00',
          horario_cierre: '18:00',
        })
        .select('id')
        .single();
      if (error || !data) throw new Error(`No se pudo crear el comercio de prueba: ${error?.message}`);
      commerceId = data.id;
    }
  });

  afterAll(async () => {
    if (commerceId) {
      await commerceA.from('productos').delete().in('id', createdProductIds);
    }
    for (const client of clients) await client.auth.signOut();
    await anon?.auth.signOut();
  });

  it('aplica CRUD de productos por comercio y bloquea modificaciones cruzadas y anónimas', async () => {
    const productName = `Producto local ${randomUUID()}`;
    const { data: product, error: createError } = await commerceA
      .from('productos')
      .insert({
        comercio_id: commerceId,
        nombre: productName,
        descripcion: 'Registro sintético para validar RLS',
        precio: 12.5,
        categoria: 'pruebas',
        disponible: true,
      })
      .select('id, nombre, disponible')
      .single();

    expect(createError).toBeNull();
    expect(product).toMatchObject({ nombre: productName, disponible: true });
    if (!product) throw new Error('El producto de prueba no fue devuelto por PostgREST');
    createdProductIds.push(product.id);

    const { data: visibleToOtherCommerce, error: otherReadError } = await commerceB
      .from('productos')
      .select('id')
      .eq('id', product.id);
    expect(otherReadError).toBeNull();
    expect(visibleToOtherCommerce).toHaveLength(1);

    const { data: crossUpdate, error: crossUpdateError } = await commerceB
      .from('productos')
      .update({ nombre: 'No autorizado' })
      .eq('id', product.id)
      .select('id');
    expect(crossUpdateError).toBeNull();
    expect(crossUpdate).toEqual([]);

    const { data: anonymousRead, error: anonymousError } = await anon
      .from('productos')
      .select('id')
      .eq('id', product.id);
    expect(anonymousError !== null || anonymousRead?.length === 0).toBe(true);

    const { data: ownerUpdate, error: ownerUpdateError } = await commerceA
      .from('productos')
      .update({ precio: 13, disponible: false })
      .eq('id', product.id)
      .select('id, precio, disponible')
      .single();
    expect(ownerUpdateError).toBeNull();
    expect(ownerUpdate).toMatchObject({ precio: 13, disponible: false });
  });

  it('persiste notas de incidencia mediante RPC y aplica aislamiento regional con sesiones reales', async () => {
    const { data: existingIncident, error: incidentLookupError } = await passengerA
      .from('incidencias')
      .select('id')
      .eq('id', INCIDENT_ID)
      .maybeSingle();
    if (incidentLookupError) throw incidentLookupError;

    if (!existingIncident) {
      const { error } = await passengerA.from('incidencias').insert({
        id: INCIDENT_ID,
        origen_id: passengerUser.id,
        origen_tipo: 'pasajero',
        tipo: 'otro',
        descripcion: 'Incidencia sintética para validar nota regional',
        urgencia: 'media',
        estado: 'abierta',
      });
      expect(error).toBeNull();
    }

    const note = `Nota de soporte ${randomUUID()}`;
    const { data: appended, error: appendError } = await supportJona.rpc('agregar_nota_incidencia', {
      p_incidencia_id: INCIDENT_ID,
      p_contenido: note,
    });
    expect(appendError).toBeNull();
    expect(appended).toEqual(expect.arrayContaining([expect.objectContaining({ contenido: note })]));

    const { data: visibleToJona, error: jonaReadError } = await supportJona
      .from('incidencias')
      .select('id, notas_soporte')
      .eq('id', INCIDENT_ID);
    expect(jonaReadError).toBeNull();
    expect(visibleToJona).toHaveLength(1);
    expect(visibleToJona?.[0].notas_soporte).toEqual(expect.arrayContaining([
      expect.objectContaining({ contenido: note }),
    ]));

    const { data: visibleToTepoztlan, error: tepoztlanReadError } = await supportTepoztlan
      .from('incidencias')
      .select('id')
      .eq('id', INCIDENT_ID);
    expect(tepoztlanReadError).toBeNull();
    expect(visibleToTepoztlan).toEqual([]);

    const { data: deniedAppend, error: deniedAppendError } = await supportTepoztlan.rpc('agregar_nota_incidencia', {
      p_incidencia_id: INCIDENT_ID,
      p_contenido: 'Nota de otra región',
    });
    expect(deniedAppend).toBeNull();
    expect(deniedAppendError?.code).toBe('P0002');
  });
});
