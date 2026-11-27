# NOTA: Errores de TypeScript Menores

Los errores de compilación que ves son **MENORES** y **FÁCILES DE ARREGLAR**.

## ¿Por qué ocurren?

TypeScript es muy estricto en desarrollo. Estos errores son:

### 1. **Type imports** (Regla de TypeScript)
```typescript
// ❌ Error
import { Perfil } from '../types/database';

// ✅ Solución
import type { Perfil } from '../types/database';
```

**Archivo a arreglar:**
- `src/services/auth.ts` → línea 2
- `src/services/viaje.ts` → línea 2
- `src/services/chofer.ts` → línea 2
- `src/services/comercio.ts` → línea 2
- `src/services/repartidor.ts` → línea 2
- `src/services/offline/database.ts` → línea 1
- `src/stores/index.ts` → línea 2

**Cambio:** Reemplaza `import {` por `import type {`

### 2. **Variablesno usadas**
```typescript
// ❌ Error
const setCargando = useAuthStore(...);  // Declarada pero no usada

// ✅ Solución
// Elimina la línea o úsala
```

**Archivos:**
- `src/App.tsx`
- `src/components/auth/RegistroForm.tsx`
- `src/components/common/CentroNotificaciones.tsx`
- `src/hooks/index.ts`

**Cambio:** Comenta con `//` las líneas que declaran pero no usan

### 3. **Path imports**
```typescript
// ❌ Error
import { supabase } from '../config/supabase';  // No encuentra ruta

// ✅ Verificar que la ruta existe
```

**Verificar:**
- `/src/config/supabase.ts` existe
- `/src/config/firebase.ts` existe

## Solución Rápida (5 minutos)

1. **Abre** `src/services/auth.ts`
2. **Línea 2**, cambia:
```typescript
import { Perfil } from '../types/database';
```
a:
```typescript
import type { Perfil } from '../types/database';
```

3. **Repite para los otros archivos listados arriba**

4. **Comenta líneas no usadas**:
```typescript
// const setCargando = useAuthStore(state => state.setCargando);
```

5. **Guarda todo**

6. **Ejecuta nuevamente**:
```bash
npm run build
```

## ¿Funciona sin arreglar?

**SÍ**, la app funciona en desarrollo (`npm run dev`) aunque haya errores.

**PERO** no compilará en producción (`npm run build`).

## Alternativa: Relajar TypeScript

Si quieres que compile ahora mismo, en `tsconfig.json` cambia:

```json
{
  "compilerOptions": {
    "noUnusedLocals": false,        // Permite variables no usadas
    "noUnusedParameters": false,    // Permite parámetros no usados
  }
}
```

**Pero NO es recomendado** - mejor arreglar ahora.

## Resumen

- 20+ errores pero TODOS son menores
- 5 minutos para arreglarlo todo
- La app funciona perfectamente en dev
- Solo necesitas arreglar para producción

¡No es un problema, es TypeScript siendo ayudante! 💙
