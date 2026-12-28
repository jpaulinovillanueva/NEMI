# NEMI Decision Log

**Vigente desde:** 2026-12-02  
**Autoridad:** decisiones expresas de la actualización documental controlada.  
**Uso:** referencia funcional; ninguna entrada autoriza implementación. Consultar [NEMI_PILOT_RULES.md](./NEMI_PILOT_RULES.md), [NEMI_UNRESOLVED_DECISIONS.md](./NEMI_UNRESOLVED_DECISIONS.md) y [NEMI_SUPERSEDED_RULES.md](./NEMI_SUPERSEDED_RULES.md).

La situación de implementación indicada abajo es la constatada por la auditoría local `20261202T090604`. Documentar una regla no cambia ese estado ni acredita pruebas nuevas.

## Decisiones vigentes

### DEC-REG-001 — Región operativa inicial

- **Fecha:** 2026-12-02. **Tema:** región piloto. **Estado:** VIGENTE.
- **Decisión:** Jonacatepec es la única región operativa del piloto. Tepoztlán permanece como región de prueba multizona; no se autoriza operación real allí ni cambio operativo temporal libre de región.
- **Motivo:** limitar la operación real sin cerrar la posibilidad de escalar.
- **Regla anterior:** región secundaria/temporal como capacidad operativa del piloto. **Estado anterior:** SUSTITUIDA.
- **Alcance:** PILOTO. **Impacto esperado:** evita activar servicios, tarifas o soporte en regiones no autorizadas.
- **Componentes futuros:** selección de región y contexto del servicio. **Base de datos futura:** regiones, zonas y estado operativo. **Seguridad futura:** autorización por región del servicio.
- **Pendientes relacionados:** activar una segunda región y aprobar su operación real. **Autorización de implementación:** NO_AUTORIZADA.

### DEC-REG-002 — Identidades geográficas

- **Fecha:** 2026-12-02. **Tema:** regiones y zonas. **Estado:** VIGENTE.
- **Decisión:** distinguir región base del perfil, región operativa, región del servicio, zona habitual, origen y destino. Tarifa y soporte se resuelven por región del servicio.
- **Motivo:** evitar mezclar domicilio, ubicación habitual y contexto de una solicitud.
- **Regla anterior:** tratar `region_id` del perfil como región suficiente para todo servicio. **Estado anterior:** PARCIALMENTE_SUSTITUIDA.
- **Alcance:** CONFIGURABLE_POR_REGIÓN. **Impacto esperado:** atribución correcta de precio, oferta y soporte.
- **Componentes futuros:** onboarding, solicitud, aceptación y soporte. **Base de datos futura:** referencias separadas para perfil, servicio y zonas. **Seguridad futura:** políticas que limiten lectura/escritura por la región asociada al servicio.
- **Pendientes relacionados:** activación de segunda región; diseño del contexto regional. **Autorización de implementación:** REQUIERE_DISEÑO.

### DEC-ZON-001 — Catálogo de zonas

- **Fecha:** 2026-12-02. **Tema:** colonias y localidades. **Estado:** VIGENTE.
- **Decisión:** las zonas activas se obtienen de la base de datos según región. El usuario elige su zona habitual; la ubicación puede sugerir, pero no imponer. “Mi colonia no aparece” crea una propuesta pendiente, nunca una zona oficial automática. Soporte normaliza nombres y evita duplicados.
- **Motivo:** respetar los nombres locales y mantener control editorial.
- **Regla anterior:** zonas estáticas en la interfaz o alta automática de zonas. **Estado anterior:** SUSTITUIDA.
- **Alcance:** PILOTO y CONFIGURABLE_POR_REGIÓN. **Impacto esperado:** selección coherente y propuestas revisables.
- **Componentes futuros:** registro, selector de zona y cola de revisión de soporte. **Base de datos futura:** catálogo de zonas y propuestas con estado. **Seguridad futura:** autorización de revisión y publicación.
- **Pendientes relacionados:** responsables y tiempos de revisión. **Autorización de implementación:** REQUIERE_DISEÑO.

### DEC-AGE-001 — Edad mínima de prestadores

- **Fecha:** 2026-12-02. **Tema:** edad. **Estado:** VIGENTE.
- **Decisión:** choferes y repartidores deben tener 18 años cumplidos para operar. La activación de prestadores será controlada. El método operativo de verificación de mayoría de edad está pendiente. No almacenar documentos oficiales sin política de privacidad y retención.
- **Motivo:** establecer una condición de elegibilidad sin inventar un proceso de verificación.
- **Regla anterior:** verificación documental sin proceso definido. **Estado anterior:** PARCIALMENTE_SUSTITUIDA.
- **Alcance:** PILOTO. **Impacto esperado:** restringir el acceso operativo de prestadores no elegibles.
- **Componentes futuros:** onboarding y activación de prestador. **Base de datos futura:** estado y resultado mínimo de elegibilidad, sujeto a diseño. **Seguridad futura:** control de permisos de operación.
- **Pendientes relacionados:** verificación, responsable y manejo de documentos. **Autorización de implementación:** REQUIERE_DISEÑO.

### DEC-CAP-001 — Capacidad provisional

- **Fecha:** 2026-12-02. **Tema:** plazas. **Estado:** VIGENTE, PROVISIONAL.
- **Decisión:** máximo provisional de tres pasajeros que ocupan plaza en Jonacatepec durante el piloto. La persona conductora no cuenta. Bebés que no ocupan plaza se muestran por separado y no son pasajeros cobrables. La capacidad debe poder configurarse por región, vehículo, unidad y vigencia.
- **Motivo:** hacer explícita la capacidad cobrada sin convertir el valor local en regla global.
- **Regla anterior:** hasta cuatro pasajeros o conteo indiferenciado. **Estado anterior:** SUSTITUIDA.
- **Alcance:** PILOTO y CONFIGURABLE_POR_REGIÓN. **Impacto esperado:** impedir solicitudes por encima de la capacidad configurada.
- **Componentes futuros:** formulario de solicitud y disponibilidad de vehículo. **Base de datos futura:** capacidad y snapshot de ocupación. **Seguridad futura:** validación autoritativa en backend.
- **Pendientes relacionados:** tratamiento regulatorio de bebés sin plaza. **Autorización de implementación:** NO_AUTORIZADA.

### DEC-PRICE-001 — Precio por pasajero

- **Fecha:** 2026-12-02. **Tema:** cálculo del viaje. **Estado:** VIGENTE, PROVISIONAL PARA EL PILOTO.
- **Decisión:** el piloto cobra por pasajero que ocupa plaza, sin importe mínimo adicional: `total = pasajeros_cobrables × precio_por_pasajero`. El precio aceptado se muestra antes de confirmar.
- **Motivo:** resolver la elección anterior entre precio por unidad y por persona para el piloto.
- **Regla anterior:** precio por viaje o modalidad por viaje/por persona sin regla cerrada. **Estado anterior:** SUSTITUIDA para el piloto.
- **Alcance:** PILOTO. **Impacto esperado:** cálculo visible y reproducible para pasajero y prestador.
- **Componentes futuros:** solicitud, aceptación, cierre y recibo. **Base de datos futura:** snapshot de plazas, precio unitario, total y vigencia. **Seguridad futura:** cálculo y validación del importe en backend.
- **Pendientes relacionados:** legalidad/seguridad de bebés sin plaza; implementación y pruebas del cálculo. **Autorización de implementación:** REQUIERE_DISEÑO.

### DEC-PRICE-002 — Descubrimiento de precios

- **Fecha:** 2026-12-02. **Tema:** precios observados. **Estado:** VIGENTE.
- **Decisión:** los choferes registran sus precios habituales; Nemi podrá mostrar mediana, rango, número de observaciones y fecha de actualización a partir de viajes completados, cobro confirmado, prestador habilitado, zona y plazas identificadas, sin cancelación ni reversión y dentro de límites razonables. Umbrales: menos de 10 `DATOS_INSUFICIENTES`; 10–29 `RANGO_PRELIMINAR`; 30 o más `RANGO_ORIENTATIVO`; 100 o más `RANGO_CON_MAYOR_ESTABILIDAD`.
- **Motivo:** describir precios locales observados sin imponer una tarifa.
- **Regla anterior:** tarifa única regional, valor fijo inicial o aplicación automática de una mediana. **Estado anterior:** SUSTITUIDA.
- **Alcance:** PILOTO para registrar precios; CONFIGURABLE_POR_REGIÓN para límites y fuentes. **Impacto esperado:** información contextual, no control de precio.
- **Componentes futuros:** captura del precio habitual e indicador orientativo. **Base de datos futura:** observaciones y snapshot auditable. **Seguridad futura:** validación de elegibilidad y protección contra manipulación.
- **Pendientes relacionados:** límites razonables, ventana de datos y supervisión. **Autorización de implementación:** REQUIERE_DISEÑO.

### DEC-PRICE-003 — Matriz origen-destino

- **Fecha:** 2026-12-02. **Tema:** tarifas por ruta. **Estado:** VIGENTE.
- **Decisión:** no activar todavía una matriz tarifaria origen-destino. Recopilar, sin automatizar precios, origen, destino, precio por pasajero, vehículo, plazas, fecha/hora, viaje completado y cobro confirmado.
- **Motivo:** basar el diseño posterior en evidencia local real.
- **Regla anterior:** tarifa por distancia como única autoridad. **Estado anterior:** SUSTITUIDA.
- **Alcance:** POST_PILOTO para la matriz activa. **Impacto esperado:** evitar cotizaciones automáticas no aprobadas.
- **Componentes futuros:** analítica tarifaria. **Base de datos futura:** observaciones etiquetadas por ruta y vigencia. **Seguridad futura:** integridad de registros de precio.
- **Pendientes relacionados:** suficiente evidencia local y aprobación de un modelo. **Autorización de implementación:** NO_AUTORIZADA.

### DEC-PRICE-004 — Incremento nocturno

- **Fecha:** 2026-12-02. **Tema:** horarios nocturnos. **Estado:** VIGENTE, INACTIVO.
- **Decisión:** permitir configurar un monto fijo adicional por pasajero; no quedan definidos horario, días ni importe. La recomendación fija no equivale a aprobación de activar el recargo.
- **Motivo:** admitir diferencias regionales sin codificar una tarifa global.
- **Regla anterior:** recargo calculado sin ventana o valor aprobado. **Estado anterior:** PARCIALMENTE_SUSTITUIDA.
- **Alcance:** CONFIGURABLE_POR_REGIÓN. **Impacto esperado:** un recargo solo aplicable con vigencia explícita.
- **Componentes futuros:** cotización y aceptación. **Base de datos futura:** región, zona, días, zona horaria, vigencia y monto. **Seguridad futura:** validación del monto y del periodo por backend.
- **Pendientes relacionados:** hora inicial/final e importe. **Autorización de implementación:** NO_AUTORIZADA.

### DEC-COM-001 — Promoción de lanzamiento

- **Fecha:** 2026-12-02. **Tema:** comisión durante el lanzamiento. **Estado:** VIGENTE.
- **Decisión:** periodo promocional de aproximadamente 60 días, comisión real $0. Revisar condiciones comerciales el día 30. Días 31–60 siguen en $0. Al día 60 no se activa ningún cobro automáticamente.
- **Motivo:** sustituir la promoción anterior de cuatro semanas y evitar cobros inferidos.
- **Regla anterior:** cuatro semanas gratuitas. **Estado anterior:** SUSTITUIDA.
- **Alcance:** PILOTO. **Impacto esperado:** no generar deuda ni comisión por servicios del periodo promocional.
- **Componentes futuros:** configuración de campaña y reportes. **Base de datos futura:** fechas/vigencia si se autoriza; no crear ledger de cobro por esta documentación. **Seguridad futura:** impedir cobros no autorizados.
- **Pendientes relacionados:** duración/calendario definitivo y política posterior al día 60. **Autorización de implementación:** NO_AUTORIZADA.

### DEC-COM-002 — Comisión posterior y saldo

- **Fecha:** 2026-12-02. **Tema:** monetización posterior. **Estado:** VIGENTE.
- **Decisión:** cualquier comisión futura será fija por viaje completado y pedido entregado, no porcentual ni 80/20. Su importe no está decidido. No hay deuda retroactiva, deuda activa, pausa por saldo ni bloqueo durante el piloto. Los ejemplos anteriores de $1/$2 solo pueden usarse en simulaciones.
- **Motivo:** separar una hipótesis de precio del cobro real y evitar reutilizar el split 80/20.
- **Regla anterior:** $1/viaje y $2/pedido como importe decidido, 80/20 o deuda con tope de $50. **Estado anterior:** SUSTITUIDA.
- **Alcance:** POST_PILOTO. **Impacto esperado:** evitar cobros y suspensiones no autorizados.
- **Componentes futuros:** ledger, estados de comisión y conciliación. **Base de datos futura:** saldos por actor y servicio, solo tras aprobación. **Seguridad futura:** autorización transaccional, auditoría y acceso continuo a historial/soporte.
- **Pendientes relacionados:** importe, entidad legal/fiscal, liquidación, recibos y política de pausa. **Autorización de implementación:** NO_AUTORIZADA.

### DEC-PAY-001 — Pago de comisiones

- **Fecha:** 2026-12-02. **Tema:** método futuro de pago. **Estado:** VIGENTE, FUTURO.
- **Decisión:** no cobrar comisiones durante los 60 días. Como recomendación futura, evaluar SPEI, CoDi o depósito con referencia a cuenta empresarial/entidad legal. No mostrar datos bancarios personales. No habilitar pagos antes de definir entidad legal/fiscal y obligaciones correspondientes.
- **Motivo:** proteger a usuarios y prestadores y mantener trazabilidad.
- **Regla anterior:** recibir comisión directamente en cuenta personal o activar pago sin entidad definida. **Estado anterior:** SUSTITUIDA.
- **Alcance:** POST_PILOTO. **Impacto esperado:** pagos identificables, conciliables y con soporte.
- **Componentes futuros:** estado de cuenta, recibos y soporte. **Base de datos futura:** ledger y referencias de liquidación. **Seguridad futura:** minimización de datos y control de acceso financiero.
- **Pendientes relacionados:** entidad legal/fiscal y conciliación. **Autorización de implementación:** NO_AUTORIZADA.

### DEC-OFF-001 — Estados offline

- **Fecha:** 2026-12-02. **Tema:** operaciones sin conexión. **Estado:** VIGENTE.
- **Decisión:** las escrituras locales se muestran `PENDIENTE_DE_ENVIAR`, nunca confirmadas antes del servidor. Se pueden encolar solicitudes de viaje, pedidos, borradores de incidencia y ciertos datos no concurrentes. Aceptar servicio, confirmar precio/disponibilidad, confirmar cobro en servidor y marcar SOS recibido requieren conexión. La cola se aísla por usuario y no se reproduce tras cambiar de sesión. Valores recomendados: viaje 10 min, pedido 15 min, incidencia sin vencimiento automático y SOS con reintento prioritario y aviso explícito. Una operación vencida requiere confirmación al reconectar.
- **Motivo:** evitar confirmar localmente operaciones que dependen de disponibilidad o concurrencia.
- **Regla anterior:** mostrar operaciones en cola como completadas o reproducir la cola entre sesiones. **Estado anterior:** SUSTITUIDA.
- **Alcance:** PILOTO. **Impacto esperado:** estados veraces y menos duplicados.
- **Componentes futuros:** cola local, interfaz y reconciliación. **Base de datos futura:** claves idempotentes y estado servidor. **Seguridad futura:** aislamiento de datos por usuario.
- **Pendientes relacionados:** validar expiraciones y UX en reconexión. **Autorización de implementación:** REQUIERE_DISEÑO.

### DEC-GPS-001 — Seguimiento GPS y SOS

- **Fecha:** 2026-12-02. **Tema:** ubicación. **Estado:** VIGENTE, PENDIENTE DE DISEÑO.
- **Decisión:** GPS continuo no queda autorizado en esta ejecución. La propuesta funcional preliminar es seguir solo durante viaje/SOS, con intervalo aproximado de 10 segundos, actualización por desplazamiento relevante (ejemplo: 15 m), pausa al detenerse, fin al completar/cancelar y permiso contextual. El SOS distingue estados local, envío pendiente, recibido por servidor, atención, resuelto y cancelado. No anunciar recepción antes de confirmación.
- **Motivo:** distinguir una ubicación puntual de seguimiento en vivo y limitar retención/consumo.
- **Regla anterior:** asumir seguimiento continuo de cinco segundos como comportamiento ya disponible. **Estado anterior:** SUSTITUIDA.
- **Alcance:** PILOTO, sujeto a diseño y autorización. **Impacto esperado:** comunicación veraz y límites de privacidad.
- **Componentes futuros:** mapas, compartir viaje, SOS y soporte. **Base de datos futura:** puntos con expiración y estados de entrega, si se aprueban. **Seguridad futura:** consentimiento, permisos, retención y acceso regional.
- **Pendientes relacionados:** retención exacta y condiciones de seguimiento. **Autorización de implementación:** REQUIERE_DISEÑO.

### DEC-AND-001 — Distribución Android

- **Fecha:** 2026-12-02. **Tema:** instalación piloto. **Estado:** VIGENTE.
- **Decisión:** conservar React, Vite y TypeScript. Capacitor es la recomendación arquitectónica, no una integración aprobada. Play Store es el canal público previsto; primera distribución futura en Internal Testing. La PWA puede mantenerse para desarrollo/pruebas/web interno, pero no publicitar instalación desde navegador durante el piloto.
- **Motivo:** diferenciar la distribución pública de la aplicación web técnica.
- **Regla anterior:** Play Store exige abandonar la base React/Vite o equivale a una PWA ya publicada. **Estado anterior:** SUSTITUIDA.
- **Alcance:** PILOTO. **Impacto esperado:** canal de instalación controlado.
- **Componentes futuros:** empaquetado, permisos, deep links y publicación. **Base de datos futura:** ninguna por esta decisión. **Seguridad futura:** firma, permisos y protección de enlaces.
- **Pendientes relacionados:** diseño e integración Android; FCM en dispositivo. **Autorización de implementación:** REQUIERE_DISEÑO.

### DEC-NOT-001 — Notificaciones, chat y llamada

- **Fecha:** 2026-12-02. **Tema:** comunicación. **Estado:** VIGENTE.
- **Decisión:** FCM es el canal principal y el centro interno, respaldo. WhatsApp automático queda fuera del piloto; compartir manualmente con Android Sharesheet puede considerarse dentro del futuro piloto. El chat se vincula a viaje/pedido con estados pendiente, enviado y entregado; no declarar lectura sin prueba real. La llamada abre el marcador del teléfono; no habrá VoIP.
- **Motivo:** separar canales y estados de entrega comprobables.
- **Regla anterior:** WhatsApp como transporte sin señal, chat leído por inferencia o llamada “en app” sin definir VoIP. **Estado anterior:** SUSTITUIDA.
- **Alcance:** PILOTO con FCM sujeto a cierre técnico; chat según priorización y autorización. **Impacto esperado:** expectativas de comunicación realistas.
- **Componentes futuros:** notificaciones, centro, chat y marcador. **Base de datos futura:** mensajes y estados de entrega, si se aprueban. **Seguridad futura:** destinatarios regionales y privacidad por servicio.
- **Pendientes relacionados:** validar extremo a extremo FCM y definir alcance del chat. **Autorización de implementación:** REQUIERE_DISEÑO.

### DEC-CAN-001 — Cancelación canónica

- **Fecha:** 2026-12-02. **Tema:** cancelaciones. **Estado:** VIGENTE.
- **Decisión:** toda cancelación operativa debe pasar por una RPC canónica que conserve contador, advertencias, pausas, idempotencia, auditoría y hora del servidor. El frontend no cancela con UPDATE directo. No se corrige el flujo en esta actualización documental.
- **Motivo:** evitar reglas divergentes entre rutas de cancelación.
- **Regla anterior:** cancelar por actualización directa desde cualquier servicio. **Estado anterior:** SUSTITUIDA.
- **Alcance:** PILOTO. **Impacto esperado:** registro consistente y aplicación de límites.
- **Componentes futuros:** flujos de pasajero/chofer y soporte. **Base de datos futura:** RPC y auditoría transaccional. **Seguridad futura:** autorización por actor y transición permitida.
- **Pendientes relacionados:** bloque técnico separado y verificación de todos los consumidores. **Autorización de implementación:** REQUIERE_DISEÑO.

### DEC-SOS-001 — Atomicidad SOS/incidencia

- **Fecha:** 2026-12-02. **Tema:** SOS y soporte. **Estado:** VIGENTE.
- **Decisión:** el diseño futuro crea evento SOS, incidencia, historial, auditoría y evento de notificación pendiente en una operación atómica. La entrega de notificación puede ser posterior. Se conserva la implementación actual hasta que se autorice una corrección incremental.
- **Motivo:** evitar un SOS sin incidencia asociada o viceversa.
- **Regla anterior:** pasos independientes que pueden dejar registros parciales. **Estado anterior:** SUSTITUIDA como objetivo de diseño.
- **Alcance:** PILOTO. **Impacto esperado:** trazabilidad íntegra del evento.
- **Componentes futuros:** SOS, incidencias, historial y notificaciones. **Base de datos futura:** RPC/operación transaccional y outbox. **Seguridad futura:** permisos de origen/soporte por región y auditoría.
- **Pendientes relacionados:** diseño técnico y tratamiento de fallos de notificación. **Autorización de implementación:** REQUIERE_DISEÑO.

### DEC-ROLE-001 — Multirrol

- **Fecha:** 2026-12-02. **Tema:** roles por cuenta. **Estado:** VIGENTE, FUTURO.
- **Decisión:** la visión futura permite varios roles asociados a una cuenta, pero solo uno activo operativamente a la vez. No crear cuentas duplicadas para una persona ni modificar `tipo_usuario` o migrar a `roles_usuario` en esta ejecución.
- **Motivo:** evitar escalación de privilegios y cambios de esquema sin modelo aprobado.
- **Regla anterior:** varios perfiles/cuentas o un cambio directo de `tipo_usuario`. **Estado anterior:** PARCIALMENTE_SUSTITUIDA.
- **Alcance:** POST_PILOTO. **Impacto esperado:** transición de rol explícita y segura.
- **Componentes futuros:** selección de rol, rutas y administración. **Base de datos futura:** relación usuario-roles y rol activo. **Seguridad futura:** RLS, permisos y auditoría por rol.
- **Pendientes relacionados:** modelo de datos, políticas y migración controlada. **Autorización de implementación:** REQUIERE_DISEÑO.
