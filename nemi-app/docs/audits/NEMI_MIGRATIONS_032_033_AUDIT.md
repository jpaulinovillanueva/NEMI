# Auditoría previa de migraciones 032 y 033

Audit ID: `20261216T180100-migrations-032-033`
Fecha: 2026-12-16
Modo: solo lectura

## Alcance

Se auditaron las migraciones:

- `032_cancellation_revert_pause_recalc.sql`
- `033_block_trip_requests_during_active_pause.sql`

PostgreSQL local reporta 031 como la migración aplicada más reciente. 032 y 033 existen en archivos pero no constan en `supabase_migrations.schema_migrations`.

## Migración 032

Archivo completo auditado. Modifica tres funciones RPC sin crear tablas, modificar columnas ni ejecutar datos de migración:

- `revertir_cancelacion_atribuible(uuid, text)` en las líneas 8-118:
  recalcula cancelaciones vigentes, revierte una cancelación atribuible, levanta únicamente pausas vigentes cuando el contador queda por debajo de cinco y registra auditoría.
- `listar_viajes_bloqueados()` en las líneas 124-163:
  devuelve viajes activos con motivos de bloqueo a soporte de la misma región.
- `obtener_resumen_cancelaciones(uuid)` en las líneas 170-249:
  añade `pausa_levantada_reciente` y conserva las columnas RPC anteriores.

No contiene `CREATE TABLE`, `ALTER TABLE`, `CREATE TRIGGER`, DDL destructivo, tablas nuevas, cambios de RLS ni manipulación directa de datos históricos durante la migración.

## Migración 033

Archivo completo auditado. Redefine únicamente `crear_solicitud_viaje(...)` y vuelve a establecer permisos EXECUTE.

La función conserva firma, retorno, región, capacidad, rutas, zonas, idempotencia y precio existente. Antes del `INSERT`, consulta la fila más reciente de `cancelaciones` para el usuario autenticado y rechaza si tiene `pausa_hasta > now()`, `pausa_desde` no nula y `revertida = false`.

La fecha vencida permite continuar. La reversión por soporte establecida por 032 pone `pausa_hasta = now()` o marca `revertida = true`, por lo que la consulta deja de considerar la pausa activa.

## Compatibilidad 032 -> 033

033 no requiere objetos creados por 032: utiliza tablas y columnas existentes desde migraciones anteriores. Puede aplicarse independientemente en términos estáticos, pero el orden recomendado es 032 -> 033 porque 032 estableció el mecanismo completo de reversión y lectura de pausa.

Ambas migraciones redefinen funciones sin conflictos de nombre cuando se aplican en el orden correcto.

## Hallazgos

### Alto

- 033 no usa el mismo bloqueo de usuario que `cancel_service` ni 032. Una quinta cancelación y una solicitud pueden ejecutarse concurrentemente; ambos pueden llegar a completar antes de que el otro observe la pausa comprometida.

### Medio

- 033 usa `P0001` para la pausa activa y el mensaje contiene el motivo. `P0001` es un código genérico y podría ser ambiguo si el frontend o una infraestructura la clasifica solamente por código.
- 033 conserva `SECURITY DEFINER` con `SET search_path = public, pg_temp`, aunque todas las tablas críticas están calificadas. Para seguridad endurecida, conviene incluir `pg_catalog` y calificar también funciones auxiliares.
- 033 verifica pausa antes de resolver o devolver una solicitud idempotente previa. Una repetición de una clave válida creada antes de imponer la pausa será rechazada durante la pausa, en lugar de devolver el registro existente.

### Seguridad

- No se observan deshabilitaciones de RLS.
- No se observan grants a `anon`.
- 032 y 033 conservan permisos para `authenticated` y rechazan `PUBLIC`/`anon`.
- No se observan cambios de región por municipio.
- No se observan cambios de regla 3/4/5, ventana de 30 días ni duración de 24 horas.
- No se observan comisiones, deuda ni precios durante estas migraciones.

## Datos históricos

Clasificación: `COMPATIBLE_CON_CONDICIONES`.

Las migraciones no ejecutan cambios masivos ni eliminan filas. 032 cambia filas solo cuando se llama su RPC de reversión. 033 no modifica datos de solicitudes durante su ejecución y agrega una validación antes de nuevas inserciones.

Las condiciones son corregir o aceptar explícitamente la carrera concurrente y confirmar por pruebas que `P0001` no se confunde con otro error.

## Veredicto individual

- 032: `APTA_PARA_APLICACION_LOCAL`.
- 033: `REQUIERE_CORRECCIONES`.

## Condiciones antes de aplicar

1. Confirmar una regla de concurrencia compartida entre cancelaciones y creación de solicitudes.
2. Confirmar el identificador de dominio estable esperado por el frontend.
3. Confirmar que las repeticiones idempotentes creadas antes de la pausa deben seguir siendo reutilizables.
4. Después de aplicar 032 -> 033, ejecutar validación funcional contra PostgreSQL local.

## Veredicto general

`REQUIEREN_CORRECCIONES`
