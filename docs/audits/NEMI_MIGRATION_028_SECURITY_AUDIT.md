# NEMI — Auditoría independiente de seguridad, migración 028

- Audit ID: `20261214T210500-migration-028-audit`
- Modo: solo lectura estática (sin SQL, sin pruebas, sin Docker/CLI, sin cambios productivos).
- Migración: `nemi-app/supabase/migrations/028_viajes_transition_hardening.sql` (419 líneas, leída completa).
- Alcance: R1 y dependencias directas (027, 010, consumidores `viaje.ts`, `ViajeEnProgreso.tsx`, pruebas R1, run `20261214T201500-r1-remediation`).
- Veredicto: **REQUIERE_CORRECCIONES** (sin hallazgos críticos; el cierre de R1 por UPDATE/DELETE directo es sólido estáticamente).

## 1. Inventario SQL de 028

| Objeto | Tipo | Línea | Notas |
|---|---|---|---|
| `proteger_transiciones_viaje()` | función trigger, SECURITY INVOKER, `search_path=public,pg_temp` | 23 | Máquina de estados + bloqueo de columnas para `anon`/`authenticated` |
| `viajes_proteger_transiciones` | trigger BEFORE UPDATE FOR EACH ROW | 60-63 | DROP IF EXISTS + CREATE |
| `transicionar_estado_viaje(uuid,text,text)` | RPC SECURITY DEFINER, `search_path=public,pg_temp` | 68 | `FOR UPDATE` (95); REVOKE PUBLIC/anon, GRANT authenticated (166-167) |
| `cancel_service(uuid,varchar,varchar,boolean,varchar)` | CREATE OR REPLACE SECURITY DEFINER, `search_path='public'` | 172 | Rechazo de terminal (305-310) |
| `confirmar_pago_viaje(uuid)` | CREATE OR REPLACE SECURITY DEFINER | 369 | `IS DISTINCT FROM 'pasajero_v1'` (387) |
| REVOKE UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES | privilegios | 419 | FROM PUBLIC, anon, authenticated |

No hay DO, DROP FUNCTION, ALTER TABLE, CREATE/DROP POLICY ni GRANT de tabla. RLS no se toca. El trigger `viajes_proteger_snapshot` de 027 y `trigger_snapshot_tarifa_on_viaje_create` se conservan.

## 2. Privilegios y RLS (estático)

- Revoca UPDATE/DELETE de tabla a `authenticated`, `anon`, PUBLIC. No hay GRANT UPDATE por columna en ninguna migración (grep sobre `supabase/`), por lo que el REVOKE de tabla es suficiente estáticamente. 027:2035 ya revocaba INSERT.
- Privilegios efectivos: la evidencia del run reporta (por consulta) solo SELECT para anon/authenticated y 0 columnas con UPDATE tras `db reset`. Es **PRUEBA_REPORTADA**, no verificada por este auditor.
- La política `viajes_update_participant_or_regional_support` (027) subsiste, inerte sin privilegio; si alguien restituye GRANT UPDATE, el trigger sigue bloqueando columnas sensibles, pero columnas no listadas (tarifas, pagos, calificaciones) quedarían gobernadas solo por RLS y por el trigger de snapshot de 027.
- `service_role` conserva UPDATE; la máquina de estados le aplica, el bloqueo de columnas no.
- EXECUTE: `transicionar_estado_viaje` correcto (anon revocado explícitamente). `cancel_service` solo revoca PUBLIC (010:376-378); en Supabase los default privileges pueden dar EXECUTE a `anon` (no verificable estáticamente). Sin sesión devuelve `exito=false` 'No autenticado'.

## 3. transicionar_estado_viaje

Controles: `auth.uid()` obligatorio (28000), validación de estado destino, `SELECT … FOR UPDATE`, chofer por `choferes.perfil_id`, chofer == `viajes.chofer_id`, región del chofer == `viajes.region_id` (si no es NULL), idempotencia con retorno antes de auditar, matriz de transiciones duplicada del trigger, razón obligatoria en cancelación, turno vigente propio salvo cancelación, UPDATE con timestamps, auditoría solo en cambio real.

| Esc. | Resultado esperado | Protección | Prueba existente | Ejecución |
|---|---|---|---|---|
| T1 chofer válido | éxito | RPC 95-163 | auth-rls-real R1 (598-601) | reportada exit 0 (run 201500) |
| T2 pasajero | 42501 | 106-109 | R1 línea 570 | reportada |
| T3 chofer ajeno | 42501 | 110-113 | R1 línea 574 | reportada |
| T4 turno inválido | 42501 | 135-141 | **ninguna** | sin evidencia |
| T5 otra región | 42501 | 110-113 | R1 línea 572 usa un **pasajero**, no un chofer de otra región | evidencia insuficiente |
| T6 salto | 22023 | 120-127 + trigger | R1 línea 576 | reportada |
| T7 reabrir cancelado | 22023 | 120-127 + trigger | R1 línea 637 | reportada |
| T8 reabrir completado | 22023 | idem | R1 línea 607 (cancelar completado) | reportada |
| T9 repetir | idempotente, 1 auditoría | 116-118 | R1 líneas 590-596 | reportada |
| T10 concurrencia | serializa por lock | `FOR UPDATE` 95 | R1 línea 585: dos llamadas **idénticas**, mismo actor | parcial |

## 4. Trigger `viajes_proteger_transiciones`

- Máquina de estados para todos los roles; bloqueo de 10 columnas para `anon`/`authenticated` (current_user).
- En funciones SECURITY DEFINER `current_user` es el propietario; las rutas confiables pasan. Un rol normal no puede deshabilitarlo (requiere propietario).
- `UPDATE` sin cambio de estado no se valida (incluye idempotencia). FK `ON DELETE SET NULL` sobre `turno_chofer_id` corre como propietario: no es bloqueado.
- Columnas no protegidas por el trigger: `region_id`, `tarifa_*`, `total_acordado`, pagos, calificaciones, origen/destino. Hoy dependen del REVOKE y del trigger de snapshot de 027. No es defecto actual.
- Matriz de estados coincide con el CHECK real de `000_base_tables.sql:150` (asignado, en_camino, llegue, iniciado, completado, cancelado); completado y cancelado son terminales.

## 5. cancel_service

- Se rechaza cancelar viaje terminal sin insertar en `cancelaciones` (305-310) tras el bloqueo `FOR UPDATE OF viaje` (273); el UPDATE final repite el guard de estado.
- Solo pasajero (JOIN `pasajeros.perfil_id`); región derivada del perfil del pasajero.
- Orden: idempotencia → pausa → lookup → terminal. Una cuenta pausada recibe 'Cuenta en pausa temporal' antes que 'ya no es cancelable' (aceptable).
- **Hallazgo F-01:** `p_atribuible` y `p_motivo` los controla el cliente; un pasajero pasa `false` y evita contador 3/4/5 y pausa de 24 h. La prueba R1 (línea ~631) lo usa con éxito. Preexistente (010) pero reintroducido en 028 sin corregir.
- La cancelación del chofer vía RPC no inserta en `cancelaciones` ni aplica contador/pausa.

## 6. confirmar_pago_viaje

- Actor: pasajero o chofer del viaje; otro → 42501. Requiere `estado='completado'` y `regla_precio_version='pasajero_v1'`.
- Cambio 028: antes (027:1409) `NULL <> 'pasajero_v1'` era NULL y un viaje legado completado **sí** podía confirmar pago; ahora se rechaza (22023). El mensaje original indicaba la intención de excluir legados, pero es un cambio de comportamiento no listado en el encabezado de 028 (el encabezado enumera 4 cambios; falta 3b) ni en su documento de impacto como excepción de compatibilidad.
- Sin consumidor frontend. Idempotente por `coalesce`. UPDATE como propietario: no activa el bloqueo de columnas.

## 7. Funciones antiguas que escriben `viajes`

Grep sobre `supabase/`: UPDATE en `cancel_service` (010→028), `confirmar_pago_viaje` (027→028) y la nueva RPC. INSERT en 022:112 y 027:1283 (inserción; INSERT revocado a clientes). No hay DELETE FROM viajes. Todas pasan por la máquina de estados del trigger. No se halló función que evite la máquina (el trigger aplica también al propietario). Limitación: no se inspeccionaron funciones definidas dinámicamente o fuera de `supabase/migrations`.

## 8. Frontend

- `ViajeEnProgreso.tsx:72`: RPC `transicionar_estado_viaje` con `p_viaje_id`, `p_nuevo_estado`; sin actor ni región enviados.
- `viaje.ts:189,202,212`: RPC y `cancel_service`; sin UPDATE/DELETE directo sobre viajes en `src/`. Los demás `from('viajes')` (CalificarPasajero, CerrarTurno, CalificacionChofer, Dashboard, HistorialChofer, MisViajes, soporte.ts) son lecturas según el grep; `services/sync.ts:59,62` aplica `update/delete` genérico por `item.tabla` (cola offline): sin uso con `viajes` evidenciado, pero la tabla es dato de cola (RIESGO_ESTÁTICO bajo; fallaría por permisos).
- `actualizarEstadoViaje` duplica la matriz en cliente (`TRANSICIONES_VIAJE`); inocuo, riesgo de divergencia.
- `cancelarViaje('pasajero')` envía `p_atribuible: true` fijo (UI correcta, pero el backend no lo impone: F-01).
- Chofer cancelación y confirmar pago sin consumidor UI.

## 9. Pruebas (clasificación)

| Tipo | Archivo | Estado |
|---|---|---|
| RLS/RPC con JWT | `tests/integration/auth-rls-real.test.ts` “R1: …” | reportada exit 0 |
| Unit | `tests/unit/services/viaje.test.ts` (150,187), `chofer-pages.test.tsx:375` | reportada exit 0 (tras corrección) |
| E2E | `auth-local.spec.ts:731` (solo limpieza vía RPC) | no valida R1 |
| SQL | `tests/sql/*` | **sin pruebas de 028** |
| SQL manual ROLLBACK | `evidence/runs/20261214T201500-r1-remediation/logs/sec-*.log` | ejecución del agente, no reproducible por script |

Limitaciones: los ataques directos aceptan “error o 0 filas” (mitigado por la comparación de estado `toEqual(before)`); sin pruebas T4, T5 real, cancel vs avance concurrente, `cancel_service` vs RPC, pago por no participante, viaje legado `NULL` en pago, ni chofer con turno finalizado. Coverage y offline no se cuentan como pruebas nuevas.

## 10. Compatibilidad histórica

| Caso | Clasificación |
|---|---|
| Viajes 027 (`pasajero_v1`) | COMPATIBLE |
| Pago de viaje legado (NULL) | COMPATIBLE_CON_CONDICIONES (ahora rechazado; cambio de comportamiento) |
| Viaje en curso con `turno_chofer_id` NULL (000:137 `ON DELETE SET NULL`) | RIESGO_DE_REGRESIÓN: el chofer no puede avanzar (solo cancelar) |
| Viaje con `region_id` NULL | COMPATIBLE (se omite la región; ver F-04) |
| Cancelaciones históricas | COMPATIBLE |
| Datos reales anteriores a 027 en entornos no locales | EVIDENCIA_INSUFICIENTE |

## 11. Hallazgos

| ID | Sev. | Tipo | Ubicación | Resumen |
|---|---|---|---|---|
| F-01 | MEDIA | DEFECTO_CONFIRMADO_POR_CÓDIGO | 028:176, 319, 333 | `p_atribuible` controlado por cliente evita contador/pausa; derivarlo en servidor. Prueba: pasajero con `false` no debe evadir contador. |
| F-02 | MEDIA | RIESGO_ESTÁTICO | 028:135-141 | Viaje con `turno_chofer_id` NULL o turno finalizado queda atascado; no hay salida de soporte/admin. Definir RPC excepcional y política. |
| F-03 | MEDIA | EVIDENCIA_INSUFICIENTE | tests | T4, T5 (chofer de otra región), concurrencia cancel/avance y `cancel_service`/RPC, pago de no participante y legado NULL sin prueba. |
| F-04 | BAJA | RIESGO_ESTÁTICO | 028:110-113 | `region_id` NULL omite el control de región. |
| F-05 | BAJA | RIESGO_ESTÁTICO | 028:95 | `FOR UPDATE` antes de autorizar: cualquier autenticado puede bloquear brevemente un viaje ajeno al invocar la RPC; mover la comprobación de rol antes o usar el lock tras validar actor. |
| F-06 | BAJA | RIESGO_ESTÁTICO | 028:182 | `cancel_service` con `search_path='public'` sin `pg_temp`; EXECUTE a `anon` por default privileges no verificado. |
| F-07 | BAJA | RIESGO_ESTÁTICO | 028:116 | Cancelación del chofer no cuenta en `cancelaciones` ni pausa; confirmar si es regla de negocio. |
| F-08 | INFORMATIVA | PRUEBA_REPORTADA | 028:419 | Privilegios efectivos solo por evidencia del run; reverificar tras aplicar 028 en cualquier entorno. |
| F-09 | INFORMATIVA | — | 028:1-17 | El encabezado omite el cambio 3b de `confirmar_pago_viaje`. |
| F-10 | INFORMATIVA | — | 027 política UPDATE | Política UPDATE inerte; considerar eliminarla en una migración futura. |

## 12. Acciones recomendadas (no ejecutadas)

Corregir F-01; definir excepción soporte/admin (F-02); añadir pruebas SQL/JWT de F-03; validar privilegios efectivos tras reset; documentar 3b.

## 13. Confirmaciones

028 leída completa; no se ejecutó SQL, pruebas, build, Docker ni CLI; no se modificó código, migraciones ni CHANGELOG; solo se crearon archivos de auditoría.
