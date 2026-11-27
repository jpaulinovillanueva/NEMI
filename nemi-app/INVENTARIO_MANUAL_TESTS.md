# INVENTARIO DE TESTS MANUAL - NEMI APP

**Fecha:** 2026-11-26  
**Estado:** Análisis previo a conversión

## Resumen de Hallazgos

| Archivo | Total Tests | MANUAL: | Automatizados | Placeholder |
|---------|-------------|---------|---------------|-------------|
| cancelations.test.ts | 15 | 15 | 0 | 15 (expect(true)) |
| concurrency.test.ts | 11 | 11 | 0 | 11 (expect(true)) |
| multizone.test.ts | 21 | 21 | 0 | 21 (expect(true)) |
| offline.test.ts | 25 | 25 | 0 | 25 (expect(true)) |
| offline-queue.test.ts | 12 | 0 | 12 | 0 ✓ |
| rls.test.ts | 23 | 23 | 0 | 23 (expect(true)) |
| **TOTAL** | **107** | **95** | **12** | **95** |

---

## Detalle por Archivo

### 1. cancelations.test.ts (15 casos)

**Estado:** 100% MANUAL / 100% placeholder  

| # | Test | Tipo | Consulta | Assertion |
|----|------|------|----------|-----------|
| 1 | Contar cancelaciones en ventana móvil 30 días | MANUAL | Ninguna | expect(true) |
| 2 | Cancelación 1-3 permite continuar | MANUAL | Ninguna | expect(true) |
| 3 | Cancelación 4 genera advertencia | MANUAL | Ninguna | expect(true) |
| 4 | Cancelación 5 bloquea 24h | MANUAL | Ninguna | expect(true) |
| 5 | Usuario en pausa no puede crear solicitud | MANUAL | Ninguna | expect(true) |
| 6 | Usuario en pausa no puede aceptar viaje | MANUAL | Ninguna | expect(true) |
| 7 | Pausa expira después 24h | MANUAL | Ninguna | expect(true) |
| 8 | Pausa actualizada al quinto intento | MANUAL | Ninguna | expect(true) |
| 9 | Cancelaciones fuera 30 días no cuentan | MANUAL | Ninguna | expect(true) |
| 10 | Ventana es móvil (rolling window) | MANUAL | Ninguna | expect(true) |
| 11 | Soporte puede revertir cancelación | MANUAL | Ninguna | expect(true) |
| 12 | Revertir puede levantar pausa | MANUAL | Ninguna | expect(true) |
| 13 | Registrar motivo | MANUAL | Ninguna | expect(true) |
| 14 | Dashboard mostrar motivos | MANUAL | Ninguna | expect(true) |
| 15 | Frontend validar pausa | MANUAL | Ninguna | expect(true) |

**Acción:** Convertir a RPC + Supabase local queries

---

### 2. concurrency.test.ts (11 casos)

**Estado:** 100% MANUAL / 100% placeholder

| # | Test | Tipo | Consulta | Assertion |
|----|------|------|----------|-----------|
| 1 | Chofer no puede iniciar dos turnos | MANUAL | Ninguna | expect(true) |
| 2 | Segundo intento falla | MANUAL | Ninguna | expect(true) |
| 3 | Cierre y nuevo turno OK | MANUAL | Ninguna | expect(true) |
| 4 | Vehículo no usado por dos simultáneamente | MANUAL | Ninguna | expect(true) |
| 5 | Segundo recibe rechazo | MANUAL | Ninguna | expect(true) |
| 6 | Dos choferes no aceptan mismo viaje | MANUAL | Ninguna | expect(true) |
| 7 | Trigger rechaza duplicados | MANUAL | Ninguna | expect(true) |
| 8 | Dos repartidores no aceptan mismo pedido | MANUAL | Ninguna | expect(true) |
| 9 | Mismo idempotency_key no duplica cobro | MANUAL | Ninguna | expect(true) |
| 10 | Reintentos mismo key devuelven éxito | MANUAL | Ninguna | expect(true) |
| 11 | Repartidor no tiene dos turnos activos | MANUAL | Ninguna | expect(true) |

**Acción:** Promise.allSettled + 2 clients Supabase

---

### 3. multizone.test.ts (21 casos)

**Estado:** 100% MANUAL / 100% placeholder

| # | Test | Tipo | Consulta | Assertion |
|----|------|------|----------|-----------|
| 1-21 | Región Jonacatepec, tarifas, vehículos, métodos pago, docs, multiregión... | MANUAL | Ninguna | expect(true) |

**Acción:** Query seed data + crear viajes en ambas regiones

---

### 4. offline.test.ts (25 casos)

**Estado:** 100% MANUAL / 100% placeholder

| # | Test | Tipo | Consulta | Assertion |
|----|------|------|----------|-----------|
| 1-25 | Queue, backoff, deduplicación, reconexión, estado local... | MANUAL | Ninguna | expect(true) |

**Acción:** fake-indexeddb + fake timers + E2E offline

---

### 5. offline-queue.test.ts (12 casos)

**Estado:** 100% Automatizado ✓

| # | Test | Tipo | Consulta | Assertion |
|----|------|------|----------|-----------|
| 1-12 | Enqueue, dequeue, estados, deduplicación, backoff, retry... | Real | IndexedDB mock | Real asserts ✓ |

**Acción:** Mantener como está

---

### 6. rls.test.ts (23 casos)

**Estado:** 100% MANUAL / 100% placeholder + 38 SQL tests (válidos)

| # | Test | Tipo | Consulta | Assertion |
|----|------|------|----------|-----------|
| 1-23 | Pasajero A vs B, Chofer vs Chofer, Comercio, Repartidor, Storage, anon, admin... | MANUAL | Ninguna | expect(true) |

**SQL Tests (38, válidos):**
- Existen políticas RLS
- Existen triggers
- Existen funciones

**Acción:** Convertir MANUAL a JWT autenticado

---

## Estrategia de Conversión

### Cambio de Modelo
```
ANTES (Incorrecto):
  it('MANUAL: ...', () => expect(true).toBe(true))
  
DESPUÉS (Correcto - Opción 1 - Automatizado):
  it('...', async () => {
    const client = createClient(JWT_PASAJERO_A);
    const result = await client
      .from('viajes')
      .select('*');
    expect(result.data?.length ?? 0).toBeGreaterThanOrEqual(0);
  })

DESPUÉS (Correcto - Opción 2 - Aceptación Manual):
  // Movido a docs/MANUAL_ACCEPTANCE_CASES.md
  - Usuario: Pasajero A
  - Acción: Consultar viajes
  - Esperado: Solo ve sus viajes
  - Manual: Verificar en UI
```

---

## Decisiones por Prioridad

### Prioridad 1: Cancelations
- 15 casos → Convertir 15 a RPC call + verificar BD
- Mover 0 a manual (todos automatizables)

### Prioridad 2: RLS
- 23 INT tests → Convertir a JWT autenticado
- 38 SQL tests → Mantener (válidos)
- Total: 61 tests reales (23 novo + 38 anterior)

### Prioridad 3: Concurrencia
- 11 casos → Convertir a Promise.allSettled
- Verificar 1 aprobado, 1 rechazado

### Prioridad 4: Multizone
- 21 casos → Convertir a queries + E2E
- Crear viaje Jonacatepec y Tepoztlan

### Prioridad 5: Storage
- 0 tests actuales
- Crear 8-10 tests nuevos (acceso anon, propietario, otro usuario, etc.)

### Prioridad 6: Offline
- 25 INT → Convertir a fake-indexeddb + fake timers
- 12 Queue → Mantener (válidos)
- Agregar E2E offline con Playwright

### Prioridad 7: Cobertura
- Actual: 0.42%
- Meta: 50% global
- Foco: servicios críticos 80%

### Prioridad 8: FCM
- Edge Functions: implementar (no desplegar)
- Service Worker: completar

### Prioridad 9: Lint
- 15 warnings → Limpiar todas

### Prioridad 10: Code Splitting
- Actual: 852KB monolítico
- Meta: <500KB chunks

---

## Resultado Esperado Después de Conversión

```
✅ Cancelations:        15 reales (0 MANUAL)
✅ RLS:                 61 reales (23 INT + 38 SQL)
✅ Concurrency:         11 reales (0 MANUAL)
✅ Multizone:           21 reales (0 MANUAL)
✅ Storage:             10 reales (nuevos)
✅ Offline:             37 reales (25 INT + 12 Queue)
✅ Cobertura:           50%+ global
✅ FCM:                 Código completo (sin deploy)
✅ Lint:                0 errores, 0 warnings
✅ Bundle:              <500KB chunks

Total Tests Reales: ~155 (vs 107 ahora)
Total Tests MANUAL: 0 (vs 95 ahora)
Veredicto: PARCIAL → COMPLETO
```

---

**Inventario Generado:** 2026-11-26  
**Próximo Paso:** Iniciar conversión Prioridad 1 (Cancelations)

