-- NEMI - MIGRATION 004: ROW LEVEL SECURITY (RLS) COMPLETO
-- Implementa políticas explícitas por rol, tabla y operación
-- Ejecutado después de migraciones base (000, 001, 002, 003)

-- =====================================================
-- HABILITAR RLS EN TODAS LAS TABLAS
-- =====================================================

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

-- =====================================================
-- REGIONES: PÚBLICO LECTURA (todos ven)
-- =====================================================

DROP POLICY IF EXISTS "regiones_select_public" ON regiones;
CREATE POLICY "regiones_select_public" ON regiones
  FOR SELECT
  USING (true);

-- INSERT/UPDATE/DELETE solo admin (via service_role)
DROP POLICY IF EXISTS "regiones_insert_admin" ON regiones;
CREATE POLICY "regiones_insert_admin" ON regiones
  FOR INSERT
  WITH CHECK (false);

-- =====================================================
-- CONFIGURACION REGIONAL: PÚBLICO LECTURA
-- =====================================================

DROP POLICY IF EXISTS "config_regional_select_public" ON configuracion_regional;
CREATE POLICY "config_regional_select_public" ON configuracion_regional
  FOR SELECT
  USING (true);

-- INSERT/UPDATE/DELETE solo admin
DROP POLICY IF EXISTS "config_regional_write_admin" ON configuracion_regional;
CREATE POLICY "config_regional_write_admin" ON configuracion_regional
  FOR INSERT
  WITH CHECK (false);

-- =====================================================
-- PERFILES: SOLO PROPIETARIO O SOPORTE
-- =====================================================

DROP POLICY IF EXISTS "perfiles_select_own_or_support" ON perfiles;
CREATE POLICY "perfiles_select_own_or_support" ON perfiles
  FOR SELECT
  USING (
    auth.uid() = id
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

DROP POLICY IF EXISTS "perfiles_update_own" ON perfiles;
CREATE POLICY "perfiles_update_own" ON perfiles
  FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND tipo_usuario = (SELECT tipo_usuario FROM perfiles WHERE id = auth.uid())
  );

DROP POLICY IF EXISTS "perfiles_delete_admin" ON perfiles;
CREATE POLICY "perfiles_delete_admin" ON perfiles
  FOR DELETE
  USING (false);

-- =====================================================
-- PASAJEROS: SOLO PROPIETARIO O SOPORTE
-- =====================================================

DROP POLICY IF EXISTS "pasajeros_select_own_or_support" ON pasajeros;
CREATE POLICY "pasajeros_select_own_or_support" ON pasajeros
  FOR SELECT
  USING (
    perfil_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

DROP POLICY IF EXISTS "pasajeros_update_own" ON pasajeros;
CREATE POLICY "pasajeros_update_own" ON pasajeros
  FOR UPDATE
  USING (perfil_id = auth.uid())
  WITH CHECK (perfil_id = auth.uid());

-- =====================================================
-- CHOFERES: SOLO PROPIETARIO O SOPORTE
-- =====================================================

DROP POLICY IF EXISTS "choferes_select_own_or_support" ON choferes;
CREATE POLICY "choferes_select_own_or_support" ON choferes
  FOR SELECT
  USING (
    perfil_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

DROP POLICY IF EXISTS "choferes_update_own" ON choferes;
CREATE POLICY "choferes_update_own" ON choferes
  FOR UPDATE
  USING (perfil_id = auth.uid())
  WITH CHECK (perfil_id = auth.uid());

-- =====================================================
-- COMERCIOS: SOLO PROPIETARIO O SOPORTE
-- =====================================================

DROP POLICY IF EXISTS "comercios_select_own_or_support" ON comercios;
CREATE POLICY "comercios_select_own_or_support" ON comercios
  FOR SELECT
  USING (
    perfil_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

DROP POLICY IF EXISTS "comercios_update_own" ON comercios;
CREATE POLICY "comercios_update_own" ON comercios
  FOR UPDATE
  USING (perfil_id = auth.uid())
  WITH CHECK (perfil_id = auth.uid());

-- =====================================================
-- REPARTIDORES: SOLO PROPIETARIO O SOPORTE
-- =====================================================

DROP POLICY IF EXISTS "repartidores_select_own_or_support" ON repartidores;
CREATE POLICY "repartidores_select_own_or_support" ON repartidores
  FOR SELECT
  USING (
    perfil_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

DROP POLICY IF EXISTS "repartidores_update_own" ON repartidores;
CREATE POLICY "repartidores_update_own" ON repartidores
  FOR UPDATE
  USING (perfil_id = auth.uid())
  WITH CHECK (perfil_id = auth.uid());

-- =====================================================
-- VEHICULOS: SOLO PROPIETARIOS O SOPORTE
-- =====================================================

DROP POLICY IF EXISTS "vehiculos_select_owner_or_support" ON vehiculos;
CREATE POLICY "vehiculos_select_owner_or_support" ON vehiculos
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM asignaciones_vehiculo av
      WHERE av.vehiculo_id = vehiculos.id
      AND av.chofer_id IN (SELECT id FROM choferes WHERE perfil_id = auth.uid())
    )
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

-- =====================================================
-- TURNOS CHOFER: SOLO PROPIETARIO O SOPORTE
-- =====================================================

DROP POLICY IF EXISTS "turnos_chofer_select_own_or_support" ON turnos_chofer;
CREATE POLICY "turnos_chofer_select_own_or_support" ON turnos_chofer
  FOR SELECT
  USING (
    chofer_id IN (SELECT id FROM choferes WHERE perfil_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

DROP POLICY IF EXISTS "turnos_chofer_insert_own" ON turnos_chofer;
CREATE POLICY "turnos_chofer_insert_own" ON turnos_chofer
  FOR INSERT
  WITH CHECK (
    chofer_id IN (SELECT id FROM choferes WHERE perfil_id = auth.uid())
  );

DROP POLICY IF EXISTS "turnos_chofer_update_own" ON turnos_chofer;
CREATE POLICY "turnos_chofer_update_own" ON turnos_chofer
  FOR UPDATE
  USING (chofer_id IN (SELECT id FROM choferes WHERE perfil_id = auth.uid()))
  WITH CHECK (chofer_id IN (SELECT id FROM choferes WHERE perfil_id = auth.uid()));

-- =====================================================
-- SOLICITUDES VIAJE: SOLO PROPIETARIO O SOPORTE
-- =====================================================

DROP POLICY IF EXISTS "solicitudes_viaje_select_own_or_support" ON solicitudes_viaje;
CREATE POLICY "solicitudes_viaje_select_own_or_support" ON solicitudes_viaje
  FOR SELECT
  USING (
    pasajero_id IN (SELECT id FROM pasajeros WHERE perfil_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

DROP POLICY IF EXISTS "solicitudes_viaje_insert_own" ON solicitudes_viaje;
CREATE POLICY "solicitudes_viaje_insert_own" ON solicitudes_viaje
  FOR INSERT
  WITH CHECK (
    pasajero_id IN (SELECT id FROM pasajeros WHERE perfil_id = auth.uid())
  );

DROP POLICY IF EXISTS "solicitudes_viaje_update_own_cancel_only" ON solicitudes_viaje;
CREATE POLICY "solicitudes_viaje_update_own_cancel_only" ON solicitudes_viaje
  FOR UPDATE
  USING (pasajero_id IN (SELECT id FROM pasajeros WHERE perfil_id = auth.uid()))
  WITH CHECK (
    pasajero_id IN (SELECT id FROM pasajeros WHERE perfil_id = auth.uid())
    AND estado IN ('cancelada')
  );

-- =====================================================
-- VIAJES: PARTICIPANTES O SOPORTE
-- =====================================================

DROP POLICY IF EXISTS "viajes_select_participant_or_support" ON viajes;
CREATE POLICY "viajes_select_participant_or_support" ON viajes
  FOR SELECT
  USING (
    pasajero_id IN (SELECT id FROM pasajeros WHERE perfil_id = auth.uid())
    OR chofer_id IN (SELECT id FROM choferes WHERE perfil_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

DROP POLICY IF EXISTS "viajes_insert_chofer_only" ON viajes;
CREATE POLICY "viajes_insert_chofer_only" ON viajes
  FOR INSERT
  WITH CHECK (
    chofer_id IN (SELECT id FROM choferes WHERE perfil_id = auth.uid())
  );

DROP POLICY IF EXISTS "viajes_update_participant_or_support" ON viajes;
CREATE POLICY "viajes_update_participant_or_support" ON viajes
  FOR UPDATE
  USING (
    chofer_id IN (SELECT id FROM choferes WHERE perfil_id = auth.uid())
    OR pasajero_id IN (SELECT id FROM pasajeros WHERE perfil_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  )
  WITH CHECK (true);

-- =====================================================
-- PEDIDOS: COMERCIO, REPARTIDOR O SOPORTE
-- =====================================================

DROP POLICY IF EXISTS "pedidos_select_related_or_support" ON pedidos;
CREATE POLICY "pedidos_select_related_or_support" ON pedidos
  FOR SELECT
  USING (
    comercio_id IN (SELECT id FROM comercios WHERE perfil_id = auth.uid())
    OR repartidor_id IN (SELECT id FROM repartidores WHERE perfil_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

DROP POLICY IF EXISTS "pedidos_insert_comercio_only" ON pedidos;
CREATE POLICY "pedidos_insert_comercio_only" ON pedidos
  FOR INSERT
  WITH CHECK (
    comercio_id IN (SELECT id FROM comercios WHERE perfil_id = auth.uid())
  );

DROP POLICY IF EXISTS "pedidos_update_participant_or_support" ON pedidos;
CREATE POLICY "pedidos_update_participant_or_support" ON pedidos
  FOR UPDATE
  USING (
    comercio_id IN (SELECT id FROM comercios WHERE perfil_id = auth.uid())
    OR repartidor_id IN (SELECT id FROM repartidores WHERE perfil_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  )
  WITH CHECK (true);

-- =====================================================
-- TURNOS REPARTO: SOLO PROPIETARIO O SOPORTE
-- =====================================================

DROP POLICY IF EXISTS "turnos_reparto_select_own_or_support" ON turnos_reparto;
CREATE POLICY "turnos_reparto_select_own_or_support" ON turnos_reparto
  FOR SELECT
  USING (
    repartidor_id IN (SELECT id FROM repartidores WHERE perfil_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

DROP POLICY IF EXISTS "turnos_reparto_insert_own" ON turnos_reparto;
CREATE POLICY "turnos_reparto_insert_own" ON turnos_reparto
  FOR INSERT
  WITH CHECK (
    repartidor_id IN (SELECT id FROM repartidores WHERE perfil_id = auth.uid())
  );

DROP POLICY IF EXISTS "turnos_reparto_update_own" ON turnos_reparto;
CREATE POLICY "turnos_reparto_update_own" ON turnos_reparto
  FOR UPDATE
  USING (repartidor_id IN (SELECT id FROM repartidores WHERE perfil_id = auth.uid()))
  WITH CHECK (repartidor_id IN (SELECT id FROM repartidores WHERE perfil_id = auth.uid()));

-- =====================================================
-- CALIFICACIONES: PARTICIPANTES O SOPORTE
-- =====================================================

DROP POLICY IF EXISTS "calificaciones_select_participant_or_support" ON calificaciones;
CREATE POLICY "calificaciones_select_participant_or_support" ON calificaciones
  FOR SELECT
  USING (
    origen_id = auth.uid()
    OR destino_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

DROP POLICY IF EXISTS "calificaciones_insert_own_only" ON calificaciones;
CREATE POLICY "calificaciones_insert_own_only" ON calificaciones
  FOR INSERT
  WITH CHECK (origen_id = auth.uid());

-- =====================================================
-- INCIDENCIAS: REPORTADOR O SOPORTE REGION
-- =====================================================

DROP POLICY IF EXISTS "incidencias_select_reporter_or_support" ON incidencias;
CREATE POLICY "incidencias_select_reporter_or_support" ON incidencias
  FOR SELECT
  USING (
    origen_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

DROP POLICY IF EXISTS "incidencias_insert_own" ON incidencias;
CREATE POLICY "incidencias_insert_own" ON incidencias
  FOR INSERT
  WITH CHECK (origen_id = auth.uid());

DROP POLICY IF EXISTS "incidencias_update_support_only" ON incidencias;
CREATE POLICY "incidencias_update_support_only" ON incidencias
  FOR UPDATE
  USING (
    EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  )
  WITH CHECK (true);

-- =====================================================
-- SOS EVENTOS: USUARIO O SOPORTE REGION
-- =====================================================

DROP POLICY IF EXISTS "sos_eventos_select_own_or_support" ON sos_eventos;
CREATE POLICY "sos_eventos_select_own_or_support" ON sos_eventos
  FOR SELECT
  USING (
    origen_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

DROP POLICY IF EXISTS "sos_eventos_insert_own" ON sos_eventos;
CREATE POLICY "sos_eventos_insert_own" ON sos_eventos
  FOR INSERT
  WITH CHECK (origen_id = auth.uid());

-- =====================================================
-- COMPARTIR VIAJE: PROPIETARIO O INVITADO CON TOKEN
-- =====================================================

DROP POLICY IF EXISTS "compartir_viaje_select_owner_or_support" ON compartir_viaje;
CREATE POLICY "compartir_viaje_select_owner_or_support" ON compartir_viaje
  FOR SELECT
  USING (
    pasajero_id IN (SELECT id FROM pasajeros WHERE perfil_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

DROP POLICY IF EXISTS "compartir_viaje_insert_owner" ON compartir_viaje;
CREATE POLICY "compartir_viaje_insert_owner" ON compartir_viaje
  FOR INSERT
  WITH CHECK (
    pasajero_id IN (SELECT id FROM pasajeros WHERE perfil_id = auth.uid())
  );

-- =====================================================
-- TOKENS DISPOSITIVO: SOLO PROPIETARIO
-- =====================================================

DROP POLICY IF EXISTS "tokens_dispositivo_select_own" ON tokens_dispositivo;
CREATE POLICY "tokens_dispositivo_select_own" ON tokens_dispositivo
  FOR SELECT
  USING (perfil_id = auth.uid());

DROP POLICY IF EXISTS "tokens_dispositivo_insert_own" ON tokens_dispositivo;
CREATE POLICY "tokens_dispositivo_insert_own" ON tokens_dispositivo
  FOR INSERT
  WITH CHECK (perfil_id = auth.uid());

DROP POLICY IF EXISTS "tokens_dispositivo_delete_own" ON tokens_dispositivo;
CREATE POLICY "tokens_dispositivo_delete_own" ON tokens_dispositivo
  FOR DELETE
  USING (perfil_id = auth.uid());

-- =====================================================
-- PREFERENCIAS NOTIFICACION: SOLO PROPIETARIO
-- =====================================================

DROP POLICY IF EXISTS "preferencias_notificacion_select_own" ON preferencias_notificacion;
CREATE POLICY "preferencias_notificacion_select_own" ON preferencias_notificacion
  FOR SELECT
  USING (perfil_id = auth.uid());

DROP POLICY IF EXISTS "preferencias_notificacion_upsert_own" ON preferencias_notificacion;
CREATE POLICY "preferencias_notificacion_upsert_own" ON preferencias_notificacion
  FOR INSERT
  WITH CHECK (perfil_id = auth.uid());

DROP POLICY IF EXISTS "preferencias_notificacion_update_own" ON preferencias_notificacion;
CREATE POLICY "preferencias_notificacion_update_own" ON preferencias_notificacion
  FOR UPDATE
  USING (perfil_id = auth.uid())
  WITH CHECK (perfil_id = auth.uid());

-- =====================================================
-- HISTORIAL NOTIFICACIONES: SOLO PROPIETARIO
-- =====================================================

DROP POLICY IF EXISTS "historial_notificaciones_select_own" ON historial_notificaciones;
CREATE POLICY "historial_notificaciones_select_own" ON historial_notificaciones
  FOR SELECT
  USING (perfil_id = auth.uid());

DROP POLICY IF EXISTS "historial_notificaciones_insert_system" ON historial_notificaciones;
CREATE POLICY "historial_notificaciones_insert_system" ON historial_notificaciones
  FOR INSERT
  WITH CHECK (false);

-- =====================================================
-- AUDITORIA: SOLO SOPORTE REGION O ADMIN
-- =====================================================

DROP POLICY IF EXISTS "auditoria_select_support_or_admin" ON auditoria;
CREATE POLICY "auditoria_select_support_or_admin" ON auditoria
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

-- =====================================================
-- FIN DE MIGRACIÓN 004
-- =====================================================
