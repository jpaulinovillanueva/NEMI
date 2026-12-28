# Changelog técnico de la sesión

## Diseño e implementación técnica controlada — 2026-12-02

**Run ID:** `20261202T134530`  
**Estado:** EN CURSO; el diseño se registró antes de cambios de SQL/código.  
**Commit inicial:** `349aa949f4933e5255516dc0950af05f83dcf7cb`.

- **Alcance autorizado:** regiones/zonas, propuestas de colonia, capacidad,
  plazas, bebés sin plaza, precios por pasajero, snapshot y rangos informativos.
- **Hallazgos iniciales:** se reutilizan `regiones`, `configuracion_regional`,
  `perfiles`, `vehiculos`, `solicitudes_viaje`, `viajes` y `auditoria`. No hay
  tablas de zonas ni capacidad persistida. Los flujos actuales aún usan base +
  kilómetro y el RPC histórico aplica 80/20.
- **Diseño:** crear una solicitud sin precio final; el chofer ofrece su precio
  informado/habitual, el pasajero confirma el acuerdo y el servidor calcula el
  total y congela el snapshot. La operación usa una región de servicio
  validada en backend; Tepoztlán se mantiene como región de prueba.
- **Compatibilidad:** datos y columnas históricas se conservan; se agregará
  una migración nueva y los fixtures sintéticos solo vivirán en el seed local.
- **Informe de impacto previo:** `docs/technical/NEMI_TERRITORY_PRICING_IMPACT.md`.
- **Evidencia inicial:** `evidence/runs/20261202T134530/`.
- No se usará Supabase/Firebase remoto; no se hará deploy, commit ni push.
- Resultados de implementación y pruebas: pendientes de completar en esta
  misma entrada, sin sustituir ejecuciones anteriores.

## Actualización documental controlada — 2026-12-02

**Run ID:** `20261202T124244`  
**Tipo:** ACTUALIZACIÓN DOCUMENTAL.

- **Creados:** `docs/product/NEMI_DECISION_LOG.md`, `NEMI_PILOT_RULES.md`,
  `NEMI_POST_PILOT_ROADMAP.md`, `NEMI_UNRESOLVED_DECISIONS.md`,
  `NEMI_SUPERSEDED_RULES.md` y `NEMI_FUNCTIONAL_BASELINE.md`.
- **Actualizados:** `docs/audits/NEMI_RURAL_TRACEABILITY_MATRIX.md`,
  `NEMI_PILOT_SCOPE.md`, `NEMI_DECISIONS_REQUIRED.md` y
  `NEMI_RURAL_CONTROVERSIES.md` (marcado como historial y con disposición
  posterior).
- **Decisiones incorporadas:** Jonacatepec única región operativa; Tepoztlán
  solo prueba multizona; capacidad provisional de tres plazas cobrables;
  precio por plaza ocupada; promoción aproximada de 60 días a comisión $0;
  cola offline con estados explícitos; reglas preliminares de GPS/SOS;
  FCM pendiente como precondición operativa y Android Internal Testing antes
  de distribución pública.
- **Reglas sustituidas:** cuatro semanas de promoción; $1/$2 como tarifa
  decidida; 80/20; tarifa regional única/base más kilómetro; modalidad
  precio-por-viaje como alternativa no resuelta; cuatro plazas; deuda/pausa
  piloto; WhatsApp sin señal; Play Store como abandono de web/PWA; segunda
  región operativa libre; GPS cada cinco segundos presentado como existente.
- **Pendientes:** retención GPS, verificación de mayoría de edad, entidad
  legal/fiscal, comisión futura y conciliación, tratamiento de bebés sin plaza,
  privacidad de documentos, segunda región, multirrol, FCM, Android y
  expiraciones offline.
- La matriz conserva los estados de implementación de la auditoría previa y
  separa decisión funcional, implementación y validación.
- **No se modificó código productivo, pruebas, configuración ni dependencias.**
- **No se modificaron migraciones, RLS ni servicios remotos; no hubo uso de
  Supabase/Firebase remoto ni despliegues.**
- Evidencia: `evidence/product-decisions/20261202T124244/`.

## Rutas, carga y pruebas locales

- Se convirtieron las rutas de Auth y de los cinco roles a módulos `React.lazy`
  y se añadió un fallback accesible de `Suspense`.
- Se dividió el cliente compartido de Supabase a un chunk dedicado; el CSS de
  Leaflet ahora se carga desde el selector de mapa.
- Se renombró `VijajeActivo` a `ViajeActivo` y se retiró la implementación
  duplicada `viaje-fixed.ts` sin consumidores productivos.
- Se mantuvo la inicialización de notificaciones opcional, con estados
  explícitos y sin solicitar permisos durante el login.
- Se asignaron claves de almacenamiento aisladas y se desactivaron persistencia
  y auto-refresh para el cliente de Supabase bajo Vitest.
- Se reemplazaron los tests offline simulados por pruebas de
  `OfflineDatabase`; las especificaciones locales de cancelaciones y multizona
  que no invocaban producción quedaron fuera de Vitest y documentadas como
  aceptación manual.
- Se incluyó `rolService` en `test:unit` y se amplió la captura E2E para fallar
  ante errores de consola o de página sin filtros globales.
- Se separaron los casos E2E de soporte por región para que cada cuenta use una
  sesión de navegador aislada.
- Se configuraron reportes de cobertura de `src/` y umbrales globales y por
  módulo crítico; los umbrales siguen bloqueando el comando cuando no se
  alcanzan.
- Los logs originales y de esta ejecución se conservaron en `evidence/`.

### Trazabilidad de ejecución

**Run ID:** `20261129T221222-0600-trace`  
**Rama:** `main`  
**Commit inicial:** `349aa949f4933e5255516dc0950af05f83dcf7cb`  
**Commit final:** `349aa949f4933e5255516dc0950af05f83dcf7cb` (sin commit nuevo).

- Inicio real de la ejecución: **NO CAPTURADO**. La primera referencia preservada
  es el entorno previo, capturado el 2026-11-29 22:12:22 -06:00.
- Finalización real de la ejecución: **NO CAPTURADO**. El último log de
  validación conocido (`build-final.log`) tiene fecha de modificación
  2026-11-29 22:37:07 -06:00; no equivale a una hora de cierre registrada.
- Esta documentación se inició el 2026-11-29 22:48:43 -06:00; es una fase de
  trazabilidad posterior, no la hora inicial de la ejecución de código.
- El estado íntegro antes y después se conserva en
  `evidence/runs/20261129T221222-0600-trace/git-status-before.txt` y
  `git-status-after.txt`. `git-status-pre-docs.txt` conserva además el estado
  inmediatamente anterior a esta ampliación documental.
- Restricciones: ejecución local; no se usó Supabase remoto ni Firebase remoto;
  no se desplegó, no se hizo commit/push y no se copiaron archivos `.env`,
  contraseñas, JWT, anon key ni service role.
- Versiones disponibles: Node `v24.20.0`, npm `11.19.0`, Supabase CLI `3.4.0`
  (valor del entorno previo; no está en el `PATH` de la comprobación actual),
  Docker `29.9.2`, Vite `8.3.8`, Vitest `5.1.2` y Playwright `1.65.1`.
  La versión de Vite/Vitest/Playwright corresponde al proyecto local.

El inventario cuantitativo y sus totales se generan desde
`evidence/runs/20261129T221222-0600-trace/changed-files.json`, comparando el
inventario inicial de rutas/tamaños/fechas con el sistema de archivos final.
El estado y diff que ya existían al inicio se preservan; no se atribuyen a esta
ejecución los cambios que ya estaban presentes en el snapshot inicial.

### Detalle por archivo y auditorías

| Archivo | Símbolo/área y causa | Cambio, riesgo y prueba/resultados |
|---|---|---|
| `src/App.tsx` | `App`, rutas de Auth y roles. Los imports estáticos de todas las pantallas concentraban la carga inicial. | Las pantallas se importan con `React.lazy`; un `Suspense` común usa `<Loading mensaje="Cargando sección..." />` y las rutas protegidas mantienen sus URLs. Riesgo medio: fallo de importación diferida o regresión de navegación. `typecheck`, `lint`, E2E final y `build` pasaron; la prueba E2E inicial detectó un error de consola, documentado abajo. |
| `vite.config.ts` | `build.rolldownOptions.output.codeSplitting`. | Se declara el grupo `supabase-client`. El bundle confirma un archivo independiente para el SDK, no una descarga exclusivamente bajo demanda. `build` pasó; falta una traza de red del navegador para probar qué chunks solicita cada ruta. |
| `src/components/common/MapPinSelector.tsx` | `MapPinSelector`. El CSS global de Leaflet impedía asociar el estilo solo a la pantalla de mapa. | `leaflet/dist/leaflet.css` se importa junto al selector, utilizado por `SolicitarViaje`. El build genera CSS de esa ruta; no se capturó una traza de solicitudes de red por ruta. |
| `src/components/pasajero/VijajeActivo.tsx` → `src/components/pasajero/ViajeActivo.tsx` | Archivo y export `ViajeActivo`; el nombre anterior tenía un error tipográfico. | Se renombró y se actualizó el import lazy en `App.tsx`; la ruta pública `/pasajero/viaje/:id` no cambió. `typecheck` y `build` pasaron. No hay referencias al nombre anterior en `src/` ni `tests/`; sí quedan referencias históricas en `PLAN_IMPLEMENTACION.md`, `AUDITORIA_REAL_2026.md`, `lint_log.txt`, `test-cov.txt` y esta bitácora. Por ello, no se afirma que haya cero coincidencias en todo el repositorio. |
| `src/services/viaje-fixed.ts` | Servicio `viajeService` duplicado. | Se eliminó después de revisar referencias y comparar con `viaje.ts`. El comando `git grep -n viaje-fixed HEAD -- nemi-app/src nemi-app/tests` no encontró consumidores. `viaje-fixed.ts` escribía el UUID de perfil directamente en `solicitudes_viaje.pasajero_id`, aunque `000_base_tables.sql` lo referencia a `pasajeros(id)`; `viaje.ts` resuelve `pasajeros.id` mediante `perfil_id`. Los métodos restantes (`crearSolicitud`, aceptar/actualizar/cancelar viaje, viajes activos y `calcularDistancia`) están en el servicio oficial; el cálculo de distancia no era lógica exclusiva. La E2E de solicitud real y la integración final pasan; también pasan typecheck/build. Riesgo medio: no hay prueba unitaria de equivalencia de todos los métodos ni de cada transición del servicio, así que la seguridad de la eliminación es **PARCIAL**, no una equivalencia funcional total. No se restauró el duplicado porque no se encontró lógica única necesaria y existe un consumidor real del servicio oficial. |
| `package.json` | Scripts de prueba. | `test:unit` incluye `src/services/__tests__` para ejecutar `rolService`; también se conserva el flujo local de integración/E2E/cobertura y `test:offline` apunta a `OfflineDatabase`. El conjunto final de unitarias pasó 28/28. No se añadieron dependencias en esta fase; `fake-indexeddb` ya estaba presente en el estado inicial. |
| `vitest.config.ts` | `coverage` de Vitest. | Se delimitó cobertura a `src/`, se añadieron reportes `text`, `json-summary`, LCOV y HTML, y umbrales globales (50% líneas/statements/funciones; 40% branches) y por servicios críticos (80% líneas). La configuración funciona, pero `test:coverage` sale con código 1 por los porcentajes reales; estado **PARCIAL**. |
| `src/config/supabase.ts` | Cliente `supabase`. | En Vitest desactiva persistencia y auto-refresh y asigna `storageKey` aleatoria para aislar instancias/sesiones entre pruebas. Typecheck, integración y E2E final pasaron; no se cambió la configuración del cliente productivo fuera del modo `test`. |
| `tests/e2e/auth-local.spec.ts` | Captura de consola, `pageerror` y sesiones regionales. | Los errores de consola/página hacen fallar el test; las dos regiones de soporte se ejercitan en tests aislados. Una ejecución inicial falló en Firefox al observar un `JSError` en la ruta; después de aislar el caso regional, la suite final pasó 52/52 ejecuciones en cuatro proyectos. Esto cubre 13 escenarios lógicos, no todos los flujos funcionales por rol. |
| `nemi-app/supabase/config.toml` | Propiedad `auth.email`. | Se corrigió `auth.email.enable_signup` a `auth.email.enabled`, evitando la clave obsoleta al resetear el stack local. El log de `db reset` finalizó correctamente; el log de la advertencia inicial no se conservó dentro de la carpeta de ejecución. |
| `docs/MANUAL_ACCEPTANCE_CASES.md` | Casos manuales de offline, cancelaciones, RLS, concurrencia y multizona. | Se especifican los placeholders que no probaban producción y el alcance que sigue manual. La suite offline automatizada llama a `OfflineDatabase` real: 5/5 pasaron. El documento declara expresamente que los casos manuales no cuentan como automatizados. |
| `src/components/common/ErrorBoundary.tsx`, `src/components/common/States.tsx` | Fallback de error, `Loading`, `ErrorState` y `AccessDenied`. | Se mejoraron los mensajes, roles ARIA y tamaño mínimo del botón de reintento. Build y lint pasaron; la E2E final no registró errores. |

La tabla de `changed-files.json` incluye los archivos de código y los artefactos
de build/cobertura creados desde el snapshot. Las entradas `coverage/`, `dist/`,
`playwright-report/` y logs son salidas generadas, no cambios de lógica. El
archivo JSON añade por entrada ruta, acción, ruta anterior, símbolos, propósito,
causa, riesgo, pruebas y estado.

### Cambios relevantes que ya estaban en el snapshot inicial

Se documentan porque forman parte del estado validado, pero no se atribuyen como
cambios incrementales posteriores al snapshot:

- Inicialización opcional de notificaciones: `createNotificationInitializer`
  en `src/services/notifications/notification.ts` y carga dinámica de SDK en
  `src/config/firebase.ts`. Sin configuración o soporte se informa el estado;
  durante login no se solicita permiso. `notification-initializer.test.ts`
  ejercita los casos principales y su log registra 7/7 aprobadas. Esto no
  completa FCM ni demuestra entrega push real.
- Sustitución de pruebas offline simuladas: `tests/unit/offline-database.test.ts`
  opera sobre `OfflineDatabase` con `fake-indexeddb`; cubre persistencia,
  aislamiento por usuario, idempotencia local, estados y registros heredados.
  Los reintentos de red, procesamiento tras reconexión y replay del servidor
  permanecen manuales.
- Los specs `src/services/cancelaciones.test.ts` y
  `src/services/multizona.test.ts` fueron eliminados en esta ejecución porque
  calculaban/assertaban datos creados dentro del propio test. Sus escenarios
  quedan en `MANUAL_ACCEPTANCE_CASES.md`; no se presentan como cobertura real.
- `rolService` se valida mediante `src/services/__tests__/rol.test.ts`; el
  runner lo incorpora a `test:unit` y la ejecución completa pasó 28/28.

### Migraciones, dependencias y trabajo no realizado

- No se creó ni modificó una migración SQL en el delta auditado. El reset local
  aplicó las migraciones existentes, incluida `019_concurrency_and_payments.sql`.
- No se añadieron dependencias durante esta fase. `fake-indexeddb` ya figuraba
  en el lockfile previo. No se ejecutó `npm install` durante la fase de
  trazabilidad. Las consultas de versión `npx` capturadas antes muestran
  advertencias de resolución temporal desde la raíz; no se puede reconstruir
  si consultaron la red o solo la caché, y no se presentan como instalación del
  proyecto.
- **FCM completo:** no realizado. No se validó entrega remota ni se afirmó
  completitud de Edge Functions.
- **Service worker / `onBackgroundMessage`:** no implementado ni probado.
- **E2E pendiente:** turnos y rechazo de segundo turno, aceptar viaje, cancelar
  4 y 5 desde UI, flujos de comercio, asignación/cobro de repartidor, acciones
  de soporte adicionales y offline/reconexión. La E2E actual cubre login de
  nueve cuentas, restauración/protección, solicitud de pasajero y aislamiento
  básico de soporte regional.
- **Cobertura:** no alcanza los umbrales. Resultado: 3,34% líneas, 3,08%
  statements, 2,68% branches y 2,27% funciones. Las líneas de
  `auth.ts`, `viaje.ts`, `comercio.ts`, `repartidor.ts`, `hooks/index.ts` y
  `ProtectedRoute.tsx` aparecen en 0%; `offline/database.ts` 66,23%.
- Cambios arquitectónicos descartados: **NO CAPTURADO**. No se inventa una
  decisión que no tenga registro.

### Code splitting y límites de la evidencia

El comando `npm run build` produjo `dist/index-Dz8NqHRh.js` de 294,99 kB
(92,23 kB gzip), `supabase-client-Dg3zCikB.js` de 217,55 kB (56,25 kB gzip) y
la pantalla de mapa `SolicitarViaje-C08_gIjB.js` de 159,13 kB (47,17 kB gzip).
La hoja asociada a esa pantalla mide 14,80 kB (6,31 kB gzip). Los cinco chunks
con nombre `Dashboard-*` pesan 3,30 / 3,58 / 4,12 / 4,35 / 4,69 kB (gzip 1,34 /
1,35 / 1,46 / 1,51 / 1,64 kB); los nombres generados no permiten asignar con
certeza los dos chunks compartidos de comercio/repartidor a una sola ruta.
El reporte no muestra archivos de más de 500 kB.

- Bundle anterior: **NO CAPTURADO** en logs reproducibles. Una cifra anterior
  mencionada en el resumen no se usa como medición.
- Firebase: no aparece un archivo con nombre Firebase; cadenas de Firebase
  están en chunks genéricos. `src/config/firebase.ts` usa `import()` dinámico y
  `SolicitarViaje` importa el selector/mapa, pero no se capturó una traza de
  red por ruta. No se afirma que Leaflet/Firebase no se soliciten en todas las
  rutas no usuarias.
- El log `build-final.log` es la evidencia de los tamaños y de que el build
  pasó. No se modifica la aplicación para producir una cifra anterior.

### Errores y correcciones registradas

1. Durante la conversión a imports lazy se reportó un conflicto TypeScript
   `TS2440` por conservar una importación estática con el mismo símbolo. Se
   retiró el import duplicado. El comando/log y exit code de ese intento no
   fueron conservados (**NO CAPTURADO**); el typecheck final sí pasó.
2. La primera ejecución E2E finalizó con 47 aprobadas y 1 fallida: el listener
   estricto capturó un error de React en el caso regional de Firefox. La
   evidencia conserva un `JSError`/`ErrorBoundary`, pero no el detalle
   serializado del error original. Se aislaron las sesiones regionales y la
   repetición final pasó 52/52; el diagnóstico exacto del error de origen queda
   **PARCIAL**.
3. `npm run test:coverage` ejecutó 158 tests aprobados, pero terminó con exit
   code 1 porque las coberturas globales y críticas no alcanzan los thresholds.
   No se contabiliza como 158 pruebas nuevas ni como gate aprobado.
4. El reset inicial advirtió que `auth.email.enable_signup` era una propiedad
   desconocida; se cambió a `auth.email.enabled`. El reset local final pasó.
   El log inicial exacto no se conservó.
5. La consulta actual `supabase --version` no encontró un ejecutable en `PATH`
   (exit code 1); se usó únicamente la versión 3.4.0 ya registrada en
   `environment-before.txt`. No se invocó `npx supabase` para volver a
   descargar/consultar una versión.
6. Dos comandos de inspección de esta fase se corrigieron sin afectar el
   producto: una lectura de chunks se ejecutó desde la raíz equivocada y
   devolvió `ENOENT`; la lectura correcta desde `nemi-app/` terminó bien. La
   conversión PowerShell del lockfile falló por el formato/propiedades del
   JSON; las versiones locales se obtuvieron de `node_modules`.

### Validaciones finales observadas

Los logs con salida y `EXIT_CODE` se copiaron sin tokens ni contraseñas a
`evidence/runs/20261129T221222-0600-trace/logs/`.

| Comando | Resultado guardado |
|---|---|
| `npx supabase db reset` (destino local) | exit 0 |
| `npm run test:setup:local` | exit 0 |
| `npm run test:auth:seed` | exit 0; nueve cuentas y perfiles |
| `npm run test:auth:verify` | exit 0; 9/9 logins, identidades, tokens presentes sin imprimirlos, perfil/rol/región coincidentes |
| `npm run lint` | exit 0 |
| `npm run typecheck` | exit 0 |
| `npm run test:unit` | exit 0; 28/28 |
| `npm run test:sql` | exit 0; 38/38 |
| `npm run test:integration` | exit 0; 92/92 |
| `npm run test:offline` | exit 0; 5/5 |
| `npm run test:e2e` (primera/final) | exit 1; 47/48, luego exit 0; 52/52 |
| `npm run test:coverage` | exit 1; 158 aprobadas, thresholds incumplidos |
| `npm run build` | exit 0 |

No se suman los 158 tests ejecutados dentro de coverage a los resultados de
unit/integration/SQL/offline: cobertura es una repetición con instrumentación.
Las horas absolutas de inicio/fin de cada comando no están en todos los logs;
se conserva **NO CAPTURADO** en el resumen JSON donde no se puede reconstruir.

### Evidencia y estado de trazabilidad

La carpeta `evidence/runs/20261129T221222-0600-trace/` contiene snapshots
iniciales/finales, diff filtrado, inventario JSON, resultados de validación,
versiones y logs. No se copió `git-diff-before.patch` sin filtrar porque el
estado inicial incluye la eliminación de un `.env` local; el diff final excluye
explícitamente `.env*`, logs y artefactos generados. Los listados contienen
metadatos de rutas, no contenido de archivos `.env`.

**Veredicto de trazabilidad: PARCIAL.** Faltan horas absolutas de inicio/cierre,
medición reproducible del bundle anterior y traza de red por ruta; el error
TypeScript inicial y la excepción completa de la primera E2E no tienen log
original. Se preserva todo lo demostrable sin completar esos datos por
estimación.

### Totales de inventario

Calculados desde `evidence/runs/20261129T221222-0600-trace/changed-files.json`:
265 entradas en total: 250 CREADO, 11 MODIFICADO, 1 RENOMBRADO y 3 ELIMINADO.

## Ejecución controlada: servicios críticos y pruebas

**Run ID:** `20261129T231527-0600-professionalize`  
**Veredicto:** **PARCIAL**.

- `npm run test:setup:local` ejecutó el reset de Supabase local, sembró las
  nueve cuentas de Auth y verificó sus nueve inicios de sesión, identidades,
  perfiles, roles y regiones. Una segunda siembra actualizó las mismas nueve
  cuentas sin duplicarlas y volvió a validar 9/9. No se usaron servicios
  remotos ni claves reales.
- Pasaron 112 unitarias, 38 SQL, 94 de integración y 52 E2E en Chromium,
  Firefox, WebKit y Mobile Chrome: 296 casos únicos, 296 aprobados, 0 fallidos
  y 0 omitidos. Los 20 casos de `test:offline` forman parte de las unitarias;
  la repetición de cobertura tampoco se agrega al total.
- Las integraciones ejercitan Auth/RLS/Storage con JWT locales y supabase-js,
  aislamiento regional, permisos de roles, RPC de soporte, concurrencia,
  cancelaciones y operaciones pg-direct complementarias.
- `lint`, `typecheck` y `build` terminaron con código 0. `test:coverage` terminó
  con código 1: cobertura global 22.10% líneas, 22.09% statements, 22.07%
  branches y 19.27% funciones, por debajo de los umbrales globales. Se
  conservaron los umbrales y se alcanzaron los umbrales configurados para
  módulos críticos.
- Los resultados detallados, comandos, logs y criterio de conteo están en
  `evidence/runs/20261129T231527-0600-professionalize/validation-summary.json`
  y su carpeta `logs/`. El veredicto permanece **PARCIAL** por cobertura global.

## Ejecución controlada: cobertura productiva y desglose por módulo

**Run ID:** `20261130T075850-0600-coverage`  
**Veredicto:** **COMPLETO para el alcance de cobertura de esta ejecución**.

- La cobertura pasó de 22.10% a 55.13% en líneas, de 22.09% a 53.36% en
  statements, de 22.07% a 47.55% en branches y de 19.27% a 50.26% en
  funciones. Se conservaron todos los thresholds globales y críticos.
- Pasaron los objetivos de líneas de los servicios críticos: Auth 81.57%,
  viajes 100%, comercio/pedidos 100%, repartidor 95.23%, soporte 98.33%,
  offline 95.23%, sync 81.81%, hooks 100%, ProtectedRoute 100% y notificaciones
  89.41% (90.81% branches). Stores, Firebase y los formularios de inicio de
  sesión/registro también se reportan con sus métricas exactas en
  `critical-modules-after.json`.
- El inventario actualizado contiene 60 archivos productivos en `src/`, 59
  instrumentados y 1 entrypoint no reportado (`src/main.tsx`), documentado por
  no contener lógica de negocio. No se excluyeron servicios, hooks, stores,
  guards, componentes ni páginas. 17 archivos de UI mantienen 0% de líneas;
  figuran explícitamente en `coverage-scope.json` como riesgo pendiente, no
  como código excluido.
- Se añadieron pruebas unitarias de configuración Supabase local. El reporte
  resultante cubre `src/config/supabase.ts` al 100% de líneas. El build inicial
  detectó que `tsc -b` compilaba `src/services/__tests__/rol.test.ts` como
  producto; `tsconfig.app.json` excluye únicamente pruebas, y la repetición del
  build pasó.
- Pasaron 192 unitarias (112 en la referencia inicial), 38 SQL, 94 integración,
  20 offline y 52 E2E. Offline está incluido en unitarias; la cobertura repite
  las mismas 324 unitarias/SQL/integración y no se suma. Total único:
  **376 ejecutadas, 376 aprobadas, 0 fallidas, 0 omitidas**.
- El reset, seed y verificación de Auth local pasaron; 9/9 cuentas iniciaron
  sesión con identidad, tokens, perfil, rol y región concordantes. Las pruebas
  de integración usaron Auth/JWT locales, supabase-js, RLS y Storage; no se
  conectó a Supabase remoto ni a Firebase remoto.
- La búsqueda de assertions constantes, marcadores `MANUAL`, TODOs y tests
  omitidos no encontró coincidencias en las suites. Los casos que siguen siendo
  manuales permanecen en `docs/MANUAL_ACCEPTANCE_CASES.md` y no se contabilizan.
  Los flujos E2E no se ampliaron: esta ejecución fue solo de regresión.
- Los logs y cifras verificables están en
  `evidence/runs/20261130T075850-0600-coverage/`, incluyendo
  `validation-summary.json`, `changed-files.json`, `coverage-scope.json` y
  `critical-modules-after.json`. Se registra el primer fallo de build y su
  corrección con el log de la repetición satisfactoria.

## Estabilización E2E local con Auth real

**Evidencia:** `evidence/runs/20261130T155647-0600-quality-gates/`  
**Veredicto:** **PARCIAL**.

- Se añadieron esperas por la navegación del dashboard tras los retornos de
  los flujos de chofer y repartidor. Así se deja cargar el módulo lazy antes de
  navegar de nuevo y se eliminan los errores de importación dinámica observados
  en Firefox.
- Las dos regresiones Firefox focalizadas pasaron 2/2. La matriz E2E completa
  pasó 68/68 en Chromium, Firefox, WebKit y Mobile Chrome, con exit code 0.
  Las auditorías del navegador no registraron errores de consola, errores de
  página, fallos de solicitudes ni errores de servidor.
- Los resultados de la matriz están en
  `evidence/runs/20261130T155647-0600-quality-gates/logs/e2e-full-after-dashboard-waits.log`;
  el intento focalizado está en `e2e-firefox-regression-attempt-03.log`.
- La ejecución previa de cobertura completó sus 342 pruebas, pero terminó con
  exit code 1 por los gates de cobertura de UI por rol (70%). Cobertura global:
  58,02% líneas, 55,32% statements, 52,47% funciones y 49,02% branches. Los
  grupos chofer, comercio, repartidor y soporte no alcanzan 70% en líneas ni
  statements; sus datos completos están en `coverage-ui-after.json`. El E2E
  ahora está corregido, pero el gate de cobertura sigue pendiente.
- El total único de suites al combinar 206 unitarias, 40 SQL, 96 integración
  y 68 E2E es **410 ejecutadas, 410 aprobadas, 0 fallidas y 0 omitidas**.
  Las 21 offline están incluidas en unitarias y las 342 pruebas de coverage
  son una repetición instrumentada, por lo que no se suman.

## Compartir viaje, ciclo SOS y validación final local

**Run ID:** `20261201T213938-local-share-sos-lifecycle`  
**Veredicto:** **COMPLETO para los comandos obligatorios ejecutados**.

- La migración `026_share_sos_lifecycle.sql` agrega RPCs para crear, revocar y
  consultar enlaces de viaje compartido y transicionar eventos SOS. Se
  conservaron permisos mínimos, auditoría y contador de accesos. Las pantallas
  nuevas usan el esquema y las RPCs locales.
- `scripts/seed-test-auth-users.mjs` aprovisiona idempotentemente las nueve
  cuentas con Admin API de Supabase local; `test:setup:local` ejecuta el reset
  y verifica usuarios, identidades, perfiles, roles y regiones. En la
  comprobación final separada, `npx supabase db reset`, `test:auth:seed` y
  `test:auth:verify` terminaron con exit code 0; el login e identidad pasaron
  9/9. No se imprimieron contraseñas ni tokens.
- Las pruebas Auth/RLS/Storage usaron `signInWithPassword`, JWT locales,
  supabase-js y PostgREST. Pasaron aislamiento anon/usuario/rol, aislamiento
  Jonacatepec–Tepoztlán, intentos de escalación passenger/support, cambio
  legítimo de nombre y teléfono, los cuatro buckets privados, accesos cruzados
  y enlaces firmados. `pg-direct` permaneció complementario para restricciones,
  triggers y validaciones SQL.
- Pasaron los casos de concurrencia de turnos, vehículo, aceptación de viaje y
  pedido, e idempotencia de cobros. Pasaron cancelaciones 1, 3, 4 y 5,
  advertencia/pausa, bloqueo durante pausa, expiración, ventana de 30 días,
  no atribuibles, revertidas e idempotencia.
- El E2E del flujo de chofer ahora espera el estado visible del dashboard y del
  turno antes de cambiar de ruta; las esperas evitan avanzar solo porque ya se
  mostró la navegación mientras el módulo lazy aún no se renderizó. Los casos
  Firefox y WebKit focalizados pasaron; la matriz canónica `npm run test:e2e`
  terminó con exit code 0 y 68/68 en Chromium, Firefox, WebKit y Mobile Chrome.
- Resultado final de pruebas únicas: **442 ejecutadas, 442 aprobadas, 0
  fallidas y 0 omitidas** (234 unitarias + 42 SQL + 98 integración + 68 E2E).
  `test:offline` repitió 21 pruebas ya incluidas en unitarias; `test:coverage`
  repitió las 374 pruebas unit/SQL/integración y no se suma al total.
- Cobertura global: 83,10% líneas, 77,28% statements, 70,95% funciones y 68,91%
  branches. Los grupos operativos también superaron sus gates de líneas y
  statements: chofer 77,72%/71,77%; comercio 79,33%/74,62%; repartidor
  80,12%/73,35%; soporte 74,13%/71,20%.
- `lint`, `typecheck`, `test:unit`, `test:sql`, `test:integration`,
  `test:offline`, `test:e2e`, `test:coverage` y `build` terminaron con exit
  code 0 después del reset final. Los logs se conservaron en
  `evidence/runs/20261201T213938-local-share-sos-lifecycle/logs/`.
- `test:e2e:preview` fue una exploración adicional, no el comando E2E
  obligatorio: terminó 63/68 porque el caso offline importa rutas fuente
  `/src/...` que no existen en el servidor estático preview y hubo un fallo
  separado de carga de módulo lazy en Firefox durante el flujo de viaje. No se
  cuenta como parte del resultado canónico; `npm run test:e2e` en servidor
  local de Vite pasó 68/68.
- No se usó Supabase remoto, `supabase link`, `supabase db push`, Firebase
  remoto ni despliegue. FCM no se declara completo.


## 2026-12-14 — Corrección incremental de seguridad R1 (run 20261214T201500-r1-remediation)

- Nueva migración `028_viajes_transition_hardening.sql`: trigger de máquina de estados y de columnas sensibles en `viajes`, RPC `transicionar_estado_viaje`, endurecimiento de `cancel_service` y `confirmar_pago_viaje` (NULL de `regla_precio_version`), y REVOKE de UPDATE/DELETE/TRUNCATE sobre `viajes` a `anon`/`authenticated`.
- Frontend: `ViajeEnProgreso.tsx` y `services/viaje.ts` usan RPC en lugar de UPDATE directo.
- Pruebas: unit, integración JWT (R1), e2e (limpieza vía RPC) actualizadas. Validación local completa con exit 0 (unit tras corregir un test).
- Pendientes: sin RPC excepcional de soporte/admin; chofer-cancelación y confirmación de pago sin consumidor UI. Veredicto: PARCIAL.
- Evidencia: `evidence/runs/20261214T201500-r1-remediation/`; impacto: `docs/technical/NEMI_R1_REMEDIATION_IMPACT.md`.

## 2026-12-14 — Corrección incremental F-01, F-02 y F-03 (run `20261214T212733-f01-f02-f03-correction`)
- Migración `029_cancellation_attribution_blocked_trip_recovery.sql`: `cancel_service` ignora `p_atribuible` (F-01); nuevas RPC de soporte regional `revertir_cancelacion_atribuible` y `resolver_viaje_bloqueado` (cancelación administrativa auditada, F-02).
- Frontend: `viaje.ts` y `SolicitudCancelacion.tsx` ya no envían `p_atribuible`. Pruebas unitarias actualizadas; `cancelations.test.ts` reescribe el caso que codificaba el defecto.
- Pruebas nuevas: `tests/integration/f01-f03-viajes-hardening.test.ts` (16 casos JWT, concurrencia, pago, autorizaciones negativas). Validación local completa con exit 0 (unit 235, sql 42, integración 114, offline 21, e2e 68, coverage 391, build).
- Pendientes: F-04 a F-07, decisión sobre admin/exención objetiva/completar viaje bloqueado, interfaz de soporte, `anon` EXECUTE heredado en `cancel_service`. Veredicto: PARCIAL.
- Evidencia: `evidence/runs/20261214T212733-f01-f02-f03-correction/`; impacto: `docs/technical/NEMI_F01_F02_F03_IMPACT.md`.

## 2026-12-14 — Corrección incremental A-01 y A-02 (run `20261214T222106-a01-a02-correction`)
- Nueva migración `030_cancel_service_terminal_orders_search_path.sql` (solo redefine `cancel_service`, misma firma, sin cambios de GRANT/REVOKE/RLS): A-01 rechaza pedidos `entregado` y `cancelado` antes de contar, insertar, pausar o actualizar; A-02 fija `search_path = pg_catalog, pg_temp` y califica todos los objetos como `public.*`.
- Pruebas nuevas: `tests/integration/a01-a02-cancel-service.test.ts` (18 casos JWT; 7 fallaban contra 029). Un primer intento de integración falló por una heurística propia de A02-04 y se corrigió dentro del test; el log se conservó.
- Validación local con exit 0: reset, seed, verify, lint, typecheck, unit 235, sql 42, integración 132, offline 21, e2e 68, coverage 409, build.
- Pendientes: A-03 a A-11. Veredicto: COMPLETO para A-01/A-02 (alcance de esta ejecución).
- Evidencia: `evidence/runs/20261214T222106-a01-a02-correction/`; impacto: `docs/technical/NEMI_A01_A02_IMPACT.md`.

## A-03, A-04, A-05, A-08 y A-10 (migración 031)
- Migración `031_cancellation_idempotency_summary_anon_execute.sql`: RPC `obtener_resumen_cancelaciones` (contador vigente), validación y conflicto controlado de `idempotency_key` en `cancel_service`, REVOKE de EXECUTE a anon, comentarios de columnas históricas y de `quien_cancelo` NULL.
- A-04 solo con pruebas; pausa ya emitida no se levanta al revertir una cancelación anterior (decisión humana pendiente).
- Pruebas: `tests/integration/a03-a10-cancellation-integrity.test.ts`. Evidencia: `evidence/runs/20261215T174506-a03-a04-a05-a08-a10/`; impacto: `docs/technical/NEMI_A03_A04_A05_A08_A10_IMPACT.md`.
- Revalidación P01-P15 (2026-12-15): `npm run test:integration -- tests/integration/pause-recalculation.test.ts` — 12/12 aprobadas, 0 fallidas, 0 omitidas; exit code 0; duración 19.54 s; API 54321 y PostgreSQL local 54332. Log: `evidence/runs/20261215T194656-pause-recalc-a06-a07/revalidation-20261215T2139/revalidation-verified.log`.

## Validación E2E A-06/A-07 — `20261215T223430-a06-a07-e2e-validation`
- Prevalidación: Docker activo; Supabase local `nemi-app` disponible (API 54321, PostgreSQL 54332); runner Playwright existente.
- Bloqueado antes de ejecutar Playwright: no había `NEMI_TEST_PASSWORD` en el proceso ni como clave en `.env.test.local`; el runner oficial generaría y escribiría la contraseña sintética en ese archivo. No se autorizó modificar configuración automáticamente.
- No se ejecutó suite focalizada ni regresión. No se crearon/modificaron pruebas ni código productivo. Inventario y cobertura existente, sin atribuir resultados históricos: `evidence/runs/20261215T223430-a06-a07-e2e-validation/e2e-scenarios.json`.
- Evidencia: `evidence/runs/20261215T223430-a06-a07-e2e-validation/`; veredicto `BLOQUEADO_POR_ENTORNO` (causa `BLOQUEADO_POR_FIXTURE`).

### Reanudación `resume-attempt-02` (2026-12-15)
- Auth local: login sintético aprobado; ejecución focalizada existente 6/6 aprobada en Chromium y Mobile Chrome, sin señales de navegador.
- El flujo ampliado completó las cinco cancelaciones y comprobó advertencia/pausa, pero falló al intentar una nueva solicitud durante la pausa: la UI mostró “Solicitud creada” y persistió una solicitud pendiente.
- Defecto productivo probable: `crear_solicitud_viaje` en `supabase/migrations/027_territory_capacity_passenger_pricing.sql` inserta la solicitud sin validar una pausa activa. No se modificaron producto ni migraciones.
- Por la regla de detenerse ante defecto productivo, reversión de soporte y regresión no se ejecutaron. Veredicto `PARCIAL`; evidencia: `evidence/runs/20261215T223430-a06-a07-e2e-validation/resume-attempt-02/`.

## Validación controlada de migración 033 — `20261216T175427-validation-033`
- Docker disponible (`29.9.2`); Supabase local mantiene PostgreSQL, API y servicios centrales activos en API 54321 y PostgreSQL 54332. Tres servicios auxiliares aparecen detenidos.
- Migración `032_cancellation_revert_pause_recalc.sql`: encontrada en archivos, pero no aparece aplicada en `supabase_migrations.schema_migrations`.
- Migración `033_block_trip_requests_during_active_pause.sql`: encontrada, pero no aparece aplicada en `supabase_migrations.schema_migrations`.
- La definición efectiva de `crear_solicitud_viaje` no contiene la validación de pausa activa y conserva el comportamiento previo.
- No se inició ni detuvo Supabase, no se aplicó la migración, no se hizo reset y no se ejecutaron integración, E2E ni regresión.
- Integración B01-B15, Chromium, Mobile Chrome y regresión limitada quedaron `NO_CUBIERTO` por detenerse ante `033` no aplicada.
- Evidencia: `evidence/runs/20261216T175427-validation-033/`.
- Veredicto: `BLOQUEADO_POR_MIGRACION`.

## Corrección controlada de migración 033 — `20261216T181450-migration-033-correction`
- Corrige exclusivamente `supabase/migrations/033_block_trip_requests_during_active_pause.sql`.
- Coordinación transaccional: bloqueos por usuario y por clave de idempotencia compatibles con `cancel_service` y con reintentos simultáneos.
- Idempotencia: reintentos iguales durante pausa devuelven la solicitud original; parámetros distintos o claves de otro usuario producen `P0003`.
- Contrato de pausa: `P0001` con mensaje estable `PAUSA_CANCELACIONES_ACTIVA: Cuenta en pausa por cancelaciones`.
- `search_path`: `pg_catalog, public, pg_temp`; tablas y funciones críticas calificadas.
- Pruebas: 5/5 pruebas estáticas C12-C16 aprobadas; typecheck aprobado; integración C01-C11 no ejecutada porque 032 y 033 siguen sin aplicarse.
- No se ejecutó `db reset`, no se aplicaron migraciones y no se modificó frontend ni código de cancelación.
- Evidencia: `evidence/runs/20261216T181450-migration-033-correction/`.
- Veredicto: `CORRECCIÓN_PREPARADA`.

## Aplicación local controlada de migraciones 032 y 033 — `20261216T205049-controlled-032-033`
- Docker activo y Supabase local disponible en API 54321 y PostgreSQL 54332.
- Estado inicial: 031 aplicada; 032 y 033 pendientes; sin otras migraciones pendientes.
- Aplicación incremental exitosa: `npx supabase migration up --output json`, exit 0.
- Estado final: 032 y 033 registradas en `supabase_migrations.schema_migrations`.
- Integridad: 032/033 no realizaron pérdida masiva; conteos de viajes/perfiles permanecieron iguales y cancelaciones quedaron limpias según fixtures.
- RPC efectivas: las cuatro funciones críticas existen con `SECURITY DEFINER`; EXECUTE de PUBLIC/anon revocado y authenticated conservado.
- Prueba C07 fortalecida solo en el test: C07-A aprobada; C07-B y C07-C quedaron incompletas por un defecto SQL 42883.
- Integración focalizada: 13 aprobadas, 6 fallidas. C12 aprobó el identificador estable de pausa.
- Defecto bloqueante: `pg_catalog.coalesce(text, unknown) does not exist` impide solicitudes normales y varios reintentos.
- C11 adicional: fixture de pasajero B no tiene dos zonas activas y operativas.
- Typecheck aprobado; 5 pruebas estáticas C12-C16 aprobadas.
- Chromium, Mobile Chrome y regresión limitada no ejecutados porque la integración focalizada falló.
- Evidencia: `evidence/runs/20261216T205049-controlled-032-033/`.
- Veredicto: `PARCIAL`.

## Corrección incremental SQLSTATE 42883 — `20261216T213132-migration-034-coalesce-fix`
- Causa confirmada: `pg_catalog.coalesce(text, unknown)` no existe; `COALESCE` es sintaxis especial de PostgreSQL.
- Migración creada: `supabase/migrations/034_fix_trip_request_coalesce_sqlstate.sql`.
- Sustituidas únicamente las dos expresiones de referencias de origen/destino por `COALESCE(...)`.
- Firma, retorno, `SECURITY DEFINER`, `search_path`, permisos, locks, idempotencia y bloqueo de pausa conservados.
- Aplicación local incremental: `npx supabase migration up --output json`, exit 0.
- Estado final: 034 registrada en `supabase_migrations.schema_migrations`.
- Definición efectiva: contiene `COALESCE(...)` y no contiene `pg_catalog.coalesce`.
- Pruebas estáticas 034: 3/3 aprobadas.
- Typecheck aprobado.
- Integración focalizada: 5 aprobadas, 14 omitidas, 0 fallidas.
- C11 no se ejecutó por instrucción explícita de no continuar ese bloque.
- E2E y regresión amplia no ejecutados por alcance.
- Evidencia: `evidence/runs/20261216T213132-migration-034-coalesce-fix/`.
- Veredicto: `VALIDADO`.