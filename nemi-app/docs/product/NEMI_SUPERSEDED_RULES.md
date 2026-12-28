# NEMI — Reglas sustituidas o históricas

Este registro conserva reglas previas para trazabilidad. No deben presentarse como vigentes. La decisión actual no elimina el texto histórico del DOCX original ni demuestra que el código haya sido actualizado.

Para cada fila, la fuente anterior es el DOCX y/o la auditoría documental/local generados antes del 2026-12-02; la fecha exacta de cada propuesta no quedó registrada. La fecha aproximada común de sustitución es 2026-12-02.

| Regla anterior | Regla vigente | Fuente anterior / motivo | Documentos afectados | Código potencialmente afectado | Estado de implementación |
|---|---|---|---|---|---|
| Promoción de cuatro semanas. | Promoción aproximada de 60 días con revisión en día 30; comisión $0 durante el periodo. | DOCX y matriz de auditoría previos; reemplazo expreso de producto. | Pilot Rules, Pilot Scope, Decision Log, matriz. | Comisión, calendario y cobro. | REQUIERE_AUDITORÍA |
| $1 por viaje y $2 por pedido como valor ya decidido. | Importe futuro pendiente; valores anteriores solo simulación. | Regla previa de monetización reemplazada para evitar convertir una cifra de referencia en tarifa aprobada. | Roadmap, decisiones pendientes, matriz. | Ledger, comisiones y liquidación. | REQUIERE_CAMBIO_FUTURO |
| Reparto 80/20. | Descartado; no aplicar durante piloto ni como modelo futuro aprobado. | DOCX/código previo; contradice la decisión vigente. | Pilot Rules, Decision Log, matriz. | Triggers/RPC de cobro e informes. | REQUIERE_AUDITORÍA |
| Tarifa regional única y precio base + kilómetro como regla principal. | Precio por pasajero configurable por zona/ruta; precio habitual informado por chofer y rangos observados informativos. | Regla tarifaria anterior; la decisión nueva evita imponer un precio regional. | Pilot Rules, Roadmap, matriz. | Cotización, aceptación y esquema de tarifa. | REQUIERE_CAMBIO_FUTURO |
| Precio por viaje o por pasajero aún sin resolución. | Piloto: por pasajero que ocupa plaza, sin mínimo adicional. | Decisión explícita vigente. | Pilot Rules, Decision Log, matriz. | Solicitud, cálculo de total, cobro y snapshot. | REQUIERE_CAMBIO_FUTURO |
| Mototaxi con hasta cuatro pasajeros. | Máximo provisional de tres plazas ocupadas durante piloto en Jonacatepec; capacidad configurable. | Valor anterior de capacidad, reemplazado sin hacerlo regla global. | Pilot Rules, Decision Log, matriz. | Validación de capacidad y formulario. | REQUIERE_AUDITORÍA |
| Tope de deuda de $50 y pausa automática durante el piloto. | Deuda, pausa y bloqueo desactivados durante el piloto; sin deuda retroactiva. | Regla financiera previa no aprobada para el piloto. | Pilot Rules, Roadmap, decisiones pendientes. | Saldos, bloqueos y autorización de servicio. | SIN_CAMBIO_NECESARIO |
| WhatsApp como respaldo “sin señal” o como flujo de solicitud. | WhatsApp automático fuera del piloto; compartir manualmente solo con conectividad. | WhatsApp requiere red y no debe reemplazar la solicitud en Nemi. | Pilot Rules, Pilot Scope, matriz. | Compartir y notificaciones. | REQUIERE_AUDITORÍA |
| Play Store implica abandonar PWA/web, o manifest equivale a distribución. | React/Vite/TypeScript se conserva; Play Store público previsto, Internal Testing primero; Capacitor recomendado; no publicitar instalación desde navegador. | Aclaración de canal y arquitectura; manifest no acredita APK ni PWA completa. | Pilot Rules, Roadmap, Pilot Scope. | Empaquetado, permisos, enlaces y distribución. | REQUIERE_CAMBIO_FUTURO |
| Región secundaria/temporal operativa sin autorización adicional. | Jonacatepec única región operativa; Tepoztlán solo prueba multizona hasta aprobación. | Decisión vigente limita el piloto sin eliminar la arquitectura escalable. | Pilot Rules, Decision Log, Pilot Scope. | Contexto de servicio, tarifa, soporte y RLS. | REQUIERE_AUDITORÍA |
| GPS cada cinco segundos como si ya estuviera disponible. | GPS continuo no autorizado; diseño preliminar ~10 s y desplazamiento relevante, pendiente de retención/consentimiento. | Diferencia entre requisito histórico y evidencia actual de ubicación puntual. | Pilot Rules, Roadmap, decisiones pendientes. | GPS, compartir, SOS y retención. | REQUIERE_AUDITORÍA |

## Referencias históricas y conservación

- La fuente original `nemi-analisis-rural-completo.docx` se conserva sin modificación. El estado actualizado de la decisión tiene precedencia para reglas del piloto.
- Las afirmaciones del DOCX que ahora aparecen en esta tabla son históricas, no órdenes de desarrollo.
- La auditoría `20261202T090604` documentó que el estado de implementación no siempre coincide con la nueva regla. Consultar [matriz de trazabilidad](../audits/NEMI_RURAL_TRACEABILITY_MATRIX.md) y [evidencia faltante](../../../evidence/audits/20261202T090604/missing-evidence.md).
