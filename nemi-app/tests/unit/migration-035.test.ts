import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationPath = resolve(process.cwd(), 'supabase/migrations/035_vehiculo_sin_placa.sql');
const migration = readFileSync(migrationPath, 'utf8');

describe('Migración 035 de vehículos sin placa', () => {
  it('permite placa y chasis nulos y exige un identificador en la tabla', () => {
    expect(migration).toContain('ALTER COLUMN placa DROP NOT NULL');
    expect(migration).toContain('ALTER COLUMN chasis DROP NOT NULL');
    expect(migration).toContain('vehiculos_identificador_check');
    expect(migration).toContain('numero_economico varchar(30)');
    expect(migration).toContain('color varchar(50)');
    expect(migration).toContain('vehiculos_placa_unique_idx');
    expect(migration).toContain('vehiculos_chasis_unique_idx');
    expect(migration).toContain('vehiculos_region_numero_economico_unique_idx');
    expect(migration).toContain('ON public.vehiculos (region_id, numero_economico)');
  });

  it('actualiza la RPC con campos opcionales, validación de foto/color y permisos restringidos', () => {
    expect(migration).toContain('DROP FUNCTION public.registrar_vehiculo_chofer(');
    expect(migration).toContain('p_numero_economico text DEFAULT NULL');
    expect(migration).toContain('p_color text DEFAULT NULL');
    expect(migration).toContain('SECURITY DEFINER');
    expect(migration).toContain('SET search_path = public, pg_temp');
    expect(migration).toContain("RAISE EXCEPTION 'Debes registrar una placa o un número económico'");
    expect(migration).toContain("RAISE EXCEPTION 'Escribe el color de la unidad (máximo 50 caracteres)'");
    expect(migration).toContain("RAISE EXCEPTION 'Agrega una foto de la unidad'");
    expect(migration).toContain('FROM PUBLIC, anon');
    expect(migration).toContain('TO authenticated');
  });

  it('conserva la asignación del vehículo y no hace obligatorios foto o color en filas históricas', () => {
    expect(migration).toContain('INSERT INTO public.asignaciones_vehiculo');
    expect(migration).not.toContain('ALTER COLUMN foto_unidad SET NOT NULL');
    expect(migration).not.toContain('ALTER COLUMN color SET NOT NULL');
  });
});
