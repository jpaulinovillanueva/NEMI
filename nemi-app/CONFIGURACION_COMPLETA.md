# GUÍA COMPLETA DE CONFIGURACIÓN - NEMI

## ¿QUÉ YA ESTÁ HECHO?

✅ **Estructura completa del proyecto React + Vite + TypeScript**
✅ **Servicios de autenticación con Supabase**
✅ **Sistema de viajes (solicitudes, creación, actualización de estados)**
✅ **Sistema de notificaciones con Firebase Cloud Messaging (FCM)**
✅ **PWA offline-first con IndexedDB**
✅ **Mapas con OpenStreetMap/Leaflet**
✅ **Servicios para: Chofer, Comercio, Repartidor, Soporte**
✅ **Store global con Zustand**
✅ **Componentes UI responsive con Tailwind CSS**
✅ **Sistema de RLS (Row Level Security)**
✅ **Esquema completo de base de datos**

---

## PASO 1: CONFIGURAR SUPABASE

### 1.1 Crear proyecto en Supabase
1. Ve a [supabase.com](https://supabase.com)
2. Crea una nueva organización/proyecto
3. Nombre: `NEMI`
4. Region: Selecciona la más cercana a tu localidad
5. Contraseña de BD: Guarda la bien

### 1.2 Obtener credenciales
1. Dentro del proyecto, ve a **Settings > API**
2. Copia estos valores:
   - **Project URL** → `VITE_SUPABASE_URL`
   - **anon (public)** → `VITE_SUPABASE_ANON_KEY`

### 1.3 Crear la base de datos
1. Ve a **SQL Editor** en la consola de Supabase
2. Haz clic en **New Query**
3. Copia y pega TODO el contenido de `DATABASE_SCHEMA.sql`
4. Haz clic en **Run**
5. Espera a que termine (puede tomar un minuto)

### 1.4 Configurar Storage (para fotos)
1. Ve a **Storage** en el menú
2. Crea 3 buckets:
   - `perfiles` (público)
   - `vehiculos` (público)
   - `comercios` (público)

### 1.5 Configurar Auth
1. Ve a **Authentication > Providers**
2. Habilita **Email** (ya debe estar habilitado)
3. Ve a **Settings > Email Templates** y personaliza si quieres

---

## PASO 2: CONFIGURAR FIREBASE CLOUD MESSAGING

### 2.1 Crear proyecto en Firebase
1. Ve a [firebase.google.com](https://firebase.google.com)
2. Ve a [Firebase Console](https://console.firebase.google.com)
3. Haz clic en **Add project**
4. Nombre: `NEMI`
5. Acepta los términos
6. No habilites Google Analytics (opcional)

### 2.2 Registrar aplicación web
1. En la consola, haz clic en el ícono de web `<>`
2. Nombre: `nemi-web`
3. Haz clic en **Register app**
4. Se mostrará un bloque de configuración, copia todos los valores:

```javascript
{
  "apiKey": "YOUR_API_KEY",
  "authDomain": "your-project.firebaseapp.com",
  "projectId": "your-project-id",
  "storageBucket": "your-project.appspot.com",
  "messagingSenderId": "1234567890",
  "appId": "1:1234567890:web:abc123def456"
}
```

### 2.3 Obtener VAPID Key
1. Ve a **Project Settings** (engrane)
2. Ve a la pestaña **Cloud Messaging**
3. Busca **Web push certificates**
4. Si no existe un par, haz clic en **Generate key pair**
5. Copia la clave pública (VAPID Key)

### 2.4 Crear archivo de configuración de Firebase Admin
Vas a necesitar esto para enviar notificaciones desde Supabase Edge Functions:

1. En **Project Settings > Service Accounts**
2. Haz clic en **Generate new private key**
3. Se descarga un JSON con credenciales
4. Guarda este archivo en lugar seguro (lo usarás después)

---

## PASO 3: CONFIGURAR VARIABLES DE ENTORNO

En `C:\Users\jpaul\OneDrive\Documentos\NEMI\nemi-app\.env.local`, reemplaza los valores:

```env
# Supabase
VITE_SUPABASE_URL=https://abc123.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

# Firebase
VITE_FIREBASE_API_KEY=AIzaSyDjDFBk2D1N4rX5pY8vZ1a2b3c4d5e6f7g8
VITE_FIREBASE_AUTH_DOMAIN=nemi-123456.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=nemi-123456
VITE_FIREBASE_STORAGE_BUCKET=nemi-123456.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=1234567890123
VITE_FIREBASE_APP_ID=1:1234567890123:web:abc123def456ghi789
VITE_FIREBASE_VAPID_KEY=BMsrXiD5ZvBM4rX5pY8vZ1a2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t1u2v3w4x5y6z7a8b9c0=
```

---

## PASO 4: CREAR EDGE FUNCTIONS EN SUPABASE (Para notificaciones)

Las Edge Functions enviarán notificaciones automáticamente cuando cambien los estados de viajes/pedidos.

### 4.1 Habilitar Edge Functions
1. Ve a **Edge Functions** en el menú de Supabase
2. Haz clic en **Create a new function**
3. Nombre: `send_notification_on_viaje_change`
4. Selecciona **TypeScript**
5. Reemplaza el contenido con esto:

```typescript
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import * as admin from "https://www.gstatic.com/firebasereferences/firebase-admin/9.8.0/index.d.ts"

const projectId = Deno.env.get('FIREBASE_PROJECT_ID')
const clientEmail = Deno.env.get('FIREBASE_CLIENT_EMAIL')
const privateKey = Deno.env.get('FIREBASE_PRIVATE_KEY')

// Inicializar Firebase Admin
admin.initializeApp({
  credential: admin.credential.cert({
    type: "service_account",
    project_id: projectId,
    private_key_id: Deno.env.get('FIREBASE_PRIVATE_KEY_ID'),
    private_key: privateKey?.replace(/\\n/g, '\n'),
    client_email: clientEmail,
    client_id: Deno.env.get('FIREBASE_CLIENT_ID'),
    auth_uri: "https://accounts.google.com/o/oauth2/auth",
    token_uri: "https://oauth2.googleapis.com/token",
  }),
})

serve(async (req) => {
  const { viaje_id, nuevo_estado, pasajero_id, chofer_id } = await req.json()

  // Obtener tokens de dispositivo
  const { data: tokensP } = await supabase
    .from('tokens_dispositivo')
    .select('fcm_token')
    .eq('perfil_id', pasajero_id)

  const { data: tokensC } = await supabase
    .from('tokens_dispositivo')
    .select('fcm_token')
    .eq('perfil_id', chofer_id)

  const tokens = [...(tokensP || []), ...(tokensC || [])].map(t => t.fcm_token)

  // Crear mensaje
  const message = {
    tokens,
    notification: {
      title: `Viaje: ${nuevo_estado}`,
      body: 'Tu viaje ha cambiado de estado',
    },
    data: {
      viaje_id,
      type: 'viaje_actualizado',
    },
  }

  // Enviar
  const response = await admin.messaging().sendMulticast(message)
  
  return new Response(JSON.stringify({ success: response.successCount > 0 }), {
    headers: { 'Content-Type': 'application/json' },
  })
})
```

**Nota**: Para simplificar, puedes dejar las notificaciones básicas en el frontend por ahora.

---

## PASO 5: INSTALAR Y CORRER LA APP

```bash
cd C:\Users\jpaul\OneDrive\Documentos\NEMI\nemi-app

# Instalar dependencias (ya hecho, pero por si acaso)
npm install

# Correr en desarrollo
npm run dev
```

La app estará en: `http://localhost:5173`

---

## PASO 6: VERIFICAR QUE TODO FUNCIONA

### 6.1 Registro
1. Ve a http://localhost:5173
2. Haz clic en **Registrarse**
3. Llena el formulario:
   - Nombre: Tu nombre
   - Email: tu@correo.com
   - Teléfono: Tu teléfono
   - Tipo: Pasajero
   - Región: Jonacatepec, Morelos
4. Haz clic en **Registrarse**

### 6.2 Verificar en Supabase
1. Ve a Supabase > **SQL Editor**
2. Ejecuta:
```sql
SELECT * FROM perfiles;
```
Deberías ver tu usuario.

### 6.3 Solicitar un viaje
1. Después de registrarse, se abre la pantalla de **Solicitar Viaje**
2. Haz clic en el primer mapa para seleccionar origen
3. Escribe una referencia local (ej: "Frente a la tienda")
4. Haz clic en el segundo mapa para destino
5. Escribe referencia del destino
6. Haz clic en **Solicitar Viaje**

---

## ESTRUCTURA DE CARPETAS

```
nemi-app/
├── src/
│   ├── components/
│   │   ├── auth/              # Autenticación
│   │   ├── pasajero/          # Pantallas de pasajero
│   │   ├── chofer/            # Pantallas de chofer
│   │   ├── comercio/          # Pantallas de comercio
│   │   ├── repartidor/        # Pantallas de repartidor
│   │   ├── soporte/           # Panel de soporte
│   │   └── common/            # Componentes compartidos
│   ├── config/                # Configuración (Supabase, Firebase)
│   ├── services/              # Lógica de negocio
│   │   ├── auth.ts            # Autenticación
│   │   ├── viaje.ts           # Viajes
│   │   ├── chofer.ts          # Choferes
│   │   ├── comercio.ts        # Comercios
│   │   ├── repartidor.ts      # Repartidores
│   │   ├── soporte.ts         # Soporte
│   │   ├── notifications/     # Notificaciones FCM
│   │   ├── offline/           # Base de datos offline
│   │   └── sync.ts            # Sincronización
│   ├── stores/                # Estado global (Zustand)
│   ├── hooks/                 # Hooks personalizados
│   ├── types/                 # TypeScript types
│   ├── utils/                 # Utilidades
│   ├── App.tsx                # App principal
│   └── main.tsx               # Entry point
├── DATABASE_SCHEMA.sql        # Esquema completo
├── .env.local                 # Variables de entorno
└── package.json
```

---

## PRÓXIMOS PASOS (DESPUÉS DE ESTE CHAT)

### Componentes a crear:
- [ ] Dashboard de pasajero (historial viajes, estado viaje actual)
- [ ] Pantalla de chofer (aceptar solicitudes, cambiar estado)
- [ ] Dashboard de comercio (gestionar pedidos, repartidores)
- [ ] Dashboard de repartidor (pedidos asignados, entregas)
- [ ] Panel de soporte (gestionar incidencias)
- [ ] Sistema de calificaciones
- [ ] Sistema de cancelaciones y penalizaciones
- [ ] Pantalla de SOS
- [ ] Pantalla de compartir viaje
- [ ] Configuración por región

### Features avanzadas:
- [ ] Websockets en tiempo real (Supabase Realtime)
- [ ] Rastreo GPS en vivo
- [ ] Chat entre pasajero-chofer
- [ ] Historial de transacciones
- [ ] Reportes y estadísticas
- [ ] Sistema de comisiones
- [ ] Búsqueda de comercios/zonas cercanas

---

## TROUBLESHOOTING

### Error: "Supabase credentials not configured"
→ Verifica que `.env.local` existe y tiene `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`

### Error: "Database error" al registrarse
→ Verifica que ejecutaste TODO el SQL en Supabase > SQL Editor

### App se ve fea/sin estilos
→ Asegúrate de que Tailwind está compilando. En terminal: `npm run dev` debe mostrar que recompila

### Mapa no se ve
→ Leaflet necesita un navegador moderno. Prueba en Chrome o Firefox

### Notificaciones no funcionan
→ Por ahora, verifica que `firebase.ts` esté importado en `App.tsx`

---

## LLAVES Y CREDENCIALES QUE NECESITAS

Guarda estos en lugar seguro:

1. **VITE_SUPABASE_URL** - URL del proyecto Supabase
2. **VITE_SUPABASE_ANON_KEY** - Clave anónima de Supabase
3. **VITE_FIREBASE_API_KEY** - API key de Firebase
4. **VITE_FIREBASE_PROJECT_ID** - Project ID de Firebase
5. **VITE_FIREBASE_VAPID_KEY** - Clave VAPID de Firebase
6. **Contraseña de BD Supabase** - Para acceder a pgAdmin si lo necesitas

No compartas estas llaves públicamente. En producción, usa variables de entorno seguras.

---

## NOTAS FINALES

- La app es **completamente funcional** para Pasajeros (solicitar viajes)
- El resto de funcionalidades pueden agregarse con los servicios ya creados
- Toda la lógica está separada en servicios, muy fácil de extender
- RLS está activo, así que solo ven sus propios datos
- La base de datos es idempotente: ejecutar el SQL de nuevo no causa errores
- Todo está en español de México
- La app es **PWA**: se puede instalar en móvil

¡Éxito! 🚗💚
