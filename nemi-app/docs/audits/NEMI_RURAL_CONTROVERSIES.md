# Controversias funcionales y técnicas — registro histórico

> Esta tabla conserva las controversias y alternativas de la auditoría de solo lectura `20261202T090604`. Las decisiones del 2026-12-02 tienen precedencia sobre las columnas históricas de recomendación/decisión; no volver a tratar como abiertas las controversias ya resueltas. La matriz de estado vigente está en [NEMI_DECISION_LOG.md](../product/NEMI_DECISION_LOG.md) y [NEMI_UNRESOLVED_DECISIONS.md](../product/NEMI_UNRESOLVED_DECISIONS.md).

Audit ID: `20261202T090604`. La implementación observada se contrasta con `nemi-analisis-rural-completo.docx`; no se resuelve ninguna controversia en esta auditoría.

| # | Conflicto y evidencia observada | Riesgo / impacto | Opciones y recomendación técnica | Decisión humana |
|---|---|---|---|---|
| 1 | Play Store solamente frente a manifest web existente. El manifest no prueba PWA instalable. | Confundir metadatos web con distribución aprobada. | Mantener el requisito de distribución en Play Store; decidir explícitamente si un manifest web es metadata técnica o distribución. | Sí |
| 2 | React/Vite en web frente a APK Android. No se encontró proyecto Capacitor/Gradle ni artefacto Android. | El build web no demuestra instalación Android ni publicación. | Separar build web de empaquetado Android; no afirmar Play Store listo. | Sí |
| 3 | Tarifas regionales fijas actuales frente a mediana aprendida por ruta. | Precio incorrecto y disputa con choferes/pasajeros. | Diseñar migración de tarifa con datos pagados/completados, umbral y mediana; mantener separado hasta aprobar modelo. | Sí |
| 4 | Precio fijo frente a precio propuesto por chofer en modo descubrimiento. | RPC acepta usando configuración regional; no hay negociación/propuesta evidenciada. | Determinar reglas, límites y confirmación del pasajero antes de cambiar el flujo. | Sí |
| 5 | Precio por viaje frente a precio por pasajero. El documento exige declarar el modo antes de aceptar, pero no hay evidencia de campo/regla vigente. | Cobro ambiguo y reclamaciones. | Definir un valor por ruta/chofer y mostrar subtotal antes de aceptar. | Sí |
| 6 | Operación offline y cola reintentable frente a disponibilidad/aceptación en tiempo real. | Una solicitud encolada offline no puede asignarse en tiempo real hasta reconexión. | Definir qué acciones se encolan, cuáles requieren conectividad y cómo se evita duplicar solicitudes. | Sí |
| 7 | WhatsApp descrito como respaldo «sin señal». WhatsApp también requiere red; en DOCX solo debe apoyar avisos críticos y difusión, no pedir viajes/pedidos. | Mensajes perdidos, duplicación de pedidos o falsa expectativa de conectividad. | Limitar el canal a compartir/enviar avisos cuando exista conexión; no usarlo como transporte offline. | Sí |
| 8 | GPS cada cinco segundos frente a batería/datos. Compartir viaje y SOS muestran coordenadas puntuales; no se encontró transmisión GPS en vivo. | Riesgo de seguridad si se anuncia seguimiento que no existe; consumo elevado si se implementa sin límites. | Acordar permisos, intervalo, caducidad, consumo, retención y degradación de señal. | Sí |
| 9 | Chat interno frente a conectividad rural. No se encontró un chat de viaje completo. | Prometer comunicación que no funciona offline. | Definir almacenamiento, entrega diferida, retención y fallback telefónico. | Sí |
| 10 | «Llamada dentro de la app» es ambiguo entre abrir marcador telefónico y VoIP. No se encontró ninguno. | Coste/alcance técnico distinto y requisito de permisos/datos. | Elegir enlace al marcador o VoIP; no inferir uno del otro. | Sí |
| 11 | Un rol principal frente a múltiples roles por persona. Código/tests trabajan con un `tipo_usuario`; el documento permite añadir segundo rol. | Duplicar cuentas/perfiles o ampliar privilegios sin diseño. | Decidir un modelo de roles vinculados al mismo perfil, separado de un registro duplicado. | Sí |
| 12 | Región base frente a región temporal de actividad. El código de aceptación compara regiones; la UX de cambio contextual no fue verificada. | Rechazo de servicios legítimos fuera de la región de origen o fuga entre regiones. | Distinguir región del perfil, del servicio y del soporte; aprobación explícita para el flujo transregional. | Sí |
| 13 | Región del usuario frente a región del servicio. DOCX usa precio/soporte del lugar del servicio; implementación inspeccionada contiene comparaciones con región de origen. | Aplicar tarifa/soporte equivocados. | Mantener `region_id` del servicio persistido en operación y someterlo a RLS. | Sí |
| 14 | Soporte regional y asignación. RLS de perfiles/incidencias/SOS y pruebas por región existen; FCM a «todos los de soporte» no demuestra selección regional. | Exposición o notificación al equipo equivocado. | Mantener la autorización regional en DB y comprobar destinatarios de notificaciones por región. | Sí |
| 15 | Registro inclusivo sin documentos frente a verificación de conductores. DOCX exime documentos, pero pide identificación comunitaria/fotos; no se encontró flujo completo de verificación. | Excluir oferta rural o admitir perfiles sin confianza suficiente. | Aprobar evidencia mínima, responsable, auditoría y revisión manual sin imponer documentos prohibidos. | Sí |
| 16 | Comisión gratuita cuatro semanas y luego $1/viaje + $2/pedido frente a 80/20 actual. | Débito/cobro incorrecto y pérdida de confianza; riesgo financiero alto. | No usar el reparto 80/20 para el piloto; aprobar un ledger separado y periodo/cobro antes de activarlo. | Sí |
| 17 | Tarifa simulada/configurada frente a deuda real. No se verificó un libro de deuda/conciliación. | Saldo mostrado sin respaldo contable o cobros duplicados. | Mantener cualquier saldo como simulación hasta ledger, liquidación, recibo y conciliación aprobados. | Sí |
| 18 | Bloqueo por deuda frente a acceso a historial y soporte. DOCX prefiere pausa suave y conservar historial; instrucciones de auditoría excluyen activar deuda/bloqueos. | Bloqueo injusto y pérdida de acceso a soporte/historial. | Fuera de cambios de esta auditoría; decisión de política y apelación previa a implementar. | Sí |
| 19 | «No hay catálogo» histórico frente a catálogo/productos ya existentes en código, migración y pruebas. | Retrabajo/duplicación si se vuelve a crear tabla/pantalla. | No duplicar `productos`; auditar solo brechas de disponibilidad, descubrimiento y ventas diarias. | No, hecho verificable |
| 20 | «No hay login» histórico frente a login real y fixtures locales verificados. | Crear una segunda autenticación o volver a mocks totales. | Reutilizar Auth existente; mantener recuperación y registro como brechas separadas. | No, hecho verificable |

El registro estructurado, con estados, prioridades, impacto y alternativas, está en [controversies.json](../../../evidence/audits/20261202T090604/controversies.json).

## Disposición documental al 2026-12-02

Las siguientes controversias quedan resueltas para las reglas funcionales del piloto, aunque la implementación siga pendiente o contradiga el acuerdo:

- **C01–C02:** React/Vite se conserva; Play Store es canal público previsto, Internal Testing primero; Capacitor solo recomendación.
- **C03–C05:** precio por pasajero que ocupa plaza; precio habitual por chofer y rangos informativos; matriz tarifaria no se activa todavía.
- **C06–C07:** estados offline y categorías quedan definidos; vencimientos siguen provisionales. WhatsApp automático queda fuera; compartir manual requiere conexión.
- **C08:** GPS continuo no queda autorizado; intervalo/retención siguen pendientes.
- **C09–C10:** chat ligado al viaje/pedido con estados comprobables; llamada abre marcador; sin VoIP ni afirmación de lectura.
- **C11:** multirrol es visión post-piloto con un rol operativo a la vez; modelo y migración pendientes.
- **C12–C14:** Jonacatepec única región operativa; servicio determina tarifa/soporte; Tepoztlán solo prueba multizona. FCM real sigue siendo precondición operativa.
- **C16–C18:** comisión real $0 por aproximadamente 60 días, sin 80/20; comisión futura, deuda y pausa no se activan automáticamente.
- **C19–C20:** catálogo y login se mantienen como hechos de la auditoría anterior; no crear duplicados. Recuperación y brechas de registro siguen separadas.

Continúan sin resolución operativa los temas de identificación rural, verificación de edad, criterios comerciales de comercio/reparto, privacidad documental, retención GPS y metas/recursos de campo. Las decisiones completas y sus pendientes se registran en los documentos de producto enlazados arriba.
