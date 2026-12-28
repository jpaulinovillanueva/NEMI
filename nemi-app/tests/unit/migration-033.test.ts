import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationPath = resolve(process.cwd(), 'supabase/migrations/033_block_trip_requests_during_active_pause.sql');
const migration = readFileSync(migrationPath, 'utf8');

describe('Contratos estáticos de migración 033', () => {
  it('C12 usa un identificador estable de pausa activo', () => {
    expect(migration).toContain('PAUSA_CANCELACIONES_ACTIVA');
    expect(migration).not.toContain('hasta %');
  });

  it('C13 endurece search_path y califica tablas', () => {
    expect(migration).toContain('SET search_path = pg_catalog, public, pg_temp');
    expect(migration).toContain('FROM public.cancelaciones');
    expect(migration).toContain('INSERT INTO public.solicitudes_viaje');
  });

  it('C14 conserva la firma y los permisos de la RPC', () => {
    expect(migration).toContain('CREATE OR REPLACE FUNCTION public.crear_solicitud_viaje');
    expect(migration).toContain('RETURNS public.solicitudes_viaje');
    expect(migration).toContain('SECURITY DEFINER');
    expect(migration).toContain('REVOKE ALL ON FUNCTION public.crear_solicitud_viaje');
    expect(migration).toContain('FROM PUBLIC, anon');
    expect(migration).toContain('GRANT EXECUTE ON FUNCTION public.crear_solicitud_viaje');
  });

  it('C15 conserva capacidad y precio por pasajero sin añadir tarifas', () => {
    expect(migration).toContain('v_max_passengers');
    expect(migration).toContain('p_plazas_ocupadas');
    expect(migration).not.toMatch(/comisi[oó]n|deuda/i);
  });

  it('C16 conserva la autorización regional', () => {
    expect(migration).toContain('v_profile.region_id IS DISTINCT FROM p_region_id');
    expect(migration).toContain('region_id = v_profile.region_id');
  });
});
