# Alcance vigente del piloto NEMI

**Vigente desde:** 2026-12-02. Esta actualización sustituye el alcance funcional anterior; no modifica ni certifica el estado de implementación. La evidencia de la auditoría `20261202T090604` se conserva como baseline histórico.

## PILOTO_OBLIGATORIO

- Jonacatepec es la única región operativa. Tepoztlán solo se usa como región de prueba multizona hasta autorización expresa.
- Cargar automáticamente desde datos las zonas activas de la región; permitir selección manual, corrección de sugerencia y “Mi colonia no aparece” como propuesta pendiente de revisión.
- Capacidad máxima provisional de tres pasajeros que ocupan plaza; bebés sin plaza se muestran por separado y no son cobrables.
- Cobro por pasajero que ocupa plaza, sin importe mínimo; registrar precio habitual indicado por chofer y conservar snapshot del acuerdo confirmado.
- Comisión real $0 por aproximadamente 60 días, con revisión en día 30. Sin 80/20, deuda, bloqueo ni pausa por saldo; no activar cargos automáticamente al día 60.
- Operación offline con estado `PENDIENTE_DE_ENVIAR`, cola aislada por usuario y confirmación de servidor para operaciones concurrentes.
- Seguridad, soporte regional, compartir viaje y ciclo SOS. La evidencia previa acredita algunas rutas locales, no todas las condiciones operativas.
- FCM real es requisito pendiente antes del piloto operativo. No se considera implementado por esta decisión.
- Android Internal Testing es requisito pendiente antes de distribución pública; Play Store es el canal público previsto.

## PILOTO_DESEABLE

- Incremento nocturno, solo si se definen horario e importe y se autoriza.
- Rango de precios orientativo cuando exista volumen válido; no modificar automáticamente precios.
- GPS adaptativo, únicamente después de definir consentimiento, retención y validar el diseño.
- Chat básico y reportes del día, sujetos a priorización y pruebas.

## POST_PILOTO

- Comisión real, deuda y pausa por saldo.
- Activación de precios aprendidos, viajes agendados y favoritos.
- WhatsApp automático.
- Operación real en una segunda región.
- Mapas completamente offline y multirrol operativo.

## CONFIGURABLE_POR_REGIÓN

Zonas, vehículos/capacidades, precios, horarios, incremento nocturno, métodos de pago, documentos, vocabulario, soporte, reglas comerciales y comisión. La adición de una región no debe requerir cambios de TypeScript.

## PRECONDICIONES QUE NO SE DAN POR CUMPLIDAS

- Cierre técnico y verificación de FCM extremo a extremo antes del piloto operativo.
- Empaquetado y validación Android en Internal Testing antes de cualquier distribución pública.
- Validación del flujo de registro, capacidad, precios, cancelación, offline/reconexión y atomicidad SOS/incidencia según el estado funcional aprobado.

## Registro histórico de auditoría

La evaluación de solo lectura `20261202T090604` describió el alcance anterior a estas decisiones y reportó brechas en Auth/registro, precios, FCM, GPS, Android y sincronización. Sus resultados y conteos se conservan en la [matriz](./NEMI_RURAL_TRACEABILITY_MATRIX.md) y en [missing-evidence.md](../../../evidence/audits/20261202T090604/missing-evidence.md). La evaluación anterior mencionaba cuatro semanas y $1/$2 como reglas; esas reglas han sido sustituidas documentalmente, no se borran de sus fuentes históricas ni se consideran corregidas en código.

El anterior JSON de auditoría permanece en [pilot-scope.json](../../../evidence/audits/20261202T090604/pilot-scope.json) como evidencia histórica, no como alcance vigente.
