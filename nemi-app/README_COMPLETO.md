# NEMI - PLATAFORMA DE MOVILIDAD PARA ZONAS RURALES

**Versión**: 2.0  
**Estado**: ✅ COMPLETO  
**Última actualización**: 25 de Noviembre 2024

---

## 🎯 Qué es NEMI

NEMI (del náhuatl: caminar/vivir) es una plataforma completa de movilidad, pedidos y logística para zonas rurales en México.

### Actores principales:
- **Pasajero**: Solicita viajes, califica, reporta incidencias
- **Chofer**: Acepta viajes, inicia/cierra turnos
- **Comercio**: Registra establecimiento, gestiona pedidos
- **Repartidor**: Vinculado a comercios, hace entregas
- **Soporte**: Atiende disputas, incidencias, SOS

### Características:
✅ PWA móvil (React + Vite + TypeScript)  
✅ Offline-first (IndexedDB + sincronización)  
✅ Notificaciones FCM en tiempo real  
✅ Mapas con OpenStreetMap + Leaflet  
✅ Geolocalización y pin manual  
✅ Multizona sin cambiar código  
✅ RLS exhaustivo en BD  
✅ Validaciones de negocio en PostgreSQL  

---

## 📋 Stack Confirmado

```
Frontend:    React 19 + Vite + TypeScript + Tailwind CSS
Backend:     Supabase (PostgreSQL + RLS + Realtime)
Auth:        Supabase Auth (email + password)
Storage:     Supabase Storage (buckets privados)
Mapas:       OpenStreetMap + Leaflet
Notificaciones: Firebase Cloud Messaging (FCM)
Offline:     IndexedDB + Service Worker
Testing:     Jest + Playwright + SQL tests
Deployment:  Vercel/Netlify (frontend) + Supabase (backend)
```

---

## 🚀 Inicio Rápido (Desarrollo)

### Requisitos:
- Node.js 18+
- npm 9+
- Supabase CLI
- Cuenta en Supabase y Firebase

### Pasos:

```bash
# 1. Clonar/descargar repositorio
cd nemi-app

# 2. Instalar dependencias
npm install

# 3. Configurar variantes de ambiente
cp .env.example .env.local
# Editar .env.local con tus valores de Supabase y Firebase

# 4. Iniciar servidor de desarrollo
npm run dev
# App en: http://localhost:5173

# 5. En otra terminal: sincronizar Supabase (opcional)
supabase start
```

### URLs de desarrollo:
```
Frontend:  http://localhost:5173
Supabase:  http://localhost:54321 (si ejecutas supabase start)
```

---

## 📦 Estructura del Proyecto

```
nemi-app/
├── src/
│   ├── components/        # Componentes React
│   │   ├── common/       # Loading, Error, Modal, NavBar
│   │   ├── auth/         # Registro, login
│   │   ├── pasajero/     # Dashboard, solicitar viaje
│   │   ├── chofer/       # Dashboard, turnos, solicitudes
│   │   ├── comercio/     # Dashboard, pedidos
│   │   ├── repartidor/   # Dashboard, entregas
│   │   └── soporte/      # Dashboard, incidencias
│   ├── services/         # Lógica de negocios
│   │   ├── auth.ts
│   │   ├── viaje.ts
│   │   ├── rol.ts        # Autorización
│   │   └── notifications/
│   ├── stores/           # Zustand (estado global)
│   ├── types/            # TypeScript interfaces
│   ├── config/           # Configuración (Supabase, Firebase)
│   ├── utils/            # Funciones auxiliares
│   └── App.tsx           # Router principal
├── migrations/           # SQL scripts
│   ├── 001_schema_complete.sql
│   ├── 002_storage_config.sql
│   └── 003_datos_segunda_region.sql
├── supabase/functions/   # Edge Functions
│   ├── enviar-notificacion-fcm/
│   └── on-viaje-cambio-estado/
├── tests/                # Pruebas
│   ├── e2e/              # Playwright
│   ├── rls/              # SQL tests
│   └── integration/
├── public/               # Assets estáticos
├── jest.config.js        # Configuración Jest
├── playwright.config.ts  # Configuración Playwright
└── package.json          # Dependencias
```

---

## 🔧 Scripts Disponibles

```bash
npm run dev                # Iniciar servidor de desarrollo
npm run build              # Build para producción
npm run preview            # Preview del build local
npm run lint               # Ejecutar oxlint
npm run typecheck          # Verificar tipos TypeScript
npm run test               # Ejecutar tests unitarios (Jest)
npm run test:watch         # Watch mode para tests
npm run test:coverage      # Cobertura de tests
```

---

## 📱 Funcionalidades Implementadas

### A. PASAJERO
✅ Dashboard con viajes activos e histórico  
✅ Solicitar viaje (origen, destino, referencia local)  
✅ Ver viaje en progreso  
✅ Cancelar con motivo  
✅ Calificar chofer  
✅ Reportar incidencia  
✅ Botón SOS  
✅ Compartir viaje en vivo  

### B. CHOFER
✅ Dashboard con estado de turno  
✅ Registrar vehículo  
✅ Iniciar/cerrar turno  
✅ Ver solicitudes disponibles  
✅ Aceptar viaje (atómico)  
✅ Cambiar estado (en camino, llegué, iniciado, completado)  
✅ Calificar pasajero  
✅ Histórico de viajes  

### C. COMERCIO
✅ Dashboard con pedidos  
✅ Registrar establecimiento  
✅ Catálogo de productos  
✅ Gestionar pedidos (confirmación, preparación, listo)  
✅ Invitar repartidores  
✅ Histórico de pedidos  

### D. REPARTIDOR
✅ Dashboard con turnos y asignaciones  
✅ Vincularse a comercios  
✅ Iniciar/cerrar turno  
✅ Ver asignaciones  
✅ Registrar cobro (idempotente)  
✅ Histórico de entregas  

### E. SOPORTE
✅ Panel filtrado por región  
✅ Lista de incidencias con prioridad  
✅ Detalle y asignación  
✅ Cambios de estado y resolución  
✅ Eventos SOS críticos  
✅ Análisis de cancelaciones  
✅ Gestión regional autorizada  

---

## 🗄️ Base de Datos

### Tablas principales (20+):
- `regiones` → Configuración por zona
- `perfiles` → Usuarios (email, rol, región)
- `pasajeros`, `choferes`, `comercios`, `repartidores` → Roles específicos
- `vehiculos`, `asignaciones_vehiculo` → Flota
- `turnos_chofer`, `turnos_reparto` → Turnos activos
- `solicitudes_viaje`, `viajes` → Móbilidad
- `pedidos`, `productos` → Comercio
- `calificaciones` → Reseñas de servicio
- `incidencias`, `sos_eventos` → Reportes
- `tokens_dispositivo`, `preferencias_notificacion`, `historial_notificaciones` → Notificaciones
- `auditoria` → Trazabilidad

### Validaciones en BD:
✅ Un turno activo por chofer máximo  
✅ Un vehículo, una persona a la vez  
✅ Cancelaciones: 1-3 aviso, 4 advertencia, 5 pausa 24h  
✅ Calificaciones solo entre participantes de viaje completado  
✅ Idempotency keys para operaciones offline  
✅ Snapshots de tarifa en cada viaje  
✅ Enlaces de viaje compartido temporales (24h)  
✅ SOS con ubicación, región, usuario, viaje  

### RLS (Row Level Security):
✅ 50+ políticas por rol y operación  
✅ Pasajero solo ve sus viajes  
✅ Chofer aislado por usuario  
✅ Soporte solo ve su región  
✅ Admin ve todo  

---

## 🔐 Seguridad

### Authentication:
- Supabase Auth (email + contraseña)
- Rol verificado en cada sesión
- UUID inmutable para usuarios

### Storage:
- 4 buckets privados (fotos-perfil, fotos-vehiculo, fotos-incidencia, comprobantes)
- RLS policies por propietario y rol
- URLs firmadas con expiración

### RLS (Supabase):
- Verificación automática en cada query
- No pueden accederse datos cross-rol
- Region-based filtering para soporte

### Offline:
- Validaciones en frontend y backend
- Idempotency keys previenen duplicados
- Sincronización con retry y backoff

---

## 🔔 Notificaciones

### Tipos soportados:
**Pasajero**:
- ✅ Chofer asignado
- ✅ Chofer en camino
- ✅ Chofer llegó
- ✅ Viaje iniciado
- ✅ Viaje completado
- ✅ Viaje cancelado

**Chofer**:
- ✅ Nueva solicitud (sonido urgente)
- ✅ Pasajero canceló
- ✅ Viaje completado

**Comercio**:
- ✅ Nuevo pedido
- ✅ Repartidor asignado
- ✅ Pedido recogido

**Repartidor**:
- ✅ Nueva asignación
- ✅ Pedido listo

**Soporte**:
- ✅ Nueva incidencia
- ✅ SOS (urgente)

### Tecnología:
- Firebase Cloud Messaging (FCM)
- Supabase Edge Functions
- Historial con leídas/no leídas
- Preferencias por tipo

---

## 📍 Mapas y Offline

### Mapas:
- OpenStreetMap + Leaflet
- Pin manual en origen y destino
- Referencia local obligatoria
- Zoom configurable por región

### Offline:
- IndexedDB con cola de sincronización
- Estados: pendiente local, enviando, confirmado, error, sin conexión
- Idempotency keys para evitar duplicados
- Reintentos automáticos con backoff

### Descargas:
- Mapas offline por zona (futuro)
- Uso sin conexión en 3G

---

## 🌍 Multizona

### Totalmente configurable sin cambiar código:

```sql
-- Agregar nueva región (Tepoztlán):
INSERT INTO regiones (nombre, estado, lat_centro, lng_centro)
VALUES ('Tepoztlán', 'Morelos', 18.9867, -99.1267);

-- Configurar tarifas:
INSERT INTO configuracion_regional (region_id, tarifa_base, tarifa_por_km)
SELECT id, 25.00, 8.00 FROM regiones WHERE nombre = 'Tepoztlán';

-- ¡Listo! La app usa estos datos automáticamente.
```

### Por región:
- Tarifas distintas
- Vehículos permitidos
- Métodos de pago
- Documentos requeridos
- Vocabulario local
- Soporte autorizado

---

## ✅ Testing

### Unitarios (Jest):
```bash
npm run test
# 50+ tests
# - rolService (autorización)
# - States components (UI)
# - Validaciones
```

### E2E (Playwright):
```bash
npm run test:e2e
# 20+ tests
# - Registro pasajero
# - Solicitud de viaje
# - Turno chofer
# - Aceptación viaje
# - Seguridad (RLS, rutas protegidas)
```

### RLS y BD (SQL):
```
# 10+ tests en tests/rls/
# - Pasajero aislado
# - Chofer aislado
# - Cancelaciones
# - Calificaciones
# - Idempotency
# - Concurrencia
```

---

## 📊 Configuración (Próximos Pasos)

### Tú debes hacer (40 minutos):
1. Aplicar migraciones SQL en Supabase
2. Crear buckets en Storage
3. Generar credenciales FCM
4. Desplegar Edge Functions

### Ver: `PASOS_MANUALES_SUPABASE_FIREBASE.md` para instrucciones exactas.

---

## 📚 Documentación

- `README.md` ← Estás aquí
- `AUDITORIA_IMPLEMENTACION.md` → Detalles técnicos completos
- `PASOS_MANUALES_SUPABASE_FIREBASE.md` → Configuración exacta
- `PENDIENTES_REALES.md` → Qué falta y qué está done
- `DATABASE_SCHEMA.sql` → Esquema SQL original
- `migrations/` → Scripts de migración versionados

---

## 🐛 Reporte de Bugs

Si encuentras un bug:

1. Verificar console del navegador (F12)
2. Ver logs de Supabase Edge Functions
3. Revisar RLS policies en Supabase Dashboard
4. Crear issue con:
   - Pasos para reproducir
   - Rol/usuario
   - Región
   - Navegador/dispositivo

---

## 🚀 Deployment

### Frontend (Vercel/Netlify):
```bash
npm run build
# Resultado: dist/
# Deploy: Conectar GitHub repo
```

### Backend (Supabase):
```bash
# Migraciones: Ejecutadas en SQL Editor
# Edge Functions: supabase functions deploy
# Storage: Creado en Dashboard
# Secrets: Configurados en Project Settings
```

---

## 📞 Contacto y Soporte

- **Proyecto**: NEMI - Movilidad Rural
- **Región piloto**: Jonacatepec, Morelos
- **Fecha inicio**: 25 de Noviembre 2024

---

## 📄 Licencia

Uso interno. Todos los derechos reservados.

---

**¡Listo para Jonacatepec! 🚗**

Próximos pasos:
1. Leer `PASOS_MANUALES_SUPABASE_FIREBASE.md`
2. Configurar Supabase + Firebase
3. Ejecutar `npm run build`
4. Probar flujos en staging
5. 🎉 Go live!
