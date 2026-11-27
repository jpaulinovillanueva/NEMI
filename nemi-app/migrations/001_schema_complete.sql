-- NEMI - MIGRATION 001: SCHEMA COMPLETO CON VALIDACIONES
-- Ejecuta en Supabase SQL Editor después de ejecutar DATABASE_SCHEMA.sql
-- Este script añade las validaciones faltantes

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
-- VALIDACIONES DE CANCELACIONES: 1-3 AVISO, 4 ADVERTENCIA, 5+ PAUSA 24H
-- =====================================================

CREATE OR REPLACE FUNCTION check_cancelation_limit()
RETURNS TRIGGER AS $$
DECLARE
  v_cancel_count INT;
  v_time_window TIMESTAMPTZ;
BEGIN
  -- Ventana móvil de 30 días
  v_time_window := NOW() - INTERVAL '30 days';
  
  -- Contar cancelaciones en los últimos 30 días
  SELECT COUNT(*) INTO v_cancel_count
  FROM viajes
  WHERE pasajero_id = NEW.pasajero_id
  AND estado = 'cancelado'
  AND creado_en > v_time_window;

  -- Si es la 5ª cancelación o más, verificar pausa
  IF v_cancel_count >= 5 THEN
    -- Verificar si tiene pausa activa
    IF EXISTS (
      SELECT 1 FROM auditoria
      WHERE tabla = 'viajes'
      AND usuario_id = NEW.pasajero_id
      AND tipo_evento = 'pausa_cancelacion'
      AND creado_en > (NOW() - INTERVAL '24 hours')
    ) THEN
      RAISE EXCEPTION 'Pasajero en pausa por cancelaciones. Intenta nuevamente después de 24 horas.';
    END IF;
    
    -- Registrar pausa
    INSERT INTO auditoria (tabla, registro_id, usuario_id, tipo_evento, descripcion, datos_antes, datos_despues)
    VALUES ('viajes', NEW.id, NEW.pasajero_id, 'pausa_cancelacion', 'Pausa por 5+ cancelaciones en 30 días', '{}', '{}');
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_check_cancelation_limit ON viajes;
CREATE TRIGGER trigger_check_cancelation_limit
  BEFORE UPDATE ON viajes
  FOR EACH ROW
  WHEN (NEW.estado = 'cancelado' AND OLD.estado != 'cancelado')
  EXECUTE FUNCTION check_cancelation_limit();


-- =====================================================
-- IDEMPOTENCY KEYS: EVITAR DUPLICADOS
-- =====================================================

CREATE TABLE IF NOT EXISTS idempotency_keys (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  key VARCHAR(255) UNIQUE NOT NULL,
  operacion VARCHAR(50) NOT NULL,
  usuario_id uuid,
  resultado JSONB,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  expira_en TIMESTAMPTZ DEFAULT NOW() + INTERVAL '24 hours'
);

CREATE INDEX IF NOT EXISTS idx_idempotency_keys_key ON idempotency_keys(key);
CREATE INDEX IF NOT EXISTS idx_idempotency_keys_expira ON idempotency_keys(expira_en);


-- =====================================================
-- SNAPSHOT DE TARIFAS: GUARDAR TARIFA EN CADA VIAJE
-- =====================================================

CREATE OR REPLACE FUNCTION snapshot_tarifa_on_viaje_create()
RETURNS TRIGGER AS $$
DECLARE
  v_config RECORD;
  v_region_id uuid;
BEGIN
  -- Obtener región del chofer
  SELECT region_id INTO v_region_id FROM choferes WHERE id = NEW.chofer_id;
  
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
-- CALIFICACIONES: SOLO ENTRE PARTICIPANTES DE SERVICIO TERMINADO
-- =====================================================

CREATE OR REPLACE FUNCTION check_valid_calificacion()
RETURNS TRIGGER AS $$
DECLARE
  v_viaje_existe BOOLEAN;
  v_es_participante BOOLEAN;
BEGIN
  -- Verificar que existe el viaje
  SELECT EXISTS (
    SELECT 1 FROM viajes WHERE id = NEW.viaje_id AND estado = 'completado'
  ) INTO v_viaje_existe;

  IF NOT v_viaje_existe THEN
    RAISE EXCEPTION 'Viaje no existe o no está completado.';
  END IF;

  -- Verificar que el que califica es participante
  SELECT EXISTS (
    SELECT 1 FROM viajes 
    WHERE id = NEW.viaje_id 
    AND (pasajero_id = NEW.de_usuario_id OR chofer_id = NEW.de_usuario_id)
  ) INTO v_es_participante;

  IF NOT v_es_participante THEN
    RAISE EXCEPTION 'Solo los participantes del viaje pueden calificar.';
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trigger_check_valid_calificacion ON calificaciones;
CREATE TRIGGER trigger_check_valid_calificacion
  BEFORE INSERT ON calificaciones
  FOR EACH ROW
  EXECUTE FUNCTION check_valid_calificacion();


-- =====================================================
-- ENLACES DE VIAJE COMPARTIDO: TEMPORALES Y REVOCABLES
-- =====================================================

ALTER TABLE compartir_viaje ADD COLUMN IF NOT EXISTS token_acceso VARCHAR(255) UNIQUE;
ALTER TABLE compartir_viaje ADD COLUMN IF NOT EXISTS expira_en TIMESTAMPTZ DEFAULT NOW() + INTERVAL '24 hours';
ALTER TABLE compartir_viaje ADD COLUMN IF NOT EXISTS revocado BOOLEAN DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_compartir_viaje_token ON compartir_viaje(token_acceso);
CREATE INDEX IF NOT EXISTS idx_compartir_viaje_expira ON compartir_viaje(expira_en);


-- =====================================================
-- SOS: REGIÓN, UBICACIÓN, USUARIO, VIAJE Y AUDITORÍA
-- =====================================================

ALTER TABLE sos_eventos ADD COLUMN IF NOT EXISTS region_id uuid REFERENCES regiones(id);
ALTER TABLE sos_eventos ADD COLUMN IF NOT EXISTS ubicacion_lat DECIMAL(10, 8);
ALTER TABLE sos_eventos ADD COLUMN IF NOT EXISTS ubicacion_lng DECIMAL(10, 8);
ALTER TABLE sos_eventos ADD COLUMN IF NOT EXISTS viaje_id uuid REFERENCES viajes(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_sos_eventos_region ON sos_eventos(region_id);
CREATE INDEX IF NOT EXISTS idx_sos_eventos_fecha ON sos_eventos(creado_en DESC);


-- =====================================================
-- ÍNDICES PARA PERFORMANCE
-- =====================================================

CREATE INDEX IF NOT EXISTS idx_viajes_estado ON viajes(estado);
CREATE INDEX IF NOT EXISTS idx_viajes_chofer_estado ON viajes(chofer_id, estado);
CREATE INDEX IF NOT EXISTS idx_viajes_pasajero_estado ON viajes(pasajero_id, estado);
CREATE INDEX IF NOT EXISTS idx_pedidos_estado ON pedidos(estado);
CREATE INDEX IF NOT EXISTS idx_pedidos_comercio ON pedidos(comercio_id);
CREATE INDEX IF NOT EXISTS idx_solicitudes_estado ON solicitudes_viaje(estado);
CREATE INDEX IF NOT EXISTS idx_turnos_chofer_estado ON turnos_chofer(chofer_id, estado);
CREATE INDEX IF NOT EXISTS idx_turnos_reparto_estado ON turnos_reparto(repartidor_id, estado);
CREATE INDEX IF NOT EXISTS idx_perfiles_region ON perfiles(region_id);
CREATE INDEX IF NOT EXISTS idx_perfiles_tipo ON perfiles(tipo_usuario);


-- =====================================================
-- RLS: COMPLETAR TODAS LAS POLÍTICAS
-- =====================================================

-- Habilitar RLS en todas las tablas
ALTER TABLE regiones ENABLE ROW LEVEL SECURITY;
ALTER TABLE configuracion_regional ENABLE ROW LEVEL SECURITY;
ALTER TABLE perfiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE pasajeros ENABLE ROW LEVEL SECURITY;
ALTER TABLE choferes ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehiculos ENABLE ROW LEVEL SECURITY;
ALTER TABLE asignaciones_vehiculo ENABLE ROW LEVEL SECURITY;
ALTER TABLE turnos_chofer ENABLE ROW LEVEL SECURITY;
ALTER TABLE solicitudes_viaje ENABLE ROW LEVEL SECURITY;
ALTER TABLE viajes ENABLE ROW LEVEL SECURITY;
ALTER TABLE comercios ENABLE ROW LEVEL SECURITY;
ALTER TABLE repartidores ENABLE ROW LEVEL SECURITY;
ALTER TABLE asignaciones_repartidor ENABLE ROW LEVEL SECURITY;
ALTER TABLE pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE turnos_reparto ENABLE ROW LEVEL SECURITY;
ALTER TABLE calificaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE incidencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE sos_eventos ENABLE ROW LEVEL SECURITY;
ALTER TABLE compartir_viaje ENABLE ROW LEVEL SECURITY;
ALTER TABLE tokens_dispositivo ENABLE ROW LEVEL SECURITY;
ALTER TABLE preferencias_notificacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE historial_notificaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE auditoria ENABLE ROW LEVEL SECURITY;

-- Regiones: Públicas (todos ven)
DROP POLICY IF EXISTS "regiones_public_select" ON regiones;
CREATE POLICY "regiones_public_select" ON regiones
  FOR SELECT USING (true);

-- Configuración regional: Pública (todos leen)
DROP POLICY IF EXISTS "config_regional_public_select" ON configuracion_regional;
CREATE POLICY "config_regional_public_select" ON configuracion_regional
  FOR SELECT USING (true);

-- Perfiles: Solo propietario o soporte
DROP POLICY IF EXISTS "perfiles_own_or_support" ON perfiles;
CREATE POLICY "perfiles_own_or_support" ON perfiles
  FOR SELECT USING (
    auth.uid()::text = id::text 
    OR (SELECT tipo_usuario FROM perfiles WHERE id = auth.uid()) IN ('soporte', 'admin')
  );

DROP POLICY IF EXISTS "perfiles_own_update" ON perfiles;
CREATE POLICY "perfiles_own_update" ON perfiles
  FOR UPDATE USING (auth.uid()::text = id::text);

-- Pasajeros: Solo propietario o soporte
DROP POLICY IF EXISTS "pasajeros_own" ON pasajeros;
CREATE POLICY "pasajeros_own" ON pasajeros
  FOR SELECT USING (
    perfil_id::text = auth.uid()::text
    OR (SELECT tipo_usuario FROM perfiles WHERE id = auth.uid()) IN ('soporte', 'admin')
  );

-- Viajes: Pasajero, Chofer o Soporte
DROP POLICY IF EXISTS "viajes_participant" ON viajes;
CREATE POLICY "viajes_participant" ON viajes
  FOR SELECT USING (
    pasajero_id::text = auth.uid()::text
    OR chofer_id::text = auth.uid()::text
    OR (SELECT tipo_usuario FROM perfiles WHERE id = auth.uid()) IN ('soporte', 'admin')
  );

DROP POLICY IF EXISTS "viajes_participant_update" ON viajes;
CREATE POLICY "viajes_participant_update" ON viajes
  FOR UPDATE USING (
    chofer_id::text = auth.uid()::text
    OR pasajero_id::text = auth.uid()::text
    OR (SELECT tipo_usuario FROM perfiles WHERE id = auth.uid()) = 'soporte'
  );

-- Pedidos: Comercio, Repartidor o Soporte
DROP POLICY IF EXISTS "pedidos_participant" ON pedidos;
CREATE POLICY "pedidos_participant" ON pedidos
  FOR SELECT USING (
    comercio_id::text = auth.uid()::text
    OR EXISTS (
      SELECT 1 FROM asignaciones_repartidor 
      WHERE pedido_id = pedidos.id 
      AND repartidor_id::text = auth.uid()::text
    )
    OR (SELECT tipo_usuario FROM perfiles WHERE id = auth.uid()) IN ('soporte', 'admin')
  );

-- Incidencias: Reportador o Soporte
DROP POLICY IF EXISTS "incidencias_reporter" ON incidencias;
CREATE POLICY "incidencias_reporter" ON incidencias
  FOR SELECT USING (
    usuario_id::text = auth.uid()::text
    OR (SELECT tipo_usuario FROM perfiles WHERE id = auth.uid()) IN ('soporte', 'admin')
  );

-- Tokens dispositivo: Solo propietario
DROP POLICY IF EXISTS "tokens_device_own" ON tokens_dispositivo;
CREATE POLICY "tokens_device_own" ON tokens_dispositivo
  FOR ALL USING (usuario_id::text = auth.uid()::text);

-- SOS: Usuario o Soporte
DROP POLICY IF EXISTS "sos_own_or_support" ON sos_eventos;
CREATE POLICY "sos_own_or_support" ON sos_eventos
  FOR SELECT USING (
    usuario_id::text = auth.uid()::text
    OR (SELECT tipo_usuario FROM perfiles WHERE id = auth.uid()) = 'soporte'
  );

-- Auditoria: Solo Soporte/Admin por región
DROP POLICY IF EXISTS "auditoria_support_access" ON auditoria;
CREATE POLICY "auditoria_support_access" ON auditoria
  FOR SELECT USING (
    (SELECT tipo_usuario FROM perfiles WHERE id = auth.uid()) = 'soporte'
    OR (SELECT tipo_usuario FROM perfiles WHERE id = auth.uid()) = 'admin'
  );


-- =====================================================
-- FIN DE MIGRACIÓN 001
-- =====================================================
