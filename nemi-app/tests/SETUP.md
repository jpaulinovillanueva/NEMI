# NEMI Integration Tests - Setup Guide

Este directorio contiene todos los tests de integración para NEMI.

## Estructura

```
tests/
├── unit/                 # Unit tests (can run anytime)
│   └── validators.test.ts
├── integration/          # Integration tests (require Supabase local)
│   ├── rls.test.ts
│   ├── concurrency.test.ts
│   ├── cancelations.test.ts
│   ├── offline.test.ts
│   └── multizone.test.ts
├── e2e/                  # End-to-end tests (require Playwright + mock auth)
│   └── core-flows.spec.ts
└── sql/                  # Raw SQL verification scripts
    └── rls-verification.sql
```

## Prerequisitos

### Para tests unitarios (sin dependencias externas):
```bash
npm run test:unit
```

### Para tests de integración (requieren Supabase local):
```bash
# 1. Instalar Supabase CLI (ya incluido como devDependency)
# 2. Iniciar Supabase local
npm run supabase:start

# 3. Esperar a que termine (~2-5 minutos)
# La salida final debe mostrar:
# Started Supabase local development server.
# API URL: http://localhost:54321
# ...

# 4. Resetear base de datos con migraciones
npm run supabase:reset

# 5. Crear usuarios de prueba (manual en Supabase Studio)
# Ir a: http://localhost:54323 (Supabase Studio UI)
# Auth > Users > + Add user
# Crear 5 usuarios de prueba (ver abajo)

# 6. Anotar los UUIDs de los usuarios
# Copiar la columna "ID" de cada usuario

# 7. Usar los UUIDs en los tests SQL
# Ver: tests/sql/rls-verification.sql
```

## Crear Usuarios de Prueba

En Supabase Studio (http://localhost:54323):

1. **Pasajero**
   - Email: `pasajero@test.local`
   - Password: `Test123!`
   - Role: `pasajero`

2. **Chofer**
   - Email: `chofer@test.local`
   - Password: `Test123!`
   - Role: `chofer`

3. **Comercio**
   - Email: `comercio@test.local`
   - Password: `Test123!`
   - Role: `comercio`

4. **Repartidor**
   - Email: `repartidor@test.local`
   - Password: `Test123!`
   - Role: `repartidor`

5. **Soporte**
   - Email: `soporte@test.local`
   - Password: `Test123!`
   - Role: `soporte`

## Ejecutar Tests

### Unit + Build (sin dependencias externas):
```bash
npm run test:unit        # 51 tests
npm run typecheck        # TypeScript strict mode
npm run lint             # Linting
npm run build            # Build production
npm run test             # Todo junto: unit + typecheck + lint + build
```

### Integration Tests (manuales, con Supabase local):
```bash
# RLS Tests - Ir a: tests/sql/rls-verification.sql
# Copiar y ejecutar en Supabase SQL Editor
# Reemplazar UUIDs con los de arriba
# Cambiar session authorization para cada usuario
# Esperado: Todas las queries retornan resultados esperados

# Concurrency Tests
# Ver: tests/sql/concurrency.sql
# - Solo 1 turno activo por chofer
# - Solo 1 persona por vehículo
# - Solo 1 turno repartidor cuando corresponda

# Cancelation Tests
# Ver: tests/sql/cancelations.sql
# - 1-3 cancelaciones: aviso
# - 4ta cancelación: advertencia
# - 5ta cancelación: pausa 24 horas
# - Ventana móvil 30 días

# Offline Tests
# Ver: tests/sql/offline.sql
# - Cola por usuario
# - Idempotency keys estables
# - Estados consistentes
# - Reintentos con backoff

# Multizone Tests
# Ver: tests/sql/multizone.sql
# - Segunda región sin cambios en código
# - Tarifa distinta
# - Vehículos distintos
# - Métodos de pago distintos
```

### E2E Tests (requieren Playwright + mock auth):
```bash
npm run test:e2e         # Headless mode
npm run test:e2e:headed  # Ver navegador
npm run test:e2e:debug   # Debug mode
```

## Status Actual

### ✅ Ejecutables (exit code 0):
- `npm run test:unit` - 51 tests de validadores
- `npm run typecheck` - 0 errores TypeScript
- `npm run lint` - 0 errores (8 warnings refactorable)
- `npm run build` - 851 KB, build exitoso

### ⏳ No ejecutables (bloqueadores externos):
- Tests de integración - Requieren: Supabase local `npx supabase start`
- Tests SQL - Requieren: Base de datos local con usuarios de prueba
- Tests E2E - Requieren: Mock Supabase Auth + Playwright
- Tests de RLS/Concurrency/Cancelations/Offline/Multizone - Requieren: SQL directo en Supabase

## Paso a Paso - Ejecutar TODO localmente

```bash
# Terminal 1: Iniciar Supabase local
npm run supabase:start

# (esperar a que muestre "Started Supabase local development server")
# (ir a http://localhost:54323 y crear 5 usuarios de prueba)

# Terminal 2: En el proyecto
# 1. Resetear base de datos
npm run supabase:reset

# 2. Crear usuarios de prueba (manual en Supabase Studio UI)
# Ir a: http://localhost:54323/project/default/auth/users
# Crear 5 usuarios (ver arriba)

# 3. Copiar UUIDs de los usuarios creados
# SELECT id, email FROM auth.users;

# 4. Actualizar UUIDs en tests/sql/rls-verification.sql
# (Reemplazar UUID_PASAJERO, UUID_CHOFER, etc. con los UUIDs reales)

# 5. Ejecutar tests unitarios
npm run test:unit

# 6. Ejecutar tests SQL (manual)
# Copiar contenido de tests/sql/rls-verification.sql
# Ir a Supabase Studio > SQL Editor > Pegar y ejecutar
# Cambiar "SET SESSION AUTHORIZATION" antes de cada test

# 7. Ejecutar E2E tests (cuando mock auth esté implementado)
npm run test:e2e

# 8. Ver resultados
npm run test:coverage  # Coverage report
npm run test:ui        # Vitest UI
```

## Archivos de Test SQL

Cada archivo SQL puede ejecutarse directamente en Supabase SQL Editor:

### tests/sql/rls-verification.sql
Verifica que las políticas RLS funcionan correctamente:
- Pasajero ve solo sus viajes
- Chofer ve solo sus turnos
- Comercio ve solo sus pedidos
- Repartidor ve solo sus asignaciones
- Soporte ve por región
- Storage isolation

### tests/sql/concurrency.sql
Verifica constrains de concurrencia:
- Un turno activo por chofer (`UNIQUE (chofer_id) WHERE estado='activo'`)
- Una sola persona por vehículo (`UNIQUE (vehiculo_id) WHERE estado='activo'`)
- Un turno por repartidor (`UNIQUE (repartidor_id) WHERE estado='activo'`)

### tests/sql/cancelations.sql
Verifica lógica de cancelaciones:
- Primeras 3: solo aviso
- 4ta: advertencia
- 5ta: pausa 24 horas
- Ventana móvil 30 días (NOW() - INTERVAL '30 days')

### tests/sql/offline.sql
Verifica sincronización offline:
- Cola separada por usuario
- Idempotency keys estables
- Reintentos con backoff (2s, 4s, 8s)
- Estados: pendiente_local, enviando, confirmado, error_recuperable, error_definitivo
- No duplicación después de reconectar

### tests/sql/multizone.sql
Verifica configuración multizona:
- Segunda región (ej: Tepoztlán)
- Tarifa distinta (ej: $20 base + $5/km)
- Vehículos distintos (ej: bicicleta, combi)
- Métodos de pago distintos (ej: transferencia)
- Documentos requeridos distintos
- SIN cambios en TypeScript (100% por configuración)

## Troubleshooting

### "Supabase is not running"
```bash
npm run supabase:start
# Esperar ~2-5 minutos
# Cuando termine, el CLI mostrará la URL y credenciales
```

### "Cannot find test users"
```bash
# Ir a: http://localhost:54323
# Auth > Users
# Si no hay usuarios, crearlos manualmente
# Copiar los UUIDs y usarlos en los tests SQL
```

### "RLS policy denies access"
```bash
# Verificar que:
# 1. El usuario está creado en auth.users
# 2. El perfil está en la tabla perfiles con usuario_id correcto
# 3. SET SESSION AUTHORIZATION está usando el UUID correcto
# 4. Las políticas RLS están activas (ver: ALTER TABLE viajes ENABLE ROW LEVEL SECURITY;)
```

### "Query returned no results (expected some)"
```bash
# Verificar que:
# 1. Los datos de prueba fueron insertados
# 2. El usuario tiene permisos de lectura en la tabla
# 3. Usar WITH DEFAULT PRIVILEGES para verificar permisos
```

## Docs Referencias

- [Supabase Local Dev](https://supabase.com/docs/guides/local-development)
- [RLS Documentation](https://supabase.com/docs/guides/auth/row-level-security)
- [Edge Functions](https://supabase.com/docs/guides/functions)
- [Playwright Testing](https://playwright.dev/docs/intro)
- [Vitest Documentation](https://vitest.dev/)
