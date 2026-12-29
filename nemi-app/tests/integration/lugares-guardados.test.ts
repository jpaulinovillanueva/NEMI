import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import {
  closePool,
  getTestProfile,
  queryAsServiceRole,
} from '../helpers/pg-direct';
import { getAnonTestClient, getTestClient } from '../helpers/rls-auth';

const createdPlaceIds: string[] = [];
let profileA = '';
let profileB = '';
let regionA = '';
let regionB = '';
let zoneA = '';
let zoneB = '';

async function zoneForRegion(regionId: string): Promise<string> {
  const result = await queryAsServiceRole(
    `SELECT id FROM public.zonas
     WHERE region_id = $1 AND activa
     ORDER BY nombre LIMIT 1`,
    [regionId],
  );
  if (result.rows.length !== 1) throw new Error('No se encontró una zona fixture para la región.');
  return result.rows[0].id as string;
}

beforeAll(async () => {
  const [passengerA, passengerB] = await Promise.all([
    getTestProfile('pasajero_a'),
    getTestProfile('pasajero_b'),
  ]);
  profileA = passengerA.id;
  profileB = passengerB.id;
  regionA = passengerA.region_id;
  regionB = passengerB.region_id;
  [zoneA, zoneB] = await Promise.all([zoneForRegion(regionA), zoneForRegion(regionB)]);
});

afterEach(async () => {
  if (createdPlaceIds.length) {
    await queryAsServiceRole(
      'DELETE FROM public.lugares_guardados WHERE id = ANY($1::uuid[])',
      [createdPlaceIds],
    );
    createdPlaceIds.length = 0;
  }
});

afterAll(async () => {
  await closePool();
});

describe('lugares guardados y aislamiento por dueño', () => {
  it('asigna el dueño autenticado y evita leer, cambiar o borrar lugares ajenos', async () => {
    const passengerA = await getTestClient('pasajero_a');
    const passengerB = await getTestClient('pasajero_b');
    const support = await getTestClient('soporte_jonacatepec');
    const anonymous = getAnonTestClient();

    const savedA = await passengerA.from('lugares_guardados').insert({
      nombre: 'Casa',
      referencia_local: 'Portón verde, frente a la tienda',
      lat: 18.9,
      lng: -99,
      region_id: regionA,
      zona_id: zoneA,
    }).select('*').single();
    expect(savedA.error).toBeNull();
    expect(savedA.data).toMatchObject({
      perfil_id: profileA,
      nombre: 'Casa',
      referencia_local: 'Portón verde, frente a la tienda',
      region_id: regionA,
      zona_id: zoneA,
    });
    if (!savedA.data?.id) throw new Error('No se creó el lugar del primer dueño.');
    createdPlaceIds.push(savedA.data.id as string);

    const savedB = await passengerB.from('lugares_guardados').insert({
      nombre: 'Farmacia Norte',
      referencia_local: 'A un lado del mercado municipal',
      lat: 18.9,
      lng: -99,
      region_id: regionB,
    }).select('*').single();
    expect(savedB.error).toBeNull();
    expect(savedB.data).toMatchObject({
      perfil_id: profileB,
      nombre: 'Farmacia Norte',
      zona_id: null,
    });
    if (!savedB.data?.id) throw new Error('No se creó el lugar del segundo dueño.');
    createdPlaceIds.push(savedB.data.id as string);

    const visibleToA = await passengerA.from('lugares_guardados').select('id');
    const visibleToB = await passengerB.from('lugares_guardados').select('id');
    const visibleToSupport = await support.from('lugares_guardados')
      .select('id')
      .eq('id', savedA.data.id);
    const visibleToAnonymous = await anonymous.from('lugares_guardados').select('id');
    expect(visibleToA.data?.map(place => place.id)).toEqual([savedA.data.id]);
    expect(visibleToB.data?.map(place => place.id)).toEqual([savedB.data.id]);
    expect(visibleToSupport.data).toEqual([]);
    expect(visibleToAnonymous.error).not.toBeNull();

    const forgedOwnerInsert = await passengerA.from('lugares_guardados').insert({
      nombre: 'Casa ajena',
      referencia_local: 'Referencia de prueba válida',
      lat: 18.9,
      lng: -99,
      perfil_id: profileB,
      region_id: regionB,
    });
    expect(forgedOwnerInsert.error).not.toBeNull();

    const hiddenUpdate = await passengerA.from('lugares_guardados')
      .update({ nombre: 'No autorizado' })
      .eq('id', savedB.data.id)
      .select('id');
    const hiddenDelete = await passengerA.from('lugares_guardados')
      .delete()
      .eq('id', savedB.data.id)
      .select('id');
    expect(hiddenUpdate.error).toBeNull();
    expect(hiddenUpdate.data).toEqual([]);
    expect(hiddenDelete.error).toBeNull();
    expect(hiddenDelete.data).toEqual([]);

    const stillOwnedByB = await passengerB.from('lugares_guardados')
      .select('nombre')
      .eq('id', savedB.data.id)
      .single();
    expect(stillOwnedByB.data?.nombre).toBe('Farmacia Norte');

    const updatedOwnPlace = await passengerA.from('lugares_guardados')
      .update({ nombre: 'Casa actualizada' })
      .eq('id', savedA.data.id)
      .select('nombre, actualizado_en')
      .single();
    expect(updatedOwnPlace.error).toBeNull();
    expect(updatedOwnPlace.data?.nombre).toBe('Casa actualizada');
    expect(updatedOwnPlace.data?.actualizado_en).not.toBe(savedA.data.actualizado_en);

    const deletedOwnPlace = await passengerA.from('lugares_guardados')
      .delete()
      .eq('id', savedA.data.id)
      .select('id')
      .single();
    expect(deletedOwnPlace.error).toBeNull();
    expect(deletedOwnPlace.data?.id).toBe(savedA.data.id);
  });

  it('exige referencia local y rechaza una zona que no pertenece a la región indicada', async () => {
    const passengerA = await getTestClient('pasajero_a');
    const missingReference = await passengerA.from('lugares_guardados').insert({
      nombre: 'Trabajo',
      referencia_local: '  ',
      lat: 18.9,
      lng: -99,
      region_id: regionA,
      zona_id: zoneA,
    });
    expect(missingReference.error).not.toBeNull();

    const mismatchedZone = await passengerA.from('lugares_guardados').insert({
      nombre: 'Mercado',
      referencia_local: 'Entrada principal junto a la parada',
      lat: 18.9,
      lng: -99,
      region_id: regionA,
      zona_id: zoneB,
    });
    expect(mismatchedZone.error).not.toBeNull();
  });
});
