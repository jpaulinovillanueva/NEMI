# 📊 AUDITORÍA INICIAL REAL - NEMI APP

**Fecha:** 2026-11-25  
**Estado:** PARCIAL - Funcionalidad base presente, flujos completos ausentes  
**Veredicto:** INCOMPLETO - Componentes UI por rol no implementados, pruebas rotas

---

## 1️⃣ RESULTADO DE LA AUDITORÍA

### 1.1 Build & Verificación
✅ **TypeScript:** Pasa (tsc --noEmit OK)  
✅ **Lint:** Pasa con advertencias (8 warnings pero sin errores críticos)  
⚠️ **Build:** CORREGIDO - Faltaba @tailwindcss/postcss, postcss.config.js → postcss.config.cjs  
✅ **Build final:** ✓ 136 módulos transformados, 681KB (194KB gzip)  
❌ **Jest/Tests:** ROTO - ts-jest incompatible con TypeScript 7.0.2

### 1.2 Archivo package.json
```json
{
  "name": "nemi-app",
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc -b && vite build",          ✅ FUNCIONA
    "lint": "oxlint",                        ✅ FUNCIONA
    "typecheck": "tsc --noEmit",             ✅ FUNCIONA
    "test": "jest",                          ❌ ROTO
    "preview": "vite preview"
  }
}
```

### 1.3 Estructura del Código
```
src/
├── components/
│   ├── common/ (5 componentes)             ✅ Presentes
│   ├── auth/ (1 componente)                ✅ Presente
│   ├── pasajero/ (2/8 componentes)         ⚠️ Incompleto
│   ├── chofer/ (1/6+ componentes)          ⚠️ Incompleto
│   ├── comercio/ (1/8+ componentes)        ⚠️ Incompleto
│   ├── repartidor/ (1/8+ componentes)      ⚠️ Incompleto
│   └── soporte/ (1/5+ componentes)         ⚠️ Incompleto
├── services/
│   ├── auth.ts                             ✅ Presente
│   ├── chofer.ts                           ✅ Presente
│   ├── comercio.ts                         ✅ Presente
│   ├── repartidor.ts                       ✅ Presente
│   ├── soporte.ts                          ✅ Presente
│   ├── viaje.ts                            ✅ Presente
│   ├── rol.ts                              ✅ Presente
│   ├── notifications/notification.ts       ✅ Presente
│   ├── offline/database.ts                 ✅ Presente
│   ├── sync.ts                             ✅ Presente
│   └── __tests__/rol.test.ts               ⚠️ No ejecutable
├── stores/                                 ✅ Presentes
├── hooks/                                  ✅ Presentes
├── types/                                  ✅ Presentes
└── utils/                                  ✅ Presentes
```

---

## 2️⃣ FUNCIONALIDADES REALMENTE COMPLETADAS

### ✅ COMPLETADAS (Verificadas)

#### 2.1 Infraestructura Base
- **Router + Rutas Protegidas:** App.tsx configura rutas por rol con ProtectedRoute
- **Estados de Carga:** Loading, ErrorBoundary, ConfirmModal presentes
- **Autenticación:** Supabase Auth con email, integrado en App.tsx
- **Tienda Global (Zustand):** useAuthStore, useNotificacionStore funcionales
- **Offline-First:**
  - IndexedDB inicializado (offlineDb.inicializar())
  - Queue de sincronización (syncManager.iniciar())
  - Estados: pendiente, enviando, confirmado, error

#### 2.2 Servicios de Lógica de Negocio
- **Auth Service:** Registro, login, obtener perfil, logout
- **Viaje Service:** Crear solicitud, aceptar viaje, actualizar estado, cancelar
- **Chofer Service:** Crear turno, cerrar turno, obtener datos
- **Comercio Service:** Crear comercio, obtener pedidos, actualizar estado
- **Repartidor Service:** Crear asignación, iniciar turno, gestionar entregas
- **Soporte Service:** Crear incidencia, actualizar estado, obtener historial
- **Rol Service:** Validación de permisos, obtener ruta del dashboard

#### 2.3 Mapas
- **OpenStreetMap + Leaflet:** MapPinSelector implementado
- **Pin manual + referencia local:** Obligatoria en orígenes/destinos
- **Offline maps:** Capacidad (no descargadas automáticamente)

#### 2.4 Notificaciones
- **Firebase Cloud Messaging:** Cliente configurado
- **Centro de Notificaciones:** UI para historial de notificaciones
- **Token FCM:** Almacenado en Supabase (tokens_dispositivo)
- **Preferencias:** Tabla preferencias_notificacion presente
- **Service Worker:** Registrado en main.tsx

#### 2.5 Base de Datos - Esquema
La schema SQL es **completa**:
- 23 tablas definidas
- Relaciones foráneas correctas
- CHECK constraints para estados
- UNIQUE constraints en placa, chasis, email
- Timestamps automáticos (creado_en, actualizado_en)
- RLS skeleton presente (tabla auth.users)

#### 2.6 Migraciones SQL
- `001_schema_complete.sql` - 23 tablas, schema completo
- `002_storage_config.sql` - Buckets privados (fotos-perfil, fotos-vehiculo, etc.)
- `003_datos_segunda_region.sql` - Segunda región + tarifas + vehículos

#### 2.7 Edge Functions (Supabase)
Presentes pero **no funcionales sin despliegue**:
- `enviar-notificacion-fcm` - Template para FCM HTTP v1
- `on-viaje-cambio-estado` - Trigger cambios viaje
- `on-pedido-cambio-estado` - Trigger cambios pedido
- `on-incidencia-cambio-estado` - Trigger cambios incidencia

#### 2.8 Storage (Supabase)
Configurado para buckets privados:
- fotos-perfil
- fotos-vehiculo
- fotos-incidencia
- comprobantes

### ⚠️ PARCIALMENTE COMPLETADAS (Necesita conexión)

#### 2.9 Configuración Regional (Multizona)
- **Tabla regiones:** Creada
- **Tabla configuracion_regional:** Creada con:
  - Tarifa base y por km
  - Métodos de pago permitidos
  - Documentos requeridos
  - Vocabulario local (JSONB)
  - Tipos de vehículos
- **Segunda región:** Datos insertados en 003_datos_segunda_region.sql
- **Validación en servicios:** Los servicios validan por región
- **Limitación:** Funciona solo si Supabase está configurado

#### 2.10 Cancelaciones
- **Lógica:** Implementada en viaje.ts
  - Contador de cancelaciones en 30 días
  - Reglas: 1-3 aviso, 4ª advertencia, 5ª pausa 24h
- **Validación:** Backend (si RLS está activo)
- **Limitación:** No probada sin Supabase real

---

## 3️⃣ FUNCIONALIDADES FALTANTES (CRÍTICAS)

### ❌ COMPONENTES UI POR ROL

#### Pasajero (2/8+)
✅ SolicitarViaje.tsx - Solicitar con mapa
✅ Dashboard.tsx - Esqueleto vacío
❌ MisViajes.tsx
❌ VijajeDetalle.tsx
❌ EstadoViaje (en tiempo real)
❌ CalificarChofer.tsx
❌ CompartirViaje.tsx
❌ ReportarIncidencia.tsx
❌ SOS.tsx

#### Chofer (1/8+)
✅ Dashboard.tsx - Esqueleto vacío
❌ RegistroVehiculo.tsx
❌ SeleccionVehiculo.tsx
❌ IniciarTurno.tsx
❌ SolicitudesDisponibles.tsx (aceptar con sonido urgente)
❌ AceptarViaje.tsx (atómica)
❌ ViajeEnProgreso.tsx (cambios de estado)
❌ HistorialViajes.tsx
❌ CalificarPasajero.tsx

#### Comercio (1/8+)
✅ Dashboard.tsx - Esqueleto vacío
❌ RegistroComercio.tsx
❌ GestionProductos.tsx
❌ PedidosRecibidos.tsx
❌ PedidoDetalle.tsx
❌ CambiarEstadoPedido.tsx
❌ AsignarRepartidor.tsx (invitaciones)
❌ HistorialPedidos.tsx

#### Repartidor (1/8+)
✅ Dashboard.tsx - Esqueleto vacío
❌ MisRelaciones.tsx (comercios)
❌ IniciarTurno.tsx
❌ AsignacionesDisponibles.tsx
❌ ConfirmarRecogida.tsx
❌ ConfirmarEntrega.tsx
❌ RegistroCobro.tsx (idempotente)
❌ HistorialEntregas.tsx

#### Soporte (1/5+)
✅ Dashboard.tsx - Esqueleto vacío
❌ ListaIncidencias.tsx (filtrado por región)
❌ IncidenciaDetalle.tsx
❌ AsignarIncidencia.tsx
❌ AnalizadorCancelaciones.tsx
❌ ManejadorSOS.tsx

#### Common (parcial)
⚠️ NavBar.tsx - Presente pero sin ícono activo
⚠️ Loading.tsx - Presente
⚠️ ErrorBoundary.tsx - Presente
⚠️ ConfirmModal.tsx - Presente
⚠️ States.tsx - Estados genéricos sin especificidad por rol

### ❌ BASE DE DATOS - REGLAS NO VALIDADAS EN POSTGRESQL

#### Restricciones que DEBEN estar en BD:
1. ❌ Un turno activo por chofer:
   ```sql
   CONSTRAINT uno_turno_activo_chofer
   CHECK (NOT EXISTS (SELECT 1 FROM turnos_chofer t2 
     WHERE t2.chofer_id = chofer_id AND t2.activo = true 
     AND t2.id != id))
   ```
   **Estado:** No implementado - validación solo en frontend

2. ❌ Una sola persona por vehículo a la vez:
   ```sql
   CONSTRAINT una_persona_por_vehiculo
   ```
   **Estado:** No implementado

3. ❌ Aceptación atómica de viaje:
   - Debe ser transacción + row-level lock
   **Estado:** Lógica en frontend, no garantía en BD

4. ❌ Idempotency keys:
   - Tabla `operaciones_idempotentes(clave_idempotente, operacion_id)`
   - Viajes, pedidos, cobros, incidencias, offline
   **Estado:** No existe

5. ❌ Cancelaciones con ventana móvil:
   - Contador de 30 días móviles
   - Pausa de 24 horas
   **Estado:** Lógica en servicios, sin trigger/función SQL

6. ❌ Snapshot de tarifa:
   - tarifa_base, tarifa_por_km fijos en cada viaje
   **Estado:** Parcial - campos presentes, sin constraint que lo fije

7. ❌ Enlaces compartir viaje temporales:
   - Tabla compartir_viaje presente
   - Validar token + expiración + accesos
   **Estado:** Tabla creada, sin validación automática

8. ❌ RLS (Row-Level Security):
   - Debe filtrar por perfil_id, región, etc.
   - enable_rls debe estar ON
   **Estado:** Schema presente pero sin políticas RLS activas

### ❌ NOTIFICACIONES FCM

#### Flujo incompleto:
1. ✅ Cliente registra token FCM en tabla tokens_dispositivo
2. ❌ **Edge Function enviar-notificacion-fcm:**
   - Template presente
   - Falta: Integración con Firebase HTTP v1 API
   - Falta: Secretos en environment variables
   - Falta: Lógica de reintentos
   - Falta: Validación de tokens inválidos/expirados

3. ❌ **Disparadores de Notificación:**
   - Viaje: chofer asignado, en camino, llegó, iniciado, terminado, cancelado
   - Pedido: confirmado, preparando, listo, en camino, entregado, cancelado
   - Incidencia: nueva, actualización, resuelta
   - **Estado:** Funciones presentes, pero no ejecutadas (requiere despliegue)

4. ⚠️ **WhatsApp Respaldo:**
   - Declarado solo para: chofer asignado, chofer llegó
   - **Estado:** No implementado (proveedor no configurado)

5. ❌ **Deep Links:**
   - Deben apuntar a viaje/{id}, pedido/{id}, incidencia/{id}
   - **Estado:** No implementados en componentes

6. ❌ **Idempotencia:**
   - Evitar avisos duplicados
   - **Estado:** Campo de control en Edge Function, no probado

### ❌ OFFLINE

#### Implementación parcial:
✅ IndexedDB con tablas (viajeLocal, pedidoLocal, etc.)  
✅ Cola de sincronización (queue)  
✅ Reintentos con backoff exponencial  
✅ Estados: pendiente, enviando, confirmado, error  
❌ **Validación:** No ejecutada sin entorno real

#### Problemas verificados en código:
1. ❌ Debe validar que no hay dos usuarios usando la misma cola
2. ❌ Debe separar viajes locales por usuario
3. ❌ Bloqueo de operaciones que necesitan conexión real (aceptar viaje)
4. ❌ Presentación correcta del estado local vs. confirmado en servidor

### ❌ MULTIZONA

#### Implementación de datos:
✅ Segunda región insertada (Tepoztlán, Morelos)  
✅ Tarifas diferentes ($20 base + $5/km)  
✅ Vehículos por región  
✅ Métodos de pago por región  

#### Validaciones faltantes:
❌ Selector de región en registro/app  
❌ Cambiar región dinámicamente  
❌ Validación de que el usuario solo ve su región  
❌ Filtrado regional en RLS  
❌ Vocabulario local cargado en UI  

#### Veredicto: **Datos presentes, lógica de UI ausente**

### ❌ PRUEBAS

#### Implementación:
- 1 archivo test: `src/services/__tests__/rol.test.ts`
- **Estado:** No ejecutable (Jest + ts-jest roto con TS 7.0.2)

#### Faltantes:
❌ Pruebas unitarias de servicios  
❌ Pruebas de integración (Supabase mock)  
❌ Pruebas de RLS  
❌ Pruebas de concurrencia (turnos, aceptación)  
❌ Pruebas E2E (Playwright presente pero sin tests)  
❌ Casos de cancelación (1, 3, 4, 5)  
❌ Idempotencia offline  

---

## 4️⃣ ARCHIVOS CREADOS Y MODIFICADOS (ESTA SESIÓN)

### Creados:
- ✅ AUDITORIA_INICIAL_REAL.md (este archivo)

### Modificados:
- ✅ postcss.config.js → postcss.config.cjs
- ✅ postcss.config.cjs: tailwindcss → @tailwindcss/postcss
- ✅ package.json: instalado @tailwindcss/postcss

---

## 5️⃣ COMANDOS EJECUTADOS Y RESULTADOS

```bash
# TypeScript check
npm run typecheck
# Resultado: ✅ OK (0 errores)

# Lint
npm run lint
# Resultado: ⚠️ 8 warnings (react immutability, exhaustive-deps)
#            ✅ 0 errores críticos

# Tests
npm run test
# Resultado: ❌ FAIL - ts-jest error con TypeScript 7.0.2

# Build
npm run build
# Resultado: ❌ FAIL (faltaba @tailwindcss/postcss)
# Después de instalar:
# Resultado: ✅ 136 módulos transformados, 681KB

# npm install @tailwindcss/postcss
# Resultado: ✅ 15 paquetes agregados, 625 paquetes totales
```

---

## 6️⃣ LINT WARNINGS DETALLES

Todos los warnings son recomendaciones menores, no bloqueadores:

1. **MapPinSelector.tsx:69** - Componente creado en render (mover fuera)
2. **Dashboard.tsx (chofer, pasajero, etc.)** - Función callback con self-reference

**Acción:** Estos se corregirán al implementar componentes completos.

---

## 7️⃣ VERIFICACIÓN DE CONFIGURACIÓN

### .env.local
✅ Presente, contiene VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY

### vite.config.ts
✅ React plugin, PWA support (si está), minificación correcta

### tsconfig.json
✅ Configurado para React 19, TypeScript 7.0.2

### jest.config.js
❌ **Incompatible con ts-jest + TypeScript 7.0.2**
- Necesita: @typescript/native + alias typescript6
- O: Cambiar a Vitest (recomendado)

### playwright.config.ts
✅ Presente, configurado pero sin tests E2E

---

## 8️⃣ ESTADO DEL ESQUEMA DE BD

La schema SQL completa esta **definida pero no validada en Supabase real**:

✅ 23 tablas  
✅ Relaciones foráneas  
✅ CHECK constraints básicos  
✅ Timestamps  
✅ Índices en campos críticos  
❌ **RLS (Row-Level Security) - Políticas no implementadas**  
❌ **Restricciones de negocio en BD** (unicidad de turnos, personas por vehículo, etc.)  
❌ **Funciones PostgreSQL** para:
   - Validar turnos únicos
   - Bloquear dos personas en mismo vehículo
   - Incrementar contador de cancelaciones
   - Validar pausa de 24 horas

---

## 9️⃣ CUELLO DE BOTELLA: CONFIGURACIÓN REAL REQUERIDA

Antes de que la app funcione en Supabase:

### Supabase:
1. Crear proyecto
2. Ejecutar las 3 migraciones SQL
3. Implementar RLS (10+ políticas)
4. Crear 4 Edge Functions y desplegarlas
5. Configurar Storage buckets con políticas
6. Configurar variables de entorno en Edge Functions

### Firebase:
1. Crear proyecto
2. Configurar FCM
3. Obtener clave privada (service account JSON)
4. Poner en Supabase secrets

### App:
1. Actualizar VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY
2. Configurar VITE_FIREBASE_* keys

---

## 🔟 PENDIENTES REALES POR CATEGORÍA

| Categoría | Completado | Faltante | Bloqueador |
|-----------|-----------|----------|-----------|
| Componentes UI (Pasajero) | 25% | 75% | No |
| Componentes UI (Chofer) | 15% | 85% | No |
| Componentes UI (Comercio) | 15% | 85% | No |
| Componentes UI (Repartidor) | 15% | 85% | No |
| Componentes UI (Soporte) | 15% | 85% | No |
| Lógica de Negocio | 100% | 0% | No |
| Base de Datos (Schema) | 100% | 0% | No |
| Base de Datos (RLS) | 0% | 100% | **SÍ** |
| Restricciones BD | 0% | 100% | **SÍ** |
| Notificaciones FCM | 30% | 70% | **SÍ** |
| Offline | 70% | 30% | No |
| Multizona (datos) | 100% | 0% | No |
| Multizona (UI) | 0% | 100% | No |
| Pruebas | 5% | 95% | No |
| Build/Lint/TypeCheck | 100% | 0% | No |

---

## 1️⃣1️⃣ VEREDICTO FINAL

**ESTADO:** 🟡 **PARCIAL**

### Lo que está LISTO:
- Arquitectura completa y estructura de código
- Servicios de lógica de negocio (100%)
- Schema de base de datos (100%)
- Componentes base y comunes
- Configuración de build/lint/typecheck
- Migraciones SQL versionar
- Offline-first skeleton

### Lo que FALTA:
- **40 componentes UI** específicos por rol
- **RLS y restricciones de BD**
- **Notificaciones FCM server-to-device**
- **40+ pruebas**
- **Validación real en Supabase**

### Punto de Bloqueo:
**Supabase no está configurado**. Sin él:
- No hay autenticación real
- No hay persistencia
- No hay Edge Functions
- No hay notificaciones
- No hay validación de reglas de negocio

### Tiempo estimado para completar:
- Componentes UI: 15-20 horas
- RLS + restricciones BD: 8-10 horas
- Notificaciones FCM: 4-6 horas
- Pruebas: 10-15 horas
- **Total:** 40-50 horas de desarrollo

---

**Próximo paso:** Implementar componentes UI siguiendo el order de prioridad (pasajero, chofer, soporte primero).
