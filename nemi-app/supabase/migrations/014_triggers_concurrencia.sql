-- Migración 014: Triggers para Concurrencia (Turnos Únicos, Vehículos Exclusivos)
-- Implementa reglas de negocio en BD para garantizar:
-- 1. Un turno activo por chofer
-- 2. Una sola persona usando un vehículo a la vez
-- 3. Un turno activo por repartidor

-- =====================================================
-- FUNCIÓN: Validar turno único activo por chofer
-- =====================================================
DROP FUNCTION IF EXISTS check_single_active_chofer_turno() CASCADE;
CREATE FUNCTION check_single_active_chofer_turno()
RETURNS TRIGGER AS $$
DECLARE
  v_count integer;
BEGIN
  -- Solo validar si el turno es ACTIVO
  IF NEW.estado = 'activo' THEN
    SELECT COUNT(*) INTO v_count
    FROM turnos_chofer
    WHERE chofer_id = NEW.chofer_id
      AND estado = 'activo'
      AND id != NEW.id;
    
    IF v_count > 0 THEN
      RAISE EXCEPTION 'El chofer % ya tiene un turno activo', NEW.chofer_id;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger BEFORE INSERT/UPDATE
DROP TRIGGER IF EXISTS check_single_active_chofer_turno ON turnos_chofer;
CREATE TRIGGER check_single_active_chofer_turno
BEFORE INSERT OR UPDATE ON turnos_chofer
FOR EACH ROW
EXECUTE FUNCTION check_single_active_chofer_turno();

-- =====================================================
-- FUNCIÓN: Validar vehículo ocupado por una sola persona
-- =====================================================
DROP FUNCTION IF EXISTS check_vehicle_single_occupancy() CASCADE;
CREATE FUNCTION check_vehicle_single_occupancy()
RETURNS TRIGGER AS $$
DECLARE
  v_count integer;
BEGIN
  -- Solo validar si el turno es ACTIVO
  IF NEW.estado = 'activo' THEN
    SELECT COUNT(*) INTO v_count
    FROM turnos_chofer
    WHERE vehiculo_id = NEW.vehiculo_id
      AND estado = 'activo'
      AND chofer_id != NEW.chofer_id;
    
    IF v_count > 0 THEN
      RAISE EXCEPTION 'El vehículo % ya está siendo utilizado por otro chofer', NEW.vehiculo_id;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger BEFORE INSERT/UPDATE
DROP TRIGGER IF EXISTS check_vehicle_single_occupancy ON turnos_chofer;
CREATE TRIGGER check_vehicle_single_occupancy
BEFORE INSERT OR UPDATE ON turnos_chofer
FOR EACH ROW
EXECUTE FUNCTION check_vehicle_single_occupancy();

-- =====================================================
-- FUNCIÓN: Validar turno único activo por repartidor
-- =====================================================
DROP FUNCTION IF EXISTS check_single_active_repartidor_turno() CASCADE;
CREATE FUNCTION check_single_active_repartidor_turno()
RETURNS TRIGGER AS $$
DECLARE
  v_count integer;
BEGIN
  -- Solo validar si el turno es ACTIVO
  IF NEW.estado = 'activo' THEN
    SELECT COUNT(*) INTO v_count
    FROM turnos_reparto
    WHERE repartidor_id = NEW.repartidor_id
      AND estado = 'activo'
      AND id != NEW.id;
    
    IF v_count > 0 THEN
      RAISE EXCEPTION 'El repartidor % ya tiene un turno activo', NEW.repartidor_id;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger BEFORE INSERT/UPDATE
DROP TRIGGER IF EXISTS check_single_active_repartidor_turno ON turnos_reparto;
CREATE TRIGGER check_single_active_repartidor_turno
BEFORE INSERT OR UPDATE ON turnos_reparto
FOR EACH ROW
EXECUTE FUNCTION check_single_active_repartidor_turno();

-- =====================================================
-- ÍNDICES DE PERFORMANCE PARA VALIDACIONES
-- =====================================================
CREATE INDEX idx_turnos_chofer_estado ON turnos_chofer(chofer_id, estado) 
  WHERE estado = 'activo';

CREATE INDEX idx_turnos_chofer_vehiculo ON turnos_chofer(vehiculo_id, estado) 
  WHERE estado = 'activo';

CREATE INDEX idx_turnos_reparto_estado ON turnos_reparto(repartidor_id, estado) 
  WHERE estado = 'activo';

CREATE UNIQUE INDEX IF NOT EXISTS idx_turnos_chofer_one_active
  ON turnos_chofer(chofer_id)
  WHERE estado = 'activo';

CREATE UNIQUE INDEX IF NOT EXISTS idx_turnos_vehiculo_one_active
  ON turnos_chofer(vehiculo_id)
  WHERE estado = 'activo';

CREATE UNIQUE INDEX IF NOT EXISTS idx_turnos_repartidor_one_active
  ON turnos_reparto(repartidor_id)
  WHERE estado = 'activo';
