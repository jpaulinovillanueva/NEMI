/**
 * Test - Validar usuarios de test en PostgreSQL
 */

import { describe, it, expect, afterAll } from 'vitest';
import { queryAsServiceRole, _TEST_USERS_DIRECT, closePool } from '../helpers/pg-direct';

describe('PostgreSQL Direct - Test Users', () => {
  afterAll(async () => {
    await closePool();
  });

  it('Debe haber conexión a PostgreSQL', async () => {
    const result = await queryAsServiceRole('SELECT COUNT(*) as cnt FROM perfiles');
    expect(result.rows[0].cnt).toBeGreaterThan(0);
  });

  it('Deben existir 9 usuarios de test', async () => {
    const result = await queryAsServiceRole(
      `SELECT COUNT(*) as cnt FROM perfiles WHERE email LIKE $1`,
      ['%.nemi.test%']
    );
    expect(result.rows[0].cnt).toBe(9);
  });

  Object.entries(TEST_USERS_DIRECT).forEach(([key, user]) => {
    it(`Usuario ${key} debe existir con rol ${user.role}`, async () => {
      const result = await queryAsServiceRole(
        `SELECT id, email, tipo_usuario, region_id FROM perfiles WHERE id = $1`,
        [user.id]
      );
      
      expect(result.rows.length).toBe(1);
      const profile = result.rows[0];
      
      expect(profile.email).toBe(user.email);
      expect(profile.tipo_usuario).toBe(user.role);
      expect(profile.region_id).toBe(user.region_id);
    });
  });
});
