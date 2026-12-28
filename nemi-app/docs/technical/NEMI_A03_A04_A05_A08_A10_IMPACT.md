# Impacto A-03, A-04, A-05, A-08 y A-10

Run: `20261215T174506-a03-a04-a05-a08-a10`. Migración nueva: `031_cancellation_idempotency_summary_anon_execute.sql`. Las migraciones 027–030 no se modificaron.

## A-03 — Contador vigente vs. histórico
- **Comportamiento previo:** `numero_en_30d` y `nivel` se guardan al crear la cancelación y no cambian al revertir otra; podían leerse como estado actual.
- **Causa:** son columnas históricas; no existía una lectura del estado vigente.
- **Corrección mínima:** RPC `obtener_resumen_cancelaciones(p_usuario_id uuid DEFAULT NULL)` (STABLE, SECURITY DEFINER, `search_path = pg_catalog, pg_temp`). Cuenta `atribuible AND NOT revertida` en 30 días. Propio o soporte de la misma región; otro caso → 42501. anon/PUBLIC sin EXECUTE. Columnas marcadas como históricas con `COMMENT`.
- **Compatibilidad:** sin cambios de esquema ni de datos; ningún consumidor del frontend usa esas columnas.
- **Decisión humana pendiente:** revertir una cancelación anterior baja el contador vigente pero **no levanta una pausa ya emitida**; revertir la que originó la pausa sí. Cambiarlo altera la semántica de pausa y requiere autorización.
- **Rollback:** `DROP FUNCTION public.obtener_resumen_cancelaciones(uuid)`.

## A-04 — Viaje sin chofer
`resolver_viaje_bloqueado` ya clasifica `chofer_id IS NULL` como `sin_chofer`. Sin cambio de SQL; solo pruebas (soporte regional, otra región, pasajero/chofer, precio y participantes conservados, auditoría).

## A-05 — `idempotency_key`
- **Previo:** reutilizar una clave de otro usuario/operación producía un 23505 crudo; claves vacías o >255 no se validaban.
- **Corrección:** `cancel_service` (misma firma y contrato) valida la clave (no vacía, ≤255), detecta conflicto por clave ajena y captura `unique_violation` en concurrencia. Devuelve `exito=false`, `nivel='error'` y mensajes estables: `Clave de idempotencia inválida` / `Clave de idempotencia en conflicto`, sin SQLERRM, índice ni datos ajenos.
- **Sin cambios:** índice único, CHECK de `quien_cancelo`, reglas 3/4/5, ventana de 30 días, pausa de 24 h. El frontend ya muestra `mensaje`; sin cambio.
- **Rollback:** reaplicar el cuerpo de `cancel_service` de 030.

## A-08 — Actor administrativo
Sin cambio de función ni de CHECK. `quien_cancelo` NULL junto con una fila `auditoria` (`accion='viaje_resuelto_bloqueado'`, `tabla='viajes'`, `registro_id`=viaje) significa cancelación administrativa de soporte regional; el actor es `auditoria.perfil_id`. Documentado con `COMMENT ON COLUMN`.

## A-10 — EXECUTE de `cancel_service`
- **Previo:** anon tenía EXECUTE por los default privileges de Supabase.
- **Corrección:** `REVOKE EXECUTE ... FROM PUBLIC, anon`; authenticated y service_role conservan acceso. Una sola sobrecarga. Los llamadores del frontend son autenticados.
- **Rollback:** `GRANT EXECUTE ON FUNCTION public.cancel_service(uuid,varchar,varchar,boolean,varchar) TO anon` (no recomendado).

## Pruebas
`tests/integration/a03-a10-cancellation-integrity.test.ts` (21 casos; 13 fallaban contra 030, todos pasan con 031).
