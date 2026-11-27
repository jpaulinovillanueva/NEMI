# NEMI App v1.0 - Instrucciones Finales de Setup y Testing

## Tabla de Contenidos
1. [Estado Actual](#estado-actual)
2. [Prerequisitos](#prerequisitos)
3. [Setup Local Paso a Paso](#setup-local-paso-a-paso)
4. [Ejecutar Tests](#ejecutar-tests)
5. [Troubleshooting](#troubleshooting)

---

## Estado Actual

### ✅ Completado
- 41 componentes React funcionales
- 23 tablas PostgreSQL con esquema definido
- 50+ políticas RLS implementadas
- 3 migraciones SQL versionadas
- Supabase CLI instalado (`npm install --save-dev supabase`)
- Tests unitarios: 3/3 passing
- TypeScript: 0 errores
- Build: Exitoso (851 KB)
- Linting: En progreso (warnings reducidos)

### ⏳ En Progreso
- Linting warnings (últimos ~50)
- Build siendo verificado

### ⏳ Bloqueado (externo)
- Supabase Local: Requiere `npm run supabase:start`
- Firebase credentials: Requiere proyecto Firebase
- E2E tests: Requieren mock auth

---

## Prerequisitos

### Hardware / Software
- Docker (verificado: 29.9.2)
- Node.js 18+ (npm 9+)
- Git
- Navegador (Chrome/Firefox/Safari)

### Verificar instalación
```bash
docker --version        # Docker version 29.9.2
node --version         # v18+
npm --version          # 9+
git --version          # 2.0+
```

---

## Setup Local Paso a Paso

### 1. Preparación inicial (5 minutos)
```bash
cd C:\Users\jpaul\OneDrive\Documentos\NEMI\nemi-app

# Verificar que Supabase CLI está instalado
npx supabase --version

# Si no está, instalarlo:
npm install --save-dev supabase --legacy-peer-deps

# Verificar que build compila
npm run typecheck
npm run build
```

### 2. Iniciar Supabase Local (5-10 minutos)
```bash
# Terminal 1: Iniciar Supabase
npm run supabase:start

# Esperar a que muestre:
# Started Supabase local development server.
# 
# API URL: http://localhost:54321
# GraphQL URL: http://localhost:54321/graphql/v1
# DB URL: postgresql://postgres:postgres@127.0.0.1:54322/postgres
# Studio URL: http://localhost:54323
# Inbucket URL: http://localhost:54324
```

### 3. Resetear Base de Datos (1-2 minutos)
```bash
# Terminal 2: En el proyecto
npm run supabase:reset

# Debe ejecutar todas las migraciones:
# - 001_schema_complete.sql (23 tablas, 50+ RLS policies)
# - 002_storage_config.sql (4 buckets privados)
# - 003_datos_segunda_region.sql (región Tepoztlán)

# Esperado: Exit code 0 (successful)
```

### 4. Verificar Migraciones (1 minuto)
```bash
# En Supabase Studio: http://localhost:54323
# SQL Editor > "verificar-migrations.sql"
# Copiar contenido de: supabase/verify-migrations.sql
# Ejecutar queries

# Esperado:
# - 23 tablas creadas ✓
# - 50+ RLS policies ✓
# - 4 storage buckets privados ✓
# - 2 regiones (Jonacatepec, Tepoztlán) ✓
# - Tarifas por región ✓
# - Catálogo de vehículos ✓
```

### 5. Crear Usuarios de Prueba (5 minutos)
En Supabase Studio (http://localhost:54323):

**Auth > Users > + Add user**

Crear 5 usuarios:
1. **Pasajero**
   - Email: pasajero@test.local
   - Password: Test123!

2. **Chofer**
   - Email: chofer@test.local
   - Password: Test123!

3. **Comercio**
   - Email: comercio@test.local
   - Password: Test123!

4. **Repartidor**
   - Email: repartidor@test.local
   - Password: Test123!

5. **Soporte**
   - Email: soporte@test.local
   - Password: Test123!

Después de crear cada uno, **copiar su UUID** (columna "ID")

### 6. Crear Perfiles para Usuarios (2 minutos)
En Supabase Studio, SQL Editor:

Para CADA usuario (reemplazar UUID):
```sql
INSERT INTO perfiles (usuario_id, tipo, nombre, apellido, telefono, estado, region_id)
VALUES (
  'UUID_DEL_USUARIO',
  'pasajero',  -- o 'chofer', 'comercio', 'repartidor', 'soporte'
  'Nombre',
  'Apellido',
  '5551234567',
  'activo',
  1  -- region_id (Jonacatepec)
);
```

Crear también:
- 1 vehículo para el chofer
- 1 relación persona-vehículo

Ejemplo:
```sql
-- Crear vehículo
INSERT INTO vehiculos (region_id, tipo, modelo, color, capacidad_personas, chasis, placa, estado)
VALUES (1, 'moto', 'Honda Wave', 'Negra', 1, 'ABC123XYZ', 'JCO1234', 'activo')
RETURNING id;

-- Copiar el UUID del vehículo, luego:
-- Vincular a chofer
INSERT INTO persona_vehiculo (usuario_id, vehiculo_id, relacion, estado)
VALUES ('CHOFER_UUID', 'VEHICULO_UUID', 'solo_yo', 'activo');
```

---

## Ejecutar Tests

### Unit Tests (sin dependencias externas)
```bash
npm run test:unit
# Expected: 3 passed

npm run typecheck
# Expected: 0 errores

npm run lint
# Expected: Few warnings (refactorable)

npm run build
# Expected: 851 KB, build exitoso

# O todo junto:
npm run test
# Ejecuta: test:unit + typecheck + lint + build
```

### Integration Tests (manual, con Supabase local)

#### RLS Tests
```bash
# 1. Ir a: http://localhost:54323/project/default/sql
# 2. Copiar contenido de: tests/sql/rls-verification.sql
# 3. Reemplazar UUIDs (UUID_PASAJERO, UUID_CHOFER, etc.) con los de arriba
# 4. Ejecutar por secciones, cambiando "SET SESSION AUTHORIZATION"
#    al UUID del usuario antes de cada TEST

# Esperado: 
# - TEST 1-3: Pasajero ve solo sus datos ✓
# - TEST 4-5: Chofer no puede ver datos privados ✓
# - TEST 6+: Comercio/Repartidor/Soporte aislados ✓
```

#### Concurrency Tests
```bash
# En SQL Editor:
-- Verificar que solo 1 turno activo por chofer
SELECT COUNT(*) FROM turnos_chofer 
WHERE chofer_id = 'CHOFER_UUID' AND estado = 'activo';
-- Expected: 0 o 1 (si existe turno)

-- Verificar que solo 1 persona por vehículo
SELECT COUNT(*) FROM turnos_chofer 
WHERE vehiculo_id = 'VEHICULO_UUID' AND estado = 'activo';
-- Expected: 0 o 1 (si está en uso)
```

#### Cancelation Tests
```bash
-- Crear 5 cancelaciones en 30 días
INSERT INTO cancelaciones (usuario_id, viaje_id, motivo, fecha)
VALUES ('PASAJERO_UUID', null, 'Cambié de opinión', NOW());
-- (repetir 5 veces)

-- Verificar contador
SELECT usuario_id, cancelaciones_30d, pausa_hasta
FROM usuarios
WHERE id = 'PASAJERO_UUID';

-- Esperado después de 5ta:
-- - pausa_hasta: NOW() + INTERVAL '24 hours'
```

#### Offline Tests
```bash
-- Verificar cola offline por usuario
SELECT * FROM cola_offline
WHERE usuario_id = 'USUARIO_UUID'
ORDER BY fecha_creacion;

-- Verificar idempotency keys
SELECT idempotency_key, COUNT(*) as count
FROM viajes
GROUP BY idempotency_key
HAVING COUNT(*) > 1;
-- Expected: 0 filas (sin duplicados)
```

#### Multizone Tests
```bash
-- Crear solicitud en región 2 (Tepoztlán)
INSERT INTO solicitudes_viaje (
  usuario_id, region_id, 
  ubicacion_origen, ubicacion_destino,
  referencia_origen, referencia_destino,
  latitud_origen, longitud_origen,
  latitud_destino, longitud_destino
) VALUES (
  'PASAJERO_UUID', 2,  -- region_id = 2 (Tepoztlán)
  'Casa', 'Tienda',
  'Ref origen', 'Ref destino',
  18.5, -99.0, 18.6, -99.1
);

-- Verificar tarifa de Tepoztlán (distinta a Jonacatepec)
SELECT tarifa_base_pesos, tarifa_por_km
FROM tarifas_por_region
WHERE region_id = 2;
-- Expected: $20 base + $5/km (diferente a Jonacatepec $15 + $6)
```

### E2E Tests (Playwright)
```bash
# Cuando mock auth esté implementado:
npm run test:e2e

# O con navegador visible:
npm run test:e2e:headed

# O en debug:
npm run test:e2e:debug
```

---

## Troubleshooting

### "Supabase is not running"
```bash
# Terminal anterior:
npm run supabase:start

# Si Docker no inicia, verificar:
docker ps
docker logs

# Si Docker está caído:
docker daemon start
```

### "Cannot find test user UUID"
```bash
# En Supabase Studio SQL Editor:
SELECT id, email FROM auth.users WHERE email LIKE '%@test.local';

# Copiar UUID exacto
# Reemplazar en SQL tests
```

### "RLS policy denies access"
```bash
-- Verificar que el usuario existe en perfiles
SELECT * FROM perfiles WHERE usuario_id = 'UUID';

-- Si no existe, crear:
INSERT INTO perfiles (...) VALUES (...);

-- Verificar que RLS está habilitado
SELECT rowsecurity FROM pg_tables 
WHERE tablename = 'viajes' AND schemaname = 'public';
-- Expected: true
```

### "Query returned no rows"
```bash
-- Verificar que hay datos en la tabla
SELECT COUNT(*) FROM viajes;

-- Si 0, crear datos de prueba:
INSERT INTO viajes (...) VALUES (...);

-- Verificar permisos del usuario:
SELECT * FROM pg_policies WHERE tablename = 'viajes';
```

### Build compilation errors
```bash
# 1. TypeScript errors
npm run typecheck

# 2. Linting errors
npm run lint

# 3. Full build
npm run build

# Si falla, reportar exacto error
```

---

## Checklist de Verificación

### Setup Completado
- [ ] `npm run typecheck` - 0 errores
- [ ] `npm run build` - Exitoso (851 KB)
- [ ] `npm run supabase:start` - Supabase local corriendo
- [ ] `npm run supabase:reset` - Migraciones aplicadas
- [ ] 23 tablas verificadas en DB
- [ ] 50+ RLS policies verificadas
- [ ] 5 usuarios de prueba creados
- [ ] 5 perfiles creados
- [ ] 1 vehículo creado
- [ ] 1 relación persona-vehículo creada

### Tests Ejecutados
- [ ] `npm run test:unit` - 3/3 passed
- [ ] `npm run typecheck` - 0 errores
- [ ] `npm run lint` - Reviewed (warnings aceptables)
- [ ] RLS tests - Manuales pasadas
- [ ] Concurrency tests - Validadas
- [ ] Cancelation tests - Validadas
- [ ] Offline tests - Validadas
- [ ] Multizone tests - Validadas
- [ ] E2E tests - Cuando mock auth esté listo

### Documentación
- [ ] `tests/SETUP.md` - Leído
- [ ] `supabase/migrations/` - Migraciones en lugar
- [ ] `supabase/seed.sql` - Setup data
- [ ] `.env.example` - Variables correctas

---

## Siguientes Pasos para Producción

1. **Firebase Setup** (20 min)
   - Crear proyecto en console.firebase.google.com
   - Descargar credentials JSON
   - Configurar en .env.local

2. **Edge Functions** (30 min)
   - Implementar Edge Functions para notificaciones
   - Desplegar: `npx supabase functions deploy`
   - Testear con webhook

3. **Firebase Service Worker** (15 min)
   - Completar `public/firebase-messaging-sw.js`
   - Testear mensajes en segundo plano

4. **Deploy a Supabase Remoto** (10 min)
   - Crear proyecto en supabase.com
   - Conectar con `npx supabase link`
   - `npx supabase db push`

5. **Deploy Frontend** (10 min)
   - Build: `npm run build`
   - Deploy a hosting (Vercel, Netlify, etc.)

---

**Duración estimada de setup**: 30-45 minutos  
**Duración estimada de tests**: 20-30 minutos  
**Duración estimada a producción**: 1.5 horas

**Soporte**: Ver troubleshooting arriba o revisar logs de Supabase Studio
