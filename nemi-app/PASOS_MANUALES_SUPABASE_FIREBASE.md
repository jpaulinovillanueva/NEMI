# PASOS MANUALES SUPABASE + FIREBASE - NEMI APP

**Este documento detalla EXACTAMENTE qué debes configurar tú y cuáles son las instrucciones paso a paso.**

---

## PARTE A: SUPABASE CONFIGURACIÓN

### Paso 1: Crear Proyecto en Supabase

1. Ir a https://supabase.com
2. Click: **"New Project"**
3. Nombre: `nemi-jonacatepec` (o el que prefieras)
4. Database Password: Guardar en lugar seguro
5. Region: Elegir cercano (ej: us-east-1 para pruebas)
6. Click: **"Create new project"**
7. Esperar 2-3 minutos a que esté listo
8. Cuando esté listo, ir a **Settings → Database** y copiar:
   - **URL de Conexión (psql)**
   - **Host**, **Port** (5432), **Database** (postgres), **User**, **Password**

### Paso 2: Configurar Variables de Entorno

Crear `.env.local` en carpeta `nemi-app`:

```bash
# Supabase
VITE_SUPABASE_URL=https://xxxxxxxxxxx.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...

# Firebase
VITE_FIREBASE_API_KEY=AIzaSy...
VITE_FIREBASE_AUTH_DOMAIN=nemi-xxxxxx.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=nemi-xxxxxx
VITE_FIREBASE_STORAGE_BUCKET=nemi-xxxxxx.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=123456789
VITE_FIREBASE_APP_ID=1:123456789:web:abcdef...
```

#### Dónde obtener SUPABASE_URL y SUPABASE_ANON_KEY:
- Supabase Dashboard → **Settings → API**
- Copiar: **Project URL** y **Anon public key**

#### Dónde obtener FIREBASE: (ver PARTE B)

### Paso 3: Crear Storage Buckets

1. Supabase Dashboard → **Storage**
2. Click: **"Create a new bucket"** (4 veces)

Crear estos buckets (todos PRIVADOS):

| Nombre | Privado | Descripción |
|--------|---------|-------------|
| `fotos-perfil` | ✓ | Fotos de perfil |
| `fotos-vehiculo` | ✓ | Fotos de vehículos |
| `fotos-incidencia` | ✓ | Fotos de incidencias |
| `comprobantes` | ✓ | Comprobantes pago (futuro) |

**Para cada bucket:** Nombre + Toggle "Private bucket" ✓ + Create

### Paso 4: Ejecutar DATABASE_SCHEMA.sql

1. Supabase Dashboard → **SQL Editor**
2. Click: **"New Query"**
3. Copiar contenido de `DATABASE_SCHEMA.sql` (en repo)
4. Pegar en editor
5. Click: **"Run"**
6. Esperar mensaje: "Success"

**Esto crea:**
- 23 tablas (usuarios, viajes, turnos, pedidos, etc.)
- 50+ políticas RLS
- Triggers para validaciones
- Índices de performance
- Funciones SQL para contadores

### Paso 5: Crear Usuarios de Prueba

Supabase Dashboard → **Authentication → Users** → **Add User** (5 veces)

**Usuario 1 - Pasajero:**
```
Email: pasajero@nemi.test
Password: TestPass123!
```

Luego en SQL Editor:
```sql
INSERT INTO perfiles (usuario_id, tipo_documento, numero_documento, nombre, apellido, teléfono, región)
SELECT auth.uid(), 'INE', '12345678A', 'Juan', 'Pasajero', '5551234567', 1
FROM auth.users WHERE email = 'pasajero@nemi.test';
```

**Usuario 2 - Chofer:**
```
Email: chofer@nemi.test
Password: TestPass123!
```

Luego en SQL Editor:
```sql
INSERT INTO perfiles (usuario_id, tipo_documento, numero_documento, nombre, apellido, teléfono, región)
SELECT auth.uid(), 'INE', '87654321B', 'Carlos', 'Chofer', '5559876543', 1
FROM auth.users WHERE email = 'chofer@nemi.test';

INSERT INTO choferes (usuario_id, región, estado, calificación_promedio)
SELECT auth.uid(), 1, 'activo', 5.0;
```

**Usuario 3 - Comercio:**
```
Email: comercio@nemi.test
Password: TestPass123!
```

Luego en SQL Editor:
```sql
INSERT INTO perfiles (usuario_id, tipo_documento, numero_documento, nombre, apellido, teléfono, región)
SELECT auth.uid(), 'RFC', 'ABC123XYZ', 'María', 'Comercio', '5555555555', 1
FROM auth.users WHERE email = 'comercio@nemi.test';

INSERT INTO comercios (usuario_id, región, estado)
SELECT auth.uid(), 1, 'activo';
```

**Usuario 4 - Repartidor:**
```
Email: repartidor@nemi.test
Password: TestPass123!
```

Luego en SQL Editor:
```sql
INSERT INTO perfiles (usuario_id, tipo_documento, numero_documento, nombre, apellido, teléfono, región)
SELECT auth.uid(), 'INE', '11223344C', 'Pedro', 'Repartidor', '5554444444', 1
FROM auth.users WHERE email = 'repartidor@nemi.test';

INSERT INTO repartidores (usuario_id, región, estado, calificación_promedio)
SELECT auth.uid(), 1, 'activo', 4.8;
```

**Usuario 5 - Soporte:**
```
Email: soporte@nemi.test
Password: TestPass123!
```

Luego en SQL Editor:
```sql
INSERT INTO perfiles (usuario_id, tipo_documento, numero_documento, nombre, apellido, teléfono, región)
SELECT auth.uid(), 'INE', 'SOPOR123', 'Admin', 'Soporte', '5550000000', 1
FROM auth.users WHERE email = 'soporte@nemi.test';
```

---

## PARTE B: FIREBASE CONFIGURACIÓN

### Paso 1: Crear Proyecto Firebase

1. Ir a https://console.firebase.google.com
2. Click: **"Create a project"**
3. Nombre: `nemi-app`
4. Analytics: Desactivar (opcional)
5. Click: **"Create project"**
6. Esperar 1-2 minutos

### Paso 2: Registrar Web App

1. Firebase Console → Click en **"+ Add app"**
2. Elegir: **Web (</>)**
3. Nombre: `nemi-web`
4. Click: **"Register app"**
5. Se mostrará el config - **COPIAR ESTE OBJETO:**

```javascript
const firebaseConfig = {
  apiKey: "AIzaSy...",
  authDomain: "nemi-app.firebaseapp.com",
  projectId: "nemi-app",
  storageBucket: "nemi-app.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abcdef..."
};
```

### Paso 3: Actualizar Archivo firebase.ts

En `src/config/firebase.ts`:

```typescript
import { initializeApp } from 'firebase/app';
import { getMessaging } from 'firebase/messaging';

const firebaseConfig = {
  apiKey: "AIzaSy...",  // Reemplazar
  authDomain: "nemi-app.firebaseapp.com",
  projectId: "nemi-app",
  storageBucket: "nemi-app.appspot.com",
  messagingSenderId: "123456789",
  appId: "1:123456789:web:abcdef..."
};

const app = initializeApp(firebaseConfig);
export const messaging = getMessaging(app);
```

### Paso 4: Generar Service Account Key

1. Firebase Console → **Project Settings** (⚙️)
2. Ir a **"Service Accounts"** tab
3. Click: **"Generate new private key"**
4. Descargar JSON
5. Abrir y copiar contenido completo

El JSON se parece a:
```json
{
  "type": "service_account",
  "project_id": "nemi-app",
  "private_key": "-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n",
  "client_email": "firebase-adminsdk-...@nemi-app.iam.gserviceaccount.com",
  ...
}
```

### Paso 5: Configurar Secretos en Supabase

1. Supabase Dashboard → **Project Settings**
2. Ir a **"Secrets"** tab
3. Click: **"Add secret"** (crear 2)

**Secret 1:**
- Name: `FCM_SERVER_KEY`
- Value: [Tu API Key de Firebase o Server Key]

**Secret 2:**
- Name: `FCM_SERVICE_ACCOUNT_KEY`
- Value: [El JSON completo en una línea]

Ejemplo:
```
{"type":"service_account","project_id":"nemi-app","private_key":"-----BEGIN PRIVATE KEY-----\n..."}
```

---

## PARTE C: VALIDACIÓN LOCAL

### Test 1: Conexión Supabase

```bash
npm run dev
```

Abrir: http://localhost:5173

1. Click: **"Registrarse"**
2. Email: `test123@nemi.test`
3. Teléfono: `5551234567`
4. Password: `TestPass123!`
5. Click: **"Registrarse"**

**Esperado:** Redirige a Dashboard (si falla, ver consola del navegador)

### Test 2: RLS Policies

Supabase SQL Editor:

**Como pasajero_test:**
```sql
SELECT id, usuario_id FROM viajes WHERE usuario_id = auth.uid();
-- Debe devolver filas (si las hay)

SELECT COUNT(*) FROM viajes WHERE usuario_id != auth.uid();
-- Debe devolver 0 (RLS activo)
```

### Test 3: Storage Privado

Supabase Storage → `fotos-perfil`:
1. Upload archivo
2. Acceder URL directa → Debe fallar (privado)
3. Generar URL firmada → Debe funcionar

---

## PARTE D: DEPLOY PRODUCCIÓN

### Azure Static Web Apps

1. Ir a https://portal.azure.com
2. **"Create resource"** → **"Static Web App"**
3. Conectar GitHub
4. Build: **Vite**
5. Output: `dist`
6. Create

Luego en Azure, agregar variables en **Configuration → Application settings:**

```
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
VITE_FIREBASE_API_KEY
VITE_FIREBASE_AUTH_DOMAIN
VITE_FIREBASE_PROJECT_ID
VITE_FIREBASE_STORAGE_BUCKET
VITE_FIREBASE_MESSAGING_SENDER_ID
VITE_FIREBASE_APP_ID
```

---

## TROUBLESHOOTING

### "Cannot find module '@supabase/supabase-js'"
```bash
npm install @supabase/supabase-js
npm install
```

### "Firebase not initialized"
Verificar `src/config/firebase.ts`:
- apiKey no vacío
- projectId correcto

### "RLS policy denies access"
En Supabase SQL Editor:
```sql
SELECT COUNT(*) FROM postgres.auth.authorization_rules;
-- Debe ser >40
```

### Edge Function devuelve 500
Supabase Logs → Functions:
- Verificar FCM_SERVER_KEY en Secrets
- Verificar JSON válido en FCM_SERVICE_ACCOUNT_KEY

---

**Fin de pasos manuales. Documento generado por Copilot.**
