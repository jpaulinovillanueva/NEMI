# 📋 PLAN DE IMPLEMENTACIÓN - NEMI COMPLETA

**Estado actual:** Auditoría completada. Iniciando implementación de componentes.

---

## ✅ FASE 1: REPARACIÓN INMEDIATA (ESTA SESIÓN)

### 1.1 Fix Build System ✅ COMPLETADO
- [x] postcss.config.js → postcss.config.cjs
- [x] Instalar @tailwindcss/postcss
- [x] npm run build: ✅ OK (681KB)

### 1.2 Fix Jest (PRÓXIMO)
- [ ] Cambiar a Vitest (compatible con TS 7.0.2)
- [ ] Configurar jest.config.js → vitest.config.ts
- [ ] Primera prueba funcionando

---

## 🎯 FASE 2: COMPONENTES CRÍTICOS (PRIORITARIOS)

### 2.1 Pasajero Dashboard (Crítico)
Componentes a implementar:
1. **Dashboard.tsx** - Hub: viaje activo, historial reciente, botón solicitar
2. **VijajeActivo.tsx** - Viaje en progreso con mapa en tiempo real
3. **MisViajes.tsx** - Historial con filtros
4. **SolicitudCancelacion.tsx** - Cancelar con motivo
5. **CalificacionChofer.tsx** - 1-5 estrellas + comentario
6. **ReportarIncidencia.tsx** - Form incidencia
7. **CompartirViaje.tsx** - Link temporal
8. **SOS.tsx** - Botón + ubicación + contactos

### 2.2 Chofer Dashboard (Crítico)
Componentes a implementar:
1. **Dashboard.tsx** - Turno, solicitudes, últimos viajes
2. **IniciarTurno.tsx** - Seleccionar vehículo, confirmar
3. **SeleccionVehiculo.tsx** - Registrar o seleccionar existente
4. **SolicitudesDisponibles.tsx** - Lista con sonido urgente
5. **AceptarViaje.tsx** - Atomicidad + socket
6. **ViajeEnProgreso.tsx** - Estados, mapa, cliente
7. **EstadoButtons.tsx** - Cambios: en_camino → llegué → iniciado → completado

### 2.3 Soporte Dashboard (Crítico)
Componentes a implementar:
1. **Dashboard.tsx** - Resumen: incidencias abiertas, SOS, cancelaciones
2. **ListaIncidencias.tsx** - Tabla filtrable por región, estado, urgencia
3. **IncidenciaDetalle.tsx** - Detalles, notas, cambiar estado
4. **AsignarIncidencia.tsx** - Assign modal
5. **AnalizadorCancelaciones.tsx** - Gráficas de cancelaciones por usuario

### 2.4 Comercio Dashboard (Importante)
1. **Dashboard.tsx** - Pedidos en espera, hoy vs. promedio
2. **PedidosRecibidos.tsx** - Cola real
3. **PedidoDetalle.tsx** - Detalles, cambios de estado
4. **AsignarRepartidor.tsx** - Modal invitar + seleccionar

### 2.5 Repartidor Dashboard (Importante)
1. **Dashboard.tsx** - Turno activo, asignaciones pendientes
2. **IniciarTurno.tsx** - Seleccionar comercios
3. **AsignacionesDisponibles.tsx** - Pedidos por recoger
4. **ConfirmarRecogida.tsx** - Foto + checklist
5. **ConfirmarEntrega.tsx** - Foto + cobro

---

## 🏗️ ESTRUCTURA RECOMENDADA PARA COMPONENTES

Cada componente debe tener:
1. **Props interface** clara
2. **Estados locales** (useState)
3. **Effects** para cargar datos (useEffect + servicios)
4. **Funciones internas** nombradas
5. **Manejo de errores** con try/catch
6. **Loading + Empty states**
7. **Validaciones** antes de enviar
8. **TailwindCSS** para diseño (verde oscuro #14532D, ámbar #F59E0B)

---

## 📱 TEMPLATE DE COMPONENTE PASAJERO

```typescript
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks';
import { viajeService } from '@/services';
import { Loading, Error, Empty } from '@/components/common/States';

interface Viaje {
  id: string;
  estado: string;
  origen_referencia: string;
  destino_referencia: string;
  tarifa_total: number;
  chofer_nombre?: string;
  placa?: string;
}

export function MisViajes() {
  const [viajes, setViajes] = useState<Viaje[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { usuario } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (usuario?.id) {
      cargarViajes();
    }
  }, [usuario?.id]);

  const cargarViajes = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await viajeService.obtenerViajes(usuario!.id);
      setViajes(data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error cargando viajes');
    } finally {
      setLoading(false);
    }
  };

  if (loading) return <Loading mensaje="Cargando viajes..." />;
  if (error) return <Error mensaje={error} onRetry={cargarViajes} />;
  if (viajes.length === 0) return <Empty mensaje="No hay viajes aún" />;

  return (
    <div className="p-4 max-w-md mx-auto">
      <h1 className="text-2xl font-bold text-green-900 mb-4">Mis Viajes</h1>
      <div className="space-y-3">
        {viajes.map((viaje) => (
          <div
            key={viaje.id}
            onClick={() => navigate(`/pasajero/viaje/${viaje.id}`)}
            className="p-4 border border-gray-300 rounded-lg cursor-pointer hover:bg-gray-50"
          >
            <p className="font-semibold">{viaje.origen_referencia} → {viaje.destino_referencia}</p>
            <p className="text-sm text-gray-500">Estado: {viaje.estado}</p>
            <p className="text-lg font-bold text-amber-600">${viaje.tarifa_total}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
```

---

## 🔄 ORDEN DE CONSTRUCCIÓN

**Hoy:**
1. ✅ Auditoría completada
2. ⏳ Componentes Pasajero (5 componentes)
3. ⏳ Componentes Chofer (5 componentes)
4. ⏳ Componentes Soporte (5 componentes)

**Mañana:**
5. Componentes Comercio
6. Componentes Repartidor
7. Validaciones en BD
8. Edge Functions
9. Pruebas

---

## 🚀 INICIO INMEDIATO

Comenzar con:
```bash
npm run dev  # Desarrollo local
# En otra terminal:
npm run lint -- --watch
npm run typecheck --watch
```

Crear componentes en:
```
src/components/pasajero/
  ├── Dashboard.tsx
  ├── VijajeActivo.tsx
  ├── MisViajes.tsx
  ├── SolicitudCancelacion.tsx
  ├── CalificacionChofer.tsx
  ├── ReportarIncidencia.tsx
  ├── CompartirViaje.tsx
  └── SOS.tsx
```
