# NEMI — Impacto de la corrección F-01, F-02 y F-03

Run ID: `20261214T212733-f01-f02-f03-correction`
Migración: `nemi-app/supabase/migrations/029_cancellation_attribution_blocked_trip_recovery.sql`
Origen: `docs/audits/NEMI_MIGRATION_028_SECURITY_AUDIT.md` (hallazgos F-01, F-02, F-03).

## F-01 — Atribución de cancelaciones decidida por el cliente

- **Comportamiento anterior:** `cancel_service` (028) usaba `p_atribuible` enviado por el cliente para decidir si la cancelación sumaba al contador 3/4/5 y se insertaba como atribuible. Un pasajero autenticado podía llamar la RPC con `false` y evadir la advertencia y la pausa de 24 h.
- **Causa raíz:** parámetro de autoridad entregado por el cliente en una RPC `SECURITY DEFINER`.
- **Corrección:** `cancel_service` conserva firma y contrato (compatibilidad con clientes antiguos) pero **ignora** `p_atribuible`; toda cancelación voluntaria del pasajero es atribuible. Se mantienen 3/4/5, pausa de 24 h, ventana de 30 días, idempotencia, bloqueo asesor por usuario y rechazo de viajes terminales.
- **Exención legítima:** nueva RPC `revertir_cancelacion_atribuible(p_cancelacion_id, p_motivo)`:
  - solo `perfiles.tipo_usuario = 'soporte'` con `region_id` igual al de la cancelación; otra región o inexistente devuelve `P0002` (no distingue);
  - motivo obligatorio (≤255), `FOR UPDATE`, marca `revertida = true` (el contador y la pausa ya filtran `revertida = false`; la pausa se levanta); sin borrado físico;
  - idempotente: si ya está revertida no cambia ni audita de nuevo;
  - audita actor, región, usuario afectado, clasificación anterior/nueva y motivo en `auditoria`.
- **Frontend:** `src/services/viaje.ts` y `SolicitudCancelacion.tsx` dejan de enviar `p_atribuible`.

## F-02 — Viaje bloqueado sin salida

- **Comportamiento anterior:** `transicionar_estado_viaje` exige turno vigente del chofer para avanzar; con `turno_chofer_id` NULL (p. ej. `ON DELETE SET NULL`), turno finalizado o de otro chofer, el viaje quedaba activo sin salida (solo el chofer puede cancelarlo y la cancelación del chofer sí funciona, pero no hay salida si el chofer no opera).
- **Corrección:** `resolver_viaje_bloqueado(p_viaje_id, p_razon)`:
  - solo soporte de la misma región del viaje; viaje sin región, ajeno o inexistente → `P0002`;
  - solo viajes `asignado/en_camino/llegue/iniciado` **y** bloqueados (`sin_chofer`, `turno_nulo`, `turno_inexistente`, `turno_inconsistente`, `turno_finalizado`); un viaje sano → `22023`; terminal → `22023`;
  - única salida: cancelación administrativa (`razon_cancelacion = 'Resolución administrativa de soporte: …'`). No completa, no cobra, no toca precio, snapshot, participantes ni pagos; no reabre;
  - idempotente (auditoría previa + estado cancelado → devuelve la fila sin duplicar);
  - audita actor, región, estado anterior/nuevo, motivo de bloqueo y razón.
- `quien_cancelo` no se modifica porque su CHECK solo admite `pasajero`/`chofer`; el actor administrativo queda en `auditoria` y en el prefijo de la razón.
- El trigger de 028 y `transicionar_estado_viaje` no se relajan; no hay UPDATE/DELETE directo para `authenticated`.

## Permisos y RLS

- Ambas RPC: `REVOKE ALL … FROM PUBLIC, anon`; `GRANT EXECUTE … TO authenticated`; `SECURITY DEFINER`, `search_path = public, pg_temp`, `auth.uid()` obligatorio.
- RLS y privilegios de tablas: sin cambios (`cancelaciones` sin política UPDATE; `viajes` sin UPDATE/DELETE para clientes).

## Compatibilidad y reversión

- Firmas existentes intactas; clientes antiguos que envían `p_atribuible` siguen funcionando (valor ignorado).
- Cambio de comportamiento intencional: antes `p_atribuible=false` no contaba; ahora cuenta. La prueba que lo codificaba se reescribió.
- Reversión: restaurar `cancel_service` desde 028 y `DROP FUNCTION` de las dos RPC nuevas (con autorización humana).

## Pruebas (F-03)

`tests/integration/f01-f03-viajes-hardening.test.ts` (16 casos, JWT reales, estado persistente verificado con service role): atribución ignorada, pausa, concurrencia de cancelación en el límite, reversión por soporte con auditoría e idempotencia (también concurrente), autorizaciones negativas, UPDATE/DELETE directos rechazados, viajes bloqueados (turno nulo/finalizado/de otro chofer), viaje sano/terminal/sin región/otra región, resoluciones concurrentes, chofer sin turno/otra región/ajeno/pasajero, cancelación vs. avance simultáneos, pago por no participante, versión legada NULL, viaje no completado, pago repetido y snapshot preservado. Actualizadas `cancelations.test.ts`, `viaje.test.ts`, `trip-workflows.test.tsx`.

## Pendientes y riesgos (no corregidos aquí)

- F-04 (región NULL omite la comprobación en `transicionar_estado_viaje`), F-05 (`FOR UPDATE` antes de autorizar), F-06 (`cancel_service` con `search_path='public'` sin `pg_temp`; se conservó para no ampliar alcance), F-07 (la cancelación del chofer no cuenta en `cancelaciones`).
- Decisión humana: ¿también `admin` puede revertir/resolver? (hoy solo soporte regional).
- Decisión humana: ¿existen cancelaciones "objetivamente no atribuibles" definidas por servidor? Hoy solo la reversión de soporte.
- Decisión humana: ¿soporte debe poder completar o enviar a revisión un viaje bloqueado, además de cancelarlo?
- No existe pantalla de soporte para estas RPC; solo uso por API/RPC. Pendiente definir la interfaz.
- `turno_inexistente` es inalcanzable por FK (`ON DELETE SET NULL` lo convierte en `turno_nulo`); la rama se conserva por defensa.
- F03-14 (región no operativa en `crear_solicitud_viaje`) no se agregó a esta suite.
