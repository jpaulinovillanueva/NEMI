# NEMI – Auditoría técnica y de seguridad de la migración 027

- **Audit ID:** `20261214T155000-migration-027-audit`
- **Archivo auditado:** `nemi-app/supabase/migrations/027_territory_capacity_passenger_pricing.sql` (2083 líneas, leído completo)
- **Modo:** solo lectura. No se ejecutó SQL, pruebas, build ni servicios. Los resultados de pruebas citados provienen de logs ya existentes en `evidence/runs/20261202T141921/logs/`.
- **Estado Git de 027:** sin seguimiento (`??`); migración escrita, aplicada según log local (`setup-local*.log`: "Applying migration 027…"), no validada en producción.
- **Veredicto:** **REQUIERE_CORRECCIONES** (0 críticos, 0 altos; usable para pruebas locales, no para piloto sin resolver los hallazgos medios).

## 1. Inventario (resumen; detalle en `sql-object-inventory.json`)

| Tipo | Total | Notas |
|---|---|---|
| CREATE TABLE | 5 | `zonas`, `alias_zonas`, `propuestas_zona`, `configuracion_capacidad_regional`, `precios_habituales_chofer` |
| ALTER TABLE (extensiones) | 6 | `regiones`, `configuracion_regional`, `perfiles`, `vehiculos`, `solicitudes_viaje`, `viajes` (+5 `ENABLE ROW LEVEL SECURITY`) |
| Funciones (`CREATE OR REPLACE`) | 21 | 13 `SECURITY DEFINER`; todas con `SET search_path = public, pg_temp` |
| Triggers | 7 creados (1 recrea uno existente tras `DROP TRIGGER`) | |
| Políticas RLS | 13 creadas + 8 eliminadas = 21 afectadas | |
| GRANT / REVOKE | 28 (13 GRANT, 15 REVOKE) | |
| INSERT / UPDATE de datos | 1 INSERT (capacidad) · 2 UPDATE (`regiones`, `configuracion_regional`) | sin DELETE, DROP TABLE ni DROP COLUMN |
| Operaciones potencialmente destructivas | `DROP POLICY` ×8, `DROP CONSTRAINT solicitudes_viaje_estado_check`, `DROP NOT NULL tarifa_estimada`, reemplazo de `aceptar_solicitud_viaje` (ahora lanza `0A000`) | |

## 2. Hechos verificados en el SQL

**Capacidad (L36–41, L194–241, L244–285, L495–557)**
- `configuracion_regional.max_pasajeros_cobrables = 3` solo para la región `Jonacatepec`.
- `configuracion_capacidad_regional` (provisional, fuente `VALOR_UI_PREEXISTENTE_LIMITADO_A_TRES`): `mototaxi` 2, `moto` 2, `camioneta` 3, `combi` 3, `carro` 3.
- Capacidad efectiva = `least(límite regional, límite por tipo, capacidad de la unidad)`. Vigencia por `vigente_desde/vigente_hasta`.
- Rechazos: capacidad nula, vehículo sin configuración, `capacidad_plazas < 1`, cuatro plazas (`crear_solicitud_viaje` compara contra el máximo regional), cero y negativos.
- El conductor no se cuenta (solo se cuentan pasajeros con plaza). Los bebés son un contador aparte y no entran en capacidad ni precio. Los bebés no tienen tope superior (solo `>= 0`).
- Regiones nuevas: sin filas de configuración y `operativa = false` → no operan hasta configurarse (coherente con "por configuración").
- **Estado: IMPLEMENTADA en SQL.** Evidencia de pruebas específicas: parcial.

**Precio por pasajero (L1038–1358, L1547–1591)**
- Total: `round(plazas_ocupadas * precio_por_pasajero_propuesto, 2)` (L~1180 en `proponer_precio_solicitud`, L~1265 en `confirmar_oferta_viaje`), revalidado en el trigger `snapshot_tarifa_on_viaje_create` (`total_acordado <> round(plazas*precio,2)` → excepción).
- Ejemplo obligatorio: $40 × 2 plazas, 1 bebé sin plaza → $80; `bebes_sin_plaza` no aparece en ninguna expresión de precio. No hay mínimo adicional.
- Precio `> 0` (CHECK y RPC), moneda `MXN` fija, `incremento_nocturno_total = 0` por CHECK. El backend calcula; el frontend no envía total.
- Doble aceptación: `FOR UPDATE` en solicitud/chofer/turno + índice único `idx_viajes_solicitud_once` (019). Doble confirmación: devuelve el viaje existente.

**Snapshot (L1593–1684)**
- Se crea en `BEFORE INSERT` de `viajes`, dentro de `confirmar_oferta_viaje` (después del acuerdo).
- Campos protegidos contra `UPDATE` para cualquier rol (20 columnas: región, zonas, vehículo, plazas, bebés, capacidad, precio, total, moneda, fuente, versión, fecha y `tarifa_*`). Cambios posteriores a `precios_habituales_chofer` o a la configuración regional no lo alteran (copia por valor).
- No protegidos: `estado`, `pasajero_id`, `chofer_id`, `solicitud_id`, `turno_chofer_id` (ver R1). No hay mecanismo de corrección auditada. No se declara INMUTABLE sin matices: un superusuario o `session_replication_role` puede evadir el trigger.

**Rangos (L1447–1545)**
- Umbrales confirmados: `<10 DATOS_INSUFICIENTES`, `<30 RANGO_PRELIMINAR`, `<100 RANGO_ORIENTATIVO`, `>=100 RANGO_CON_MAYOR_ESTABILIDAD`. Mediana/mín/máx solo con ≥10 observaciones.
- Solo lectura (STABLE); no modifica precios. Solo viajes `completado`, con ambas confirmaciones de pago, no revertidos, no excluidos, versión `pasajero_v1`, misma región. Excluye cancelados.
- No expone datos personales (agregados). Índice parcial `idx_viajes_observacion_precio`.

**Territorios (L85–216, L561–797)**
- Unicidad `(region_id, nombre_normalizado)`; FK compuestas `(zona_id, region_id)` impiden zonas en dos regiones; `ON DELETE RESTRICT` protege histórico.
- `revisar_propuesta_zona`: exige `soporte` con región, filtra `region_id = v_actor.region_id`, `FOR UPDATE`, estado `pendiente/en_revision`, auditoría en `auditoria`. Soporte de otra región no puede aprobar. Doble aprobación imposible.
- Zonas inactivas o no operativas se rechazan en `crear_solicitud_viaje`.

## 3. Hallazgos

No hay hallazgos CRÍTICOS ni ALTOS confirmados. Detalle completo en `evidence/audits/20261214T155000-migration-027-audit/findings.json`.

| ID | Sev. | Objeto / línea | Problema |
|---|---|---|---|
| M1 | MEDIA | `proponer_precio_solicitud` L1038–1196 | La oferta `ofertada` no expira y el chofer no puede retirarla. Mientras exista, el chofer queda bloqueado (`55000`). Si el pasajero no responde (o el turno termina), solo el pasajero puede liberarla. |
| M2 | MEDIA | `obtener_rango_precio` L1447–1545 | Manipulable: sin deduplicación de pares chofer–pasajero, sin mínimo de choferes distintos, sin ventana temporal ni recorte de atípicos. |
| M3 | MEDIA | `crear_propuesta_zona` L608–661 | Sin deduplicación, límite de frecuencia ni auditoría al crear. Un usuario puede generar propuestas ilimitadas. |
| M4 | MEDIA | Frontend | No existe consumidor de `confirmar_pago_viaje`, `obtener_rango_precio` ni `revisar_propuesta_zona`; sin confirmaciones de pago los rangos siempre serán `DATOS_INSUFICIENTES`. |
| R1 | RIESGO_POR_VERIFICAR (MEDIA) | `viajes_update_participant_or_regional_support` L1888–1924; trigger L1593 | Un participante podría cambiar `estado`, `pasajero_id` o `chofer_id` por UPDATE directo (columnas no protegidas). Falta verificar GRANTs por columna. |
| R2 | RIESGO_POR_VERIFICAR | `validar_capacidad_vehiculo` L244; `crear_solicitud_viaje` L815 | Exigen `region.operativa`; Tepoztlán (prueba) no puede registrar vehículos ni solicitar viajes, limitando pruebas multizona de flujo. |
| R3 | RIESGO_POR_VERIFICAR | L218–241 | `moto`/`mototaxi` = 2 no están respaldadas por las decisiones documentadas (solo "tres" para Jonacatepec). |
| R4 | RIESGO_POR_VERIFICAR | `solicitud_disponible_para_chofer` L1697 | SECURITY DEFINER sin REVOKE explícito; depende de los privilegios por defecto de Supabase. |
| L1 | BAJA | `revisar_propuesta_zona` (fusionar) | `ON CONFLICT DO NOTHING` puede marcar `fusionada` sin crear el alias o con un alias hacia otra zona. |
| L2 | BAJA | `snapshot_tarifa_on_viaje_create` L1547 | `NEW.moneda <> 'MXN'` con `moneda` NULL evalúa a NULL y no lanza excepción (solo inserciones privilegiadas). |
| L3 | BAJA | mismo trigger, rama histórica | Conserva 15/6 y 80/20 para filas sin `regla_precio_version`; solo alcanzable por inserciones privilegiadas. |
| L4 | BAJA | `crear_solicitud_viaje` L815–965 | La idempotencia no compara el contenido; sin límite de solicitudes pendientes por pasajero; bebés sin tope. |
| L5 | BAJA | L1038 | Precio sin tope razonable (hasta 9 999 999.99). |
| L6 | BAJA | datos / `src/services/chofer.ts:107` | Vehículos previos sin capacidad no pueden ofertar; `registrarVehiculo` legado inserta sin capacidad y fallará por el trigger. |
| L7 | BAJA | `obtener_rango_precio` | La validez de la observación depende del estado actual `activo_en_app` del chofer. |
| I1 | INFORMATIVA | L2038 | `current_user_region_id()` se concede a `anon` (018 lo limitaba a `authenticated`); devuelve NULL sin sesión. |
| I2 | INFORMATIVA | L1593 | No existe corrección auditada del snapshot. |
| I3 | INFORMATIVA | todo el archivo | No idempotente (`ADD CONSTRAINT`, `CREATE TRIGGER` sin guardas). |
| I4 | INFORMATIVA | `rechazar_oferta_viaje` | Rechazar deja la solicitud en estado terminal. |

## 4. Compatibilidad con migraciones anteriores

- Las columnas y tablas referenciadas existen (000, 014, 018, 019, 022). Nombre de CHECK `solicitudes_viaje_estado_check` coincide con el nombre automático de 000.
- `aceptar_solicitud_viaje` (022) queda deshabilitada: **cambio de contrato** (ningún componente de `src/` la llama).
- Se reemplazan políticas de 004/018/022 (soporte ahora por región; admin ve todos los viajes).
- Se reemplaza la función de snapshot de 001 (rama histórica preservada).
- Viajes históricos: `regla_precio_version` NULL conserva el esquema histórico; `confirmar_pago_viaje` rechaza viajes no `pasajero_v1`. **COMPATIBLE_CON_CONDICIONES.**
- Vehículos y perfiles previos sin capacidad/zona: **REQUIERE_MIGRACIÓN_DE_DATOS** para ofertar.

## 5. Concurrencia e idempotencia

Conservado: turno activo único (014), unidad usada por una persona (014), una solicitud → un viaje (019). Nuevo: `FOR UPDATE` en solicitud/chofer/turno/propuesta, índice de idempotencia `(pasajero_id, idempotency_key)`, un solo `ofertada` por chofer. Vulnerable: propuestas duplicadas (M3).

## 6. Estado por área

| Área | Estado |
|---|---|
| Capacidad | IMPLEMENTADA en SQL |
| Precio por pasajero | IMPLEMENTADO en SQL, con una prueba de integración (40×2=80) |
| Snapshot | IMPLEMENTADO con protección de campos de precio; sin corrección auditada |
| Rangos | IMPLEMENTADOS en SQL; sin consumidores ni pruebas |
| RLS | IMPLEMENTADO con riesgos por verificar (R1, R4) |
| Concurrencia | Parcialmente probada (oferta concurrente) |
| Frontend | Contrato de RPC coincide para las llamadas inspeccionadas; faltan consumidores (M4) |

## 7. Pruebas existentes

- `tests/integration/auth-rls-real.test.ts` y `tests/integration/concurrency.test.ts`: AUTOMATIZADA_SIGNIFICATIVA; log existente `final-integration-utf8.log` (9 archivos aprobados).
- `tests/integration/multizone.test.ts`: AUTOMATIZADA_SIGNIFICATIVA (catálogo por región); log existente.
- `tests/unit/services/viaje.test.ts`, `chofer-pages.test.tsx`, `registro-vehiculo.test.tsx`, `services/auth.test.ts`: MOCK_PARCIAL.
- `tests/sql/rls.test.ts`: ESTRUCTURAL (no específica de 027).
- Sin pruebas: propuestas de zona, normalización, límites de capacidad (4/0/negativos, moto=2), precios habituales, `obtener_rango_precio`, inmutabilidad del snapshot, `confirmar_pago_viaje`, RLS por rol en las tablas nuevas.

## 8. Evidencia insuficiente

Ver `missing-evidence.md`. En particular: no se verificó el `exit code` de la aplicación de 027; no se revisaron GRANTs por columna previos; la lectura de componentes de frontend se limitó a búsquedas dirigidas.

## 9. Acciones recomendadas (NO ejecutadas)

1. Añadir expiración/retiro de ofertas (M1).
2. Endurecer rangos: mínimo de choferes/pasajeros distintos, ventana temporal, atípicos (M2).
3. Deduplicación y límite de propuestas, más auditoría al crear (M3).
4. Verificar/restringir UPDATE directo sobre `viajes` (R1).
5. Decidir cómo probar flujo multizona en Tepoztlán (R2).
6. Confirmar capacidades de moto/mototaxi con producto (R3).
7. `REVOKE` explícito en `solicitud_disponible_para_chofer` (R4).
8. Corregir comparación de `moneda` (`IS DISTINCT FROM`) (L2).
9. Pruebas faltantes de la sección 7.
