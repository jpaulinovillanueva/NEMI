-- Migración 013: Agregar vehículos de prueba
-- Crea vehículos de test para las regiones

INSERT INTO vehiculos (tipo, region_id, placa, chasis, foto_chasis, creado_en, actualizado_en)
VALUES 
  ('moto', (SELECT id FROM regiones WHERE nombre = 'Jonacatepec' LIMIT 1), 'MTX0001', 'CH0001', NULL, NOW(), NOW()),
  ('combi', (SELECT id FROM regiones WHERE nombre = 'Tepoztlán' LIMIT 1), 'MTX0002', 'CH0002', NULL, NOW(), NOW()),
  ('camioneta', (SELECT id FROM regiones WHERE nombre = 'Jonacatepec' LIMIT 1), 'MTX0003', 'CH0003', NULL, NOW(), NOW()),
  ('carro', (SELECT id FROM regiones WHERE nombre = 'Tepoztlán' LIMIT 1), 'MTX0004', 'CH0004', NULL, NOW(), NOW()),
  ('mototaxi', (SELECT id FROM regiones WHERE nombre = 'Jonacatepec' LIMIT 1), 'MTX0005', 'CH0005', NULL, NOW(), NOW())
ON CONFLICT DO NOTHING;
