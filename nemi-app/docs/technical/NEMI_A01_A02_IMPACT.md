# NEMI — Impacto de la corrección A-01 y A-02

Migración: `nemi-app/supabase/migrations/030_cancel_service_terminal_orders_search_path.sql`.
Hallazgos de origen: `docs/audits/NEMI_MIGRATION_029_SECURITY_AUDIT.md`.

## Comportamiento anterior (029)

- **A-01:** en `cancel_service`, la rama `pedido` solo leía `region_id`. El rechazo de estado terminal existía únicamente para `viaje`. Un pedido `entregado` o `cancelado` pasaba al cálculo del contador, insertaba una fila atribuible en `cancelaciones` y podía activar la pausa de 24 h. El `UPDATE` posterior era un no-op por su guarda `estado NOT IN ('cancelado','entregado')`.
- **A-02:** `SET search_path TO 'public'` con objetos sin calificar y sin `pg_temp` explícito. Con la ruta implícita, `pg_temp` se busca primero para relaciones y tipos.

## Causa

- A-01: chequeo terminal incompleto (solo para viajes) y estado del pedido no leído.
- A-02: definición heredada de 010/028 sin endurecer.

## Riesgo

- A-01: cancelaciones falsas, contador inflado y pausa indebida contra un comercio.
- A-02: sombra de objetos por esquemas o tablas temporales. En el entorno local `anon` y `authenticated` no tienen `CREATE` sobre `public`, por lo que era un riesgo de defensa en profundidad y no una explotación demostrada.

## Corrección mínima

- La rama `pedido` lee `pedido.estado` bajo el mismo `FOR UPDATE OF pedido` y, tras la comprobación de región (un usuario ajeno sigue recibiendo "Servicio no encontrado o sin permisos" sin revelar el estado), rechaza `entregado` y `cancelado` con `El pedido ya no es cancelable`, antes de contar, insertar, pausar o actualizar.
- Orden preservado: autenticación, lock consultivo por usuario, idempotencia (misma key, usuario y servicio devuelve el resultado original), pausa vigente, bloqueo de fila y autorización, estado terminal, contador, inserción, actualización.
- `search_path = pg_catalog, pg_temp`, con todas las tablas calificadas como `public.*`, `auth.uid()` ya calificado y funciones del sistema como `pg_catalog.*`.

Estados terminales de `pedidos` (CHECK en `000_base_tables.sql`): `entregado` y `cancelado`. No existen otros. Viajes: `completado` y `cancelado`.

## Objetos afectados

Solo `public.cancel_service(uuid, varchar, varchar, boolean, varchar)`. Sin cambios en tablas, RLS, triggers, GRANT/REVOKE, otras funciones ni datos.

## Compatibilidad

Firma, tipo de retorno, contrato frontend, `p_atribuible` ignorado, regla 3/4/5, ventana de 30 días, pausa de 24 h, idempotencia, región, viajes, `revertir_cancelacion_atribuible` y `resolver_viaje_bloqueado` permanecen intactos. `CREATE OR REPLACE` conserva los privilegios existentes. Los pedidos activos siguen cancelándose en cualquier estado no terminal.

## Pruebas

`nemi-app/tests/integration/a01-a02-cancel-service.test.ts` (A01-01 a A01-16, A02-01 a A02-10) con JWT reales. `service_role` se usa solo para fixtures y verificación. Contra 029 fallaron 7 de 18 casos, y con 030 deben pasar todos.

## Reversión

Volver a aplicar la definición de `cancel_service` de 029 mediante una migración posterior. No hay datos que revertir.
