# NEMI – Verificación técnica de riesgos R1–R4 (migración 027)

- **Audit ID:** `20261214T160500-migration-027-r1-r4-verification`
- **Modo:** solo lectura, evidencia estática. No se ejecutó SQL, pruebas, build ni servicios; no se usaron servicios remotos.
- **Veredicto:** **VERIFICACIÓN_PARCIAL** (R1 confirmado, R2 y R3 parcialmente confirmados, R4 descartado).

Ruta base de migraciones: `nemi-app/supabase/migrations/`. `027` = `027_territory_capacity_passenger_pricing.sql`.

## Resumen

| ID | Estado | Severidad | Síntesis |
|---|---|---|---|
| R1 | **CONFIRMADO** | ALTA | Un participante puede hacer UPDATE directo de columnas sensibles de `viajes` (estado, chofer_id, pasajero_id, turno_chofer_id, distancia_km…). El trigger de snapshot solo protege precio/capacidad/pago. |
| R2 | **PARCIALMENTE_CONFIRMADO** | MEDIA | Viajes, vehículos y capacidad exigen `region.operativa` en backend (Tepoztlán bloqueada). Turnos, pedidos de comercio y repartidor no validan región operativa. No existe distinción técnica sintético/real; además el bloqueo impide pruebas multizona de flujo. |
| R3 | **PARCIALMENTE_CONFIRMADO** | BAJA | Moto/mototaxi = 2 es una semilla provisional trazable al valor de UI preexistente (HEAD `RegistroVehiculo.tsx:22-23`), sin respaldo en decisiones, normativa ni decisión humana. `CONFIGURACIÓN_SIN_RESPALDO_DOCUMENTAL`. La arquitectura (mín. región/tipo/unidad) es correcta. |
| R4 | **DESCARTADO** | — | `022:33` hace `REVOKE ALL … FROM PUBLIC, anon` y `GRANT EXECUTE … TO authenticated`; `CREATE OR REPLACE` de 027 conserva los privilegios; no hay sobrecargas. |

---

## R1 – UPDATE directo sobre `viajes`

### Evidencia
- Política (027:1887-1924) `viajes_update_participant_or_regional_support`: `FOR UPDATE TO authenticated`; `USING` y `WITH CHECK` idénticos: pasajero propio **o** chofer propio **o** admin **o** soporte de la región. El `WITH CHECK` es una disyunción sobre la fila nueva, por lo que cumplir *una* rama basta aunque se cambie la otra columna de participante.
- No existe `REVOKE UPDATE` ni `GRANT UPDATE (cols)` sobre `viajes` en ninguna migración (grep `REVOKE (ALL|UPDATE)`: solo `cobros`, `sos_eventos`, funciones). Único REVOKE sobre viajes: `027:2035` (INSERT). El UPDATE a nivel de tabla depende de privilegios por defecto de Supabase (no en migraciones) y el propio código/pruebas lo usan con éxito (ver abajo).
- Único trigger BEFORE UPDATE sobre `viajes`: `viajes_proteger_snapshot` (027:1692-1695, función 1593-1684). Columnas protegidas: región, zonas, vehículo, plazas, bebés, capacidad, precio, total, moneda, fuente, versión, `tarifa_*`; además reglas de `pago_confirmado_*`, `pago_revertido_en`, `observacion_precio_excluida`. **No** protege `estado`, `pasajero_id`, `chofer_id`, `solicitud_id`, `turno_chofer_id`, `distancia_km`, `inicio_viaje`, `fin_viaje`, `razon_cancelacion`, `quien_cancelo`. No hay trigger de máquina de estados (grep `BEFORE UPDATE`: 001/014 solo turnos; 018 solo perfiles; 023 incidencias).
- El frontend hace UPDATE directo: `src/services/viaje.ts:190-191` (estado), `:205-206` (cancelación), `src/components/chofer/ViajeEnProgreso.tsx:86-87`. Las pruebas existentes también: `tests/e2e/auth-local.spec.ts:731`, `tests/integration/auth-rls-real.test.ts:451`.
- `docs/product/NEMI_DECISION_LOG.md:174` ya establece que el frontend no debe cancelar con UPDATE directo (RPC canónica `cancel_service`, `010:348/376`) y que no se corrigió. La RPC existe pero el frontend no la usa.
- La validación de transiciones (`TRANSICIONES_VIAJE`, `viaje.ts:~180`) es solo del cliente.

### Escenarios

| Esc. | Permiso/RLS/Trigger | Resultado inferido | Riesgo |
|---|---|---|---|
| R1.1 pasajero cambia `estado` | UPDATE tabla (por defecto) + política participante + trigger snapshot no cubre `estado` | **Permitido** (limitado por el CHECK de valores de `estado`) | Puede marcar `completado`/`cancelado` sin RPC |
| R1.2 pasajero cambia `chofer_id` | `WITH CHECK` se cumple por rama pasajero | **Permitido** (sujeto a FK) | Reasignar chofer; el trigger no lo protege |
| R1.3 chofer cambia `pasajero_id` | `WITH CHECK` se cumple por rama chofer | **Permitido** (sujeto a FK) | Reasignar pasajero |
| R1.4 viaje ajeno | `USING` falso para no participantes | **Bloqueado** (0 filas) | Residual: admin (todas las regiones) |
| R1.5 saltar transición | Sin trigger de estados | **Permitido** | Ej. `asignado`→`completado` |
| R1.6 modificar cancelado | Sin bloqueo por estado terminal | **Permitido** en columnas no protegidas | Reabrir viaje cancelado |
| R1.7 modificar completado | Igual; solo `pago_confirmado_*` exige estado completado | **Permitido** en columnas no protegidas | Manipula historial |
| R1.8 columnas no protegidas | — | **Permitido** | Ver arriba |

### Impacto
Un participante puede forzar `completado` y luego confirmar pago por RPC, generando observaciones que alimentan `obtener_rango_precio` (relacionado con M2). Puede evadir contador/auditoría de cancelaciones y reasignar participantes. Precio, plazas y capacidad **sí** quedan protegidos.

### Clasificación
**CONFIRMADO** (fila propia modificable con columnas sensibles; no se descarta por el trigger de snapshot). Limitación: el UPDATE a nivel de tabla no está en las migraciones; se infiere de los privilegios por defecto y del uso productivo/pruebas.

### Corrección futura (sin SQL)
Quitar el UPDATE directo sensible a `authenticated` (GRANT UPDATE solo en columnas inocuas o ninguna) y canalizar cambios de estado por RPC SECURITY DEFINER con máquina de estados, estados terminales inmutables, auditoría y bloqueo `FOR UPDATE`; migrar `viaje.ts`, `ViajeEnProgreso.tsx` y `cancelarViaje` a esas RPC; añadir trigger defensivo de columnas inmutables (`pasajero_id`, `chofer_id`, `solicitud_id`, `turno_chofer_id`).
### Pruebas necesarias
Pasajero/chofer intentan cambiar `estado`, `chofer_id`, `pasajero_id` (debe fallar); transiciones inválidas; viaje cancelado/completado inmutable; ajeno = 0 filas; soporte fuera de región; flujo feliz vía RPC.
### Riesgo de regresión
Alto: `viaje.ts`, `ViajeEnProgreso.tsx`, fixtures e2e/integración dependen del UPDATE directo.
### Autorización requerida
Sí (nueva migración, cambio de frontend y de pruebas).

---

## R2 – Operación de Tepoztlán

### Evidencia
- Configuración: `027:5-27` columnas `operativa`/`es_region_prueba`, `UPDATE` con Jonacatepec operativa y Tepoztlán prueba; CHECK `regiones_operativa_no_prueba_check` (no puede ser ambas). Seed `seed.sql:9,26-30`. Decisión: `NEMI_DECISION_LOG.md:14`, `NEMI_PILOT_RULES.md:14`.
- Backend que **sí** valida `region.activo AND region.operativa`: `crear_solicitud_viaje` (027:850-860, también zonas `activa AND operativa` 890-902), `registrar_vehiculo_chofer` (027:993-1001), trigger `validar_capacidad_vehiculo` (027:261-270), `capacidad_efectiva_viaje` (027:514-521, usado por `proponer_precio_solicitud` 1135 y `confirmar_oferta_viaje` 1270), `solicitud_disponible_para_chofer` (027:1723-1724), `obtener_rango_precio` (027:1479). `aceptar_solicitud_viaje` queda deshabilitada (027:799, REVOKE 2053).
- Backend que **no** valida región operativa: inserción en `turnos_chofer` (`004:218`, triggers `014` solo unicidad), `turnos_reparto` (`004:355`), `pedidos` (`004:318`, comercios `020:79`). Grep `operativa` fuera de 027: sin coincidencias en esas rutas.
- Cambio de región base: `018:84-98` trigger `prevent_profile_privilege_changes` bloquea `region_id`/`tipo_usuario` salvo service_role.
- Frontend: `RegistroForm.tsx:50,86` filtra `operativa = true` (solo UX); `SolicitarViaje.tsx:41` usa `region_id` del perfil.
- No existe bandera sintético/real a nivel de operación (solo `zonas.es_sintetica`, `027:~95`).

### Escenarios

| Esc. | Resultado inferido | Evidencia |
|---|---|---|
| R2.1 pasajero crea viaje real en Tepoztlán | **Bloqueado** (42501 "región no habilitada") | 027:850-860 |
| R2.2 chofer inicia turno en Tepoztlán | **No bloqueado** (insert directo sin validación de región operativa) | 004:218, 014:25-70 |
| R2.3 comercio recibe pedidos | **No bloqueado** | 004:318 |
| R2.4 repartidor acepta pedidos | **No bloqueado** | 004:355-362 |
| R2.5 usuario cambia región base | **Bloqueado** | 018:84-98 |
| R2.6 soporte Tepoztlán ve datos sintéticos | **Permitido** por política regional (región propia) | 027:1938-1953; test `multizone.test.ts` |
| R2.7 región nueva no operativa recibe solicitudes | **Bloqueado** (sin config y `operativa=false`) | 027:5, 850-860 |
| R2.8 manipular `region_id` | **Bloqueado** (debe igualar región del perfil; zonas de esa región) | 027:843-847, 890-902 |

### Clasificación
**PARCIALMENTE_CONFIRMADO.** El camino de viajes (alcance auditado de 027) está protegido en backend; otros dominios (turnos, pedidos, reparto) carecen de validación y no hay distinción técnica entre prueba sintética y operación real. Brecha adicional: como `operativa=false` bloquea también solicitudes/vehículos, el flujo completo de viaje en Tepoztlán no puede probarse (solo catálogos/RLS). Los turnos/pedidos en Tepoztlán son **riesgo por falta de control**, no un exploit demostrado: no se verificó su efecto operativo.
### Corrección futura
Función de validación común `región operativa o de prueba con modo sintético explícito` aplicable en turnos, pedidos y reparto; un indicador de contexto sintético (p. ej. en el servicio/fixture) para permitir pruebas multizona sin habilitar operación real.
### Pruebas necesarias
Turno/pedido/aceptación en Tepoztlán rechazados en modo real; permitidos en modo sintético; región nueva rechazada; manipulación de `region_id`.
### Riesgo de regresión
Medio: fixtures actuales de Tepoztlán (`006`, `013`, tests) y `multizone`.
### Autorización requerida
Sí (decisión de producto sobre modo sintético + migración).

---

## R3 – Capacidad de moto y mototaxi

### Evidencia
- Semilla `027:218-241`: mototaxi 2, moto 2, camioneta 3, combi 3, carro 3; `es_provisional=true`, `fuente='VALOR_UI_PREEXISTENTE_LIMITADO_A_TRES'`. Límite regional 3 (`027:36-41`).
- Origen del 2: HEAD `RegistroVehiculo.tsx:22-26` tenía `mototaxi 2, moto 2, camioneta 4, combi 8, carro 5`. 027 tomó `min(valor UI, 3)`. Es decir, el "2" proviene de un valor de UI preexistente, no de una decisión humana, restricción técnica ni norma.
- Documentación: `NEMI_DECISION_LOG.md:54` (tres provisional; capacidad configurable por región, vehículo, unidad y vigencia), `NEMI_PILOT_RULES.md:34-38`, `NEMI_SUPERSEDED_RULES.md:14` (mototaxi hasta 4 reemplazado). **Nada** menciona moto o mototaxi = 2. Tampoco hay regla legal documentada.
- Capacidad efectiva `least(región, tipo, unidad)` (027:495-557); el trigger de vehículo exige `1 ≤ capacidad ≤ least(región, tipo)` (027:244-285). Solicitud: `1 ≤ plazas ≤ máximo regional` (027:866-872). Tipos: mototaxi, moto, camioneta, combi, carro (`000:31`); **no existe tipo "minitaxi"**.

### Escenarios

| Esc. | Límite región / tipo / unidad | Efectiva | Resultado |
|---|---|---|---|
| R3.1 mototaxi declara 3 | 3 / 2 / 3 | — | Vehículo **rechazado** (3 > 2) |
| R3.2 mototaxi declara 2 | 3 / 2 / 2 | 2 | Aceptado |
| R3.3 moto declara 2 | 3 / 2 / 2 | 2 | Aceptado |
| R3.4 minitaxi declara 3 | tipo inexistente | — | No representable; tipo sin configuración → "No hay capacidad vigente" |
| R3.5 unidad < límite regional | 3 / 3 / n<3 | n | Efectiva = n |
| R3.6 unidad sin capacidad | — | — | Rechazo al registrar y al ofertar (027:253, 548-551) |
| R3.7 solicitud 3 plazas | 3 | — | Solicitud válida; oferta solo si efectiva ≥ 3 (027:1135-1142) |
| R3.8 solicitud 4 plazas | 3 | — | Rechazada (22023) |
| R3.9 2 plazas + 1 bebé | — | — | Válida; bebés no cuentan en capacidad ni precio |
| R3.10 capacidad en otra región | — | — | No aplica; el lookup filtra por `region_id`; sin fila → excepción |

### Clasificación
**PARCIALMENTE_CONFIRMADO:** `CONFIGURACIÓN_SIN_RESPALDO_DOCUMENTAL` para moto/mototaxi = 2. No es defecto de lógica: es configuración provisional versionada y editable. No se convierte a 3 ni se asume que todas las unidades admiten 3. Notas: la conducta de una moto real con 2 pasajeros no está respaldada ni descartada por la documentación; el fixture `concurrency.test.ts:104-105,177-178` usa mototaxi con 2 y `registro-vehiculo.test.tsx:52,87` usa un máximo simulado de 4/3 (mock inconsistente con la semilla).
### Corrección futura
Validación humana (producto + normativa local) de los límites por tipo; registrar `fuente` documentada; opcionalmente permitir configuración por unidad con aprobación de soporte.
### Pruebas necesarias
Límites por tipo (2/3/4 plazas), unidad inferior, vigencia, región distinta, solicitud 3 vs 4, bebé sin plaza; alinear mock de `registro-vehiculo.test.tsx`.
### Riesgo de regresión / Autorización
Bajo / Sí (decisión humana sobre valores).

---

## R4 – EXECUTE de `solicitud_disponible_para_chofer`

### Evidencia
- Firma única `(p_solicitud_id uuid)`: creada en `022:~12-31`; reemplazada en `027:1697-1727` con la misma firma (sin sobrecargas: grep del nombre solo en 022, 027).
- `022:33`: `REVOKE ALL ON FUNCTION public.solicitud_disponible_para_chofer(uuid) FROM PUBLIC, anon;` y `022:34`: `GRANT EXECUTE … TO authenticated;`. `CREATE OR REPLACE` conserva la ACL existente; 027 no emite otro GRANT/REVOKE para esta función, por lo que el estado efectivo es: PUBLIC y anon sin EXECUTE; authenticated con EXECUTE.
- SECURITY DEFINER, `STABLE`, `SET search_path = public, pg_temp`; usa `auth.uid()` (sin parámetros de chofer o región); devuelve solo `boolean`; exige solicitud `pendiente`, perfil de chofer con misma región, región `activo` y `operativa`.
- Usada en la política `solicitudes_viaje_select_available_same_region` (027:~1729-1735, antes `022:38-40`).

### Escenarios

| Esc. | Resultado inferido |
|---|---|
| R4.1 anónimo | Sin EXECUTE (REVOKE 022:33) → denegado |
| R4.2 pasajero autenticado | Puede ejecutar; devuelve `false` (no hay fila `choferes` con su `auth.uid()`) |
| R4.3 chofer sin turno | Puede ejecutar; no se exige turno activo (consistente con 022); devuelve `true` solo si solicitud pendiente de su región operativa |
| R4.4 chofer con turno | Igual |
| R4.5 chofer de otra región | `false` |
| R4.6 `chofer_id` ajeno | No hay parámetro; usa `auth.uid()` |
| R4.7 `region_id` ajeno | No hay parámetro |
| R4.8 información privada | Solo booleano; un authenticated puede sondear si un UUID de solicitud pendiente existe y es elegible para su región (oráculo mínimo, requiere conocer el UUID) |

### Clasificación
**DESCARTADO**. Observación residual (no es R4): privilegios por defecto de Supabase no se verificaron, pero el REVOKE explícito de `022:33` los neutraliza para PUBLIC/anon; `authenticated` mantiene EXECUTE por diseño.
### Corrección futura / pruebas
Ninguna obligatoria. Opcional: test que verifique `has_function_privilege('anon', …)` = false (requiere ejecución; no realizado).

---

## Evidencia vs inferencia
- **Evidencia (texto leído):** líneas SQL, código y documentos citados.
- **Inferencia:** privilegios UPDATE por defecto sobre `viajes`; efecto operativo de turnos/pedidos en Tepoztlán; ACL efectiva de R4 (derivada de `CREATE OR REPLACE`).
- **No ejecutado:** SQL, pruebas, servicios.
