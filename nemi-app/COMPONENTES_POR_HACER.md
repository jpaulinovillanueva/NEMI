# 🛠️ COMPONENTES POR HACER (Después del MVP)

## ¿POR QUÉ ESTO?

Los servicios de **lógica de negocio** están 100% listos.
Los **componentes UI** base están listos (Registro, Solicitar Viaje, Mapas, Notificaciones).

**Lo que falta:** Componentes por rol específicos. Puedes crearlos en paralelo mientras configuras Supabase/Firebase.

---

## 📱 ESTRUCTURA POR HACER

```
src/components/
├── auth/ ✅
│   └── RegistroForm.tsx
├── pasajero/ ✅ (parcial)
│   ├── SolicitarViaje.tsx
│   ├── DashboardPasajero.tsx       ← 🔨 HACER
│   ├── MisViajes.tsx               ← 🔨 HACER
│   ├── VijajeDetalle.tsx            ← 🔨 HACER
│   ├── CalificarChofer.tsx          ← 🔨 HACER
│   └── ReportarIncidencia.tsx       ← 🔨 HACER
│
├── chofer/ ✅ (vacío, listo)
│   ├── DashboardChofer.tsx          ← 🔨 HACER
│   ├── RegistroVehiculo.tsx         ← 🔨 HACER
│   ├── TurnoChofer.tsx              ← 🔨 HACER
│   ├── SolicitudesDisponibles.tsx   ← 🔨 HACER
│   ├── ViajeEnProgreso.tsx          ← 🔨 HACER
│   └── HistorialViajes.tsx          ← 🔨 HACER
│
├── comercio/ ✅ (vacío, listo)
│   ├── DashboardComercio.tsx        ← 🔨 HACER
│   ├── RegistroComercio.tsx         ← 🔨 HACER
│   ├── NuevoPedido.tsx              ← 🔨 HACER
│   ├── PedidosRecibidos.tsx         ← 🔨 HACER
│   ├── PedidoDetalle.tsx            ← 🔨 HACER
│   ├── AsignarRepartidor.tsx        ← 🔨 HACER
│   ├── GestionProductos.tsx         ← 🔨 HACER
│   └── HistorialPedidos.tsx         ← 🔨 HACER
│
├── repartidor/ ✅ (vacío, listo)
│   ├── DashboardRepartidor.tsx      ← 🔨 HACER
│   ├── TurnoReparto.tsx             ← 🔨 HACER
│   ├── AsignacionesDisponibles.tsx  ← 🔨 HACER
│   ├── EntregaEnProgreso.tsx        ← 🔨 HACER
│   ├── ConfirmarRecogida.tsx        ← 🔨 HACER
│   ├── ConfirmarEntrega.tsx         ← 🔨 HACER
│   ├── RegistroCobro.tsx            ← 🔨 HACER
│   └── HistorialEntregas.tsx        ← 🔨 HACER
│
├── soporte/ ✅ (vacío, listo)
│   ├── PanelSoporte.tsx             ← 🔨 HACER
│   ├── ListaIncidencias.tsx         ← 🔨 HACER
│   ├── IncidenciaDetalle.tsx        ← 🔨 HACER
│   ├── SiguientePasos.tsx           ← 🔨 HACER
│   └── AnalizadorCancelaciones.tsx  ← 🔨 HACER
│
└── common/ ✅
    ├── MapPinSelector.tsx
    ├── CentroNotificaciones.tsx
    ├── NavBar.tsx                   ← 🔨 HACER
    ├── Loading.tsx                  ← 🔨 HACER
    ├── ErrorBoundary.tsx            ← 🔨 HACER
    └── ConfirmModal.tsx             ← 🔨 HACER
```

---

## 🎯 PRIORIDAD

### 🟥 CRÍTICA (Semana 1)
Necesarias para MVP funcional:
1. DashboardPasajero
2. SolicitudesDisponibles (chofer)
3. ViajeEnProgreso (chofer)
4. PanelSoporte

### 🟨 ALTA (Semana 2)
Mejoran experiencia:
1. MisViajes (pasajero)
2. TurnoChofer
3. PedidosRecibidos (comercio)
4. AsignacionesDisponibles (repartidor)

### 🟩 NORMAL (Semana 3+)
Pulido y detalles:
1. Calificaciones
2. Reportes
3. Historial
4. Productos

---

## 📋 ESPECIFICACIONES POR COMPONENTE

### PASAJERO

#### `DashboardPasajero.tsx` 🟥
**Qué muestra:**
- Viaje actual (si hay)
- Botón "Solicitar viaje"
- Acceso a "Mis viajes"
- Centro de notificaciones
- Perfil rápido

**Usa servicios:**
- `useAuth()`
- `useViajeStore()`
- `viajeService.obtenerSolicitudesActivas()`

**Mockup:**
```
┌─────────────────────────┐
│ Hola, Juan ✋            │
├─────────────────────────┤
│                         │
│ No hay viaje activo     │
│                         │
│  [Solicitar viaje]      │
│  [Mis viajes]           │
│  [Compartir locación]   │
│                         │
├─────────────────────────┤
│ 🔔 3 notificaciones     │
└─────────────────────────┘
```

---

#### `MisViajes.tsx` 🟨
**Qué muestra:**
- Lista de últimos 10 viajes
- Estado de cada uno
- Fecha, hora, costo
- Botón para ver detalles

**Usa servicios:**
- `viajeService.obtenerViajespasajero(pasajeroId, limite)`
- Pagination

**Mockup:**
```
Mis viajes
─────────────────────
📍 Centro → Tienda
   Completado · $45
   15 min ago

📍 Casa → Escuela
   Cancelado · $0
   2 días ago
```

---

#### `VijajeDetalle.tsx` 🟨
**Qué muestra:**
- Mapa con ruta
- Datos del chofer (foto, nombre, calificación)
- Detalles del vehículo
- Ubicación en vivo (si está en progreso)
- Botón "Compartir" / "Contactar chofer"
- Opción "Calificar" si completado
- Opción "Reportar" si problema

**Usa servicios:**
- `viajeService.obtenerDetalleViaje(viajeId)`
- `notificationService.crearCompartirViaje()`

---

#### `CalificarChofer.tsx` 🟩
**Qué muestra:**
- Estrellas (1-5)
- Comentario opcional
- Botón "Enviar"

**Usa servicios:**
- `viajeService.calificar(viajeId, calificacion, comentario)`

---

#### `ReportarIncidencia.tsx` 🟩
**Qué muestra:**
- Categoría (seguridad, conducta, vehículo, etc.)
- Descripción
- Fotos opcionales
- Botón "Enviar"

**Usa servicios:**
- `soporteService.crearIncidencia(usuarioId, tipo, descripcion)`

---

### CHOFER

#### `DashboardChofer.tsx` 🟥
**Qué muestra:**
- Estado del turno (activo/inactivo)
- Botón "Iniciar turno" / "Cerrar turno"
- Viaje actual en progreso (si hay)
- Número de solicitudes disponibles
- Ingresos del día
- Calificación promedio

**Usa servicios:**
- `choferService.obtenerTurnoActivo(choferID)`
- `choferService.obtenerSolicitudesActivas(choferID)`

---

#### `RegistroVehiculo.tsx` 🟨
**Qué muestra:**
- Formulario con:
  - Placa
  - Modelo
  - Año
  - Tipo (mototaxi, moto, camioneta, etc.)
  - Foto del vehículo
  - Foto del chasis (opcional)
  - Capacidad

**Usa servicios:**
- `choferService.registrarVehiculo(choferID, datos)`

---

#### `TurnoChofer.tsx` 🟨
**Qué muestra:**
- Si turno activo:
  - Hora de inicio
  - Tiempo transcurrido
  - Botón "Cerrar turno"
  - Ubicación actual
- Si turno inactivo:
  - Botón "Iniciar turno"

**Usa servicios:**
- `choferService.iniciarTurno(choferID, vehiculoID)`
- `choferService.cerrarTurno(turnoID)`

---

#### `SolicitudesDisponibles.tsx` 🟥
**Qué muestra:**
- Lista de solicitudes cercanas
- Distancia al origen
- Destino aproximado
- Tarifa estimada
- Botón "Aceptar"
- Mapa pequeño con ubicación

**Usa servicios:**
- `choferService.obtenerSolicitudesActivas(choferID, regionId)`
- `viajeService.calcularDistancia(origen, destino)`

**Mockup:**
```
Solicitudes disponibles
─────────────────────
📍 1.2 km
   Centro → Playa
   Tarifa estimada: $45
   
   [Aceptar]

📍 2.5 km
   Casa → Hospital
   Tarifa estimada: $60
   
   [Aceptar]
```

---

#### `ViajeEnProgreso.tsx` 🟥
**Qué muestra:**
- Pasajero (foto, nombre, calificación)
- Ruta en mapa en vivo
- Contador de distancia restante
- Contador de tiempo
- Botones de estado:
  - "Llegué"
  - "Iniciar viaje"
  - "Completar" / "Cancelar"

**Usa servicios:**
- `viajeService.actualizarEstadoViaje(viajeId, estado)`
- Geolocalización en vivo

---

#### `HistorialViajes.tsx` 🟩
**Qué muestra:**
- Últimos 20 viajes
- Fecha, hora, ingresos
- Calificación recibida
- Botón "Detalles"

---

### COMERCIO

#### `DashboardComercio.tsx` 🟥
**Qué muestra:**
- Nombre del establecimiento
- Pedidos pendientes (count)
- Pedidos en preparación (count)
- Botón "Nuevo pedido"
- Acceso a "Pedidos recibidos"
- Ingresos del día
- Repartidores activos

**Usa servicios:**
- `comercioService.obtenerEstadisticas(comercioId)`

---

#### `PedidosRecibidos.tsx` 🟥
**Qué muestra:**
- Lista de pedidos por estado
- Cliente
- Items (count)
- Hora de recepción
- Botón "Ver detalles"

**Filtros:**
- Todos, pendientes, preparando, listo, entregado

---

#### `PedidoDetalle.tsx` 🟨
**Qué muestra:**
- Items del pedido
- Cliente y ubicación
- Repartidor asignado
- Botones de acción:
  - "Aceptar" / "Proponer cambios"
  - "Listo para recoger"
  - "Cancelar"
- Historial de cambios

**Usa servicios:**
- `comercioService.cambiarEstadoPedido(pedidoId, estado)`
- `comercioService.asignarRepartidor(pedidoId, repartidorId)`

---

#### `AsignarRepartidor.tsx` 🟨
**Qué muestra:**
- Lista de repartidores disponibles
- Calificación, teléfono
- Ubicación actual
- Botón "Asignar"

**Usa servicios:**
- `repartidorService.obtenerDisponibles(comercioId, regionId)`

---

#### `GestionProductos.tsx` 🟩
**Qué muestra:**
- Tabla de productos
- Nombre, categoría, precio
- Stock
- Botones: Editar, Eliminar, Agregar

---

### REPARTIDOR

#### `DashboardRepartidor.tsx` 🟥
**Qué muestra:**
- Comercios vinculados (count)
- Turno actual (si hay)
- Asignaciones pendientes
- Entregas completadas hoy
- Ingresos del día

---

#### `TurnoReparto.tsx` 🟨
**Qué muestra:**
- Si turno activo:
  - Hora de inicio
  - Entregas completadas
  - Botón "Cerrar turno"
- Si turno inactivo:
  - Botón "Iniciar turno"
  - Selector de comercios

---

#### `AsignacionesDisponibles.tsx` 🟥
**Qué muestra:**
- Pedidos listos para recoger
- Cliente destino
- Distancia estimada
- Botón "Aceptar"

**Usa servicios:**
- `repartidorService.obtenerAsignacionesPendientes(repartidorId)`

---

#### `EntregaEnProgreso.tsx` 🟥
**Qué muestra:**
- Comercio de origen
- Cliente destino
- Mapa con ruta
- Contador de distancia
- Botones:
  - "Recogido" (ir al comercio)
  - "Entregado" (ir a cliente)
  - "Cancelar"

---

#### `ConfirmarRecogida.tsx` 🟨
**Qué muestra:**
- Items del pedido
- Foto de verificación
- Botón "Confirmar recogida"

**Usa servicios:**
- `repartidorService.confirmarRecogida(pedidoId, foto)`

---

#### `ConfirmarEntrega.tsx` 🟨
**Qué muestra:**
- Detalles del cliente
- Monto a cobrar
- Foto de cliente (opcional)
- Botón "Confirmar entrega"

**Usa servicios:**
- `repartidorService.confirmarEntrega(pedidoId, montoCobrado)`

---

#### `RegistroCobro.tsx` 🟨
**Qué muestra:**
- Monto
- Método (efectivo, transferencia)
- Foto de comprobante
- Botón "Registrar"

---

### SOPORTE (Tú)

#### `PanelSoporte.tsx` 🟥
**Qué muestra:**
- Selector de región
- Tabs:
  - Incidencias abiertas
  - SOS urgentes
  - Viajes compartidos
  - Análisis
- Contador de items pendientes

**Usa servicios:**
- `useRegionActual()` (para filtrar)

---

#### `ListaIncidencias.tsx` 🟥
**Qué muestra:**
- Tabla de incidencias
- Usuario, tipo, fecha
- Estado (abierta, investigando, resuelta)
- Botón "Ver detalles"

**Filtros:**
- Por estado, por tipo, por región

---

#### `IncidenciaDetalle.tsx` 🟨
**Qué muestra:**
- Detalles completos
- Usuario involucrado
- Tipo de incidencia
- Descripción
- Viaje/pedido relacionado
- Botones:
  - "Marcar investigando"
  - "Resolver"
  - "Notas" (campo de texto)

**Usa servicios:**
- `soporteService.actualizarIncidencia(incidenciaId, estado)`

---

#### `AnalizadorCancelaciones.tsx` 🟩
**Qué muestra:**
- Tabla de cancelaciones recientes
- Usuario, fecha, motivo
- Patrón (1ª, 2ª, 3ª, 4ª, 5+)
- Acciones sugeridas

**Usa servicios:**
- `soporteService.analizarCancelaciones(regionId, período)`

---

## 🛠️ COMPONENTES COMUNES POR HACER

### `NavBar.tsx`
```typescript
<NavBar 
  tipoUsuario="pasajero"
  activo="dashboard"
  notificacionesSinLeer={3}
/>
```

Muestra:
- Logo Nemi
- Título de página
- Bell icon con contador
- Menu (perfil, settings, logout)

---

### `Loading.tsx`
```typescript
<Loading texto="Cargando viajes..." />
```

Muestra spinner animado con texto.

---

### `ErrorBoundary.tsx`
```typescript
<ErrorBoundary>
  <App />
</ErrorBoundary>
```

Captura errores no manejados.

---

### `ConfirmModal.tsx`
```typescript
<ConfirmModal
  titulo="¿Cancelar viaje?"
  mensaje="Esto cobrará una cancelación."
  botones={[
    { texto: "Cancelar viaje", color: "red", onClick: handleCancel },
    { texto: "Seguir viaje", color: "gray", onClick: handleClose }
  ]}
/>
```

Modal reutilizable.

---

## 📝 CÓMO CREAR UN COMPONENTE

### Template básico:
```typescript
import { ReactNode } from 'react'
import { useAuth } from '@/hooks'
import { viajeService } from '@/services/viaje'
import { useViajeStore } from '@/stores'

interface NuevoComponenteProps {
  viajeId: string
}

export function NuevoComponente({ viajeId }: NuevoComponenteProps) {
  const { usuario } = useAuth()
  const { viajeActivo, setViaje } = useViajeStore()

  const handleAlgo = async () => {
    try {
      const resultado = await viajeService.algo()
      setViaje(resultado)
    } catch (error) {
      console.error('Error:', error)
      // Mostrar error en UI
    }
  }

  return (
    <div className="p-4 bg-white rounded-lg">
      <h1 className="text-2xl font-bold text-green-900">Título</h1>
      {/* Contenido aquí */}
    </div>
  )
}
```

---

## 🎨 DISEÑO CONSISTENTE

**Todos los componentes deben:**
- ✅ Usar colores NEMI (verde #14532D, ámbar #F59E0B)
- ✅ Botones grandes (h-12, px-4, text-lg)
- ✅ Responsive mobile-first
- ✅ Sin tecnicismos (lenguaje simple)
- ✅ Español mexicano
- ✅ Manejo de errores visibles
- ✅ Loading estados

---

## 📊 ESTIMACIÓN DE TIEMPO

| Componente | Tiempo | Dificultad |
|------------|--------|-----------|
| DashboardPasajero | 2h | 🟨 Media |
| SolicitudesDisponibles | 2.5h | 🟨 Media |
| ViajeEnProgreso | 3h | 🟥 Alta |
| PanelSoporte | 2h | 🟨 Media |
| DashboardChofer | 1.5h | 🟩 Baja |
| **Total prioritarios** | **~11h** | - |

---

## 🎯 ESTRATEGIA DE DESARROLLO

**Opción A: Paralelo (Recomendado)**
1. Tú: Configura Supabase + Firebase (30 min)
2. Mientras, yo: Creo primeros 4 componentes 🟥
3. Tú: Pruebas en tu celular
4. Yo: Creo resto

**Opción B: Secuencial**
1. Tú: Configura todo (1 hora)
2. Yo: Creo todos los componentes (2-3 días)
3. Tú: Integras y adaptas

---

## ✨ BONUS

Cuando los componentes estén listos, agrega:
- Real-time updates (Supabase Realtime)
- WebSocket para ubicación en vivo
- Búsqueda y filtrado avanzado
- Charts de estadísticas (recharts)
- Exportar reportes (PDF)
- Integración con Stripe/Clip (pagos)

---

**¿Listo para empezar? Los servicios están listos. Los componentes son la siguiente capa. 🚀**

Nemi: Caminar. 💚
