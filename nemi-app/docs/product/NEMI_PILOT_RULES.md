# Reglas funcionales del piloto NEMI

**Vigencia:** decisiones aprobadas documentalmente el 2026-12-02.  
**Región operativa:** Jonacatepec, Morelos.  
**Estado:** fuente funcional del piloto; no es especificación de implementación ni certificación de la aplicación.

> Una regla descrita aquí no se considera implementada. Las brechas y su evidencia conservan el estado de la auditoría local `20261202T090604`. No se autoriza desarrollar funciones por el solo hecho de documentarlas.

## 1. Región y escalabilidad

- Jonacatepec es la única región operativa del piloto.
- La arquitectura deberá poder configurar localidades, colonias, municipios, comunidades rurales, zonas urbanas y regiones compatibles sin cambios de TypeScript.
- Cada región podrá configurar zonas, tipos/capacidades de vehículo, precios, horarios, incrementos nocturnos, métodos de pago, documentos, vocabulario, soporte, reglas comerciales y comisión.
- Tepoztlán es región de prueba multizona, no región operativa real hasta autorización expresa.
- No se permite el cambio operativo temporal libre de región durante el piloto.
- Distinguir región base del perfil, región operativa, región del servicio, zona habitual, origen y destino. Tarifa y soporte corresponden a la región del servicio.

## 2. Colonias, localidades y zonas

- El registro obtiene las zonas activas desde datos de la región, no de listas escritas directamente en React.
- La persona elige su zona habitual. La ubicación puede sugerirla, nunca imponerla; se puede corregir manualmente.
- “Mi colonia no aparece” envía una propuesta pendiente. No crea una zona oficial automáticamente.
- Soporte normaliza variantes de nombres y revisa duplicidades antes de publicar zonas.

## 3. Edad mínima y activación

- Para operar como chofer o repartidor se requieren 18 años cumplidos.
- Una persona menor de 18 no puede iniciar turno, aceptar viaje/pedido, registrar cobro ni operar como prestador.
- La validación autoritativa corresponde al backend cuando se implemente. La activación del prestador es controlada.
- El método operativo de verificación sigue pendiente. No almacenar documentos oficiales sin política de privacidad y retención.

## 4. Capacidad y plazas

- Máximo provisional del piloto en Jonacatepec: tres pasajeros que ocupan plaza. La persona conductora no se cuenta.
- Bebés que no ocupan plaza se muestran aparte y no se consideran pasajeros cobrables.
- La interfaz debe distinguir plazas ocupadas y bebés sin plaza; total cobrable = plazas ocupadas.
- La capacidad se configurará por región, tipo de vehículo, unidad y vigencia; no es un límite global.
- El sistema deberá impedir superar la capacidad configurada. La regla de bebés requiere advertencia operativa y validación regulatoria pendiente.

## 5. Precio del viaje

- Durante el piloto se cobra por pasajero que ocupa plaza; no hay importe mínimo adicional.
- Fórmula funcional: `total = pasajeros_cobrables × precio_por_pasajero`.
- Ejemplo: $10 por plaza y dos plazas ocupadas = $20; dos plazas y un bebé sin plaza = $20. Los ejemplos no fijan una tarifa real.
- No existe tarifa regional única. El precio puede variar por colonia, localidad, zona o ruta.
- El precio no se codifica en frontend; el valor enviado por el cliente no es autoridad.
- Antes de confirmar se debe mostrar el precio acordado. Al aceptarse, el servicio conserva una instantánea del acuerdo.
- La validación autoritativa del precio y el total corresponde al backend cuando se implemente.

La instantánea futura conserva región, origen, destino si existe, tipo de vehículo, plazas ocupadas, bebés sin plaza, precio por pasajero, incremento nocturno si aplica, total acordado, fuente/regla del precio, fecha y vigencia.

## 6. Descubrimiento de precios

- Los choferes registran sus precios habituales. Nemi no impone un precio oficial inicial.
- Solo alimentan rangos orientativos viajes completados con cobro confirmado, chofer habilitado, zona y plazas identificadas, sin cancelación ni reversión y dentro de límites razonables.
- Umbrales informativos: menos de 10 registros válidos `DATOS_INSUFICIENTES`; 10–29 `RANGO_PRELIMINAR`; 30 o más `RANGO_ORIENTATIVO`; 100 o más `RANGO_CON_MAYOR_ESTABILIDAD`.
- Se pueden mostrar mediana, rango habitual, número de observaciones y fecha de actualización.
- El rango informa; no cambia precios, no obliga al chofer, no cambia viajes confirmados y no genera comisión ni deuda.
- Diferenciar precio habitual informado por chofer, rango observado y precio acordado.

## 7. Matriz de rutas e incremento nocturno

- No se define ni activa aún una matriz tarifaria origen-destino. Se recopilan datos reales para diseñarla después.
- Las observaciones de ruta incluyen origen, destino, precio por pasajero, vehículo, plazas, fecha, horario, viaje completado y cobro confirmado.
- El incremento nocturno puede configurarse por región/zona, días, zona horaria, vigencia y monto adicional por pasajero. La propuesta recomendada es monto fijo, no porcentaje.
- Horarios y monto nocturno permanecen sin definir; el incremento está inactivo hasta decisión expresa.

## 8. Comisión y pagos de comisión

- Días 1–30: comisión real $0, medir adopción/viajes/pedidos, corregir errores y simular escenarios internamente.
- Día 30: revisión comercial; no fija todavía el importe futuro.
- Días 31–60: comisión real $0; comunicar cambios solo si existe decisión expresa.
- Después del día 60 no se activa ningún cobro automáticamente.
- No hay deuda retroactiva, deuda, bloqueo ni pausa por saldo durante el piloto.
- Cualquier comisión futura será fija por viaje completado y pedido entregado; no se genera por cancelación o rechazo. Su importe sigue pendiente. No se usa 80/20. $1 por viaje y $2 por pedido son únicamente valores para simulación, no una tarifa aprobada.
- No solicitar datos bancarios al iniciar. Los pagos futuros no se implementan hasta definir entidad legal/fiscal, ledger, conciliación, términos y avisos.
- SPEI, CoDi o depósito con referencia son opciones recomendadas para evaluar; se usaría cuenta empresarial/entidad legal, sin exponer datos bancarios personales.

## 9. Offline

- Toda acción local sin confirmación del servidor muestra `PENDIENTE_DE_ENVIAR`; nunca “confirmada”.
- Se pueden encolar solicitudes de viaje, pedidos, borradores de incidencia y ciertos datos no concurrentes.
- Requieren conexión: aceptar viaje/pedido, confirmar precio, validar disponibilidad, confirmar cobro en servidor y confirmar recepción de SOS.
- Cola aislada por usuario; no procesar la cola previa después de cambiar de sesión.
- Vencimientos recomendados, aún por validar: viaje 10 minutos, pedido 15 minutos, incidencia sin expiración automática; SOS con reintento prioritario y aviso claro de que no fue recibido.
- Si una acción venció, pedir confirmación al reconectar.

## 10. GPS y SOS

- No se autoriza GPS continuo con esta actualización. Propuesta preliminar: solo viaje/SOS activo, intervalo aproximado de 10 segundos, movimiento relevante (ejemplo: 15 m), pausa al detenerse y fin al completar/cancelar.
- Permiso contextual y retención limitada; el periodo exacto queda pendiente.
- Estados de SOS: creado localmente, pendiente de envío, recibido por servidor, en atención, resuelto y cancelado.
- No indicar “SOS recibido” antes de confirmación del servidor.
- Diseño futuro: evento SOS e incidencia, historial, auditoría y evento de notificación pendiente se crean atómicamente. Notificación puede enviarse después.
- Se conserva la implementación actual hasta que se apruebe un bloque técnico incremental.

## 11. Android y distribución

- Se mantiene React, Vite y TypeScript. Capacitor es recomendación, no integración autorizada.
- Play Store es el canal público previsto; la primera distribución futura será Internal Testing.
- PWA/web puede conservarse para desarrollo, pruebas, caché y uso interno; no publicitar instalación desde navegador durante el piloto.
- Empaquetado y publicación Android aún no están demostrados.

## 12. Notificaciones, chat y llamada

- FCM es el canal principal; el centro interno es respaldo. FCM técnico y operativo debe cerrarse antes del piloto operativo.
- WhatsApp automático queda fuera. Compartir manualmente con Android Sharesheet puede incluirse en el futuro piloto cuando exista conectividad.
- Chat ligado al viaje/pedido: estados pendiente, enviado y entregado; no afirmar lectura sin implementación verificable.
- La llamada abre el marcador telefónico. No implementar VoIP.
- Esta documentación no autoriza integrar FCM, chat ni telefonía.

## 13. Cancelaciones

- Una única RPC canónica debe aplicar contador, advertencia, pausa si se autoriza, idempotencia, auditoría y hora del servidor.
- El frontend no cancela mediante UPDATE directo.
- Cualquier corrección requiere bloque técnico separado; esta regla no autoriza modificar RPC, RLS o migraciones.

## 14. Multirrol

- La visión futura permite varios roles asociados a una cuenta, con un único rol operativo activo a la vez.
- No crear cuentas duplicadas para una persona.
- No cambiar `tipo_usuario`, crear `roles_usuario` ni migrar el modelo durante esta fase.

## 15. Estado de evidencia

La auditoría local previa reportó login Auth de 9/9 fixtures, controles regionales probados, aceptación concurrente y ciclo de compartir/SOS con pruebas locales. También observó brechas en perfil/registro, modelo tarifario, cancelación por caminos múltiples, FCM, seguimiento GPS, atomicidad SOS/incidencia y empaquetado Android. Consultar la [matriz de trazabilidad](../audits/NEMI_RURAL_TRACEABILITY_MATRIX.md) y el [inventario de evidencia faltante](../../../evidence/audits/20261202T090604/missing-evidence.md). Nada de lo anterior valida producción ni convierte las reglas de este documento en capacidades implementadas.
