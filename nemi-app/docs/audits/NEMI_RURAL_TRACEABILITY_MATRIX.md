# Matriz de trazabilidad rural NEMI

Audit ID: `20261202T090604`  
Modo: lectura solamente. Documento funcional: `C:\Users\jpaul\Downloads\nemi-analisis-rural-completo.docx` (SHA-256 `61201DEA20394480DF3DC92891C70802CC0089814B0C71A5111BDD421EB84D52`).  
Base de código inspeccionada: commit `349aa949f4933e5255516dc0950af05f83dcf7cb` más el árbol de trabajo preexistente. El estado de Git se capturó antes de crear entregables de auditoría. Ningún cambio productivo fue realizado.

La matriz JSON adjunta es el registro detallado de la auditoría en ese momento. Los resúmenes no son citas literales. En `evidence`, los campos omitidos significan `null`: no se encontró evidencia aplicable o suficiente. Los logs sustentan pruebas locales, no despliegues ni operaciones reales. Las secciones de resultados que siguen son el baseline anterior a las decisiones del 2026-12-02; el addendum final separa las reglas ahora definidas del estado de implementación y validación que no se volvió a probar.

## Conteo por clasificación

El cómputo se deriva de las 82 filas de `nemi-rural-traceability.json`; no representa un porcentaje de avance.

| Clasificación | Total |
|---|---:|
| IMPLEMENTADO_Y_VALIDADO | 7 |
| IMPLEMENTADO_SIN_PRUEBA_SUFICIENTE | 1 |
| PARCIAL | 30 |
| NO_IMPLEMENTADO | 24 |
| HISTÓRICO_DESACTUALIZADO | 2 |
| CONTRADICE_IMPLEMENTACIÓN_ACTUAL | 3 |
| REQUIERE_DECISIÓN_PRODUCTO | 2 |
| FUERA_DEL_PILOTO | 3 |
| EVIDENCIA_INSUFICIENTE | 10 |
| NO_APLICA | 0 |
| **Total** | **82** |

## Lectura ejecutiva de evidencia — baseline previo a decisiones

### Existe evidencia funcional que debe preservarse

- Login local con Auth real y las nueve cuentas de fixtures; las nueve identidades y perfiles coinciden y los tokens solo se registran como presentes. Evidencia: `nemi-app/evidence/runs/20261201T213938-local-share-sos-lifecycle/logs/auth-verify-final.log` y `auth-rls-real-final.log`.
- RLS de perfil, escalación de rol/región, aislamiento de soporte, cuatro buckets privados de Storage y las RPC de compartir viaje/SOS, probados localmente con JWT real y supabase-js; integración final 98/98.
- Aceptación de viaje, exclusión de turnos/vehículos, asignación concurrente de pedidos, cobro idempotente y cancelaciones se ejercitan en integración. La cobertura de cada requisito funcional no es uniforme; revisar las brechas de la matriz.
- Catálogo y productos ya existen; por tanto, la afirmación histórica de que no existe catálogo está desactualizada. Esto no demuestra todas las funciones deseadas (disponibilidad, cierre de comercio, catálogo visible al pasajero ni métricas de venta).

### Brechas y contradicciones relevantes — diagnóstico histórico de auditoría

- La recuperación por correo no se encontró.
- El formulario de registro pasa un identificador de región textual y el alta de perfil no garantiza el `id = auth.uid()`; los fixtures semillados sí cumplen esa relación, pero no prueban registro de extremo a extremo.
- FCM no está demostrado: la función local consultada usa nombres de columnas distintos a los que persiste el cliente y no realiza envío HTTP de FCM.
- La pantalla SOS toma una ubicación puntual, no publica seguimiento continuo. La creación del evento SOS y de la incidencia son operaciones separadas.
- La configuración vigente de tarifas y el cálculo 80/20 no corresponden a las medianas por ruta, al modo de descubrimiento ni a las comisiones que fija el DOCX.
- La aplicación permite trabajo regional con validaciones de región en aceptación, mientras el documento exige separar región base de región actual del servicio. No se halló un flujo de cambio contextual completo.
- E2E Vite dev: una ejecución anterior 66/68 y una repetición posterior 68/68. E2E preview: 63/68; no equivale a despliegue. Los cinco fallos preview incluyen cuatro variantes del caso de cola offline que importa módulos `/src/` y un flujo de viaje en Firefox.

## Evidencia local consolidada — baseline no revalidado en esta actualización

| Ejecución final registrada | Resultado |
|---|---:|
| Auth seed/verify | 9/9 login, identidad, perfil, rol y región |
| Unit | 234/234 |
| SQL | 42/42 |
| Integration | 98/98 |
| Offline dirigido | 21/21, subconjunto de unit |
| E2E dev, repetición final | 68/68 |
| E2E preview | 63/68 |
| Coverage | 374/374 ejecuciones instrumentadas; no son pruebas nuevas |
| Cobertura global | 83.10% líneas; 77.28% statements; 70.95% funciones; 68.91% branches |

No se suman `test:offline` ni `test:coverage` como pruebas únicas: el primero repite archivos de unit y el segundo vuelve a ejecutar pruebas. La ejecución canónica única contabilizada en los cuatro suites principales es 442 (234 + 42 + 98 + 68). Preview se informa aparte.

## Referencias

- Los detalles requisito por requisito, riesgos, dependencias, recomendaciones y decisiones están en [nemi-rural-traceability.json](../../../evidence/audits/20261202T090604/nemi-rural-traceability.json).
- El índice y origen de la evidencia está en [evidence-index.json](../../../evidence/audits/20261202T090604/evidence-index.json).
- Las limitaciones y evidencias faltantes se documentan en [missing-evidence.md](../../../evidence/audits/20261202T090604/missing-evidence.md).

## Addendum de decisiones funcionales — 2026-12-02

Este addendum no altera las 82 clasificaciones ni los resultados de la auditoría anterior. La decisión de producto puede estar definida mientras implementación y validación sigan parciales o no demostradas. Para las filas con ID se conserva la clasificación original en el JSON indicado arriba; el estado funcional aquí refleja la nueva decisión.

| Requisito / referencia | ESTADO_FUNCIONAL_DEFINIDO | ESTADO_IMPLEMENTACIÓN | ESTADO_VALIDACIÓN | PRIORIDAD_PILOTO | DECISIÓN_DE_PRODUCTO | BRECHA | ACCIÓN_FUTURA |
|---|---|---|---|---|---|---|---|
| Jonacatepec operativo; Tepoztlán solo prueba (`REGION-047/048/049`) | DEFINIDO | CONTRADICE_IMPLEMENTACIÓN según auditoría para contexto base/servicio; multizona PARCIAL | Parcial local; no demuestra operación productiva en ambas regiones | OBLIGATORIO / PRECONDICIÓN | Región del servicio rige tarifa/soporte; sin cambio operativo libre | Contexto de servicio y región base no tienen flujo completo demostrado | Diseñar flujo y autorización regional en bloque posterior |
| Zonas activas desde datos y “Mi colonia no aparece” | DEFINIDO | EVIDENCIA_INSUFICIENTE | No validado de punta a punta | OBLIGATORIO | Propuesta pendiente, sin alta automática | Selector, normalización y revisión no acreditados | Auditar/implementar tras autorización |
| Edad mínima 18 y activación controlada | DEFINIDO | EVIDENCIA_INSUFICIENTE | No validada para operación real | OBLIGATORIO para prestadores | Verificación operativa pendiente; no guardar documentos sin política | No hay evidencia de verificación aprobada | Resolver política y método |
| Capacidad de tres plazas ocupadas | DEFINIDO, PROVISIONAL | EVIDENCIA_INSUFICIENTE | No validada contra el valor aprobado | OBLIGATORIO | Valor solo para Jonacatepec durante piloto; bebés aparte | Regla no demostrada como configuración autoritativa | Validar backend y UI tras autorización |
| Precio por plaza (`PRECIO-042`) | DEFINIDO | EVIDENCIA_INSUFICIENTE para regla nueva | No validado contra fórmula nueva | OBLIGATORIO | Total por plazas ocupadas; sin mínimo | La decisión resuelve ambigüedad, pero no acredita recálculo ni experiencia | Diseño de cotización y pruebas futuras |
| Precio habitual y rangos (`PRECIO-040/041`) | DEFINIDO | NO_IMPLEMENTADO / CONTRADICE_IMPLEMENTACIÓN para descubrimiento | No validado con datos reales | OBLIGATORIO para captura; rangos DESEABLES | Rangos informativos; no ajustar precio automáticamente | No hay flujo de captura/analítica demostrado | Recopilar datos válidos y diseñar visualización |
| Congelar acuerdo (`PRECIO-043`) | DEFINIDO | IMPLEMENTADO_SIN_PRUEBA_SUFICIENTE según auditoría | Parcial; no acredita todas las instantáneas nuevas | OBLIGATORIO | Conservar precio/plazas y datos del acuerdo | Snapshot requerido es más amplio que evidencia previa | Diseñar snapshot final y verificar |
| Comisión $0 ~60 días (`COMISION-044`) | DEFINIDO | CONTRADICE_IMPLEMENTACIÓN según auditoría: lógica 80/20 observada | No hubo cobro real; gate financiero no ejecutado | OBLIGATORIO | $0, revisión día 30, no autoactivar día 60 | Código previo puede calcular split; no se modifica aquí | Auditoría/corrección financiera separada autorizada |
| Comisión futura (`COMISION-045/046/072`) | DEFINIDO parcialmente | NO_IMPLEMENTADO; deuda fuera del piloto | No validado | POST_PILOTO | Fijo, importe pendiente; sin deuda/pausa en piloto | Sin ledger/conciliación aprobados | No activar hasta resolver pendientes |
| Offline y estados (`OFFLINE-050`) | DEFINIDO | PARCIAL según auditoría | Unit offline previa 21/21; preview tuvo 4 fallos; reconexión E2E no completa | OBLIGATORIO | Pendiente hasta confirmación servidor; cola por usuario | Expiraciones y replay deben verificarse | Validar UX/expiraciones después de autorización |
| GPS y SOS (`VIAJE-015`, `SOS-029/030`) | DEFINIDO parcialmente | GPS puntual; ciclo SOS validado; atomicidad PARCIAL | Pruebas locales no demuestran GPS continuo ni atomicidad | OBLIGATORIO para flujo SOS; GPS DESEABLE/PENDIENTE | No GPS continuo autorizado; evento/incidencia deberán ser atómicos | Retención y transición integral pendientes | Diseño de privacidad y cambio técnico separado |
| FCM (`NOTIF-011`) | DEFINIDO | PARCIAL | No se validó entrega real a dispositivo | PRECONDICIÓN de piloto operativo | FCM principal; centro interno respaldo | Incompatibilidad observada; sin entrega E2E | Cerrar y probar antes de operación |
| Android (`ANDROID-054/055/056`) | DEFINIDO | NO_IMPLEMENTADO para APK/Play Store; manifest parcial | No validado en dispositivo | PRECONDICIÓN antes de distribución pública | Play Store, Internal Testing primero; Capacitor recomendado | Sin paquete Android probado | Diseño técnico y validación Android autorizados por separado |
| Cancelación canónica (`VIAJE-025`) | DEFINIDO | PARCIAL; auditoría encontró camino directo y RPC | Integración previa no valida todos los consumidores | OBLIGATORIO | Una RPC para transiciones operativas | Caminos no unificados | Bloque técnico separado; pruebas negativas/positivas |
| Multirrol (`AUTH-006`) | DEFINIDO como visión futura | NO_IMPLEMENTADO | No validado | POST_PILOTO | Un rol operativo a la vez; no modificar esquema ahora | Modelo/RLS aún sin diseño | Diseño y decisión de migración posteriores |
| Mensajería y llamada (`VIAJE-021`) | DEFINIDO | Llamada/VoIP no demostradas; chat no completado | No validado E2E | Chat DESEABLE; llamada por marcador | No VoIP; no declarar lectura | UX y entrega de mensajes requieren diseño | Evaluar después del piloto |

### Convenciones para el addendum

- `IMPLEMENTADO_Y_VALIDADO` y demás clasificaciones describen la auditoría anterior, no esta actualización.
- `DEFINIDO` significa decisión documental vigente; no implica código, pruebas ni aprobación de despliegue.
- `EVIDENCIA_INSUFICIENTE` y `NO_VALIDADO` se mantienen cuando no hay prueba específica para la regla recién decidida.
- Consulte [NEMI_PILOT_RULES.md](../product/NEMI_PILOT_RULES.md), [NEMI_DECISION_LOG.md](../product/NEMI_DECISION_LOG.md) y [NEMI_FUNCTIONAL_BASELINE.md](../product/NEMI_FUNCTIONAL_BASELINE.md) para reglas vigentes.
