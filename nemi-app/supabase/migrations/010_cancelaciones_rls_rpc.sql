-- Migración 010: Tabla Cancelaciones con RLS y RPC Transaccional
-- Crea la estructura y funciones para gestionar cancelaciones con regla de pausa

-- =====================================================
-- CREAR TABLA CANCELACIONES
-- =====================================================

CREATE TABLE IF NOT EXISTS cancelaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  usuario_id uuid NOT NULL REFERENCES perfiles(id) ON DELETE CASCADE,
  region_id uuid NOT NULL REFERENCES regiones(id) ON DELETE CASCADE,
  tipo_servicio varchar(20) NOT NULL CHECK (tipo_servicio IN ('viaje', 'pedido')),
  id_servicio uuid NOT NULL,
  motivo varchar(255) NOT NULL,
  atribuible boolean NOT NULL DEFAULT true,
  revertida boolean NOT NULL DEFAULT false,
  numero_en_30d integer NOT NULL DEFAULT 1,
  nivel varchar(20) NOT NULL CHECK (nivel IN ('aviso', 'advertencia', 'pausa', 'error')),
  idempotency_key varchar(255) UNIQUE,
  pausa_desde timestamp with time zone,
  pausa_hasta timestamp with time zone,
  creado_en timestamp with time zone NOT NULL DEFAULT (now() AT TIME ZONE 'UTC'),
  actualizado_en timestamp with time zone NOT NULL DEFAULT (now() AT TIME ZONE 'UTC')
);

-- Índices
CREATE INDEX idx_cancelaciones_usuario_fecha ON cancelaciones(usuario_id, creado_en DESC);
CREATE INDEX idx_cancelaciones_region_fecha ON cancelaciones(region_id, creado_en DESC);
CREATE INDEX idx_cancelaciones_idempotency ON cancelaciones(idempotency_key) 
  WHERE idempotency_key IS NOT NULL;

-- =====================================================
-- HABILITAR RLS EN TABLA CANCELACIONES
-- =====================================================

ALTER TABLE cancelaciones ENABLE ROW LEVEL SECURITY;

-- =====================================================
-- POLÍTICAS RLS PARA CANCELACIONES
-- =====================================================

-- Usuario puede consultar sus propias cancelaciones
DROP POLICY IF EXISTS "cancelaciones_select_own_or_support" ON cancelaciones;
CREATE POLICY "cancelaciones_select_own_or_support" ON cancelaciones
  FOR SELECT
  USING (
    usuario_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM perfiles p
      WHERE p.id = auth.uid()
      AND p.tipo_usuario IN ('soporte', 'admin')
      AND (
        -- Soporte solo ve cancelaciones de su región o admin ve todo
        p.tipo_usuario = 'admin'
        OR region_id IN (
          SELECT pr.region_id FROM perfiles pr WHERE pr.id = auth.uid()
        )
      )
    )
  );

-- Usuario puede registrar cancelación de su viaje/pedido
DROP POLICY IF EXISTS "cancelaciones_insert_own_service" ON cancelaciones;
CREATE POLICY "cancelaciones_insert_own_service" ON cancelaciones
  FOR INSERT
  WITH CHECK (
    usuario_id = auth.uid()
    AND (
      -- Validar que el usuario es propietario del servicio
      (tipo_servicio = 'viaje' AND EXISTS (
        SELECT 1
        FROM viajes viaje
        JOIN pasajeros pasajero ON pasajero.id = viaje.pasajero_id
        WHERE viaje.id = id_servicio
          AND pasajero.perfil_id = auth.uid()
      ))
      OR
      (tipo_servicio = 'pedido' AND EXISTS (
        SELECT 1
        FROM pedidos pedido
        JOIN comercios comercio ON comercio.id = pedido.comercio_id
        WHERE pedido.id = id_servicio
          AND comercio.perfil_id = auth.uid()
      ))
    )
  );

-- =====================================================
-- ÍNDICES PARA PERFORMANCE
-- =====================================================

DROP INDEX IF EXISTS idx_cancelaciones_usuario_fecha;
CREATE INDEX idx_cancelaciones_usuario_fecha ON cancelaciones(usuario_id, creado_en DESC);

DROP INDEX IF EXISTS idx_cancelaciones_region_fecha;
CREATE INDEX idx_cancelaciones_region_fecha ON cancelaciones(region_id, creado_en DESC);

DROP INDEX IF EXISTS idx_cancelaciones_idempotency;
CREATE UNIQUE INDEX idx_cancelaciones_idempotency ON cancelaciones(idempotency_key) 
  WHERE idempotency_key IS NOT NULL;

-- =====================================================
-- FUNCIÓN PARA VALIDAR PAUSA ACTIVA
-- =====================================================

DROP FUNCTION IF EXISTS has_active_pause_window(uuid);
CREATE FUNCTION has_active_pause_window(p_usuario_id uuid)
RETURNS TABLE (
  pausa_activa boolean,
  pausa_hasta timestamp with time zone,
  dias_restantes integer
) AS $$
DECLARE
  v_pausa_fecha timestamp with time zone;
  v_ahora timestamp with time zone;
BEGIN
  IF p_usuario_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'No puedes consultar la pausa de otro usuario'
      USING ERRCODE = '42501';
  END IF;

  v_ahora := now();
  
  -- Obtener la pausa más reciente (si existe)
  SELECT c.pausa_hasta INTO v_pausa_fecha
  FROM cancelaciones c
  WHERE c.usuario_id = p_usuario_id
    AND c.pausa_desde IS NOT NULL
    AND c.pausa_hasta IS NOT NULL
    AND c.numero_en_30d >= 5
    AND c.revertida = false
  ORDER BY c.creado_en DESC
  LIMIT 1;
  
  pausa_activa := (v_pausa_fecha IS NOT NULL AND v_ahora < v_pausa_fecha);
  pausa_hasta := v_pausa_fecha;
  dias_restantes := CASE
    WHEN pausa_activa THEN EXTRACT(DAY FROM v_pausa_fecha - v_ahora)::integer
    ELSE 0
  END;
  
  RETURN NEXT;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- =====================================================
-- RPC TRANSACCIONAL: CANCELAR SERVICIO
-- =====================================================

DROP FUNCTION IF EXISTS cancel_service(
  uuid, -- id_servicio
  varchar, -- tipo_servicio ('viaje' | 'pedido')
  varchar, -- motivo
  boolean, -- atribuible (default true)
  varchar -- idempotency_key
);

CREATE FUNCTION cancel_service(
  p_id_servicio uuid,
  p_tipo_servicio varchar,
  p_motivo varchar,
  p_atribuible boolean DEFAULT true,
  p_idempotency_key varchar DEFAULT NULL
)
RETURNS TABLE (
  exito boolean,
  numero_cancelacion integer,
  nivel varchar,  -- 'aviso', 'advertencia', 'pausa'
  pausa_activa boolean,
  pausa_hasta timestamp with time zone,
  mensaje varchar
) AS $$
DECLARE
  v_usuario_id uuid;
  v_region_id uuid;
  v_numero_en_30d integer;
  v_nivel varchar;
  v_pausa_fecha timestamp with time zone;
  v_ahora timestamp with time zone;
  v_cancelacion_id uuid;
  v_ya_existe boolean;
BEGIN
  v_ahora := now();
  v_usuario_id := auth.uid();
  
  -- Validar autenticación
  IF v_usuario_id IS NULL THEN
    exito := false;
    numero_cancelacion := 0;
    nivel := 'error';
    pausa_activa := false;
    mensaje := 'No autenticado';
    RETURN NEXT;
    RETURN;
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(v_usuario_id::text)::bigint);
  
  -- Validar idempotencia
  IF p_idempotency_key IS NOT NULL THEN
    SELECT c.id INTO v_cancelacion_id
    FROM cancelaciones c
    WHERE c.idempotency_key = p_idempotency_key
      AND c.usuario_id = v_usuario_id
      AND c.tipo_servicio = p_tipo_servicio
      AND c.id_servicio = p_id_servicio
    LIMIT 1;
    
    IF v_cancelacion_id IS NOT NULL THEN
      v_ya_existe := true;
    END IF;
  END IF;
  
  -- Si ya existe y es idempotent, retornar sin error
  IF v_ya_existe THEN
    SELECT c.numero_en_30d, 
           CASE 
             WHEN c.numero_en_30d <= 3 THEN 'aviso'
             WHEN c.numero_en_30d = 4 THEN 'advertencia'
             ELSE 'pausa'
           END,
           c.pausa_hasta,
           c.pausa_desde IS NOT NULL AND c.pausa_hasta > v_ahora
    INTO v_numero_en_30d, v_nivel, v_pausa_fecha, pausa_activa
    FROM cancelaciones c
    WHERE c.id = v_cancelacion_id;
    
    exito := true;
    numero_cancelacion := v_numero_en_30d;
    nivel := v_nivel;
    pausa_hasta := v_pausa_fecha;
    mensaje := 'Cancelación registrada (idempotente)';
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT c.pausa_hasta INTO v_pausa_fecha
  FROM cancelaciones c
  WHERE c.usuario_id = v_usuario_id
    AND c.pausa_desde IS NOT NULL
    AND c.pausa_hasta > v_ahora
    AND c.revertida = false
  ORDER BY c.creado_en DESC
  LIMIT 1;

  IF v_pausa_fecha IS NOT NULL THEN
    exito := false;
    numero_cancelacion := 0;
    nivel := 'error';
    pausa_activa := true;
    pausa_hasta := v_pausa_fecha;
    mensaje := 'Cuenta en pausa temporal';
    RETURN NEXT;
    RETURN;
  END IF;
  
  -- Validar pertenencia al servicio
  IF p_tipo_servicio = 'viaje' THEN
    SELECT perfil.region_id INTO v_region_id
    FROM viajes viaje
    JOIN pasajeros pasajero ON pasajero.id = viaje.pasajero_id
    JOIN perfiles perfil ON perfil.id = pasajero.perfil_id
    WHERE viaje.id = p_id_servicio
      AND pasajero.perfil_id = v_usuario_id
    FOR UPDATE OF viaje;
  ELSIF p_tipo_servicio = 'pedido' THEN
    SELECT perfil.region_id INTO v_region_id
    FROM pedidos pedido
    JOIN comercios comercio ON comercio.id = pedido.comercio_id
    JOIN perfiles perfil ON perfil.id = comercio.perfil_id
    WHERE pedido.id = p_id_servicio
      AND comercio.perfil_id = v_usuario_id
    FOR UPDATE OF pedido;
  ELSE
    exito := false;
    numero_cancelacion := 0;
    nivel := 'error';
    pausa_activa := false;
    mensaje := 'Tipo de servicio inválido';
    RETURN NEXT;
    RETURN;
  END IF;
  
  IF v_region_id IS NULL THEN
    exito := false;
    numero_cancelacion := 0;
    nivel := 'error';
    pausa_activa := false;
    mensaje := 'Servicio no encontrado o sin permisos';
    RETURN NEXT;
    RETURN;
  END IF;
  
  -- Contar cancelaciones atribuibles en ventana de 30 días
  SELECT COUNT(*) INTO v_numero_en_30d
  FROM cancelaciones c
  WHERE c.usuario_id = v_usuario_id
    AND c.atribuible = true
    AND c.revertida = false
    AND c.creado_en >= v_ahora - INTERVAL '30 days';
  IF p_atribuible THEN
    v_numero_en_30d := v_numero_en_30d + 1;
  END IF;
  
  -- Determinar nivel
  v_nivel := CASE
    WHEN v_numero_en_30d <= 3 THEN 'aviso'
    WHEN v_numero_en_30d = 4 THEN 'advertencia'
    ELSE 'pausa'
  END;
  
  -- Registrar cancelación
  INSERT INTO cancelaciones (
    usuario_id,
    region_id,
    tipo_servicio,
    id_servicio,
    motivo,
    atribuible,
    revertida,
    numero_en_30d,
    nivel,
    idempotency_key,
    pausa_desde,
    pausa_hasta,
    creado_en,
    actualizado_en
  ) VALUES (
    v_usuario_id,
    v_region_id,
    p_tipo_servicio,
    p_id_servicio,
    p_motivo,
    p_atribuible,
    false,
    v_numero_en_30d,
    v_nivel,
    p_idempotency_key,
    CASE WHEN v_numero_en_30d >= 5 THEN v_ahora ELSE NULL END,
    CASE WHEN v_numero_en_30d >= 5 THEN v_ahora + INTERVAL '24 hours' ELSE NULL END,
    v_ahora,
    v_ahora
  )
  RETURNING id INTO v_cancelacion_id;
  
  -- Actualizar estado del servicio
  IF p_tipo_servicio = 'viaje' THEN
    UPDATE viajes
    SET estado = 'cancelado',
        razon_cancelacion = p_motivo,
        quien_cancelo = 'pasajero',
        actualizado_en = v_ahora
    WHERE id = p_id_servicio AND estado NOT IN ('cancelado', 'completado');
  ELSIF p_tipo_servicio = 'pedido' THEN
    UPDATE pedidos
    SET estado = 'cancelado', actualizado_en = v_ahora
    WHERE id = p_id_servicio AND estado NOT IN ('cancelado', 'entregado');
  END IF;
  
  -- Retornar resultado
  exito := true;
  numero_cancelacion := v_numero_en_30d;
  nivel := v_nivel;
  pausa_activa := (v_nivel = 'pausa');
  pausa_hasta := CASE WHEN v_nivel = 'pausa' THEN v_ahora + INTERVAL '24 hours' ELSE NULL END;
  mensaje := 'Cancelación registrada como ' || v_nivel;
  
  RETURN NEXT;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- =====================================================
-- GRANT PERMISOS A USUARIOS AUTENTICADOS
-- =====================================================

REVOKE ALL ON FUNCTION cancel_service(uuid, varchar, varchar, boolean, varchar) FROM PUBLIC;
REVOKE ALL ON FUNCTION has_active_pause_window(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cancel_service(uuid, varchar, varchar, boolean, varchar) TO authenticated;
GRANT EXECUTE ON FUNCTION has_active_pause_window(uuid) TO authenticated;
