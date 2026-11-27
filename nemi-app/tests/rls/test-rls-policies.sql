-- tests/rls/test-rls-policies.sql
-- Pruebas de Row Level Security en Supabase
-- Ejecuta manualmente en SQL Editor para validar políticas

-- TEST 1: Pasajero solo puede ver sus propios viajes
-- Resultado esperado: 1 fila (solo sus viajes)
SELECT COUNT(*) as "TEST 1: Pasajero solo ve sus viajes"
FROM viajes
WHERE pasajero_id = auth.uid();

-- TEST 2: Chofer no puede ver viajes de otros choferes
-- Resultado esperado: 0 filas (acceso denegado)
-- (Si el chofer actual ve viajes de otro chofer, RLS falló)
SELECT COUNT(*) as "TEST 2: Chofer aislado"
FROM viajes
WHERE chofer_id != auth.uid();

-- TEST 3: Un turno activo por chofer
-- Resultado esperado: 0 o 1 (máximo uno)
SELECT COUNT(*) as "TEST 3: Un turno máximo"
FROM turnos_chofer
WHERE chofer_id = auth.uid() AND estado = 'activo';

-- TEST 4: Un vehículo solo puede usarse por un chofer a la vez
-- Resultado esperado: 0 o 1 chofer activo por vehículo
SELECT vehiculo_id, COUNT(DISTINCT chofer_id) as choferes_activos
FROM turnos_chofer
WHERE estado = 'activo'
GROUP BY vehiculo_id
HAVING COUNT(DISTINCT chofer_id) > 1;

-- TEST 5: Cancelaciones en 30 días - Pasajero puede ver las suyas
-- Resultado esperado: número de cancelaciones del usuario actual en últimos 30 días
SELECT COUNT(*) as "TEST 5: Cancelaciones últimos 30 días"
FROM viajes
WHERE pasajero_id = auth.uid()
AND estado = 'cancelado'
AND creado_en > NOW() - INTERVAL '30 days';

-- TEST 6: Calificaciones solo entre participantes de viaje completado
-- Resultado esperado: 0 (no debería existir calificación sin viaje completado)
SELECT COUNT(*) as "TEST 6: Calificaciones válidas"
FROM calificaciones c
WHERE NOT EXISTS (
  SELECT 1 FROM viajes v
  WHERE v.id = c.viaje_id
  AND v.estado = 'completado'
  AND (v.pasajero_id = c.de_usuario_id OR v.chofer_id = c.de_usuario_id)
  AND (v.pasajero_id = c.para_usuario_id OR v.chofer_id = c.para_usuario_id)
);

-- TEST 7: Incidencias - Soporte solo ve de su región
-- Resultado esperado: todas las incidencias del usuario actual o su región
SELECT COUNT(*) as "TEST 7: Incidencias por región"
FROM incidencias i
WHERE i.usuario_id = auth.uid()
OR EXISTS (
  SELECT 1 FROM perfiles p 
  WHERE p.id = auth.uid()
  AND p.tipo_usuario IN ('soporte', 'admin')
  AND p.region_id = (
    SELECT p2.region_id FROM perfiles p2 WHERE p2.id = i.usuario_id
  )
);

-- TEST 8: Idempotency keys previene duplicados
-- Resultado esperado: 0 o 1 (máximo uno por key)
SELECT idempotency_key, COUNT(*) as cantidad
FROM viajes
WHERE idempotency_key IS NOT NULL
GROUP BY idempotency_key
HAVING COUNT(*) > 1;

-- TEST 9: Tarifa snapshot se guarda en cada viaje
-- Resultado esperado: todos los viajes tienen tarifa_base y tarifa_por_km
SELECT COUNT(*) as viajes_sin_tarifa
FROM viajes
WHERE tarifa_base IS NULL OR tarifa_por_km IS NULL;

-- TEST 10: Enlaces de viaje compartido son temporales
-- Resultado esperado: 0 (no debería haber tokens expirados activos)
SELECT COUNT(*) as enlaces_expirados
FROM compartir_viaje
WHERE revocado = false
AND expira_en < NOW();
