-- NEMI - MIGRATION 001: TRIGGERS Y FUNCIONES DE VALIDACIÓN
-- Contiene: Triggers para un turno por chofer, vehículo exclusivo, turno por repartidor
-- RLS policies y auditoría se manejan por código en la aplicación por ahora

-- =====================================================
-- VALIDACIONES DE TURNOS: UN TURNO ACTIVO POR CHOFER
-- =====================================================

CREATE OR REPLACE FUNCTION check_single_active_chofer_turno()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.estado = 'activo' THEN
    -- Verificar si existe otro turno activo
    IF EXISTS (
      SELECT 1 FROM turnos_chofer 
      WHERE chofer_id = NEW.chofer_id 
      AND id != NEW.id 
      AND estado = 'activo'
    ) THEN
      RAISE EXCEPTION 'El chofer ya tiene un turno activo. Debe cerrar el turno anterior.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_single_active_chofer_turno ON turnos_chofer;
CREATE TRIGGER trigger_single_active_chofer_turno
  BEFORE INSERT OR UPDATE ON turnos_chofer
  FOR EACH ROW
  EXECUTE FUNCTION check_single_active_chofer_turno();


-- =====================================================
-- VALIDACIONES DE VEHÍCULOS: UN VEHÍCULO, UNA PERSONA A LA VEZ
-- =====================================================

CREATE OR REPLACE FUNCTION check_vehicle_single_occupancy()
RETURNS TRIGGER AS $$
BEGIN
  -- Si el turno está activo, verificar que el vehículo no esté en uso
  IF NEW.estado = 'activo' THEN
    IF EXISTS (
      SELECT 1 FROM turnos_chofer tc
      WHERE tc.vehiculo_id = NEW.vehiculo_id 
      AND tc.id != NEW.id 
      AND tc.estado = 'activo'
    ) THEN
      RAISE EXCEPTION 'El vehículo ya está en uso por otro chofer. Espera a que termine su turno.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_vehicle_single_occupancy ON turnos_chofer;
CREATE TRIGGER trigger_vehicle_single_occupancy
  BEFORE INSERT OR UPDATE ON turnos_chofer
  FOR EACH ROW
  EXECUTE FUNCTION check_vehicle_single_occupancy();


-- =====================================================
-- VALIDACIONES DE REPARTIDOR: UN TURNO ACTIVO POR REPARTIDOR
-- =====================================================

CREATE OR REPLACE FUNCTION check_single_active_repartidor_turno()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.estado = 'activo' THEN
    IF EXISTS (
      SELECT 1 FROM turnos_reparto 
      WHERE repartidor_id = NEW.repartidor_id 
      AND id != NEW.id 
      AND estado = 'activo'
    ) THEN
      RAISE EXCEPTION 'El repartidor ya tiene un turno activo.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_single_active_repartidor_turno ON turnos_reparto;
CREATE TRIGGER trigger_single_active_repartidor_turno
  BEFORE INSERT OR UPDATE ON turnos_reparto
  FOR EACH ROW
  EXECUTE FUNCTION check_single_active_repartidor_turno();


-- =====================================================
-- SNAPSHOT DE TARIFAS: GUARDAR TARIFA EN CADA VIAJE
-- =====================================================

CREATE OR REPLACE FUNCTION snapshot_tarifa_on_viaje_create()
RETURNS TRIGGER AS $$
DECLARE
  v_config RECORD;
  v_region_id uuid;
BEGIN
  -- Obtener región del chofer desde su perfil
  SELECT p.region_id INTO v_region_id 
  FROM choferes c
  JOIN perfiles p ON c.perfil_id = p.id
  WHERE c.id = NEW.chofer_id;
  
  -- Obtener tarifa vigente de la región
  SELECT tarifa_base, tarifa_por_km
  INTO v_config
  FROM configuracion_regional
  WHERE region_id = v_region_id;

  -- Guardar snapshot
  NEW.tarifa_base := COALESCE(v_config.tarifa_base, 15);
  NEW.tarifa_por_km := COALESCE(v_config.tarifa_por_km, 6);
  NEW.tarifa_total := NEW.tarifa_base + (NEW.distancia_km * NEW.tarifa_por_km);
  NEW.tarifa_chofer := NEW.tarifa_total * 0.80;
  NEW.tarifa_plataforma := NEW.tarifa_total * 0.20;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_snapshot_tarifa_on_viaje_create ON viajes;
CREATE TRIGGER trigger_snapshot_tarifa_on_viaje_create
  BEFORE INSERT ON viajes
  FOR EACH ROW
  EXECUTE FUNCTION snapshot_tarifa_on_viaje_create();


-- =====================================================
-- FIN DE MIGRACIÓN 001
-- =====================================================

