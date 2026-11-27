# 🚀 INICIO RÁPIDO - NEMI

## En 10 minutos tienes la app corriendo

### PASO 1: Instalar (2 min)
```bash
cd C:\Users\jpaul\OneDrive\Documentos\NEMI\nemi-app
npm install
```

Ya está hecho, pero ejecuta por si acaso.

### PASO 2: Configurar variables de entorno (3 min)

Edita `.env.local` con tus credenciales de Supabase y Firebase:

```env
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

VITE_FIREBASE_API_KEY=AIzaSyDjDFBk2D1N4rX5pY8vZ1a2b3c4d5e6f7g8
VITE_FIREBASE_AUTH_DOMAIN=nemi-123456.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=nemi-123456
VITE_FIREBASE_STORAGE_BUCKET=nemi-123456.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=1234567890123
VITE_FIREBASE_APP_ID=1:1234567890123:web:abc123def456ghi789
VITE_FIREBASE_VAPID_KEY=BMsrXiD5ZvBM4rX5pY8vZ1a2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t1u2v3w4x5y6z7a8b9c0=
```

Ver `CONFIGURACION_COMPLETA.md` para obtener estas llaves.

### PASO 3: Crear base de datos (3 min)

1. Entra a Supabase Console
2. Ve a **SQL Editor**
3. Haz clic en **New Query**
4. Abre `DATABASE_SCHEMA.sql` en este proyecto
5. Copia TODO el contenido
6. Pégalo en Supabase
7. Haz clic en **Run**
8. Espera a que termine

### PASO 4: Correr la app (2 min)

```bash
npm run dev
```

Verás:
```
  VITE v8.3.6  ready in 345 ms

  ➜  Local:   http://localhost:5173/
  ➜  press h to show help
```

### PASO 5: Abre en navegador

```
http://localhost:5173
```

¡Eso es todo! 🎉

---

## ¿Qué hago ahora?

### Opción 1: Probar Registro
1. Haz clic en **Registrarse**
2. Llena el formulario
3. Haz clic en **Registrarse**
4. Se abre la pantalla de **Solicitar Viaje**

### Opción 2: Verificar en Supabase
1. Va a Supabase Console
2. Ve a **SQL Editor**
3. Ejecuta:
```sql
SELECT * FROM perfiles;
```

Deberías ver tu usuario.

### Opción 3: Solicitar un viaje
1. Después de registrarse
2. Haz clic en el primer mapa
3. Escribe una referencia (ej: "Frente a la tienda")
4. Haz clic en el segundo mapa
5. Escribe destino
6. Haz clic en **Solicitar Viaje**

---

## Troubleshooting

| Problema | Solución |
|----------|----------|
| "Cannot find supabase" | Revisa que `.env.local` tiene `VITE_SUPABASE_URL` |
| "CORS error" | La app de Supabase debe permitir localhost |
| "Mapa no se ve" | Usa Chrome o Firefox, no IE |
| "TypeError: undefined" | Verifica que creaste la BD con `DATABASE_SCHEMA.sql` |
| "No puedo registrarme" | Revisa que Supabase Auth está habilitado |

---

## Archivos importantes

- 📋 `README.md` - Overview del proyecto
- ⚙️ `CONFIGURACION_COMPLETA.md` - Guía paso a paso (LEER ESTO)
- 📊 `DATABASE_SCHEMA.sql` - SQL de la base de datos
- ✅ `STATUS.md` - Qué está hecho
- 🎯 `INICIO_RAPIDO.md` - Este archivo

---

## Stack completo

```
React 19 + Vite + TypeScript
   ↓
Supabase (Auth + PostgreSQL + Storage)
   ↓
Firebase Cloud Messaging
   ↓
PWA offline-first con IndexedDB
   ↓
Mapas con OpenStreetMap/Leaflet
   ↓
UI con Tailwind CSS
```

---

## Próximas cosas (después)

Estos archivos ya tienen TODO el código:

- ✅ `src/services/auth.ts` - Login/registro
- ✅ `src/services/viaje.ts` - Solicitar viajes
- ✅ `src/services/chofer.ts` - Sistema de choferes
- ✅ `src/services/comercio.ts` - Sistema de comercios
- ✅ `src/services/repartidor.ts` - Entregas
- ✅ `src/services/soporte.ts` - Incidencias y SOS
- ✅ `src/services/notifications/notification.ts` - Notificaciones
- ✅ `src/services/offline/database.ts` - Offline
- ✅ `src/services/sync.ts` - Sincronización

Solo necesitas crear componentes para usarlos.

---

## Ayuda

Si algo no funciona:

1. ¿Supabase está configurado?
   - Entra a Supabase Console
   - Verifica URL y llaves en Settings > API

2. ¿Firebase está configurado?
   - Ve a Firebase Console
   - Verifica credenciales

3. ¿Variables de entorno?
   - Abre `.env.local`
   - Revisa que NO esté vacío

4. ¿Base de datos?
   - En Supabase > SQL Editor
   - Ejecuta: `SELECT COUNT(*) FROM perfiles;`
   - Debe devolver un número, no error

5. ¿Puerto 5173 ocupado?
   ```bash
   npm run dev -- --port 5174
   ```

---

## ¿Listo?

```bash
npm run dev
```

Abre http://localhost:5173

¡Bienvenido a Nemi! 🚗💚

Nemi: Del náhuatl, "caminar" o "vivir".
