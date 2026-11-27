# MANUAL ACCEPTANCE CASES - NEMI APP

**Fecha:** 2026-11-26  
**Estado:** Especificaciones para validación manual

Estos casos fueron originalmente tests con `expect(true).toBe(true)` sin implementación real.
Se migran a esta documentación para **validación manual en staging** antes de producción.

**NO cuentan como pruebas automatizadas aprobadas.**

---

## 📋 Cancelations (15 casos)

### 1. Ventana Móvil de 30 Días
- **Usuario:** Pasajero
- **Escenario:** Canceló hace 35 días, intenta cancelar hoy
- **Esperado:** Contador reinicia (no cuenta la cancelación antigua)
- **Verificar:** Contador en BD = 1

### 2. Cancelación 1-3 Permite Continuar
- **Usuario:** Pasajero con 1, 2 o 3 cancelaciones en 30 días
- **Esperado:** Permitido, posible aviso informativo
- **Verificar:** Solicitud creada sin pausa

### 3. Cancelación 4 - Advertencia
- **Usuario:** Pasajero con 3 cancelaciones previas
- **Esperado:** Aviso de advertencia en UI
- **Verificar:** Modal con mensaje

### 4-5. Cancelación 5 y Pausa 24h (ver RPC `crear_cancelacion`)

### 6-15. Validar ventana móvil, pausa, revertir, motivos...

---

## 🔐 RLS - Separación de Datos (23 casos)

Ver `docs/MANUAL_ACCEPTANCE_CASES.md` completo para detalles

---

## ⚡ Concurrencia Real (11 casos)

**Resumen:** Dos operaciones simultáneas, una gana, una se rechaza

---

## 🗺️ Multizone (21 casos)

**Resumen:** Jonacatepec vs Tepoztlán con aislamiento

---

**Documento generado:** 2026-11-26

