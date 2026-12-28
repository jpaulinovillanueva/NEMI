# NEMI — Funciones posteriores al piloto

Este es un inventario condicionado, no una orden de trabajo ni un compromiso de fecha. Cada elemento entra a diseño activo solo con evidencia suficiente, decisiones relacionadas resueltas y autorización expresa.

| Función | Motivo de postergación | Dependencias / evidencia requerida | Decisión o condición para activarla |
|---|---|---|---|
| Comisión real fija | El piloto conserva comisión $0; importe futuro sin decidir. | Entidad legal/fiscal, ledger, recibos, pruebas financieras e idempotencia. | Aprobar importe, actor obligado, periodo, términos y conciliación. |
| Deuda y pausa por saldo | Desactivadas durante piloto; no hay deuda retroactiva. | Ledger, pagos, excepciones, apelación y soporte. | Aprobar reglas posteriores y garantizar acceso a historial/soporte. |
| Viajes agendados | No forman parte del flujo actual del piloto. | Disponibilidad futura, confirmación de chofer y pruebas de recordatorios. | Definir vencimientos, confirmación y cancelación. |
| Favoritos | Aplazados para mantener el flujo inicial acotado. | Identidad, privacidad y reglas de relación. | Aprobar UX y protección de listas privadas. |
| Modo “solo conocidos” | Requiere reglas de confianza y aceptación. | Identidad de contactos, privacidad y fallback seguro. | Diseñar alcance y criterios de incorporación. |
| Activar precio aprendido | Los rangos del piloto son informativos, no autoritativos. | Observaciones válidas, antifraude y revisión de datos. | Aprobar umbrales, límites y forma de presentar; nunca cambiar viajes confirmados. |
| Negociación automática de precio | No se autoriza precio automático ni propuesta mutua durante piloto. | Motor tarifario, UX de consentimiento y límites por región. | Decisión comercial y pruebas con datos reales. |
| Matriz oficial origen-destino | No se activa hasta recopilar evidencia local. | Origen/destino, vehículo, plazas, fecha/hora y cobros confirmados suficientes. | Aprobar método, vigencia y mantenimiento por región. |
| Segunda región operativa real | Tepoztlán es solo región de prueba multizona. | Métricas locales, soporte, catálogo de zonas, reglas y responsables propios. | Autorización humana explícita después de revisar el piloto Jonacatepec. |
| WhatsApp Business automático | No es transporte offline y queda fuera del piloto. | Consentimiento, conectividad, plantillas y auditoría de entrega. | Aprobar casos de uso; nunca recibir pedidos como sustituto de NEMI. |
| Mapas completamente offline | Requieren tamaño, licencias, actualización y pruebas de dispositivo. | Pruebas 3G/intermitentes, gama baja y consumo de batería/datos. | Validar necesidad y capacidad técnica por región. |
| Videos de ayuda | No bloquean reglas operativas básicas. | Guiones accesibles y localizados, alojamiento y plan de actualización. | Aprobar contenidos y responsable editorial. |
| VoIP | El piloto abre el marcador telefónico; VoIP no está aprobado. | Conectividad, costos, permisos, soporte y requisitos legales. | Decisión de producto independiente y diseño técnico. |
| Plan mensual | Monetización posterior no decidida. | Comisión, ledger, términos y soporte financiero. | Evaluar tras datos comerciales; no sustituir el plan gratuito sin decisión. |
| Múltiples roles operativos | El modelo actual debe conservar límites de rol. | Diseño de `roles_usuario`, RLS, migración y pruebas de autorización. | Aprobar identidad, rol activo y recuperación de acceso. |
| GPS avanzado | El seguimiento continuo requiere consentimiento, retención y gasto de batería/datos. | Pruebas en campo y política de ubicación/retención. | Aprobar intervalo, eventos, zonas de permiso y eliminación. |
| Detección antifraude de precios | Un modelo con datos insuficientes puede penalizar precios locales. | Calidad/volumen de observaciones y proceso de apelación. | Aprobar señales, límites y revisión humana; no automatizar sanciones. |
| Liquidación quincenal | Periodicidad futura no está cerrada; mensual es recomendación inicial. | Ledger conciliado, entidad legal y recibos. | Decisión comercial y contable expresa. |

No se ejecuta ninguna función por aparecer en esta tabla. La decisión y autorización quedan registradas en [NEMI_DECISION_LOG.md](./NEMI_DECISION_LOG.md); los puntos sin resolver están en [NEMI_UNRESOLVED_DECISIONS.md](./NEMI_UNRESOLVED_DECISIONS.md).
