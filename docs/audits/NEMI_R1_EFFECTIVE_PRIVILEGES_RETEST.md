# NEMI – Retest efectivo R1 (Supabase local)

Audit ID: `20261214T195500-r1-effective-retest`
Evidencia: `evidence/audits/20261214T195500-r1-effective-retest/`

## Resultado: R1 CONFIRMADO (severidad ALTA)

`authenticated` tiene UPDATE en las 44 columnas de `public.viajes`. La RLS solo filtra por fila y el trigger `viajes_proteger_snapshot` solo protege precio, snapshot y pago.

| Test | Actor | UPDATE | Resultado |
|---|---|---|---|
| R1.1 | pasajero dueño | estado asignado→en_camino | PERMITIDO |
| R1.2 | pasajero dueño | chofer_id NULL→chofer | PERMITIDO |
| R1.3 | chofer participante | pasajero_id→otro | PERMITIDO |
| R1.4 | pasajero ajeno | estado | RECHAZADO (RLS, 0 filas) |
| R1.5 | pasajero dueño | asignado→completado | PERMITIDO |
| R1.6 | pasajero dueño | cancelado→asignado | PERMITIDO |
| R1.7 | – | viaje completado | NO_EJECUTADO (sin fixture) |
| R1.8 | pasajero dueño | turno_chofer_id→turno ajeno | PERMITIDO |
| R1.9 | pasajero dueño | total_acordado | RECHAZADO (trigger) |
| R1.10 | pasajero dueño | pago_confirmado_pasajero_en | RECHAZADO (trigger) |

Conteo: 9 ejecutados, 6 permitidos, 3 rechazados, 1 no ejecutado.

Todos los tests corrieron en `BEGIN … ROLLBACK` sin deshabilitar RLS ni triggers. El hash md5 de `viajes` coincide antes y después (`90783b3b…`).

## Consumidores frontend
UPDATE directo en `viaje.ts:190-191`, `viaje.ts:205-206` y `ViajeEnProgreso.tsx:86-87`. Las RPC `cancel_service` y `confirmar_pago_viaje` existen pero no se usan para el estado.

## Corrección recomendada (sin SQL)
RPC de transición con validación de actor/rol y máquina de estados, estados terminales inmutables, columnas inmutables (`pasajero_id`, `chofer_id`, `turno_chofer_id`), UPDATE directo restringido o revocado, permisos mínimos, migración incremental, migrar los consumidores frontend y añadir tests de regresión.

## Veredicto
CONFIRMADO. Limitación: R1.7 no ejecutado.
