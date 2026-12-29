import { randomUUID } from 'node:crypto';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { getTestClient, TEST_USERS } from '../helpers/rls-auth';
import { closePool, queryAsServiceRole } from '../helpers/pg-direct';

const createdVehicleIds: string[] = [];

async function driverRegion() {
  const result = await queryAsServiceRole(
    'SELECT region_id FROM public.perfiles WHERE email = $1',
    [TEST_USERS.chofer_a.email],
  );
  return result.rows[0].region_id as string;
}

afterEach(async () => {
  if (!createdVehicleIds.length) return;
  await queryAsServiceRole(
    'DELETE FROM public.vehiculos WHERE id = ANY($1::uuid[])',
    [createdVehicleIds],
  );
  createdVehicleIds.length = 0;
});

afterAll(async () => {
  await closePool();
});

describe('Registro de vehículo rural sin placa', () => {
  it('guarda dos unidades sin placa ni chasis y rechaza identificador ausente y placa duplicada', async () => {
    const driver = await getTestClient('chofer_a');
    const regionId = await driverRegion();
    const register = async ({
      plate = null,
      economicNumber = `EC${randomUUID().replace(/-/g, '').slice(0, 8)}`,
      color = 'Azul',
      photo = 'https://fixture.local/fotos/unidad.jpg',
    }: {
      plate?: string | null;
      economicNumber?: string | null;
      color?: string | null;
      photo?: string | null;
    } = {}) => {
      const result = await driver.rpc('registrar_vehiculo_chofer', {
        p_region_id: regionId,
        p_tipo: 'mototaxi',
        p_placa: plate,
        p_chasis: null,
        p_capacidad_plazas: 2,
        p_tipo_relacion: 'solo_yo',
        p_foto_unidad: photo,
        p_foto_chasis: null,
        p_numero_economico: economicNumber,
        p_color: color,
      });
      const vehicle = Array.isArray(result.data) ? result.data[0] : result.data;
      if (vehicle?.id) createdVehicleIds.push(vehicle.id);
      return { result, vehicle };
    };

    const firstNumber = `EC${randomUUID().replace(/-/g, '').slice(0, 8)}`;
    const first = await register({ economicNumber: firstNumber });
    expect(first.result.error).toBeNull();
    expect(first.vehicle).toMatchObject({
      placa: null,
      chasis: null,
      numero_economico: firstNumber,
      color: 'Azul',
      foto_unidad: 'https://fixture.local/fotos/unidad.jpg',
    });

    const second = await register();
    expect(second.result.error).toBeNull();
    expect(second.vehicle).toMatchObject({ placa: null, chasis: null, color: 'Azul' });

    const duplicateNumber = await register({ economicNumber: firstNumber });
    expect(duplicateNumber.result.error?.code).toBe('23505');

    const withoutIdentifier = await register({ economicNumber: null });
    expect(withoutIdentifier.result.error?.code).toBe('22023');
    expect(withoutIdentifier.result.error?.message).toContain('Debes registrar una placa o un número económico');

    const withoutColor = await register({ color: null });
    expect(withoutColor.result.error?.code).toBe('22023');
    expect(withoutColor.result.error?.message).toContain('Escribe el color de la unidad');

    const withoutPhoto = await register({ photo: null });
    expect(withoutPhoto.result.error?.code).toBe('22023');
    expect(withoutPhoto.result.error?.message).toContain('Agrega una foto de la unidad');

    const plated = await register({ plate: '  jt 123  ', economicNumber: null });
    expect(plated.result.error).toBeNull();
    expect(plated.vehicle?.placa).toBe('JT123');
    const duplicatePlate = await register({ plate: 'JT123', economicNumber: null });
    expect(duplicatePlate.result.error?.code).toBe('23505');
  });
});
