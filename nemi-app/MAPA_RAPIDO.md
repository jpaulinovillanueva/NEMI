# 🗺️ MAPA RÁPIDO DE NEMI

## 📍 DÓNDE ESTÁ CADA COSA

### 🔐 Autenticación
**Archivo:** `src/services/auth.ts`
**Funciones:**
- `registrarse(email, password, ...)`
- `login(email, password)`
- `logout()`
- `obtenerPerfil(perfilId)`
- `actualizarPerfil(perfilId, datos)`
- `subirFoto(perfilId, archivo)`

**Usado por:** Todos los actores

---

### 🚗 Viajes (Pasajero ↔ Chofer)
**Archivo:** `src/services/viaje.ts`
**Funciones:**
- `crearSolicitud(pasajeroId, origen, destino, ...)`
- `aceptarSolicitud(choferID, solicitudId)`
- `actualizarEstadoViaje(viajeId, nuevoEstado)`
- `cancelarViaje(viajeId, motivo)`
- `calcularDistancia(origen, destino)`

**Tabla:** `solicitudes_viaje`, `viajes`
**Estados:** pendiente → aceptada → asignado → en_camino → llegue → iniciado → completado

---

### 🏢 Comercios (Pedidos)
**Archivo:** `src/services/comercio.ts`
**Funciones:**
- `registrarComercio(datos)`
- `crearPedido(comercioId, items, ...)`
- `aceptarPedido(pedidoId)`
- `cambiarEstadoPedido(pedidoId, estado)`
- `asignarRepartidor(pedidoId, repartidorId)`

**Tabla:** `comercios`, `pedidos`, `asignaciones_repartidor`
**Estados:** pendiente → confirmado → preparando → listo → recogido → entregado

---

### 🏍️ Repartidores (Entregas)
**Archivo:** `src/services/repartidor.ts`
**Funciones:**
- `vincularComercio(repartidorId, comercioId)`
- `iniciarTurnoReparto(repartidorId)`
- `aceptarAsignacion(repartidorId, asignacionId)`
- `confirmarRecogida(pedidoId)`
- `confirmarEntrega(pedidoId, montoCobrado)`

**Tabla:** `repartidores`, `turnos_reparto`, `asignaciones_repartidor`

---

### 🚨 Soporte (Tu panel)
**Archivo:** `src/services/soporte.ts`
**Funciones:**
- `crearIncidencia(usuarioId, tipo, descripcion)`
- `crearSOS(pasajeroId, ubicacion)`
- `crearCompartirViaje(viajeId, enlace)`
- `analizarCancelaciones(regionId, periodo)`

**Tabla:** `incidencias`, `sos_eventos`, `compartir_viaje`

---

### 🔔 Notificaciones
**Archivo:** `src/services/notifications/notification.ts`
**Funciones:**
- `inicializarNotificaciones(perfilId)`
- `guardarNotificacion(usuarioId, tipo, datos)`
- `obtenerHistorial(usuarioId, limite)`
- `actualizarPreferencias(usuarioId, preferencias)`
- `obtenerMensajePorTipo(tipoUsuario, evento)` ← Español mexicano

**Tabla:** `tokens_dispositivo`, `preferencias_notificacion`, `historial_notificaciones`

**Tipos de notificación:**
- Para Pasajero: chofer_asignado, en_camino, llegue, viaje_iniciado, terminado, cancelacion
- Para Chofer: nueva_solicitud, pasajero_cancelo, pedido_listo_recoger
- Para Comercio: nuevo_pedido, repartidor_asignado, pedido_recogido
- Para Repartidor: nueva_asignacion, pedido_listo
- Para Soporte: nueva_incidencia, incidencia_urgente

---

### 🗺️ Mapas
**Archivo:** `src/components/common/MapPinSelector.tsx`
**Uso:**
- Selector de ubicación con pin
- Referencia local obligatoria
- OpenStreetMap + Leaflet
- Offline-ready (mapas descargables)

**Componente:** `<MapPinSelector onLocationSelected={} onReferenceChanged={} />`

---

### 🗂️ Estado Global
**Archivo:** `src/stores/index.ts`

#### `useAuthStore`
```typescript
const { usuario, perfil, regionActual, login, logout, setPerfil } = useAuthStore()
```

#### `useUbicacionStore`
```typescript
const { ubicacion, latitud, longitud, error } = useUbicacionStore()
```

#### `useViajeStore`
```typescript
const { viajeActivo, estado, destino, setViaje } = useViajeStore()
```

#### `useNotificacionStore`
```typescript
const { notificaciones, sinLeer, agregarNotificacion, marcarLeida } = useNotificacionStore()
```

---

### 🪝 Hooks personalizados
**Archivo:** `src/hooks/index.ts`

#### `useAuth()`
Retorna: `{ usuario, perfil, cargando, error, login, logout }`

#### `useGeolocalizacion()`
Retorna: `{ ubicacion, error, cargando, solicitarPermiso }`

#### `useRegionActual()`
Retorna: `{ region, regionId, error }`

#### `useConfiguracionRegional(regionId)`
Retorna: `{ tarifas, vehiculos, metodosPago, vocabulario }`

---

### 💾 Base de datos offline
**Archivo:** `src/services/offline/database.ts`

**Object Stores (IndexedDB):**
- `solicitudes` ← Solicitudes locales
- `viajes` ← Viajes locales
- `pedidos` ← Pedidos locales
- `perfiles` ← Caché de perfiles
- `mapas_offline` ← Tiles de mapas
- `cola_sincronizacion` ← Operaciones pendientes

**Funciones:**
- `guardarSolicitud(solicitud)`
- `obtenerSolicitud(id)`
- `obtenerSolicitudesPendientes()`
- `agregarAColaSincronizacion(operacion)`

---

### 🔄 Sincronización
**Archivo:** `src/services/sync.ts`

**Qué hace:**
- Detecta conexión online/offline
- Cada 10 segundos: revisa cola
- Intenta enviar operaciones pendientes
- Reintenta si falla
- Marca como sincronizado

**Iniciada en:** `App.tsx` al cargar

---

### 📊 Base de datos (Supabase PostgreSQL)

**24 Tablas:**

**Configuración:**
- `regiones`
- `configuracion_regional`

**Usuarios:**
- `perfiles` (todos)
- `pasajeros`
- `choferes`
- `comercios`
- `repartidores`

**Vehículos:**
- `vehiculos`
- `asignaciones_vehiculo`

**Operaciones:**
- `turnos_chofer`
- `solicitudes_viaje`
- `viajes`
- `pedidos`
- `asignaciones_repartidor`
- `turnos_reparto`

**Interacción:**
- `calificaciones`
- `incidencias`
- `sos_eventos`
- `compartir_viaje`

**Sistema:**
- `tokens_dispositivo`
- `preferencias_notificacion`
- `historial_notificaciones`
- `auditoria`

---

## 🧩 CÓMO HACER COSAS

### Registrar un nuevo usuario
```typescript
import { authService } from '@/services/auth'

await authService.registrarse({
  email: 'user@example.com',
  password: 'secure123',
  nombre: 'Juan',
  telefono: '5555551234',
  tipoUsuario: 'pasajero', // o 'chofer', 'comercio', etc.
  regionId: 'jonacatepec'
})
```

### Solicitar un viaje (Pasajero)
```typescript
import { viajeService } from '@/services/viaje'

await viajeService.crearSolicitud({
  pasajeroId: userId,
  origenLatLng: [18.5, -99.1],
  destinoLatLng: [18.6, -99.0],
  origenReferencia: 'Tienda de Don Miguel',
  destinoReferencia: 'Secundaria Local',
  regionId: 'jonacatepec'
})
```

### Aceptar viaje (Chofer)
```typescript
import { viajeService } from '@/services/viaje'

await viajeService.aceptarSolicitud({
  choferID: userId,
  solicitudId: 'uuid-solicitud',
  vehiculoId: 'uuid-vehiculo'
})
```

### Recibir notificaciones
```typescript
import { notificationService } from '@/services/notifications/notification'

// Inicializar al login
await notificationService.inicializarNotificaciones(perfilId)

// Ver historial
const historial = await notificationService.obtenerHistorial(perfilId, 50)

// Cambiar preferencias
await notificationService.actualizarPreferencias(perfilId, {
  chofer_asignado: true,
  nueva_solicitud: false // No notificar nuevas solicitudes
})
```

### Funcionar offline
```typescript
import { offlineDb } from '@/services/offline/database'

// Guardar localmente si no hay conexión
const solicitud = await offlineDb.guardarSolicitud({
  id: 'temporal-uuid',
  pasajeroId: userId,
  ...
})

// Cuando vuelve la conexión, syncManager lo sincroniza automáticamente
```

---

## 🎨 COMPONENTES DISPONIBLES

### `RegistroForm`
```typescript
<RegistroForm onRegistroExitoso={() => navegar('/')} />
```
Pantalla completa de registro con todos los campos.

### `SolicitarViaje`
```typescript
<SolicitarViaje pasajeroId={userId} regionId={regionId} />
```
Formulario de solicitud con 2 mapas (origen y destino).

### `MapPinSelector`
```typescript
<MapPinSelector
  onLocationSelected={(lat, lng) => setDestino([lat, lng])}
  onReferenceChanged={(ref) => setReferencia(ref)}
  ubicacionInicial={[18.5, -99.1]}
/>
```
Selector interactivo de ubicación.

### `CentroNotificaciones`
```typescript
<CentroNotificaciones usuarioId={userId} />
```
Panel con historial, bell icon, notificaciones no leídas.

---

## 🔑 VARIABLES DE ENTORNO

**Crear `.env.local` con:**
```
# Supabase
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJxx...

# Firebase
VITE_FIREBASE_API_KEY=AIzaSyDxxx
VITE_FIREBASE_AUTH_DOMAIN=nemi-xxx.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=nemi-xxx
VITE_FIREBASE_MESSAGING_SENDER_ID=123456789
VITE_FIREBASE_APP_ID=1:123456789:web:abcdef123456
```

**Ver `.env.example` para plantilla.**

---

## 🛠️ COMANDOS

```bash
# Instalar dependencias
npm install

# Correr dev server
npm run dev

# Build para producción
npm run build

# Preview de build
npm run preview

# Lint TypeScript (si lo agrega)
npm run lint
```

---

## 📂 ESTRUCTURA DE CARPETAS RÁPIDA

```
src/
├── config/          ← Supabase, Firebase
├── services/        ← Lógica de negocio
│   ├── auth.ts
│   ├── viaje.ts
│   ├── chofer.ts
│   ├── comercio.ts
│   ├── repartidor.ts
│   ├── soporte.ts
│   ├── sync.ts
│   ├── notifications/
│   │   └── notification.ts
│   └── offline/
│       └── database.ts
├── components/      ← UI React
│   ├── auth/
│   ├── pasajero/
│   ├── chofer/      ← (vacío, listo para agregar)
│   ├── comercio/    ← (vacío, listo para agregar)
│   ├── repartidor/  ← (vacío, listo para agregar)
│   ├── soporte/     ← (vacío, listo para agregar)
│   └── common/
├── stores/          ← Zustand (estado global)
├── hooks/           ← Hooks personalizados
├── types/           ← Interfaces TypeScript
└── App.tsx          ← Componente raíz

public/
└── manifest.json    ← PWA manifest

DATABASE_SCHEMA.sql  ← Base de datos completa
```

---

## 🔗 FLUJOS TÍPICOS

### "Quiero que un pasajero solicite un viaje"
1. Pasajero abre app
2. Ve botón "Solicitar viaje"
3. Abre `<SolicitarViaje />`
4. Selecciona origen (MapPinSelector)
5. Selecciona destino (MapPinSelector)
6. Escribe referencia local
7. Hace clic "Buscar chofer"
8. Llama a `viajeService.crearSolicitud()`
9. Se guarda en BD (y en IndexedDB si offline)
10. Sistema notifica a choferes activos
11. Chofer recibe notificación y acepta
12. Pasajero ve "Chofer asignado"

### "Quiero que un chofer reciba solicitudes"
1. Chofer se registra (choferService + authService)
2. Registra vehículo (choferService.registrarVehiculo)
3. Inicia turno (choferService.iniciarTurno)
4. Sistema lo marca como "activo"
5. Recibe notificaciones de solicitudes (FCM)
6. Ve lista en app (hook useGeolocalizacion + viajes cercanos)
7. Acepta (viajeService.aceptarSolicitud)
8. Se asigna automáticamente

### "Quiero ver incidencias como soporte"
1. Tú accedes al panel de soporte
2. Es un componente en `components/soporte/` (aún no hecho)
3. Muestra incidencias de tu región
4. Filtradas por estado: "abierta", "investigando", "resuelta"
5. Haces clic y ves detalles
6. Puedes dejar notas (opcional)
7. Marcar como resuelta

---

## ⚡ TIPS DE PERFORMANCE

✅ **Usa hooks en lugar de directo a stores**
```typescript
// ✅ Bien
const { usuario } = useAuth()

// ❌ Evitar
const { usuario } = useAuthStore()  // Si hay, usa el hook primero
```

✅ **Mapas: usar `MapPinSelector` en un modal/página separada**
```typescript
// ✅ Bien
<Modal>
  <MapPinSelector ... />
</Modal>

// ❌ Evitar
{viajes.map(v => <MapPinSelector ... />)}  // Muchas instancias
```

✅ **Offline: confiar en syncManager**
```typescript
// ✅ Bien
await offlineDb.guardarSolicitud(solicitud)
// syncManager lo sincroniza automáticamente

// ❌ Evitar
await sync.sincronizar()  // Manual, solo si necesario
```

---

## 🆘 TROUBLESHOOTING RÁPIDO

| Problema | Solución |
|----------|----------|
| "VITE_SUPABASE_URL is not defined" | Revisa `.env.local` está en raíz |
| "auth.uid() is null" | Usuario no autenticado, ir a login |
| "IndexedDB quota exceeded" | Limpiar BD vieja o aumentar quota |
| "Notificaciones no llegan" | Revisar Firebase VAPID key |
| "Mapa no carga" | Revisar conexión a internet (OpenStreetMap) |
| "Componente no renderiza" | Revisar tipos TypeScript en console |

---

## 🎯 CHECKLIST DE DESARROLLO

Antes de cada pull request:
- [ ] TypeScript compile sin errores
- [ ] Funciones puras (sin side effects)
- [ ] Manejo de error completado
- [ ] Validación frontend y backend
- [ ] RLS verificado en BD
- [ ] Offline-compatible (si es necesario)
- [ ] Español mexicano en UI
- [ ] Sin tecnicismos
- [ ] Responsive mobile-first

---

## 📞 REFERENCIAS RÁPIDAS

| Necesidad | Dónde | Qué abrir |
|-----------|-------|----------|
| Cambiar colores | Tailwind | `tailwind.config.js` |
| Agregar tabla | BD | `DATABASE_SCHEMA.sql` |
| Nuevo servicio | Services | `src/services/nuevo.ts` |
| Nuevo estado global | Stores | `src/stores/index.ts` |
| Nuevo componente | Components | `src/components/rol/Nuevo.tsx` |
| Configurar región | BD | `INSERT INTO configuracion_regional` |
| Ver errores | Console | `F12` o `npm run dev` |

---

**¿Listo para empezar? 👉 Abre INICIO_RAPIDO.md** ⚡

Nemi: Caminar. Vivir. Prosperar. 💚
