# Inspeccion forense: territorios, capacidad y precios

**Audit ID:** `20261202T152521-0600-territory-pricing-readonly`  
**Run territorial revisado:** `20261202T134530`  
**Baseline declarado:** `349aa949f4933e5255516dc0950af05f83dcf7cb`  
**Veredicto:** **PARCIAL**

## Alcance y método

Inspeccion de solo lectura del estado Git, artefactos del run territorial, migracion 027, seed local, frontend, pruebas y logs existentes. Esta auditoria no ejecuto reset, pruebas, build ni comandos de Supabase; no uso Supabase remoto. Los resultados atribuidos al bloque proceden exclusivamente de `evidence/runs/20261202T134530/`. Los resultados de otros runs no se mezclan ni se usan para demostrar este bloque.

El run ya tenia un worktree con 254 lineas de estado Git antes del bloque. Por eso los cambios en componentes y pruebas que ya aparecian como modificados en `git-status-before.txt` no pueden atribuirse con certeza a la implementacion territorial. El parche archivado es una instantanea contra HEAD de rutas relacionadas, no una afirmacion de autor o fecha.

## 1. Estado que se encontro

El resumen original del run sigue diciendo `in_progress`, fase `impact-design-before-sql-and-code`, `commands: []`, y afirma que no habia cambios SQL ni de aplicacion. Esa descripcion ya no refleja el estado que muestran los archivos y logs posteriores: existe la migracion 027, el reset local la aplico y se ejecutaron suites de integracion. El resumen no se actualizo y no es una evidencia final fiable.

El informe tecnico existente en `nemi-app/docs/technical/NEMI_TERRITORY_PRICING_IMPACT.md` tambien conserva el estado de diseño anterior. No se modifico porque la inspeccion autoriza solo crear el informe de auditoria y artefactos nuevos, no editar documentos existentes.

## 2. Modelo y cambios de esquema

La migracion no crea copias de `regiones`, `perfiles`, `vehiculos`, `solicitudes_viaje` o `viajes`. Extiende esas entidades y agrega `zonas`, `alias_zonas`, `propuestas_zona`, `configuracion_capacidad_regional` y `precios_habituales_chofer`; agrega RPCs para normalizar/buscar zonas, proponer y revisar zonas, registrar vehiculos, crear solicitudes, ofertar precios, confirmar oferta/pago y consultar rangos.

El log local registra que `supabase db reset` aplico `027_territory_capacity_passenger_pricing.sql` y el seed. Es evidencia de aplicacion en el stack local en ese momento; no demuestra despliegue remoto ni una migracion versionada en Git: el archivo de migracion sigue sin seguimiento.

## 3. Regiones y zonas

Jonacatepec esta configurada como region del piloto operativo. Tepoztlan permanece como region de prueba/no operativa. El seed agrega, para cada region, dos nombres de zona sinteticos (`Zona sintetica de origen` y `Zona sintetica de destino`), marcados `es_sintetica = true`; las zonas solo son operativas en Jonacatepec. No son un catalogo real de colonias.

La prueba JWT local de regiones, zonas y configuracion paso en la corrida enfocada: anon solo ve la region operativa; cada usuario ve su region autorizada; cada region ve dos zonas sinteticas propias y no expone el catalogo de la otra. La corrida amplia tambien conserva pruebas antiguas que esperan ambas regiones activas y tarifas distintas, incompatibles con la semantica de region de prueba y el precio nuevo; esas aserciones fallaron y requieren actualizarse, no reinterpretarse como una vulnerabilidad demostrada.

## 4. Capacidad y ocupacion

La migracion establece un maximo regional provisional de 3 plazas cobrables y limites iniciales por tipo: mototaxi 2, moto 2, camioneta 3, combi 3 y carro 3. La capacidad efectiva combina los limites regional, de tipo y de unidad; la interfaz valida el dato declarado contra el limite disponible. La solicitud cuenta plazas ocupadas y mantiene `bebes_sin_plaza` separado, sin sumar estos bebes a las plazas cobrables.

La capacidad sigue siendo provisional: no hay evidencia de homologacion fisica de unidades ni catalogo real de aforo. Aunque la interfaz etiqueta la capacidad como plazas cobrables, no se demostro en esta auditoria la capacidad fisica incluyendo/excluyendo el asiento del conductor. La suite amplia fallo al insertar un vehiculo de concurrencia sin registrar primero su capacidad (`22023`, `validar_capacidad_vehiculo()`); esa prueba/fixture necesita adaptarse al nuevo esquema. No se encontro una asercion ejecutada que pruebe especificamente el rechazo de cuatro pasajeros.

## 5. Precio por pasajero y compatibilidad

El flujo nuevo propuesto es: pasajero crea solicitud sin tarifa autoritativa; chofer con turno propone un precio unitario; el backend calcula `plazas_ocupadas * precio_por_pasajero`; el pasajero confirma y se congela el snapshot en MXN. Para `pasajero_v1`, la migracion fuerza incremento nocturno y tarifa de plataforma a cero. La funcion de rangos usa viajes completados con confirmacion bilateral, con umbrales de 10, 30 y 100 observaciones; no se encontro un consumidor del RPC de rangos en frontend ni pruebas ejecutadas de esos umbrales.

La compatibilidad historica no fue eliminada: `snapshot_tarifa_on_viaje_create()` conserva la ruta de tarifa base 15 + 6 por km y reparto 80/20 para filas heredadas/no `pasajero_v1`. La antigua RPC `aceptar_solicitud_viaje` se revoca para usuarios y falla explicitamente. No se reescriben valores historicos.

El test real de crear solicitud/ofertar/confirmar no llego a validar la oferta ni el snapshot en el run enfocado: la solicitud por RPC si se creo, pero la insercion del turno fallo antes de ofertar porque el chofer ya tenia un turno activo (`P0001`, HTTP 400). Por tanto, la formula se confirma por codigo/migracion, no por una ejecucion completa satisfactoria de ese flujo.

## 6. Propuestas de zonas e interfaz

La base contiene estados, trazabilidad regional y RPC de revision de propuestas. El cliente no presenta un flujo de revision en el dashboard de soporte y no se encontro una llamada frontend al RPC de rangos o a `revisar_propuesta_zona`. La propuesta del pasajero solo aparece cuando no hay ninguna zona, no cuando existe catalogo pero falta una colonia concreta. La gestion de propuestas queda incompleta de extremo a extremo.

Registro permite seleccionar region y zona habitual opcional; pasajero selecciona zonas, plazas y bebes; chofer puede proponer precio por pasajero y marcarlo como habitual; registro de vehiculo consulta limites de capacidad. Esas pantallas ya figuraban modificadas en el snapshot inicial, por lo que su atribucion temporal al bloque es indeterminada.

## 7. Auth local y prueba con JWT

El log de setup local documenta reset local, creacion de las nueve cuentas por Admin API local y verificacion `9/9` de login e identidades. `signInWithPassword` obtuvo sesiones para pasajero A/B, chofer A/B, comercio A/B, repartidor y los dos soportes; los registros de verificacion indican user ID, access token, refresh token, identidad de correo, perfil y region coincidentes. No se exponen contraseñas ni tokens en este informe.

La corrida enfocada contiene pruebas con `supabase-js`, anon key local y sesiones JWT reales. Pasaron: anon sin filas de perfiles privados; aislamiento de perfiles entre pasajeros; chofer A sin poder modificar a chofer B; comercio A sin pedidos de B; repartidor sin poder aceptar pedido ajeno; catalogos/configuracion por region; soporte de cada region limitado a sus perfiles e incidencias; y rechazo de mutaciones privilegiadas.

## 8. Aislamiento regional y escalacion

Las pruebas JWT enfocadas pasaron para soporte Jonacatepec/Tepoztlan: acceso permitido a datos propios y ausencia de filas de la otra region tanto en perfiles como en incidencias. Las lecturas denegadas aparecen como HTTP 200 con cero filas por RLS; la operacion real fue la esperada.

Pasajero no pudo insertar perfil admin, cambiar su rol a admin/soporte ni cambiar su region; soporte no pudo cambiarse a admin. Esas escrituras recibieron HTTP 403 / SQLSTATE `42501`. La actualizacion legitima de nombre y telefono recibio HTTP 200 y paso. Un test anterior dentro de la corrida amplia fallo al pedir con `.single()` una region ajena que ya no es visible; el test actualizado de region de prueba paso en la corrida enfocada.

## 9. Storage con supabase-js

En los cuatro buckets (`fotos-perfil`, `fotos-vehiculo`, `fotos-incidencia`, `comprobantes`) pasaron los casos con JWT real de anon denegado, propietario permitido, lectura/actualizacion/eliminacion cruzada denegadas, objeto privado no accesible por URL publica y signed URL temporal funcional. La lectura/metadata/signed URL del propietario fue HTTP 200; intentos anon y cruces generaron HTTP 400, con AccessDenied/NoSuchKey; la URL publica y signed URL expirada devolvieron HTTP 400.

Soporte Jonacatepec pudo descargar la incidencia de su region y soporte Tepoztlan no; para una incidencia de Tepoztlan ocurrio lo inverso. La prueba Storage del bucket `comprobantes` tambien verifico la expiracion de signed URL. Los logs de Storage no dependen de `service_role` para representar al usuario; la consulta SQL auxiliar de `owner_id` fue una verificacion complementaria.

## 10. PostgreSQL directo, concurrencia y cancelaciones

`pg-direct` permanece como complemento para restricciones, triggers, funciones y concurrencia; no sustituye las pruebas JWT. En la corrida enfocada se observaron y pasaron los rechazos de segundo turno del mismo chofer, uso concurrente del mismo vehiculo y segundo turno del mismo repartidor (`P0001`). Tambien paso la idempotencia de dos cobros con la misma `idempotency_key` y la asignacion concurrente del pedido a un repartidor.

La prueba de dos choferes ofertando la misma solicitud detecto `P0001: La solicitud ya tiene una oferta pendiente`, pero el test termino fallando durante limpieza: borrar el turno viola la FK `solicitudes_viaje_turno_chofer_id_fkey` (`23503`). No queda validada como prueba completa. La corrida amplia fallo tambien al preparar el vehiculo sin capacidad (`22023`). No hay resultado satisfactorio especifico para dos choferes confirmando simultaneamente el mismo viaje.

La corrida amplia ejecuto y aprobo las pruebas reales de cancelaciones: cancelacion 1, 3 y 4; cancelacion 5 con pausa de 24 horas; bloqueo durante pausa; expiracion de pausa; exclusiones fuera de 30 dias, no atribuibles y revertidas; e idempotencia de la misma llave. Son resultados de PostgreSQL/RPC registrados en el log, no una afirmacion sobre todos los posibles casos de cancelacion.

## 11. Integracion, ejecuciones y cobertura

La corrida de integracion amplia registro 98 pruebas: 90 aprobadas y 8 fallidas. Entre los fallos identificables: insercion directa de solicitud denegada con HTTP 403 / `42501` aunque un test antiguo esperaba permitirla; region ajena esperada por `.single()` pero oculta por la nueva politica (`PGRST116`); fixture de vehiculo sin capacidad (`22023`); expectativas antiguas sobre regiones/tarifas; y estado regional ausente para un test de soporte.

La repeticion enfocada registro 49 pruebas: 46 aprobadas y 3 fallidas. Fallos concretos: asercion de turno permitido recibio HTTP 400 / `P0001` porque el fixture ya tenia turno activo; ciclo de compartir viaje/SOS recibio HTTP 403 / `42501` al insertar directamente en `solicitudes_viaje`; y cleanup de concurrencia fallo con FK `23503`. No se clasifican todos los fallos como `PGRST301`. Las dos corridas se solapan y no se suman como pruebas unicas.

No hay evidencia de E2E ejecutado en este run, aunque exista una especificacion Playwright en el worktree. No hay `coverage-summary.json` ni ejecucion de cobertura atribuible al bloque; cobertura global y por modulo: **no medida**. Tampoco hay evidencia en este run de `test:unit`, `test:sql`, `test:offline`, lint, typecheck o build. El 75.68% y los resultados de E2E mencionados en una conversacion anterior pertenecen a otro run y no se usan para demostrar este bloque.

| Comando/ejecucion registrada | Resultado observable | Exit code persistido |
|---|---|---|
| `test:setup:local` / reset local | reset termina, aplica 027 y seed | No |
| `test:auth:seed` | 9 cuentas Auth creadas/vinculadas | No |
| `test:auth:verify` | 9/9 login e identidades | No |
| Integracion amplia | 98: 90 pass, 8 fail | No; suite fallida |
| Integracion enfocada | 49: 46 pass, 3 fail | No; suite fallida |
| E2E, cobertura, unit, SQL, offline, lint, typecheck, build | Sin evidencia de ejecucion en el run | No |

## 12. Entregables y conclusion

Los artefactos finales autorizados estan en `evidence/audits/20261202T152521-0600-territory-pricing-readonly/`. El informe preliminar en `nemi-app/docs/technical/` permanece sin cambios y obsoleto respecto al estado de la migracion.

**Veredicto: PARCIAL.** Hay migracion aplicada localmente, usuarios reales de Auth, aislamiento regional y Storage probados con JWT, y pruebas de cancelacion/concurrencia parcialmente satisfactorias. No es completo: integracion sigue fallando, el camino real de precio no termina, no existe flujo UI de revision de zonas, no hay E2E ni cobertura verificable del bloque, y varios artefactos previos siguen marcados como pendientes.
