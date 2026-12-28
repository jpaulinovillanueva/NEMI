# NEMI – Impacto de la corrección R1 (protección de viajes y transiciones)

Run ID: `20261214T201500-r1-remediation`. Migración: `nemi-app/supabase/migrations/028_viajes_transition_hardening.sql`.

## 1. Comportamiento anterior (confirmado en `20261214T195500-r1-effective-retest`)
- `authenticated` tenía UPDATE/DELETE de tabla (44/44 columnas) sobre `public.viajes`; la RLS solo filtraba filas.
- El trigger `viajes_proteger_snapshot` protegía precio, snapshot y pago, pero no `estado`, `pasajero_id`, `chofer_id`, `turno_chofer_id`.
- Seis de nueve escenarios sensibles fueron permitidos (saltar transiciones, reabrir cancelados, reasignar chofer/pasajero/turno).

## 2. Comportamiento requerido y aplicado
- Los clientes (`anon`, `authenticated`) no pueden hacer UPDATE, DELETE, TRUNCATE ni TRIGGER sobre `viajes`; conservan SELECT con RLS.
- El estado cambia solo por RPC SECURITY DEFINER; PostgreSQL impone la máquina de estados incluso a funciones definer.
- Un trigger adicional rechaza (42501) cambios de estado/participantes hechos con rol `anon`/`authenticated`, aunque alguien restituya el GRANT.

## 3. Máquina de estados (estados reales del CHECK)
| Anterior | Nuevo | Actor | Vía |
|---|---|---|---|
| asignado | en_camino | chofer asignado | `transicionar_estado_viaje` |
| en_camino | llegue | chofer asignado | `transicionar_estado_viaje` |
| llegue | iniciado | chofer asignado | `transicionar_estado_viaje` (fija `inicio_viaje`) |
| iniciado | completado | chofer asignado | `transicionar_estado_viaje` (fija `fin_viaje`) |
| asignado/en_camino/llegue/iniciado | cancelado | chofer asignado (motivo obligatorio) | `transicionar_estado_viaje` |
| asignado/en_camino/llegue/iniciado | cancelado | pasajero | `cancel_service` (reglas 3/4/5, pausa 24 h) |
`completado` y `cancelado` son terminales. No existe proceso excepcional de soporte; si se requiere, deberá ser una RPC explícita y auditada (pendiente, fuera de alcance). Las transiciones de ida solo las hace el chofer asignado; reintentar el mismo estado es idempotente.

## 4. Objetos afectados
- Nuevo: `transicionar_estado_viaje(uuid, text, text)` (EXECUTE solo `authenticated`; revocado a PUBLIC/anon), `proteger_transiciones_viaje()` y trigger `viajes_proteger_transiciones`.
- Reemplazados (misma firma y ACL): `cancel_service` (rechaza cancelar viajes terminales sin registrar cancelación atribuible), `confirmar_pago_viaje` (`IS DISTINCT FROM` evita que un viaje legado con `regla_precio_version` NULL eluda la validación).
- Permisos: REVOKE UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES sobre `viajes` a PUBLIC/anon/authenticated.
- Sin cambios: RLS de `viajes` (la política UPDATE queda inerte pero se conserva), trigger de snapshot, tablas, columnas y datos.

## 5. Contratos RPC
- `transicionar_estado_viaje(p_viaje_id, p_nuevo_estado, p_razon?) → viajes`. Errores: 28000 sin sesión; P0002 viaje inexistente; 42501 actor/región/turno inválido; 22023 estado o transición inválida, o motivo ausente. Registra `auditoria` (`viaje_transicion`) solo cuando hay cambio.
- Valida `auth.uid()`, rol chofer, `chofer_id` del viaje, región del perfil contra `viajes.region_id` (si el viaje legado no tiene región se omite), turno propio no finalizado (salvo cancelación), `FOR UPDATE`, hora del servidor.

## 6. Rutas frontend
- `ViajeEnProgreso.tsx` y `viajeService.actualizarEstadoViaje` usan `transicionar_estado_viaje`.
- `viajeService.cancelarViaje`: pasajero → `cancel_service`; chofer → `transicionar_estado_viaje`. `SolicitudCancelacion.tsx` ya usaba `cancel_service`.
- No hay consumidor frontend de `confirmar_pago_viaje` ni UPDATE directo de pago (no se creó UI nueva).
- Los fixtures de pruebas de integración/E2E que cancelaban con UPDATE directo ahora usan la RPC del chofer.

## 7. Compatibilidad histórica y offline
- Sin cambios de datos ni columnas. Viajes legados siguen consultables; los terminales quedan protegidos.
- La cola offline (`sync.ts`) no encola UPDATE directos sobre `viajes` (verificado por búsqueda); si existieran operaciones antiguas, fallarían con 42501 y no se reintentan a ciegas.

## 8. Riesgos y reversión
- Riesgo: clientes antiguos con UPDATE directo recibirán 42501. Mitigación: frontend migrado en la misma entrega.
- Reversión: `GRANT UPDATE, DELETE ON public.viajes TO authenticated`, `DROP TRIGGER viajes_proteger_transiciones`, `DROP FUNCTION transicionar_estado_viaje`, restaurar `cancel_service`/`confirmar_pago_viaje` desde 010/027.

## 9. Orden de implementación y pruebas
RPC y trigger → frontend → pruebas → REVOKE. Pruebas: unit (`viaje.test.ts`, `chofer-pages.test.tsx`), integración JWT real (`auth-rls-real.test.ts`, caso R1) y SQL transaccional con ROLLBACK (`evidence/runs/20261214T201500-r1-remediation/logs`).
