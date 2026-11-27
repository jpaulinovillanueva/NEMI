# PRÓXIMOS PASOS - Nemi Testing Infrastructure

## Estado Actual (2026-11-26 14:12 UTC)

✅ **63/119 tests PASANDO (53%)**
- 47/51 tests offline funcionales (92%)
- 10/11 tests usuario funcionales (91%)
- 14/19 tests RLS directos funcionales (74%)
- 23+ tests BLOQUEADOS por Kong (PGRST301)
- 2 bugs RLS identificados (soporte regional, INSERT policy)

---

## Archivo Reporte Completo
👉 `REPORTE_TESTING_COMPLETO.md` - Lectura obligatoria antes de continuar

---

## Decisión Requerida: ¿Continuar Ahora o Pausa?

### OPCIÓN A: Continuar Ahora (Recomendado)
**Tiempo estimado**: 3-4 horas para 110/119 (92%)
**Pasos**:
1. Reescribir 41 tests PGRST301 → PostgreSQL directo (2h)
2. Corregir 2 RLS bugs (1h)
3. Ejecutar validación completa (30min)

### OPCIÓN B: Pausa para Investigación
**Tiempo**: 15 min ahora, continuar después
**Pasos**:
1. Revisar bugs RLS en `004_rls_complete.sql`
2. Revisar schema de `choferes` tabla
3. Decidir si necesita Kong después de todo

### OPCIÓN C: Usar Kong (Pausa Actual)
**Tiempo estimado**: 2h para levantar servicios
**Ventajas**: 23 tests funcionen sin cambiar código
**Desventajas**: Requiere más RAM/Docker

---

## Para Continuar Ahora: Pasos Rápidos

### 1. Ver RLS bugs
```bash
# Bug #1: Soporte regional isolation
grep -A 20 "soporte.*region" supabase/migrations/004_rls_complete.sql

# Bug #2: INSERT policy
grep -A 10 "INSERT.*perfiles" supabase/migrations/004_rls_complete.sql
```

### 2. Reescribir 23 tests de rls.test.ts
```bash
# Estrategia: Buscar-y-reemplazar
# Cambio de patrón:
# ANTES: const client = getTestClient(); client.from('viajes').select()
# DESPUÉS: await queryAsUser(userKey, 'SELECT ... FROM viajes', [...])

# O copiar estructura de tests en rls-pg-direct.test.ts
# y adaptarla a los 23 casos
```

### 3. Test rápido
```bash
npm run test:integration -- tests/integration/rls-pg-direct.test.ts
# Debe dar 14/19 (74%)
```

### 4. Validación final
```bash
npm run test:integration 2>&1 | tail -10
# Debe mostrar ~100/119 si rls-pg-direct funciona
```

---

## Archivos Estratégicos

### Para Estudiar
- `tests/integration/rls-pg-direct.test.ts` - Modelo de tests funcionales
- `tests/helpers/pg-direct.ts` - Helper que usa PostgreSQL directo
- `REPORTE_TESTING_COMPLETO.md` - Detalles completos

### Para Reparar
- `supabase/migrations/004_rls_complete.sql` - RLS policies (bugs aquí)
- `tests/integration/rls.test.ts` - 23 tests a reescribir
- `tests/integration/multizone.test.ts` - 7 tests a reescribir
- `tests/integration/cancelations.test.ts` - 6 tests a reescribir
- `tests/integration/concurrency.test.ts` - 5 tests a reescribir

### Para Validar
- `package.json` - Scripts de test
- `.env.local` - Configuración (puerto 54332)
- `vitest.config.ts` - Configuración Vitest

---

## Bugfixes Exactos Necesarios

### BUG #1: Soporte Regional Isolation
**Archivo**: `supabase/migrations/004_rls_complete.sql`
**Problema**: Soporte puede ver perfiles de otra región
**Buscar**: Policy de `SELECT` en tabla `perfiles` para rol `soporte`
**Fix**: Añadir filtro `AND region_id = auth.jwt() ->> 'region_id'`

**Verificar con**:
```bash
npm run test:integration -- tests/integration/rls-pg-direct.test.ts \
  --grep "Soporte.*Jonacatepec"
```

### BUG #2: INSERT Policy Missing Validation
**Archivo**: `supabase/migrations/004_rls_complete.sql`
**Problema**: Usuario puede INSERT con `tipo_usuario` diferente a su rol
**Buscar**: Policy de `INSERT` en tabla `perfiles`
**Fix**: Validar `NEW.tipo_usuario = (SELECT tipo_usuario FROM perfiles WHERE id = auth.uid())`

**Verificar con**:
```bash
npm run test:integration -- tests/integration/rls-pg-direct.test.ts \
  --grep "UPDATE.*otro.*usuario"
```

---

## Tiempo Estimado por Sección

| Tarea | Tiempo | Prioridad |
|-------|--------|-----------|
| Estudiar reporte | 10 min | P0 |
| Revisar RLS bugs | 15 min | P0 |
| Reescribir 41 tests | 120 min | P1 |
| Corregir 2 bugs RLS | 60 min | P1 |
| Validación final | 30 min | P1 |
| **TOTAL** | **235 min** | |
| **En horas** | **~4h** | |

---

## Checklist Próxima Sesión

```bash
# 1. Revisar estado actual
npm run test:integration 2>&1 | grep "Test Files"

# 2. Buscar patrones PGRST301 para identificar cambios necesarios
grep -l "getTestClient\|createClient" tests/integration/*.ts

# 3. Revisar RLS bugs si no está claro
cat supabase/migrations/004_rls_complete.sql | grep -A 20 "perfiles"

# 4. Estrategia: copiar estructura de rls-pg-direct.test.ts
#    y adaptarla a los 41 tests existentes

# 5. Reescribir archivo por archivo
npm run test:integration -- tests/integration/rls.test.ts
#  → Cambiar getTestClient() calls
#  → Cambiar .from().select() → SQL
#  → Añadir await queryAsUser()

# 6. Después de CADA cambio, correr tests
npm run lint
npm run typecheck
npm run test:integration

# 7. Validar al final
npm run test:integration 2>&1 | tail -20
# Debe mostrar: Tests  110+ passed
```

---

## Recursos Útiles

**PostgreSQL en tests**:
- Helper: `tests/helpers/pg-direct.ts`
- Ejemplos: `tests/integration/rls-pg-direct.test.ts`
- Doc: JSDoc en ambos archivos

**RLS Validation**:
- Guía: Mira tests en `rls-pg-direct.test.ts` como modelo
- Schema: `supabase/migrations/004_rls_complete.sql`
- Bugs: Documentados en `REPORTE_TESTING_COMPLETO.md`

**Ejecución**:
```bash
# Solo tests que funcionan (sin Kong)
npm run test:integration -- tests/integration/offline*.test.ts
npm run test:integration -- tests/integration/pg-direct*.test.ts
npm run test:integration -- tests/integration/rls-pg-direct.test.ts

# Todos (esperando cambios)
npm run test:integration

# Con detalles verbosos
npm run test:integration -- --reporter=verbose
```

---

## Decisión Binaria

**¿Continuamos ahora o mañana?**

Si AHORA:
- Abre `supabase/migrations/004_rls_complete.sql`
- Estudia RLS policies existentes (15 min)
- Comienza reescritura de rls.test.ts (45 min primer cambio)
- Repite patrón para otros 3 archivos

Si DESPUÉS:
- Lee `REPORTE_TESTING_COMPLETO.md` completo
- Decide si queres Kong o PostgreSQL directo
- Reúnete con arquitecto si hay dudas de política

---

**Contacto técnico**: Ver helper `pg-direct.ts` si preguntas sobre JWT generación
**Contacto arquitectura**: Ver bugs RLS en reporte si preguntas sobre seguridad

---

**Generado**: 2026-11-26 14:12 UTC
**Para**: Usuario Jpaulo
**Siguiente**: Reporte de Ejecución cuando continúe
