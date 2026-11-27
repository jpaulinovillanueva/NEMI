-- MIGRACIÓN 003: DATOS DE SEGUNDA REGIÓN (MULTI-ZONA)
-- Inserta datos para una segunda región sin cambiar código

-- Insertar región: Tepoztlán, Morelos
INSERT INTO regiones (nombre, estado, lat_centro, lng_centro, zoom_mapa, activo) 
VALUES ('Tepoztlán', 'Morelos', 18.9867, -99.1267, 15, true)
ON CONFLICT DO NOTHING;

-- Obtener ID de la nueva región
WITH nueva_region AS (
  SELECT id FROM regiones WHERE nombre = 'Tepoztlán' LIMIT 1
)
INSERT INTO configuracion_regional (
  region_id, 
  tarifa_base, 
  tarifa_por_km, 
  metodos_pago_permitidos,
  documentos_requeridos,
  tipos_vehiculo_permitidos,
  vocabulario_local
)
SELECT 
  nr.id,
  25.00 as tarifa_base,
  8.00 as tarifa_por_km,
  ARRAY['efectivo', 'transferencia'] as metodos_pago,
  ARRAY[] as documentos,
  ARRAY['mototaxi', 'moto', 'combi', 'carro'] as tipos_vehiculo,
  jsonb_build_object(
    'viaje', 'paseo',
    'chofer', 'taxista',
    'pasajero', 'cliente',
    'destino', 'paradero',
    'tarifa', 'flete'
  ) as vocabulario
FROM nueva_region
ON CONFLICT DO NOTHING;

-- Insertar tipos de vehículos para Tepoztlán
WITH nueva_region AS (
  SELECT id FROM regiones WHERE nombre = 'Tepoztlán' LIMIT 1
)
INSERT INTO configuracion_regional (region_id, tarifa_base, tarifa_por_km)
SELECT id, 25.00, 8.00 FROM nueva_region
ON CONFLICT (region_id) DO NOTHING;

-- Verificar que se creó correctamente
SELECT * FROM regiones WHERE nombre IN ('Jonacatepec', 'Tepoztlán');

-- Verificar configuraciones regionales
SELECT r.nombre, cr.tarifa_base, cr.tarifa_por_km 
FROM regiones r 
LEFT JOIN configuracion_regional cr ON r.id = cr.region_id 
WHERE r.nombre IN ('Jonacatepec', 'Tepoztlán');
