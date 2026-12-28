# Decisiones humanas requeridas

**Actualizado:** 2026-12-02. Las decisiones de producto expresas en la actualización controlada dejan de figurar como pendientes. Esta lista conserva solo cuestiones no resueltas; no autoriza cambios.

| ID | Pendiente | Impacto | Condición / estado |
|---|---|---|---|
| 1 | Horario, días y zona horaria del incremento nocturno. | Precio | Recargo inactivo hasta aprobación. |
| 2 | Importe del incremento nocturno. | Precio | No existe importe aprobado. |
| 3 | Retención y borrado de ubicaciones GPS. | Privacidad/seguridad | Bloquea GPS continuo; la app actual solo acredita puntos puntuales. |
| 4 | Método operativo para verificar mayoría de edad. | Activación de prestadores | Mínimo 18 años; no pedir documentos oficiales sin política aprobada. |
| 5 | Entidad legal y fiscal responsable de Nemi. | Pagos y obligaciones | Bloquea cobros reales; comisión piloto permanece $0. |
| 6 | Importe, actor obligado y fecha de comisión post-piloto. | Finanzas/confianza | $1/$2 solo se pueden simular; no activar por defecto. |
| 7 | Proceso final de ledger, conciliación, liquidación y recibos. | Finanzas | Definir responsable, referencias y periodicidad antes de cobrar. |
| 8 | Excepciones, apelación y límites de deuda/pausa post-piloto. | Acceso al servicio | Deuda, pausa y bloqueo desactivados durante el piloto. |
| 9 | Tratamiento regulatorio/seguro de bebés sin plaza. | Seguridad | Tres plazas cobrables es valor provisional; validar antes de declararlo regla legal. |
| 10 | Política de privacidad y retención para documentos oficiales. | Datos personales | No almacenar documentos hasta aprobarla. |
| 11 | Aprobación y criterios para una segunda región operativa real. | Alcance/soporte | Tepoztlán continúa solo como prueba multizona. |
| 12 | Modelo, RLS y migración controlada de multirrol. | Identidad/seguridad | No cambiar `tipo_usuario` ni migrar todavía. |
| 13 | Límites razonables y ventana de observación para rangos de precio. | Precio/abuso | Rangos informativos; umbrales 10/30/100 son provisionales y no ajustan precios. |
| 14 | Diseño Android, Capacitor, firma y permisos. | Distribución | Play Store e Internal Testing son canal/etapas decididos; el diseño técnico sigue pendiente. |
| 15 | Criterios de aceptación técnica y operativa de FCM real. | Seguridad operativa | Bloquea piloto operativo; FCM no está demostrado de extremo a extremo. |
| 16 | Aceptación de expiraciones offline y recuperación de conflictos al reconectar. | Integridad | 10 min viaje/15 min pedido son recomendaciones, no valores definitivos. |
| 17 | Flujo completo de registro Auth, región UUID, perfil `id = auth.uid()` y recuperación por correo. | Onboarding | Fixtures no demuestran alta real; recuperación no acreditada. |
| 18 | Identificación mínima de unidades rurales y verificación comunitaria. | Confianza/seguridad | No imponer placa/documentación sin decisión. |
| 19 | Aceptación/rechazo, horarios, agotados, entrega y cobro del flujo comercio/reparto. | Operación comercial | No inferir reglas por tablas/pantallas existentes. |
| 20 | Metas, secuencia, responsables y acompañamiento local del piloto. | Adopción/soporte | Fixtures y pruebas no acreditan usuarios ni adopción. |

**Responsable:** Producto/Operaciones Nemi por designar; legal/fiscal y privacidad requieren responsables competentes por designar. **Fechas objetivo:** no especificadas. La tabla ampliada con responsables, bloqueos y valores provisionales está en [NEMI_UNRESOLVED_DECISIONS.md](../product/NEMI_UNRESOLVED_DECISIONS.md).

## Historial de las 16 decisiones de la auditoría anterior

| # anterior | Tema previamente pendiente | Disposición al 2026-12-02 |
|---:|---|---|
| 1 | Tarifa y aceptación / mediana | Decidido: registrar precio habitual y mostrar rangos informativos; sin autoajuste. Límites y datos siguen pendientes (P-13). |
| 2 | Precio por viaje o pasajero | Decidido para piloto: precio por plaza ocupada. |
| 3 | Comisión y 80/20 | Sustituido: $0 por aproximadamente 60 días; sin 80/20. Importe futuro pendiente (P-06). |
| 4 | Deuda y pausa | Cerrado para piloto: desactivadas; reglas post-piloto pendientes (P-08). |
| 5 | Región del servicio | Decidido: región del servicio define tarifa/soporte; arquitectura y activación segunda región pendientes (P-11). |
| 6 | Roles múltiples | Visión futura definida; diseño de datos/RLS pendiente (P-12). |
| 7 | Auth y onboarding | Pendiente registro integral, región UUID, identidad de perfil y recuperación (P-17). |
| 8 | Identificación rural | Pendiente identificación de unidad y verificación local (P-18). |
| 9 | GPS/SOS | Estados SOS y diseño preliminar definidos; retención GPS pendiente (P-03). |
| 10 | Notificaciones | FCM decidido como canal principal; aceptación técnica real pendiente (P-15). |
| 11 | Mensajes y llamadas | Decidido: chat con estados, llamada al marcador, sin VoIP; diseño/entrega pendientes. |
| 12 | Offline | Estados y categorías decididos; vencimientos y reconexión pendientes (P-16). |
| 13 | Distribución | Decidido: Play Store, Internal Testing primero; diseño Android pendiente (P-14). |
| 14 | Comercio y reparto | Reglas operativas detalladas permanecen pendientes (P-19). |
| 15 | Difusión | WhatsApp automático fuera; compartir manualmente con conectividad puede considerarse. |
| 16 | Métricas y arranque | Metas, secuencia y responsable local permanecen pendientes (P-20). |

Las decisiones anteriores se conservan aquí y en la auditoría previa; los temas resueltos no deben reabrirse como si continuaran sin decisión. El registro de controversias permanece en [NEMI_RURAL_CONTROVERSIES.md](./NEMI_RURAL_CONTROVERSIES.md) y su JSON histórico en [controversies.json](../../../evidence/audits/20261202T090604/controversies.json).
