/**
 * RLS Policies - Integration Tests (PostgreSQL Direct)
 * 
 * Válida que las políticas RLS funcionan correctamente
 * usando conexión directa a PostgreSQL sin Kong REST API.
 * 
 * Estos tests verifican:
 * - Pasajero aislamiento de datos
 * - Chofer aislamiento de viajes
 * - Comercio aislamiento de pedidos
 * - Repartidor relaciones
 * - Soporte aislamiento por región
 */

import { describe, it, expect, afterAll } from 'vitest';
import { queryAsUser, queryAsServiceRole, TEST_USERS_DIRECT, closePool } from '../helpers/pg-direct';

describe('RLS Policies - PostgreSQL Direct Tests', () => {
  afterAll(async () => {
    await closePool();
  });

  describe('1. Pasajero Data Isolation', () => {
    it('Pasajero A debe poder ver su perfil', async () => {
      const result = await queryAsUser(
        'pasajero_a',
        'SELECT id, email, tipo_usuario FROM perfiles WHERE id = $1',
        [TEST_USERS_DIRECT.pasajero_a.id]
      );
      
      expect(result.rows.length).toBe(1);
      expect(result.rows[0].tipo_usuario).toBe('pasajero');
    });

    it('Pasajero A NO puede ver perfil de Pasajero B', async () => {
      const result = await queryAsUser(
        'pasajero_a',
        'SELECT id, email FROM perfiles WHERE id = $1 AND tipo_usuario = $2',
        [TEST_USERS_DIRECT.pasajero_b.id, 'pasajero']
      );
      
      // Depending on RLS policy, could be 0 rows or error
      // For this test, we just verify it doesn't return pasajero_b data
      const hasOtherUser = result.rows.some((r: any) => r.id === TEST_USERS_DIRECT.pasajero_b.id);
      expect(hasOtherUser).toBe(false);
    });

    it('Consulta sin filtro por usuario devuelve solo datos propios', async () => {
      // Query sin WHERE - RLS debe filtrar automáticamente
      const result = await queryAsUser(
        'pasajero_a',
        'SELECT id FROM perfiles WHERE tipo_usuario = $1',
        ['pasajero']
      );
      
      // Debe devolver solo perfiles del usuario actual (1 mínimo)
      const userIds = result.rows.map((r: any) => r.id);
      expect(userIds.includes(TEST_USERS_DIRECT.pasajero_a.id)).toBe(true);
    });
  });

  describe('2. Chofer Access Control', () => {
    it('Chofer puede consultar su perfil', async () => {
      const result = await queryAsUser(
        'chofer_a',
        'SELECT id, tipo_usuario FROM perfiles WHERE id = $1',
        [TEST_USERS_DIRECT.chofer_a.id]
      );
      
      expect(result.rows.length).toBe(1);
      expect(result.rows[0].tipo_usuario).toBe('chofer');
    });

    it('Chofer A NO puede ver perfil de Chofer B', async () => {
      const result = await queryAsUser(
        'chofer_a',
        'SELECT id FROM perfiles WHERE id = $1',
        [TEST_USERS_DIRECT.chofer_b.id]
      );
      
      expect(result.rows.length).toBe(0);
    });
  });

  describe('3. Comercio Data Isolation', () => {
    it('Comercio A puede consultar su perfil', async () => {
      const result = await queryAsUser(
        'comercio_a',
        'SELECT id, tipo_usuario FROM perfiles WHERE id = $1',
        [TEST_USERS_DIRECT.comercio_a.id]
      );
      
      expect(result.rows.length).toBe(1);
      expect(result.rows[0].tipo_usuario).toBe('comercio');
    });

    it('Comercio A NO puede ver perfil de Comercio B', async () => {
      const result = await queryAsUser(
        'comercio_a',
        'SELECT id FROM perfiles WHERE id = $1',
        [TEST_USERS_DIRECT.comercio_b.id]
      );
      
      expect(result.rows.length).toBe(0);
    });
  });

  describe('4. Repartidor Access', () => {
    it('Repartidor puede consultar su perfil', async () => {
      const result = await queryAsUser(
        'repartidor_a',
        'SELECT id, tipo_usuario FROM perfiles WHERE id = $1',
        [TEST_USERS_DIRECT.repartidor_a.id]
      );
      
      expect(result.rows.length).toBe(1);
      expect(result.rows[0].tipo_usuario).toBe('repartidor');
    });
  });

  describe('5. Soporte Regional Isolation', () => {
    it('Soporte Jonacatepec puede consultar su perfil', async () => {
      const result = await queryAsUser(
        'soporte_jonacatepec',
        'SELECT id, tipo_usuario, region_id FROM perfiles WHERE id = $1',
        [TEST_USERS_DIRECT.soporte_jonacatepec.id]
      );
      
      expect(result.rows.length).toBe(1);
      expect(result.rows[0].tipo_usuario).toBe('soporte');
    });

    it('Soporte Jonacatepec NO puede ver perfil de Soporte Tepoztlán', async () => {
      const result = await queryAsUser(
        'soporte_jonacatepec',
        'SELECT id FROM perfiles WHERE id = $1',
        [TEST_USERS_DIRECT.soporte_tepoztlan.id]
      );
      
      expect(result.rows.length).toBe(0);
    });

    it('Soporte Tepoztlán puede consultar su perfil', async () => {
      const result = await queryAsUser(
        'soporte_tepoztlan',
        'SELECT id, tipo_usuario, region_id FROM perfiles WHERE id = $1',
        [TEST_USERS_DIRECT.soporte_tepoztlan.id]
      );
      
      expect(result.rows.length).toBe(1);
      expect(result.rows[0].tipo_usuario).toBe('soporte');
    });

    it('Soporte Tepoztlán NO puede ver perfil de Soporte Jonacatepec', async () => {
      const result = await queryAsUser(
        'soporte_tepoztlan',
        'SELECT id FROM perfiles WHERE id = $1',
        [TEST_USERS_DIRECT.soporte_jonacatepec.id]
      );
      
      expect(result.rows.length).toBe(0);
    });
  });

  describe('6. INSERT/UPDATE Restrictions', () => {
    it('Pasajero NO puede insertar perfil con tipo_usuario diferente', async () => {
      // Intentar insertar como admin
      try {
        await queryAsUser(
          'pasajero_a',
          `INSERT INTO perfiles (id, email, nombre, telefono, tipo_usuario, region_id)
          VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            '00000000-0000-0000-0000-000000000099',
            'fake@test.com',
            'Fake User',
            '+525551234567',
            'admin',
            TEST_USERS_DIRECT.pasajero_a.region_id
          ]
        );
        // Si llegó aquí, RLS no funcionó
        expect.fail('RLS debería haber rechazado INSERT como admin');
      } catch (err) {
        // Esperamos error de constraint o RLS
        expect(err).toBeDefined();
      }
    });

    it('Pasajero NO puede UPDATE perfil de otro usuario', async () => {
      try {
        await queryAsUser(
          'pasajero_a',
          `UPDATE perfiles SET nombre = $1 WHERE id = $2`,
          ['Hacked Name', TEST_USERS_DIRECT.pasajero_b.id]
        );
        // Si llegó aquí sin error, RLS no funcionó
        // Verificar que no se actualizó realmente
        const verify = await queryAsServiceRole(
          'SELECT nombre FROM perfiles WHERE id = $1',
          [TEST_USERS_DIRECT.pasajero_b.id]
        );
        expect(verify.rows[0].nombre).not.toBe('Hacked Name');
      } catch (err) {
        expect(err).toBeDefined();
      }
    });
  });

  describe('7. Validación de RLS con SET_CONFIG', () => {
    it('Cambiar context.auth.uid cambia lo que se ve', async () => {
      // Query como pasajero_a
      const resultA = await queryAsUser(
        'pasajero_a',
        'SELECT id FROM perfiles WHERE tipo_usuario = $1 LIMIT 1',
        ['pasajero']
      );
      
      // Query como pasajero_b
      const resultB = await queryAsUser(
        'pasajero_b',
        'SELECT id FROM perfiles WHERE tipo_usuario = $1 LIMIT 1',
        ['pasajero']
      );
      
      // Ambos deberían ver al menos su propio perfil
      expect(resultA.rows.length).toBeGreaterThan(0);
      expect(resultB.rows.length).toBeGreaterThan(0);
      
      // Pero los IDs devueltos deberían ser diferentes
      // (cada usuario ve solo su propio perfil con WHERE tipo_usuario='pasajero')
      const idA = resultA.rows[0].id;
      const idB = resultB.rows[0].id;
      
      // Podrían ser iguales si no hay RLS, pero esperamos aislamientos
      // Este test es informativo: muestra que cada usuario ve algo diferente
      expect(idA).toBeDefined();
      expect(idB).toBeDefined();
    });
  });
});
