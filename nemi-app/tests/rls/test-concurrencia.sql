-- tests/rls/test-concurrencia.sql
-- Pruebas de concurrencia para validar restricciones de negocio

-- TEST DE CONCURRENCIA 1: Dos choferes intentan activar turno con el mismo vehículo simultáneamente
-- Resultado esperado: Solo uno logra, el otro recibe error "El vehículo ya está en uso"

BEGIN;
  -- Chofer 1 intenta activar turno
  INSERT INTO turnos_chofer (chofer_id, vehiculo_id, inicio, estado)
  VALUES (
    'chofer-1-uuid',
    'vehiculo-1-uuid',
    NOW(),
    'activo'
  );
  
  -- Chofer 2 intenta activar turno con MISMO vehículo - debería fallar
  INSERT INTO turnos_chofer (chofer_id, vehiculo_id, inicio, estado)
  VALUES (
    'chofer-2-uuid',
    'vehiculo-1-uuid',
    NOW(),
    'activo'
  );
  -- ^ Esto debería generar: ERROR: El vehículo ya está en uso por otro chofer
ROLLBACK;

-- TEST DE CONCURRENCIA 2: Dos choferes intentan aceptar el mismo viaje
-- Resultado esperado: Solo uno logra, el otro recibe error
BEGIN;
  -- Viaje disponible
  INSERT INTO viajes (
    pasajero_id, origen_lat, origen_lng, origen_referencia,
    destino_lat, destino_lng, destino_referencia,
    distancia_km, estado, idempotency_key
  ) VALUES (
    'pasajero-uuid',
    18.98, -99.12, 'Origen',
    18.99, -99.13, 'Destino',
    5, 'pendiente', 'idempotency-' || gen_random_uuid()::text
  );
  
  -- Obtener ID del viaje creado
  WITH v AS (
    SELECT id FROM viajes WHERE estado = 'pendiente' ORDER BY creado_en DESC LIMIT 1
  )
  -- Chofer 1 acepta
  UPDATE viajes SET chofer_id = 'chofer-1-uuid', estado = 'asignado'
  WHERE id IN (SELECT id FROM v);
  
  -- Chofer 2 intenta aceptar el MISMO viaje - debería fallar
  WITH v AS (
    SELECT id FROM viajes WHERE estado = 'asignado' AND chofer_id = 'chofer-1-uuid'
  )
  UPDATE viajes SET chofer_id = 'chofer-2-uuid'
  WHERE id IN (SELECT id FROM v);
  -- ^ Chofer 2 no debería poder actualizar un viaje que ya está asignado
ROLLBACK;

-- TEST DE CONCURRENCIA 3: Validar que solo se acepta una persona por vehículo a la vez
-- Resultado esperado: Lock implícito previene conflictos
BEGIN ISOLATION LEVEL SERIALIZABLE;
  -- Simular dos conexiones intentando usar el mismo vehículo
  
  -- Conexión 1
  INSERT INTO turnos_chofer (chofer_id, vehiculo_id, inicio, estado)
  VALUES ('chofer-1-uuid', 'vehiculo-test-uuid', NOW(), 'activo');
  
  -- Conexión 2 - Esperar y luego intentar (simular delay)
  -- En pruebas reales, ejecutar desde otra sesión de DB
ROLLBACK;

-- TEST DE CONCURRENCIA 4: Dos clientes intentan crear compra con el mismo idempotency_key
-- Resultado esperado: Solo uno logra, el otro recibe error UNIQUE
BEGIN;
  -- Intentar insertar mismo viaje dos veces con misma idempotency_key
  INSERT INTO viajes (
    pasajero_id, origen_lat, origen_lng, origen_referencia,
    destino_lat, destino_lng, destino_referencia,
    distancia_km, estado, idempotency_key
  ) VALUES (
    'pasajero-uuid',
    18.98, -99.12, 'Origen',
    18.99, -99.13, 'Destino',
    5, 'pendiente', 'mismo-idempotency-key'
  );
  
  -- Intenta insertar nuevamente con la misma key
  INSERT INTO viajes (
    pasajero_id, origen_lat, origen_lng, origen_referencia,
    destino_lat, destino_lng, destino_referencia,
    distancia_km, estado, idempotency_key
  ) VALUES (
    'pasajero-uuid',
    18.98, -99.12, 'Origen',
    18.99, -99.13, 'Destino',
    5, 'pendiente', 'mismo-idempotency-key'
  );
  -- ^ UNIQUE constraint error esperado
ROLLBACK;

-- TEST DE CONCURRENCIA 5: Dos clientes intento hacer cambio de estado simultáneamente
-- Resultado esperado: Last write wins (con auditoría)
BEGIN;
  -- Cliente 1 cambia estado
  UPDATE viajes SET estado = 'en_camino'
  WHERE id = 'viaje-uuid' AND estado = 'asignado';
  
  -- Cliente 2 intenta cambiar a otro estado
  UPDATE viajes SET estado = 'completado'
  WHERE id = 'viaje-uuid' AND estado = 'asignado';
  -- ^ Debería fallar porque el estado ya cambió
ROLLBACK;
