# Informe de impacto — territorios y precios por pasajero

**Run ID:** `20261202T134530`  
**Estado:** diseño previo a implementación; actualizar con resultados al cerrar el bloque.  
**Baseline:** commit `349aa949f4933e5255516dc0950af05f83dcf7cb`; el worktree ya tenía cambios preexistentes.

## 1. Modelo actual

La fuente configurada de migraciones es `supabase/migrations/`. `regiones` contiene nombre/estado, centro cartográfico y `activo`; `configuracion_regional` concentra pagos, vehículos permitidos y tarifas históricas base/kilómetro. `perfiles.region_id` representa la región del perfil, sin zona habitual ni estado operativo separado. `vehiculos` guarda región y tipo, pero no capacidad persistida. No hay catálogo relacional de localidades, colonias, zonas, alias o propuestas.

`solicitudes_viaje` conserva coordenadas y referencias de texto, distancia estimada, tarifa estimada obligatoria y estados `pendiente/cancelada/aceptada`. `viajes` conserva campos históricos de base, precio/km, total y reparto. El RPC `aceptar_solicitud_viaje` recalcula base + distancia y 80/20; el trigger de snapshot también. `cobros` corresponde a pedidos, no a viajes.

## 2. Tablas que pueden reutilizarse

`regiones`, `configuracion_regional`, `perfiles`, `vehiculos`, `solicitudes_viaje`, `viajes` y `auditoria`. Los campos heredados se conservan; los flujos nuevos no los usarán como autoridad de precio.

## 3. Tablas que necesitan extensión

Añadir metadatos operativos a regiones, zona habitual al perfil, capacidad a unidad, extender solicitud/viaje con datos territoriales y snapshot, y agregar capacidad versionada por región/tipo.

## 4. Tablas duplicadas que no deben crearse

No duplicar regiones, perfiles, vehículos, solicitudes, viajes, configuración regional, auditoría general ni ledger de pedidos. Tampoco modificar copias históricas en `migrations/` o `DATABASE_SCHEMA.sql`. Las entidades sin equivalente se enumeran en [duplicate-candidates.json](../../../evidence/runs/20261202T134530/duplicate-candidates.json).

## 5. Columnas actuales reutilizables

`regiones.id/nombre/estado/activo`; `configuracion_regional.region_id/tipos_vehiculo_permitidos`; `perfiles.region_id`; `vehiculos.region_id/tipo`; coordenadas/referencias/distancia de solicitudes; participantes, vehículo y estado del viaje; `auditoria` para trazabilidad de revisiones.

## 6. Columnas nuevas propuestas

- Región: código, país, zona horaria, estado operativo/de prueba y vigencia.
- Perfil: zona habitual nullable.
- Vehículo: capacidad de plazas nullable y vigencia.
- Solicitud: región del servicio, zonas, plazas ocupadas, bebés sin plaza, oferta, chofer/turno, precio propuesto, fuente, capacidad calculada e idempotency key. La tarifa estimada deja de ser obligatoria para solicitudes nuevas, sin borrar datos históricos.
- Viaje: región/zona/vehículo/ocupación, capacidad, precio por pasajero, total, moneda, fuente/versión y fecha de acuerdo; marcas de confirmación de pago de ambas partes para observaciones. El snapshot nuevo será inmutable.

## 7. RPC actuales afectadas

Retirar a usuarios autenticados la ruta histórica `aceptar_solicitud_viaje(uuid,uuid)` y conservar su firma con error explícito para impedir uso accidental. Nueva secuencia: crear solicitud, proponer precio por chofer/turno, aceptar o rechazar oferta por pasajero y confirmar pago bilateralmente. Las RPC territoriales validan actor y región.

## 8. RLS afectada

Lectura de catálogo activo; propuesta propia y revisión solo por soporte de su región; precio habitual propio; solicitudes visibles al pasajero y a choferes de su región cuando estén pendientes; viaje creado solo por RPC y lectura por participantes. Sin políticas globales permisivas ni `service_role` para representar usuarios.

## 9. Servicios frontend afectados

`services/auth.ts`, `services/viaje.ts`, `services/chofer.ts` y servicios de dominio para territorio/precios. Operaciones críticas y validación de región en servidor; no enviar un total autoritativo desde el cliente.

## 10. Pantallas afectadas

Registro/perfil, solicitud del pasajero, lista/dashboard del chofer, registro de vehículo, detalle del viaje y herramientas de soporte. El pasajero debe ver precio por persona y total antes de confirmar la oferta. Soporte requiere revisión regional de propuestas.

## 11. Viajes históricos afectados

Ningún valor histórico se interpreta de nuevo ni se actualiza. Viajes anteriores conservan sus campos de tarifa. Nuevos acuerdos usan versión identificable y snapshot separado; la comisión nueva permanece en cero.

## 12. Estrategia de compatibilidad

Migración incremental posterior a `026`, sin editar migraciones históricas. Mantener columnas heredadas y ampliar estados de solicitud. Nuevos viajes llevan campos del snapshot por pasajero, total recalculado y `tarifa_plataforma = 0`. El trigger preserva snapshots nuevos. Los nuevos flujos no usan base + km ni 80/20.

## 13. Riesgos

- No se proporcionó catálogo real validado; solo se proponen fixtures sintéticos locales claramente marcados.
- La capacidad por tipo solo existe como constante UI, no como dato verificado. El límite de tres plazas es provisional; la capacidad física de cada unidad requiere configuración y evidencia.
- No hay ledger ni reversión de cobros de viajes. La doble confirmación propuesta es solo constancia de pago, sin movimiento de dinero.
- El flujo actual calcula tarifa heredada en dos lugares y el dashboard acepta directamente; ambos deben dejar de afectar nuevos viajes.
- Integración/E2E dependen del stack local y de Auth real.

## 14. Plan reversible

Cambios aditivos y reemplazo limitado de funciones/políticas; no se eliminan tablas, columnas ni datos históricos. Se puede desactivar la ruta nueva del frontend; el esquema se conserva para no perder snapshots. Ninguna acción destructiva forma parte del diseño.

## 15. Migraciones propuestas

Una nueva `027_territory_capacity_passenger_pricing.sql` para extensiones, entidades sin equivalente, RPC, trigger, inmutabilidad, RLS/grants e índices. Las zonas sintéticas irán en seed local, nunca en la migración.

## 16. Pruebas necesarias

Pruebas SQL de aislamiento, normalización, revisión, capacidad, cálculo, bebés, inmutabilidad, no 80/20, umbrales de observación y exclusiones. Unitarias de servicios/componentes; integración con JWT local de pasajero/chofer/soporte; E2E en Chromium/Mobile Chrome; reset local, Auth, lint, typecheck, suites, cobertura y build. No usar Supabase remoto.

## Decisión de diseño

Al no existir tarifa oficial, el total no puede cotizarse antes de identificar a un chofer. El chofer propone precio habitual o informado; el pasajero visualiza precio unitario, plazas y total y lo confirma. El servidor recalcula y congela el snapshot.
