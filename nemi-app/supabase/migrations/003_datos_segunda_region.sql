-- MIGRACIÓN 003: DATOS DE SEGUNDA REGIÓN (MULTI-ZONA)
-- Inserta datos para una segunda región sin cambiar código

-- Insertar región: Tepoztlán, Morelos
INSERT INTO regiones (nombre, estado, lat_centro, lng_centro, zoom_mapa, activo) 
VALUES ('Tepoztlán', 'Morelos', 18.9867, -99.1267, 15, true)
ON CONFLICT DO NOTHING;

-- Insertar configuración para la segunda región
-- Primero obtenemos el ID, luego insertamos la configuración
DO $$
DECLARE
  v_region_id uuid;
BEGIN
  -- Obtener ID de Tepoztlán
  SELECT id INTO v_region_id FROM regiones WHERE nombre = 'Tepoztlán' LIMIT 1;
  
  IF v_region_id IS NOT NULL THEN
    INSERT INTO configuracion_regional (
      region_id, 
      tarifa_base, 
      tarifa_por_km, 
      metodos_pago_permitidos,
      documentos_requeridos,
      tipos_vehiculo_permitidos,
      vocabulario_local
    )
    VALUES (
      v_region_id,
      25.00,
      8.00,
      ARRAY['efectivo', 'transferencia']::TEXT[],
      ARRAY[]::TEXT[],
      ARRAY['mototaxi', 'moto', 'combi', 'carro']::TEXT[],
      jsonb_build_object(
        'viaje', 'paseo',
        'chofer', 'taxista',
        'pasajero', 'cliente',
        'destino', 'paradero',
        'tarifa', 'flete'
      )
    )
    ON CONFLICT (region_id) DO NOTHING;
  END IF;
END $$;

