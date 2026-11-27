-- Migración 015: Relaciones persona-vehículo para pruebas
-- Vincula choferes con vehículos después de que estos existan

INSERT INTO relaciones_persona_vehiculo (persona_id, vehiculo_id, tipo_relacion, fecha_inicio)
SELECT 
  '9c276378-b87a-4a86-a0e7-f91908ffb9a8'::uuid AS persona_id,
  v.id AS vehiculo_id,
  'solo_yo' AS tipo_relacion,
  NOW() AS fecha_inicio
FROM vehiculos v
WHERE v.tipo = 'moto'
LIMIT 1
ON CONFLICT (persona_id, vehiculo_id) DO NOTHING;

INSERT INTO relaciones_persona_vehiculo (persona_id, vehiculo_id, tipo_relacion, fecha_inicio)
SELECT 
  'f7eff72e-911f-46cc-b538-fa7674189175'::uuid AS persona_id,
  v.id AS vehiculo_id,
  'compartida' AS tipo_relacion,
  NOW() AS fecha_inicio
FROM vehiculos v
WHERE v.tipo = 'combi'
LIMIT 1
ON CONFLICT (persona_id, vehiculo_id) DO NOTHING;

INSERT INTO relaciones_persona_vehiculo (persona_id, vehiculo_id, tipo_relacion, fecha_inicio)
SELECT 
  '9c276378-b87a-4a86-a0e7-f91908ffb9a8'::uuid AS persona_id,
  v.id AS vehiculo_id,
  'rentada' AS tipo_relacion,
  NOW() AS fecha_inicio
FROM vehiculos v
WHERE v.tipo = 'camioneta'
LIMIT 1
ON CONFLICT (persona_id, vehiculo_id) DO NOTHING;
