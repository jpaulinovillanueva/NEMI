import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationPath = resolve(process.cwd(), 'supabase/migrations/034_fix_trip_request_coalesce_sqlstate.sql');
const migration = readFileSync(migrationPath, 'utf8');
const executableMigration = migration.replace(/--.*$/gm, '');

describe('Corrección estática de migración 034', () => {
  it('sustituye pg_catalog.coalesce solo por COALESCE', () => {
    expect(executableMigration).not.toContain('pg_catalog.coalesce');
    expect(migration).toContain("COALESCE(p_origen_referencia, '')");
    expect(migration).toContain("COALESCE(p_destino_referencia, '')");
  });

  it('conserva la firma, retorno y seguridad', () => {
    expect(migration).toContain('CREATE OR REPLACE FUNCTION public.crear_solicitud_viaje');
    expect(migration).toContain('RETURNS public.solicitudes_viaje');
    expect(migration).toContain('SECURITY DEFINER');
    expect(migration).toContain('SET search_path = pg_catalog, public, pg_temp');
  });

  it('conserva permisos y bloqueo de pausa', () => {
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.crear_solicitud_viaje');
    expect(migration).toContain('FROM PUBLIC, anon');
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION public.crear_solicitud_viaje');
    expect(migration).toContain("RAISE EXCEPTION 'PAUSA_CANCELACIONES_ACTIVA");
    expect(migration).toContain('pg_catalog.pg_advisory_xact_lock');
  });
});
