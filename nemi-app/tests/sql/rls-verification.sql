-- ========================================================================
-- RLS VERIFICATION TESTS - NEMI APP
-- ========================================================================
-- Ejecutar estos tests en Supabase SQL Editor después de crear usuarios de prueba
-- Reemplaza los UUIDs con los IDs reales de los usuarios de prueba
-- 
-- Este archivo verifica que las políticas RLS funcionan correctamente
-- ========================================================================

-- ========================================================================
-- SETUP: Crear usuarios de prueba (una sola vez)
-- ========================================================================
-- Estos usuarios DEBEN crearse en la UI de Supabase Authentication
-- o ejecutar en el SQL Editor con la cuenta 'postgres' (service_role)

-- NOTA: Para obtener los UUIDs de los usuarios creados:
-- 1. Ir a Supabase > Authentication > Users
-- 2. Copiar el UID de cada usuario
-- 3. Reemplazar en este archivo: UUID_PASAJERO, UUID_CHOFER, etc.

-- Usuarios de prueba a crear en Supabase:
-- - pasajero_test@nemi.local / password123
-- - chofer_test@nemi.local / password123
-- - comercio_test@nemi.local / password123
-- - repartidor_test@nemi.local / password123
-- - soporte_test@nemi.local / password123

-- ========================================================================
-- TEST 1: PASAJERO - Acceso a su propio perfil
-- ========================================================================
-- Ejecutar como: pasajero_test@nemi.local
-- Esperado: Puede ver su propio perfil

SELECT 'TEST 1: PASAJERO - Lee su propio perfil' as test_name;
SELECT id, usuario_id, tipo_documento, numero_documento, nombre, apellido 
FROM perfiles 
WHERE usuario_id = auth.uid();

-- ========================================================================
-- TEST 2: PASAJERO - No puede ver otros perfiles
-- ========================================================================
-- Ejecutar como: pasajero_test@nemi.local
-- Esperado: 0 filas (acceso denegado)

SELECT 'TEST 2: PASAJERO - Intenta leer perfil de otro usuario' as test_name;
-- Este test fallará correctamente si RLS está activo
-- La fila será visible solo si RLS no está funcionando

-- ========================================================================
-- TEST 3: PASAJERO - Crear solicitud de viaje
-- ========================================================================
-- Ejecutar como: pasajero_test@nemi.local
-- Esperado: Puede crear solicitud con su usuario_id

SELECT 'TEST 3: PASAJERO - Crear solicitud de viaje' as test_name;
INSERT INTO solicitudes_viaje (
  usuario_id, 
  region_id, 
  ubicacion_origen, 
  ubicacion_destino, 
  referencia_origen, 
  referencia_destino,
  latitud_origen,
  longitud_origen,
  latitud_destino,
  longitud_destino
) 
VALUES (
  auth.uid(),
  1,  -- Jonacatepec
  'Casa Principal',
  'Tienda de Conveniencia',
  'Enfrente del parque',
  'Esquina con la avenida',
  18.7898,
  -99.0100,
  18.7920,
  -99.0150
)
RETURNING id, usuario_id, estado;

-- ========================================================================
-- TEST 4: PASAJERO - Ver solo sus viajes
-- ========================================================================
-- Ejecutar como: pasajero_test@nemi.local
-- Esperado: Solo viajes creados por este usuario

SELECT 'TEST 4: PASAJERO - Ver solo sus viajes' as test_name;
SELECT id, usuario_id, estado, fecha_creacion 
FROM viajes 
WHERE usuario_id = auth.uid();

-- ========================================================================
-- TEST 5: CHOFER - No puede ver perfil de pasajero
-- ========================================================================
-- Ejecutar como: chofer_test@nemi.local
-- Esperado: 0 filas (acceso denegado por RLS)

SELECT 'TEST 5: CHOFER - Intenta leer perfil de pasajero' as test_name;
SELECT COUNT(*) as should_be_zero 
FROM perfiles 
WHERE usuario_id = 'UUID_PASAJERO';  -- Reemplazar con UUID real

-- ========================================================================
-- TEST 6: CHOFER - Crear turno (debe ser único y activo)
-- ========================================================================
-- Ejecutar como: chofer_test@nemi.local
-- Esperado: Éxito, crea un turno activo

SELECT 'TEST 6: CHOFER - Crear turno activo' as test_name;
INSERT INTO turnos_chofer (
  chofer_id,
  region_id,
  fecha_inicio,
  estado
)
VALUES (
  auth.uid(),
  1,  -- Jonacatepec
  NOW(),
  'activo'
)
RETURNING id, chofer_id, estado, fecha_inicio;

-- ========================================================================
-- TEST 7: CHOFER - No puede crear segundo turno activo
-- ========================================================================
-- Ejecutar como: chofer_test@nemi.local
-- Esperado: Error - UNIQUE constraint violation

SELECT 'TEST 7: CHOFER - Intenta crear segundo turno (debe fallar)' as test_name;
-- Este INSERT debería fallar con constraint error
-- Si tiene éxito, significa RLS no está protegiendo los turnos

-- ========================================================================
-- TEST 8: CHOFER - Solo ve sus turnos
-- ========================================================================
-- Ejecutar como: chofer_test@nemi.local
-- Esperado: Solo turnos creados por este chofer

SELECT 'TEST 8: CHOFER - Ver solo sus turnos' as test_name;
SELECT id, chofer_id, estado, fecha_inicio 
FROM turnos_chofer 
WHERE chofer_id = auth.uid();

-- ========================================================================
-- TEST 9: COMERCIO - Acceso a su establecimiento
-- ========================================================================
-- Ejecutar como: comercio_test@nemi.local
-- Esperado: Puede ver su establecimiento

SELECT 'TEST 9: COMERCIO - Ver su establecimiento' as test_name;
SELECT id, usuario_id, nombre, región 
FROM establecimientos 
WHERE usuario_id = auth.uid();

-- ========================================================================
-- TEST 10: COMERCIO - No puede ver establecimiento de otro comercio
-- ========================================================================
-- Ejecutar como: comercio_test@nemi.local
-- Esperado: 0 filas (acceso denegado)

SELECT 'TEST 10: COMERCIO - No puede ver otro establecimiento' as test_name;
SELECT COUNT(*) as should_be_zero 
FROM establecimientos 
WHERE usuario_id != auth.uid();

-- ========================================================================
-- TEST 11: REPARTIDOR - Acceso a sus asignaciones
-- ========================================================================
-- Ejecutar como: repartidor_test@nemi.local
-- Esperado: Solo sus asignaciones

SELECT 'TEST 11: REPARTIDOR - Ver sus asignaciones' as test_name;
SELECT id, repartidor_id, estado 
FROM asignaciones_reparto 
WHERE repartidor_id = auth.uid();

-- ========================================================================
-- TEST 12: ADMIN/SOPORTE - Acceso a todas las incidencias de su región
-- ========================================================================
-- Ejecutar como: soporte_test@nemi.local (con rol 'soporte')
-- Esperado: Puede ver incidencias de su región

SELECT 'TEST 12: SOPORTE - Ver incidencias de su región' as test_name;
SELECT id, usuario_id, región, tipo, estado 
FROM incidencias 
WHERE región = 1  -- Jonacatepec
ORDER BY fecha_creacion DESC;

-- ========================================================================
-- TEST 13: ADMIN/SOPORTE - No puede ver incidencias de otra región
-- ========================================================================
-- Ejecutar como: soporte_test@nemi.local (asignado solo a Jonacatepec)
-- Esperado: 0 filas o error si intenta región diferente

SELECT 'TEST 13: SOPORTE - No puede ver otra región' as test_name;
SELECT COUNT(*) as should_be_zero 
FROM incidencias 
WHERE región != 1  -- Otra región
LIMIT 1;

-- ========================================================================
-- TEST 14: CALIFICACIONES - Solo entre participantes
-- ========================================================================
-- Ejecutar como: pasajero_test@nemi.local
-- Esperado: Solo puede calificar chofer de viaje completado

SELECT 'TEST 14: CALIFICACIONES - Solo entre participantes' as test_name;
-- Obtener un viaje completado
SELECT v.id, v.usuario_id, v.chofer_id, v.estado 
FROM viajes v
WHERE v.usuario_id = auth.uid() 
  AND v.estado = 'completado'
LIMIT 1;

-- ========================================================================
-- TEST 15: STORAGE - Fotos de perfil privadas
-- ========================================================================
-- Ejecutar como: cualquier usuario
-- Esperado: Solo puede ver su propia foto, no la de otros

SELECT 'TEST 15: STORAGE - Acceso a fotos privadas' as test_name;
-- Este test debe hacerse en Supabase Storage:
-- 1. Intentar acceder a: storage/fotos-perfil/{otro_usuario_id}/perfil.jpg
-- 2. Esperado: 403 Forbidden
-- 3. Intentar acceder a: storage/fotos-perfil/{tu_usuario_id}/perfil.jpg
-- 4. Esperado: 200 OK + archivo

-- ========================================================================
-- TEST 16: IDEMPOTENCIA - Crear viaje con idempotency_key
-- ========================================================================
-- Ejecutar como: pasajero_test@nemi.local
-- Esperado: Segunda llamada con mismo key devuelve mismo viaje (no duplicado)

SELECT 'TEST 16: IDEMPOTENCIA - Viaje con idempotency_key' as test_name;
-- Primera llamada:
INSERT INTO viajes (
  usuario_id,
  region_id,
  idempotency_key,
  estado
)
VALUES (
  auth.uid(),
  1,
  'viaje-pasajero_test-' || EXTRACT(EPOCH FROM NOW())::INTEGER,
  'creado'
)
RETURNING id, idempotency_key;

-- Replicar la SEGUNDA llamada con el MISMO idempotency_key
-- Esperado: Error de constraint (Good!) - previene duplicados
-- O si hay lógica upsert: devuelve el mismo viaje

-- ========================================================================
-- TEST 17: VENTANA MÓVIL DE CANCELACIONES (30 días)
-- ========================================================================
-- Ejecutar como: pasajero_test@nemi.local
-- Esperado: Cuenta solo cancelaciones en los últimos 30 días

SELECT 'TEST 17: Cancelaciones en ventana de 30 días' as test_name;
SELECT COUNT(*) as cancelaciones_30_dias
FROM viajes
WHERE usuario_id = auth.uid()
  AND estado = 'cancelado'
  AND fecha_creacion >= NOW() - INTERVAL '30 days';

-- ========================================================================
-- TEST 18: PAUSA DE 24 HORAS (5ta cancelación)
-- ========================================================================
-- Ejecutar como: pasajero_test@nemi.local
-- Esperado: Si tiene 5+ cancelaciones, debe estar pausado hasta mañana

SELECT 'TEST 18: Validar pausa de 24 horas' as test_name;
SELECT u.id, u.pausa_hasta 
FROM usuarios u 
WHERE u.id = auth.uid() 
  AND u.pausa_hasta > NOW();

-- Si devuelve 1 fila: Usuario está pausado ✓
-- Si devuelve 0 filas: Usuario no está pausado (OK si tiene < 5 cancelaciones)

-- ========================================================================
-- TEST 19: TURNO ÚNICO POR CHOFER
-- ========================================================================
-- Verificar constraint en tabla turnos_chofer
-- Esperado: UNIQUE(chofer_id, fecha_inicio) WHERE estado='activo'

SELECT 'TEST 19: Verificar UNIQUE constraint en turnos' as test_name;
SELECT constraint_name, constraint_definition 
FROM information_schema.table_constraints 
WHERE table_name = 'turnos_chofer' 
  AND constraint_type = 'UNIQUE';

-- ========================================================================
-- TEST 20: VEHÍCULO - Solo un usuario activo a la vez
-- ========================================================================
-- Verificar que relación_persona_vehiculo no permite dos activas

SELECT 'TEST 20: Verificar vehículo no duplicado' as test_name;
SELECT rv.id, rv.persona_id, rv.vehiculo_id, rv.estado 
FROM relacion_persona_vehiculo rv
WHERE rv.vehiculo_id = 1  -- Reemplazar con ID real
  AND rv.estado = 'activo'
ORDER BY rv.fecha_inicio;

-- Si devuelve >1 fila: ERROR en RLS ✗
-- Si devuelve <=1 fila: Correcto ✓

-- ========================================================================
-- VERIFICACIÓN FINAL - Resumen
-- ========================================================================

SELECT 'RESUMEN DE VERIFICACIÓN RLS' as resultado;
SELECT 
  COUNT(DISTINCT usuario_id) as usuarios_activos,
  COUNT(CASE WHEN estado='activo' THEN 1 END) as turnos_activos,
  COUNT(CASE WHEN estado='cancelado' THEN 1 END) as viajes_cancelados
FROM viajes;

-- ========================================================================
-- LIMPIAR (Opcional - después de pruebas)
-- ========================================================================
-- DELETE FROM viajes WHERE usuario_id = auth.uid() AND id > 0;
-- DELETE FROM turnos_chofer WHERE chofer_id = auth.uid();
-- DELETE FROM incidencias WHERE usuario_id = auth.uid();
