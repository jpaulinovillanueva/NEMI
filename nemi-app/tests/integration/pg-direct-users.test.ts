/**
 * Test - Validar usuarios de test en PostgreSQL
 */

import { describe, it, expect, afterAll } from 'vitest';
import { queryAsServiceRole, TEST_USERS_DIRECT, closePool } from '../helpers/pg-direct';

describe('PostgreSQL Direct - Test Users', () => {
  afterAll(async () => {
    await closePool();
  });

  it('Debe haber conexión a PostgreSQL', async () => {
    const result = await queryAsServiceRole('SELECT COUNT(*)::int as cnt FROM perfiles');
    expect(result.rows[0].cnt).toBeGreaterThan(0);
  });

  it('Deben existir 9 usuarios de test', async () => {
    const result = await queryAsServiceRole(
      `SELECT COUNT(*)::int as cnt FROM perfiles WHERE email = ANY($1::text[])`,
      [Object.values(TEST_USERS_DIRECT).map(user => user.email)],
    );
    expect(result.rows[0].cnt).toBe(9);
  });

  Object.entries(TEST_USERS_DIRECT).forEach(([key, user]) => {
    it(`Usuario ${key} debe existir con rol ${user.role}`, async () => {
      const result = await queryAsServiceRole(
        `SELECT p.id, p.email, p.tipo_usuario, r.nombre AS region
         FROM perfiles p JOIN regiones r ON r.id = p.region_id WHERE p.email = $1`,
        [user.email]
      );
      
      expect(result.rows.length).toBe(1);
      const profile = result.rows[0];
      
      expect(profile.email).toBe(user.email);
      expect(profile.tipo_usuario).toBe(user.role);
      expect(profile.region).toBe(user.region);
    });
  });
});
