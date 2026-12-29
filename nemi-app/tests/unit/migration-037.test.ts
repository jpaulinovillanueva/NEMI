import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const migration = readFileSync(
  resolve(process.cwd(), 'supabase/migrations/037_mandados.sql'),
  'utf8',
);
const mandadosTable = migration.match(/CREATE TABLE public\.mandados \(([\s\S]*?)\n\);/)?.[1] ?? '';

describe('Migración 037 de mandados', () => {
  it('define las tres formas, pagos separados, idempotencia y ubicaciones sin teléfono del cliente', () => {
    expect(mandadosTable).toContain("'solo_llevar', 'compra_adelanto', 'compra_chofer'");
    expect(mandadosTable).toContain('precio_mandado numeric(10, 2)');
    expect(mandadosTable).toContain('pago_mercancia_metodo text');
    expect(mandadosTable).toContain('monto_mercancia_estimado');
    expect(mandadosTable).toContain('monto_mercancia_confirmado');
    expect(mandadosTable).toContain('monto_adelantado');
    expect(mandadosTable).toContain('cambio_entregado');
    expect(mandadosTable).toContain('UNIQUE (cliente_id, idempotency_key)');
    expect(mandadosTable).not.toContain('telefono');
  });

  it('semilla de configuración por región operativa sin valores territoriales fijos', () => {
    expect(migration).toContain('CREATE TABLE public.configuracion_mandados_regional');
    expect(migration).toContain('permitir_compra_adelanto');
    expect(migration).toContain('permitir_compra_chofer');
    expect(migration).toContain('permitir_transferencia_comercio');
    expect(migration).toContain('monto_maximo_compra_chofer numeric(10, 2)');
    expect(migration).toContain('WHERE region.activo AND region.operativa');
    expect(migration).toContain('ON CONFLICT (region_id) DO NOTHING');
    expect(migration).not.toMatch(/Jonacatepec|Tepoztl[aá]n/i);
  });

  it('limita mutaciones a RPCs, aplica RLS y protege el único servicio activo del chofer', () => {
    expect(migration).toContain('ALTER TABLE public.mandados ENABLE ROW LEVEL SECURITY');
    expect(migration).toContain('REVOKE ALL ON public.mandados FROM PUBLIC, anon, authenticated');
    expect(migration).toContain('GRANT SELECT ON public.mandados TO authenticated');
    expect(migration).toContain('FOR UPDATE');
    expect(migration).toContain('pg_advisory_xact_lock');
    expect(migration).toContain('viajes_bloquear_servicio_activo_duplicado');
    expect(migration).toContain('mandados_generar_comision_entregado_pagado');
    expect(migration).toContain("'mandado', NEW.id, NEW.entregado_en");
    expect(migration).toContain('percentile_cont(0.5)');
    expect(migration).toContain('count(*) >= 10');
  });
});
