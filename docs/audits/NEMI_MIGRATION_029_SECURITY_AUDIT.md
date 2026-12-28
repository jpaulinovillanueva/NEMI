# NEMI — Auditoría independiente de seguridad, migración 029

Audit ID: `20261214T220500-migration-029-audit`
Modo: solo lectura (sin SQL, sin pruebas, sin Docker/CLI, sin cambios a código). Base: código, SQL, pruebas y evidencia existentes.
Migración auditada: `nemi-app/supabase/migrations/029_cancellation_attribution_blocked_trip_recovery.sql` (382 líneas, leída completa).

## Veredicto: REQUIERE_CORRECCIONES

F-01, F-02 y F-03 de 028 están resueltos en lo esencial (atribución en servidor, RPC de soporte regional auditadas, pruebas JWT nuevas). Persisten defectos menores/medios (rama `pedido`, UX y consumidor de soporte ausentes, evidencia débil). No hay hallazgos CRÍTICOS ni ALTOS.

## 1. Inventario SQL de 029

| Objeto | Tipo | Líneas | Permisos | Notas |
|---|---|---|---|---|
| `public.cancel_service(uuid,varchar,varchar,boolean,varchar)` | CREATE OR REPLACE, SECURITY DEFINER, `search_path='public'` | 17-206 | sin cambios (010:376-378: REVOKE PUBLIC, GRANT authenticated) | misma firma; `p_atribuible` no se lee |
| `public.revertir_cancelacion_atribuible(uuid,text)` | nueva, DEFINER, `public, pg_temp` | 211-275 | REVOKE PUBLIC/anon, GRANT authenticated (277-278) | soporte regional |
| `public.resolver_viaje_bloqueado(uuid,text)` | nueva, DEFINER, `public, pg_temp` | 283-379 | REVOKE PUBLIC/anon, GRANT authenticated (381-382) | soporte regional |

Sin DROP, TRIGGER, ALTER TABLE, POLICY, DO, SQL dinámico ni DELETE. UPDATE solo en `cancelaciones` (revertida) y `viajes`/`pedidos` (estado). INSERT en `cancelaciones` y `auditoria`.

## 2. cancel_service y atribución (F-01)

Cadena cliente → RPC → `cancelaciones` → contador → pausa:
- **F01-A/B:** `p_atribuible` no aparece en el cuerpo; el contador (≈l.160-166) cuenta `atribuible = true AND revertida = false` en 30 días móviles con `now()` del servidor y el INSERT fija `atribuible=true` (≈l.178). Ignorado en todos los caminos, incluido el idempotente. **Demostrado por SQL.**
- **F01-C:** el motivo solo se almacena; no concede exención.
- **F01-D:** idempotencia por `idempotency_key` + usuario + servicio, bajo `pg_advisory_xact_lock` por usuario (l.53). Ver A-05 (colisión entre usuarios).
- **F01-E:** el lock asesor serializa por usuario; `FOR UPDATE OF viaje` (l.118). Sin riesgo de doble contador por usuario. Interbloqueo improbable (lock asesor primero, luego fila). Probado además por prueba reportada.
- **F01-F:** viaje terminal rechazado (l.148) **sin** insertar cancelación. **Pedido: NO** (A-01).
- **F01-G:** pausa activa (no revertida) rechaza antes de tocar el servicio (l.90-104).
- **F01-H:** ventana `creado_en >= now() - 30 days`. Correcta; probada en `cancelations.test.ts` (prueba anterior).
- **F01-I/J:** actor siempre `auth.uid()`; viaje se une a `pasajeros.perfil_id = auth.uid()`; la región se deriva del perfil, no de parámetros. Cancelar viaje ajeno devuelve "no encontrado o sin permisos". Sin prueba dedicada en la suite nueva (EVIDENCIA_INSUFICIENTE para JWT; la lógica es estática).

## 3. Reversión (`revertir_cancelacion_atribuible`)
- Exige `auth.uid()`, perfil `soporte` con `region_id` no nulo, motivo 1-255, y filtra `cancelaciones.region_id = región del actor` (otra región/inexistente → `P0002`, sin distinguir). `FOR UPDATE`; si ya `revertida` devuelve la fila sin auditar. Actualiza solo `revertida` y `actualizado_en`; sin borrado físico. Auditoría con actor, región, usuario, clasificación anterior/nueva, motivo.
- Concurrencia: el `FOR UPDATE` serializa; la segunda llamada ve `revertida=true`. Doble auditoría imposible. Probado (reportado).
- Efecto en pausa: revertir la fila que originó la pausa la levanta (el chequeo filtra `revertida=false`). Revertir una cancelación antigua **no** modifica una pausa generada por una posterior (comportamiento correcto). `numero_en_30d` almacenado de filas posteriores queda histórico (A-03).
- Pasajero/chofer → 42501; usuario sin perfil → 42501; soporte sin región → 42501 (por código; prueba solo cubre pasajero/chofer/comercio/otra región/anon/motivo).

## 4. Recuperación (`resolver_viaje_bloqueado`)
- Autorización idéntica (soporte regional); región NULL del viaje → `P0002`. `FOR UPDATE` (l.317). Estados elegibles asignado/en_camino/llegue/iniciado; bloqueo: `sin_chofer`, `turno_nulo`, `turno_inexistente`, `turno_inconsistente`, `turno_finalizado`; viaje sano → 22023; terminal → 22023.
- Resultado: solo cancelación administrativa. No completa, no cobra, no reabre, no toca snapshot, precio, participantes, turno ni pago, no genera penalización (no escribe en `cancelaciones`), no crea incidencia. Auditoría con actor, región, estados, causa y razón. Pasa el trigger de 028 por ser DEFINER y transición válida.
- Idempotencia: `estado='cancelado'` + auditoría previa → devuelve la fila. Una cancelación administrativa y otra de otra vía no se confunden (requiere la auditoría).
- F02-K/L: no hay parámetros de precio/participantes; imposible por contrato.
- Cobertura de pruebas: turno nulo/finalizado/ajeno, sano, terminales, otra región, sin región, no autorizados, razón vacía y concurrencia. No cubiertos: `sin_chofer`, `turno_inexistente` (inalcanzable por FK).

## 5. Permisos EXECUTE
- Nuevas RPC: `anon` y PUBLIC revocados explícitamente. Sin sobrecargas.
- `cancel_service`: **el EXECUTE para `anon` no proviene de las migraciones** (010:376-378 hace REVOKE PUBLIC y GRANT solo a authenticated; no hay `ALTER DEFAULT PRIVILEGES` en el repo). Proviene de los privilegios por defecto de Supabase local (reportado por `has_function_privilege` en el run anterior; no verificado en esta auditoría por prohibición de SQL). La función sale con "No autenticado" si `auth.uid()` es NULL, antes de cualquier lectura o escritura → sin fuga ni efectos laterales demostrables. No es necesario para el producto. Corrección mínima futura: `REVOKE EXECUTE … FROM anon` en una migración nueva (no se declara vulnerabilidad explotable).

## 6. RLS
Sin cambios. `cancelaciones` sin política UPDATE/DELETE; `viajes` sin UPDATE/DELETE para clientes (028). 029 no añade vías de UPDATE para clientes; las únicas vías nuevas son las dos RPC con control de rol y región.

## 7. Compatibilidad con 027/028: COMPATIBLE_CON_CONDICIONES
Conserva máquina de estados y trigger (cancelación DEFINER válida desde estados operativos), snapshot, participantes y R1. Firmas intactas. Condiciones: cambio de comportamiento intencional de `p_atribuible=false`; rama `pedido` (A-01); `quien_cancelo` NULL en viajes resueltos por soporte (consumidores que lo asuman no nulo); viajes sin región solo recuperables por intervención manual.

## 8. Frontend
- `viaje.ts:212` y `SolicitudCancelacion.tsx:50` ya no envían `p_atribuible`; firma coincide; no calculan contador ni pausa; sin UPDATE directo a `viajes`; doble envío evitado (`cargando` reemplaza la vista, y la llave idempotente es estable por montaje).
- Fallos: el mensaje de error PostgreSQL se muestra crudo (`Error al cancelar viaje: ${detalleError}`) y, en éxito, no se muestra aviso/advertencia/pausa del backend (navega directo). El texto fijo "5 cancelaciones… 24 horas" es informativo duplicado (A-06).
- Recuperación/reversión: **no hay consumidor ni pantalla** (`src/components/soporte/*`, `soporte.ts` no las usan). Faltan: UI protegida por rol/región, confirmación con motivo, traducción de errores.

## 9. Pruebas F-03 (`tests/integration/f01-f03-viajes-hardening.test.ts`)
16 casos reales (JWT vía `getTestClient`; service_role solo para fixtures y verificación de estado): líneas 141, 155, 165, 173, 188, 199, 229, 257 (×3), 289, 315, 327, 341, 360, 378.
Cubiertos: p_atribuible=false, quinta/pausa 24 h, reversión regional, turno nulo/finalizado/inconsistente, sano, terminal, actor ajeno, concurrencia, pago ajeno, pago legado NULL, snapshot.
**No existen:** F03-14 región no operativa; región NULL en la RPC normal (F-04); `sin_chofer`; soporte sin región/sin perfil; cancelación de viaje ajeno en JWT; pedido terminal. No se cuentan coverage ni offline como pruebas nuevas. Los resultados (16/16, 114 integración) son **PRUEBA_REPORTADA** (logs existentes en `logs/val-integration.log`), no re-ejecutados.

## 10. Evidencia del run `20261214T212733-f01-f02-f03-correction`
- ENCONTRADO: environment, changed-files, validation-summary, migration-summary, f01-attribution-before-after, f02-recovery-design, f02-security-results, f03-test-matrix, rls-before-after, rpc-permissions, concurrency-results, historical-compatibility, frontend-consumers, missing-evidence.md, logs (12 val-*.log + DONE.txt), commit.txt, git-diff-final.patch.
- INCOMPLETO: `git-status-before.txt` se capturó **después** de crear 029; `files-before/after.txt` son copias de git-status, no inventarios de archivos; el patch omite archivos nuevos (029, prueba, doc); `rpc-permissions.json` no tiene estado "antes" medido; los logs de los dos intentos fallidos de la prueba nueva **no se conservaron** (solo narrativa en validation-summary); los JSON `f02-security-results`, `concurrency-results`, `rls-before-after` son resúmenes narrativos, no salidas de comandos.
- No se regeneró nada.

## 11. Hallazgos

| ID | Sev. | Tipo | Ubicación | Resumen |
|---|---|---|---|---|
| A-01 | MEDIA | DEFECTO_CONFIRMADO_POR_CÓDIGO | 029:119-126, 148, 191-194 | Rama `pedido` sin rechazo de estado terminal: cancelar un pedido `entregado`/`cancelado` inserta cancelación atribuible, cuenta para 3/4/5 y puede pausar; el UPDATE posterior no cambia nada. |
| A-02 | BAJA | RIESGO_ESTÁTICO | 029:27 (heredado 028) | `cancel_service` DEFINER con `search_path='public'` sin `pg_temp` (F-06 persiste); objetos sin calificar esquema. |
| A-03 | BAJA | RIESGO_ESTÁTICO | 029:241-262 | Reversión no valida tipo/antigüedad/`atribuible`; `numero_en_30d`/`nivel` de filas posteriores quedan obsoletos; revertir la quinta y cancelar de nuevo produce otra pausa de inmediato (4 vigentes +1 = 5). Semántica a definir. |
| A-04 | BAJA | RIESGO_ESTÁTICO | 029:334 | Viaje activo con `chofer_id` NULL se clasifica `sin_chofer` y es cancelable por soporte; sin prueba. |
| A-05 | BAJA | RIESGO_ESTÁTICO | 010:99 + 029:58-70 | `idempotency_key` es único global; la búsqueda se limita a usuario/servicio. Una llave de otro usuario provoca violación de unicidad cruda (23505), revelando existencia de la llave. |
| A-06 | MEDIA | RIESGO_ESTÁTICO | SolicitudCancelacion.tsx:50-95 | UI muestra errores PostgreSQL crudos y no comunica aviso/advertencia/pausa devueltos; sin nivel informado al usuario. |
| A-07 | MEDIA | EVIDENCIA_INSUFICIENTE | `src/components/soporte/*` | RPC de recuperación y reversión sin consumidor ni UI: operativamente inalcanzables salvo RPC manual. |
| A-08 | BAJA | RIESGO_ESTÁTICO | 028/029 `quien_cancelo` | Viajes resueltos por soporte quedan con `quien_cancelo` NULL y solo se distinguen por prefijo de razón/auditoría. |
| A-09 | BAJA | EVIDENCIA_INSUFICIENTE | evidence del run | Evidencia previa a la corrección no capturada, intentos fallidos sin log, `files-*` duplicados de git-status. |
| A-10 | INFORMATIVA | RIESGO_ESTÁTICO | 010:376-378 | EXECUTE de `anon` en `cancel_service` viene de defaults de Supabase, no de migraciones; sin efecto demostrable. |
| A-11 | INFORMATIVA | — | 029:223 | `admin` no puede revertir/resolver (decisión pendiente); `turno_inexistente` inalcanzable por FK. |

Correcciones futuras (no aplicadas): A-01 comprobar estado de `pedido` (`entregado`/`cancelado`) antes del INSERT y prueba JWT con pedido terminal; A-02 `SET search_path = public, pg_temp`; A-03 definir y probar reversión sobre pausas; A-05 consultar llave sin filtrar usuario y rechazar con mensaje controlado; A-06/A-07 traducir errores, mostrar nivel y construir pantalla de soporte por rol/región; `REVOKE EXECUTE … FROM anon` sobre `cancel_service`; añadir pruebas F03-14, región NULL (F-04), `sin_chofer`, soporte sin región.

## 12. Confirmaciones
Leí 029 completa; inventarié objetos y revisé las tres RPC, 027/028 (relevantes), frontend y pruebas. No ejecuté SQL, pruebas, build, Docker ni CLI; no modifiqué código, migraciones ni CHANGELOG; solo creé archivos de auditoría.
