# NEMI — Línea base funcional

**Vigente:** 2026-12-02. Esta línea base resume decisiones de producto; no acredita implementación ni autoriza cambios de código.

- **Qué es:** plataforma rural de movilidad, pedidos y logística para pasajeros, choferes, comercios y repartidores.
- **A quién sirve:** personas y negocios locales que necesitan solicitar/coordinar viajes y entregas, incluso con conectividad limitada.
- **Dónde inicia:** región operativa única de Jonacatepec, Morelos. Tepoztlán permanece como prueba multizona, no operación real.
- **Cómo escala:** configuración por región de zonas, vehículos/capacidad, precios, horarios, pagos, documentos, vocabulario, soporte, reglas comerciales y comisión; agregar una región no debe exigir cambios de TypeScript.
- **Qué incluye el piloto:** operación por región autorizada; zonas desde datos; propuestas de colonia revisadas por soporte; hasta tres plazas cobrables provisionalmente; precio por pasajero; snapshot de acuerdo; comisión real $0 por aproximadamente 60 días; operación offline con estados honestos; seguridad, soporte, compartir viaje, SOS y FCM pendiente antes de piloto operativo.
- **Qué no incluye:** deuda, pausa por saldo, comisión real, 80/20, WhatsApp automático, VoIP, seguimiento GPS continuo (no autorizado), matriz tarifaria activa, segunda región real ni multirrol operativo.
- **Reglas configurables:** zonas, capacidad/vehículo, precios por zona/ruta, horarios, incremento nocturno, métodos de pago, documentación, vocabulario, soporte y reglas comerciales.
- **Pendiente:** horario/monto nocturno, retención GPS, verificación operativa de edad, entidad legal/fiscal, comisión futura y conciliación, deuda/pausa, regla regulatoria de bebés sin plaza, documentación oficial, segunda región y migración multirrol.
- **No implementar todavía:** comisión o deuda reales, recargo nocturno activo, matriz de precios activa, GPS continuo, cambios de región no autorizados, Capacitor/VoIP, WhatsApp automático ni multirrol sin diseño/aprobación.
- **Servicio confirmado:** solo cuando el servidor confirma la operación correspondiente; una acción local o en cola no equivale a servicio aceptado.
- **Pendiente local:** `PENDIENTE_DE_ENVIAR`; aún no fue confirmada por el servidor.
- **Precio orientativo:** resumen descriptivo de viajes válidos; no obliga, no modifica precio y no altera un acuerdo confirmado.
- **Comisión simulada:** cálculo interno de escenario sin deuda, cobro ni obligación del usuario.
- **Región del servicio:** región que determina catálogo operativo, precio y soporte de una operación; no se infiere automáticamente de la región base del perfil.

Para reglas completas, leer [NEMI_PILOT_RULES.md](./NEMI_PILOT_RULES.md). Para decisiones históricas y brechas, consultar [NEMI_SUPERSEDED_RULES.md](./NEMI_SUPERSEDED_RULES.md) y la [matriz de trazabilidad](../audits/NEMI_RURAL_TRACEABILITY_MATRIX.md).
