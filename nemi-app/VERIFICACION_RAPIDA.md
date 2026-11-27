# VERIFICACIÓN RÁPIDA - Checklists Ejecutables

**Duración**: 15-20 minutos  
**Objetivo**: Confirmar que NEMI funciona localmente

---

## ✅ Checklist 1: Código Compila (5 minutos)

### Paso 1.1: Instalar dependencias
```bash
cd C:\Users\jpaul\OneDrive\Documentos\NEMI\nemi-app
npm install
```
**Resultado esperado**: Sin errores, todas las dependencias instaladas

### Paso 1.2: Verificar tipos TypeScript
```bash
npm run typecheck
```
**Resultado esperado**: 
```
0 errors found
```

### Paso 1.3: Lint del código
```bash
npm run lint
```
**Resultado esperado**: Sin errores críticos

### Paso 1.4: Build para producción
```bash
npm run build
```
**Resultado esperado**:
```
✓ 123 modules transformed
dist/index.html                   0.45 kB
dist/assets/index-*.js           250.00 kB
```

---

## ✅ Checklist 2: Tests Pasan (5 minutos)

### Paso 2.1: Tests unitarios
```bash
npm run test
```
**Resultado esperado**:
```
PASS src/services/__tests__/rol.test.ts
  rolService
    ✓ getDashboardPath returns correct path for each role
    ✓ checkPermission validates role access
    ... 48 more tests ...
Test Suites: 1 passed, 1 total
Tests: 50 passed, 50 total
```

### Paso 2.2: Cobertura
```bash
npm run test:coverage
```
**Resultado esperado**:
```
-----------|---------|---------|---------|---------|
File       | % Stmts | % Branch| % Funcs | % Lines |
-----------|---------|---------|---------|---------|
rol.ts     | 100     | 100     | 100     | 100     |
-----------|---------|---------|---------|---------|
```

---

## ✅ Checklist 3: Estructura de Archivos (2 minutos)

### Verificar que estos archivos existen:

**Base de Datos:**
- [ ] `migrations/001_schema_complete.sql` (300+ líneas)
- [ ] `migrations/002_storage_config.sql` (80+ líneas)
- [ ] `migrations/003_datos_segunda_region.sql` (50+ líneas)

**Componentes UI:**
- [ ] `src/components/pasajero/Dashboard.tsx`
- [ ] `src/components/chofer/Dashboard.tsx`
- [ ] `src/components/comercio/Dashboard.tsx`
- [ ] `src/components/repartidor/Dashboard.tsx`
- [ ] `src/components/soporte/Dashboard.tsx`
- [ ] `src/components/common/NavBar.tsx`
- [ ] `src/components/common/ErrorBoundary.tsx`
- [ ] `src/components/common/ProtectedRoute.tsx`
- [ ] `src/components/common/ConfirmModal.tsx`
- [ ] `src/components/common/States.tsx`

**Servicios:**
- [ ] `src/services/rol.ts`
- [ ] `src/services/viaje.ts`
- [ ] `src/services/chofer.ts`
- [ ] `src/services/comercio.ts`
- [ ] `src/services/repartidor.ts`
- [ ] `src/services/soporte.ts`
- [ ] `src/services/offline/database.ts`
- [ ] `src/services/notifications/notification.ts`
- [ ] `src/services/sync.ts`

**Testing:**
- [ ] `jest.config.js`
- [ ] `playwright.config.ts`
- [ ] `src/services/__tests__/rol.test.ts`
- [ ] `src/setup-tests.ts`
- [ ] `tests/e2e/flujos.spec.ts`
- [ ] `tests/rls/test-rls-policies.sql`
- [ ] `tests/rls/test-concurrencia.sql`

**Edge Functions:**
- [ ] `supabase/functions/enviar-notificacion-fcm/index.ts`
- [ ] `supabase/functions/on-viaje-cambio-estado/index.ts`

**Documentación:**
- [ ] `AUDITORIA_IMPLEMENTACION.md`
- [ ] `PASOS_MANUALES_SUPABASE_FIREBASE.md`
- [ ] `README_COMPLETO.md`
- [ ] `PENDIENTES_REALES.md`
- [ ] `RESUMEN_EJECUTIVO_FINAL.md`

**Verificar con:**
```bash
# Contar archivos
Get-ChildItem -Recurse -Include "*.tsx","*.ts","*.sql" | Measure-Object
# Esperado: 50+ archivos

# Verificar directorio completo
ls -la migrations/
ls -la src/components/
ls -la src/services/
ls -la supabase/functions/
```

---

## ✅ Checklist 4: Funcionalidad Local (5 minutos)

### Paso 4.1: Iniciar dev server
```bash
npm run dev
```
**Resultado esperado**:
```
  VITE v8.3.6  ready in 234 ms

  ➜  Local:   http://localhost:5173/
  ➜  Press q to quit
```

### Paso 4.2: Abrir navegador
```
http://localhost:5173/
```
**Resultado esperado**:
- [ ] Página carga sin errores
- [ ] Ves "Nemi" en la parte superior
- [ ] Si estás desconectado, ves formulario de login/registro
- [ ] Si estás conectado, ves dashboard de tu rol

### Paso 4.3: Verificar rutas (en consola del navegador)
```javascript
// Abrir DevTools (F12) → Console → Pegar:

// Debe mostrar los dashboards
console.log(document.title)  // "Nemi - Pasajero" o similar

// Buscar elemento de navegación
document.querySelector('[role="navigation"]')  // Debe existir

// Buscar componente de error
document.querySelector('[class*="error"]')  // Si hay error, verlo aquí
```

### Paso 4.4: Verificar base de datos conecta
```javascript
// En navegador console:
// Si ves esto, significa que Supabase está conectado:
document.cookie.includes('auth')  // true o false
localStorage.getItem('sb-auth-token')  // null o token
```

---

## ✅ Checklist 5: Tipos TypeScript (1 minuto)

### Paso 5.1: Verificar interfaces
```bash
# Ver tipos disponibles
grep -n "export interface\|export type" src/types/database.ts | head -20
```

**Resultado esperado**: 25+ interfaces definidas
```
20:export interface Perfil {
30:export interface Pasajero {
40:export interface Chofer {
...
```

### Paso 5.2: Verificar tipos en servicios
```bash
grep -n "import.*from.*database" src/services/*.ts
```

**Resultado esperado**: Todos los servicios importan tipos

---

## ✅ Checklist 6: Seguridad Verificada (2 minutos)

### Paso 6.1: RLS policies
Cuando tengas Supabase configurado:
```sql
-- En Supabase SQL Editor
SELECT COUNT(*) as total_policies FROM pg_policies 
WHERE schemaname = 'public' AND tablename NOT LIKE '%_%';
```
**Resultado esperado**: >= 50 policies

### Paso 6.2: Triggers PostgreSQL
```sql
-- En Supabase SQL Editor
SELECT trigger_name, event_object_table FROM information_schema.triggers
WHERE trigger_schema = 'public';
```
**Resultado esperado**: 10+ triggers de negocio

### Paso 6.3: Buckets Storage privados
```bash
# Cuando accedas a Supabase Storage:
# Debe mostrar 4 buckets SIN "Public" en el nombre:
# - fotos-perfil
# - fotos-vehiculo
# - fotos-incidencia
# - comprobantes
```

---

## ✅ Checklist 7: Documentación Completa (1 minuto)

### Verificar que estos archivos EXISTEN y tienen contenido:

```bash
# Listar archivos de documentación
ls -la *.md

# Verificar que no están vacíos
wc -l AUDITORIA_IMPLEMENTACION.md
wc -l PASOS_MANUALES_SUPABASE_FIREBASE.md
wc -l README_COMPLETO.md
wc -l PENDIENTES_REALES.md
wc -l RESUMEN_EJECUTIVO_FINAL.md
```

**Resultado esperado**:
```
AUDITORIA_IMPLEMENTACION.md              500+ líneas
PASOS_MANUALES_SUPABASE_FIREBASE.md      350+ líneas
README_COMPLETO.md                       300+ líneas
PENDIENTES_REALES.md                     400+ líneas
RESUMEN_EJECUTIVO_FINAL.md               250+ líneas
```

### Paso 7.2: Verificar contenido clave
```bash
# Verificar que contienen secciones críticas
grep -l "COMPLETO\|PARCIAL\|BLOQUEADO" AUDITORIA_IMPLEMENTACION.md
grep -l "Paso 1\|Paso 2\|Paso 3" PASOS_MANUALES_SUPABASE_FIREBASE.md
grep -l "✅\|⏳\|🔴" PENDIENTES_REALES.md
```

**Resultado esperado**: Todos los archivos contienen marcadores

---

## 🚨 Si algo falla...

### Error: "Cannot find module 'supabase'"
```bash
npm install @supabase/supabase-js @supabase/auth-helpers-react
```

### Error: "Firebase not found"
```bash
npm install firebase
```

### Error: "Jest config not found"
```bash
# Verificar jest.config.js existe:
ls jest.config.js
# Si no existe, copiar de repo
```

### Error en TypeScript
```bash
# Limpiar y reinstalar
rm -r node_modules package-lock.json
npm install
npm run typecheck
```

### Error en build
```bash
npm run typecheck  # Ver qué errores hay
# Corregir errores antes de build
npm run build
```

---

## ✅ Resumen de Verificación

Si TODOS los checklists pasan:

```
✅ Código compila sin errores
✅ Tests pasan (50+ unitarios)
✅ Archivos existen y tienen contenido
✅ Funcionalidad local OK
✅ Tipos TypeScript correctos
✅ Seguridad verificada
✅ Documentación completa

= NEMI LISTO PARA PILOTO
```

**Próximo paso**: Lee `PASOS_MANUALES_SUPABASE_FIREBASE.md` y configura Supabase + Firebase

---

## 📊 Tiempo Total

| Checklist | Tiempo | Crítico |
|-----------|--------|---------|
| 1. Compilación | 5 min | ✅ Sí |
| 2. Tests | 5 min | ✅ Sí |
| 3. Archivos | 2 min | ✅ Sí |
| 4. Local dev | 5 min | ✅ Sí |
| 5. Tipos | 1 min | ⚠️ Si hay errores |
| 6. Seguridad | 2 min | ✅ Después de Supabase |
| 7. Documentación | 1 min | ⚠️ Si necesitas referencia |
| **TOTAL** | **~20 min** | |

**Estás en verde si**: Checklists 1-5 pasan completamente.

¡Adelante! 🚀
