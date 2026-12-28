# NEMI – Verificación de privilegios efectivos R1 (Supabase local)

- **Audit ID:** `20261214T162500-r1-effective-privileges`
- **Fecha:** 2026-12-14 16:26 (-06:00)
- **Veredicto:** **BLOQUEADO_POR_ENTORNO**

## Entorno
- Docker Desktop no está en ejecución (el pipe `dockerDesktopLinuxEngine` no existe).
- Ningún puerto 54321/54322/54323/5432 en escucha. `psql` y `supabase` no están en PATH.
- `nemi-app/supabase/config.toml`: `project_id = "nemi-app"`, DB en el puerto 54322.
- No se inició Docker ni Supabase, no se aplicaron migraciones y no se hizo `db reset`, conforme a "no intentes corregir automáticamente el entorno".
- Evidencia: `evidence/audits/20261214T162500-r1-effective-privileges/logs/environment-check.log`.

## Resultado
- **No se consultó ningún catálogo ni se ejecutó ningún UPDATE.** Privilegios, RLS, triggers y escenarios R1.1–R1.10 quedan **sin verificar** (`NO_EJECUTADO`).
- La conclusión estática previa (R1 CONFIRMADO en `NEMI_MIGRATION_027_R1_R4_VERIFICATION.md`) **no queda validada empíricamente** y no se declara DESCARTADO ni confirmado en vivo.

## Consumidores frontend con UPDATE directo (análisis estático)
- `src/services/viaje.ts:190-191` (estado, transición solo validada en el cliente).
- `src/services/viaje.ts:205-206` (cancelación).
- `src/components/chofer/ViajeEnProgreso.tsx:86-87` (estado e inicio/fin).
- Pruebas que dependen de UPDATE directo: `tests/e2e/auth-local.spec.ts:731`, `tests/integration/auth-rls-real.test.ts:451`.
- La RPC canónica `cancel_service` (`010:348-376`) existe y no se usa desde el frontend. Brecha ya documentada en `NEMI_DECISION_LOG.md:174`.

## Corrección futura recomendada (si el diagnóstico en vivo confirma R1; no ejecutada)
RPC transaccional de transiciones con validación de actor y rol; máquina de estados con estados terminales; columnas inmutables (`pasajero_id`, `chofer_id`, `solicitud_id`, `turno_chofer_id`); restricción de UPDATE directo con permisos mínimos; migración incremental; actualización de `viaje.ts` y `ViajeEnProgreso.tsx`; pruebas de regresión. Reglas basadas en `region_id`, estado operativo, zonas, roles y relación con el servicio, sin condiciones por nombre de municipio.

## Evidencia faltante / acción propuesta
Ver `missing-evidence.md`. **ACCIÓN_PROPUESTA_NO_EJECUTADA:** iniciar Docker Desktop y Supabase local, y repetir esta verificación con `psql` (127.0.0.1:54322) usando transacciones `BEGIN … ROLLBACK` y fixtures sintéticos existentes.
