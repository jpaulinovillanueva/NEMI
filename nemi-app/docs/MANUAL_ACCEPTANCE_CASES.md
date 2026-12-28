# MANUAL ACCEPTANCE CASES - NEMI APP

**Fecha:** 2026-11-26  
**Estado:** Especificaciones para validación manual

Estos casos fueron originalmente tests con `expect(true).toBe(true)` sin implementación real.
Se migran a esta documentación para **validación manual en staging** antes de producción.

**NO cuentan como pruebas automatizadas aprobadas.**

---

## 📋 Cancelations (15 casos)

### 1. Ventana Móvil de 30 Días
- **Usuario:** Pasajero
- **Escenario:** Canceló hace 35 días, intenta cancelar hoy
- **Esperado:** Contador reinicia (no cuenta la cancelación antigua)
- **Verificar:** Contador en BD = 1

### 2. Cancelación 1-3 Permite Continuar
- **Usuario:** Pasajero con 1, 2 o 3 cancelaciones en 30 días
- **Esperado:** Permitido, posible aviso informativo
- **Verificar:** Solicitud creada sin pausa

### 3. Cancelación 4 - Advertencia
- **Usuario:** Pasajero con 3 cancelaciones previas
- **Esperado:** Aviso de advertencia en UI
- **Verificar:** Modal con mensaje

### 4-5. Cancelación 5 y Pausa 24h (ver RPC `crear_cancelacion`)

### 6-15. Validar ventana móvil, pausa, revertir, motivos...

---

## 🔐 RLS - Separación de Datos (23 casos)

Ver `docs/MANUAL_ACCEPTANCE_CASES.md` completo para detalles

---

## ⚡ Concurrencia Real (11 casos)

**Resumen:** Dos operaciones simultáneas, una gana, una se rechaza

---

## 🗺️ Multizone (21 casos)

**Resumen:** Jonacatepec vs Tepoztlán con aislamiento

---

**Documento generado:** 2026-11-26

---

## Offline cases removed from Vitest

`tests/integration/offline.test.ts` contained 18 cases marked `MANUAL`; they
used comments, local variables, or `expect(true).toBe(true)` rather than
exercising application behavior. The file was removed from the test suite.
`src/services/offline/offline.test.ts` and
`tests/integration/offline-queue.test.ts` also tested hand-written fake queues;
those tests were replaced with checks against the production
`OfflineDatabase` in `tests/unit/offline-database.test.ts`.

| Former test name | Previous classification | Final classification | Product code invoked | Meaningful assertion |
|---|---|---|---|---|
| Operación sin conexión se encola en IndexedDB | MANUAL placeholder | Automated | `OfflineDatabase.agregarACola` | Persists a user-owned item as `pendiente_local`. |
| Multiple operaciones se encolan sin duplicar | MANUAL placeholder | Automated, queue scope | `OfflineDatabase.agregarACola` | Distinct operations persist; duplicate user/key returns the original item. |
| Reintentos con backoff exponencial | MANUAL placeholder | Manual acceptance pending | None | Former test only described intended retry values. |
| Generar idempotency_key estable | MANUAL self-assertion | Manual acceptance pending | None | Former test compared two strings built by itself. |
| Usar idempotency_key en backend RPC call | MANUAL placeholder | Manual acceptance pending | None | Former test contained only sample RPC/SQL comments. |
| Mismo idempotency_key no crea segundo registro | MANUAL placeholder | Automated, queue scope | `OfflineDatabase.agregarACola` | Duplicate key does not add a second local queue item. Server replay remains unverified. |
| Viaje, Pedido, Cobro, Incidencia, Cancelación sin duplicados | MANUAL self-assertion | Manual acceptance pending | None | Former test only iterated a local list of table names. |
| Cambio de usuario no procesa cola del usuario anterior | MANUAL placeholder | Automated, queue isolation scope | `OfflineDatabase.obtenerCola` | A user only retrieves their own pending items; logout/relogin processing remains pending. |
| Verificar usuario_id en queue antes de sincronizar | MANUAL placeholder | Automated, queue isolation scope | `OfflineDatabase.agregarACola`, `obtenerCola` | Persisted item owner matches the queue query owner. |
| Migrar operaciones heredadas sin usuario_id | Not listed | Automated, migration safety | `OfflineDatabase.inicializar` | Keeps the legacy IndexedDB record while excluding it from any user's processable queue. |
| Solicitud local mostrada como “Pendiente Local” | MANUAL placeholder | Manual acceptance pending | None | No UI state was asserted by the former test. |
| NUNCA mostrar solicitud local como confirmada | MANUAL placeholder | Manual acceptance pending | None | No UI/server state transition was exercised. |
| Bloquear operaciones que necesiten tiempo real si offline | MANUAL placeholder | Manual acceptance pending | None | No offline guard was exercised. |
| Detectar reconexión y procesar cola | MANUAL placeholder | Manual acceptance pending | None | Former test only described an event listener. |
| Sincronización no duplica registros | MANUAL placeholder | Manual acceptance pending | None | Local queue deduplication is automated; network replay is not. |
| Mostrar estado de sincronización al usuario | MANUAL placeholder | Manual acceptance pending | None | Former test only listed desired UI messages. |
| Error recuperable (network timeout) | MANUAL placeholder | Manual acceptance pending | None | Production retry classification is not connected. |
| Error definitivo (validation, 400, 404) | MANUAL placeholder | Manual acceptance pending | None | Production retry classification is not connected. |
| Limpiar cola después de reintentos máximos | MANUAL placeholder | Manual acceptance pending | None | Former test only described intended behavior. |

These remaining acceptance cases are not included in Vitest totals.

## Other non-product tests removed from Vitest

The following source-level specs created arrays, helper functions, and example
objects inside the test itself. They did not import or exercise production
behavior, so they were removed rather than counted as automated tests. The
corresponding acceptance scenarios remain manual until covered by a production
service, UI, or local Supabase test.

| File | Former test names | Previous classification | Final classification | Product code invoked | Meaningful assertion |
|---|---|---|---|---|---|
| `src/services/cancelaciones.test.ts` | `debe contar 4 cancelaciones en ventana de 30 días`; `debe ignorar cancelaciones fuera de la ventana de 30 días`; `1ª cancelación = aviso`; `2ª cancelación = aviso`; `3ª cancelación = aviso`; `4ª cancelación = advertencia sin bloqueo`; `5ª cancelación = pausa de 24 horas`; `6ª cancelación = pausa de 24 horas`; `debe bloquear operaciones durante pausa`; `debe permitir operaciones después de pausa`; `debe rechazar creación de viaje si está en pausa`; `debe registrar motivo al cancelar`; `debe rechazar motivo inválido` | Automated, but test-local calculations only | Manual acceptance pending | None | None; dates, rules, and reasons were computed or listed within the spec. |
| `src/services/multizona.test.ts` | `Jonacatepec: debe calcular tarifa correctamente`; `Tepoztlán: debe calcular tarifa correctamente`; `Tarifas diferentes por región para misma distancia`; `Jonacatepec permite todos los vehículos`; `Tepoztlán permite subset de vehículos`; `debe rechazar vehículo no permitido en región`; `Jonacatepec permite efectivo y transferencia`; `Tepoztlán permite efectivo, transferencia y tarjeta`; `debe validar que el método está permitido en la región`; `debe usar vocabulario local en UI`; `vocabulario diferente en otra región`; `usuarios de Jonacatepec solo ven usuarios de Jonacatepec`; `usuarios de Tepoztlán no ven usuarios de Jonacatepec`; `agregar región nueva sin cambiar código`; `validar nueva región con misma estructura` | Automated, but test-local objects and calculations only | Manual acceptance pending | None | None; test fixtures were filtered or asserted against themselves. |

`src/services/__tests__/rol.test.ts` remains automated because it imports and
asserts behavior from the production `rolService`; it is included by
`npm run test:unit`.

## E2E coverage currently automated

`tests/e2e/auth-local.spec.ts` uses real local Supabase Auth and covers 13
logical scenarios: login for all nine fixture accounts, session restoration
and role protection, a passenger trip request, and support incidence isolation
for both regions. These run across Chromium, Firefox, WebKit, and Mobile
Chrome, for 52 browser executions; map tiles are fulfilled locally so the E2E
checks do not depend on OpenStreetMap availability. Driver shifts, ride
acceptance/cancellation, commerce, delivery/payment, and offline reconnection
flows remain outside the current E2E suite.

