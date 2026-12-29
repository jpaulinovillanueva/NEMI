ALTER TABLE public.turnos_chofer
  ADD COLUMN IF NOT EXISTS acepta_pasajeros boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS acepta_mandados boolean NOT NULL DEFAULT false;

ALTER TABLE public.turnos_chofer
  DROP CONSTRAINT IF EXISTS turnos_chofer_tipo_servicio_check,
  ADD CONSTRAINT turnos_chofer_tipo_servicio_check
    CHECK (acepta_pasajeros OR acepta_mandados);

CREATE TABLE public.configuracion_mandados_regional (
  region_id uuid PRIMARY KEY REFERENCES public.regiones(id) ON DELETE RESTRICT,
  permitir_mandados boolean NOT NULL DEFAULT false,
  permitir_compra_adelanto boolean NOT NULL DEFAULT false,
  permitir_compra_chofer boolean NOT NULL DEFAULT false,
  permitir_transferencia_comercio boolean NOT NULL DEFAULT false,
  monto_maximo_compra_chofer numeric(10, 2) NOT NULL DEFAULT 500
    CHECK (monto_maximo_compra_chofer >= 0),
  actualizado_en timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.configuracion_mandados_regional (
  region_id, permitir_mandados, permitir_compra_adelanto,
  permitir_compra_chofer, permitir_transferencia_comercio,
  monto_maximo_compra_chofer
)
SELECT region.id, true, true, true, true, 500
FROM public.regiones AS region
WHERE region.activo AND region.operativa
ON CONFLICT (region_id) DO NOTHING;

ALTER TABLE public.configuracion_mandados_regional ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.configuracion_mandados_regional FROM PUBLIC, anon, authenticated;

CREATE TABLE public.mandados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  region_id uuid NOT NULL REFERENCES public.regiones(id) ON DELETE RESTRICT,
  cliente_id uuid NOT NULL REFERENCES public.perfiles(id) ON DELETE RESTRICT,
  chofer_id uuid REFERENCES public.choferes(id) ON DELETE RESTRICT,
  chofer_propuesto_id uuid REFERENCES public.choferes(id) ON DELETE RESTRICT,
  vehiculo_id uuid REFERENCES public.vehiculos(id) ON DELETE RESTRICT,
  turno_id uuid REFERENCES public.turnos_chofer(id) ON DELETE RESTRICT,
  vehiculo_propuesto_id uuid REFERENCES public.vehiculos(id) ON DELETE RESTRICT,
  turno_propuesto_id uuid REFERENCES public.turnos_chofer(id) ON DELETE RESTRICT,
  tipo_mandado text NOT NULL CHECK (
    tipo_mandado IN ('solo_llevar', 'compra_adelanto', 'compra_chofer')
  ),
  CONSTRAINT mandados_fotos_https_check CHECK (
    (foto_carga_url IS NULL OR foto_carga_url ~ '^https://')
    AND (foto_ticket_url IS NULL OR foto_ticket_url ~ '^https://')
    AND (foto_entrega_url IS NULL OR foto_entrega_url ~ '^https://')
  ),
  descripcion varchar(250) NOT NULL CHECK (length(trim(descripcion)) BETWEEN 2 AND 250),
  zona_origen_id uuid NOT NULL,
  origen_lat numeric(10, 8) NOT NULL CHECK (origen_lat BETWEEN -90 AND 90),
  origen_lng numeric(11, 8) NOT NULL CHECK (origen_lng BETWEEN -180 AND 180),
  origen_referencia text NOT NULL CHECK (length(trim(origen_referencia)) BETWEEN 2 AND 500),
  zona_destino_id uuid NOT NULL,
  destino_lat numeric(10, 8) NOT NULL CHECK (destino_lat BETWEEN -90 AND 90),
  destino_lng numeric(11, 8) NOT NULL CHECK (destino_lng BETWEEN -180 AND 180),
  destino_referencia text NOT NULL CHECK (length(trim(destino_referencia)) BETWEEN 2 AND 500),
  comercio_id uuid REFERENCES public.comercios(id) ON DELETE SET NULL,
  comercio_nombre text,
  precio_mandado numeric(10, 2) CHECK (precio_mandado IS NULL OR precio_mandado > 0),
  metodo_pago_mandado text NOT NULL DEFAULT 'efectivo'
    CHECK (metodo_pago_mandado = 'efectivo'),
  pago_mercancia_metodo text NOT NULL CHECK (
    pago_mercancia_metodo IN (
      'no_aplica', 'transferencia_comercio', 'efectivo_adelantado', 'chofer_pone'
    )
  ),
  monto_mercancia_estimado numeric(10, 2)
    CHECK (monto_mercancia_estimado IS NULL OR monto_mercancia_estimado >= 0),
  monto_mercancia_confirmado numeric(10, 2)
    CHECK (monto_mercancia_confirmado IS NULL OR monto_mercancia_confirmado >= 0),
  monto_adelantado numeric(10, 2)
    CHECK (monto_adelantado IS NULL OR monto_adelantado >= 0),
  cambio_entregado numeric(10, 2) NOT NULL DEFAULT 0 CHECK (cambio_entregado >= 0),
  pago_mercancia_estado text NOT NULL CHECK (
    pago_mercancia_estado IN (
      'no_aplica', 'pendiente', 'declarado_por_cliente',
      'confirmado_por_comercio', 'recibido_por_chofer', 'pagado_al_entregar'
    )
  ),
  pago_mandado_estado text NOT NULL DEFAULT 'pendiente'
    CHECK (pago_mandado_estado IN ('pendiente', 'pagado', 'no_pagado')),
  compra_estado text NOT NULL CHECK (
    compra_estado IN ('no_aplica', 'por_comprar', 'esperando_confirmacion', 'comprado')
  ),
  estado text NOT NULL DEFAULT 'solicitado' CHECK (
    estado IN (
      'solicitado', 'precio_propuesto', 'aceptado', 'recogido',
      'en_camino', 'entregado', 'cancelado', 'rechazado'
    )
  ),
  foto_carga_url text,
  foto_ticket_url text,
  foto_entrega_url text,
  motivo_pago_pendiente text,
  idempotency_key text NOT NULL CHECK (length(trim(idempotency_key)) BETWEEN 1 AND 160),
  solicitado_en timestamptz NOT NULL DEFAULT now(),
  precio_propuesto_en timestamptz,
  aceptado_en timestamptz,
  transferencia_confirmada_en timestamptz,
  adelanto_recibido_en timestamptz,
  monto_compra_confirmado_en timestamptz,
  compra_confirmada_en timestamptz,
  mercancia_confirmada_chofer_en timestamptz,
  recogido_en timestamptz,
  en_camino_en timestamptz,
  entregado_en timestamptz,
  cancelado_en timestamptz,
  cancelado_por uuid REFERENCES public.perfiles(id) ON DELETE RESTRICT,
  motivo_cancelacion text,
  motivo_rechazo text,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT mandados_zona_origen_region_fk
    FOREIGN KEY (zona_origen_id, region_id)
    REFERENCES public.zonas(id, region_id) ON DELETE RESTRICT,
  CONSTRAINT mandados_zona_destino_region_fk
    FOREIGN KEY (zona_destino_id, region_id)
    REFERENCES public.zonas(id, region_id) ON DELETE RESTRICT,
  CONSTRAINT mandados_pago_tipo_check CHECK (
    (tipo_mandado = 'solo_llevar'
      AND pago_mercancia_metodo = 'no_aplica'
      AND pago_mercancia_estado = 'no_aplica'
      AND compra_estado = 'no_aplica'
      AND monto_mercancia_estimado IS NULL)
    OR
    (tipo_mandado = 'compra_adelanto'
      AND pago_mercancia_metodo IN ('transferencia_comercio', 'efectivo_adelantado')
      AND pago_mercancia_estado <> 'no_aplica'
      AND compra_estado <> 'no_aplica'
      AND monto_mercancia_estimado IS NOT NULL)
    OR
    (tipo_mandado = 'compra_chofer'
      AND pago_mercancia_metodo = 'chofer_pone'
      AND pago_mercancia_estado <> 'no_aplica'
      AND compra_estado <> 'no_aplica'
      AND monto_mercancia_estimado IS NOT NULL)
  ),
  CONSTRAINT mandados_estado_fechas_check CHECK (
    (estado <> 'cancelado' OR (cancelado_en IS NOT NULL AND cancelado_por IS NOT NULL
      AND motivo_cancelacion IS NOT NULL))
    AND (estado <> 'rechazado' OR motivo_rechazo IS NOT NULL)
    AND (estado <> 'entregado' OR entregado_en IS NOT NULL)
  ),
  CONSTRAINT mandados_aceptacion_asignacion_check CHECK (
    (estado NOT IN ('aceptado', 'recogido', 'en_camino', 'entregado')
      OR (chofer_id IS NOT NULL AND vehiculo_id IS NOT NULL AND turno_id IS NOT NULL))
  ),
  CONSTRAINT mandados_precio_confirmado_check CHECK (
    (estado NOT IN ('aceptado', 'recogido', 'en_camino', 'entregado')
      OR (precio_mandado IS NOT NULL AND aceptado_en IS NOT NULL))
  ),
  CONSTRAINT mandados_compra_entrega_check CHECK (
    (estado NOT IN ('recogido', 'en_camino', 'entregado')
      OR tipo_mandado = 'solo_llevar'
      OR compra_estado = 'comprado')
  ),
  CONSTRAINT mandados_cliente_key_unique UNIQUE (cliente_id, idempotency_key)
);

CREATE INDEX mandados_region_estado_fecha_idx
  ON public.mandados (region_id, estado, solicitado_en DESC);
CREATE INDEX mandados_chofer_estado_fecha_idx
  ON public.mandados (chofer_id, estado, solicitado_en DESC);
CREATE INDEX mandados_cliente_fecha_idx
  ON public.mandados (cliente_id, solicitado_en DESC);
CREATE INDEX mandados_ruta_tipo_pagados_idx
  ON public.mandados (
    region_id, zona_origen_id, zona_destino_id, tipo_mandado, precio_mandado
  )
  WHERE estado = 'entregado' AND pago_mandado_estado = 'pagado';

ALTER TABLE public.mandados ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.mandados FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.mandados TO authenticated;

CREATE POLICY mandados_select_participant_or_regional_support
  ON public.mandados
  FOR SELECT TO authenticated
  USING (
    cliente_id = auth.uid()
    OR chofer_id IN (
      SELECT driver.id FROM public.choferes AS driver
      WHERE driver.perfil_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1
      FROM public.perfiles AS profile
      WHERE profile.id = auth.uid()
        AND (
          profile.tipo_usuario = 'admin'
          OR (
            profile.tipo_usuario = 'soporte'
            AND profile.region_id = mandados.region_id
          )
        )
    )
  );

CREATE OR REPLACE FUNCTION public.obtener_config_mandados_region(p_region_id uuid)
RETURNS TABLE (
  permitir_mandados boolean,
  permitir_compra_adelanto boolean,
  permitir_compra_chofer boolean,
  permitir_transferencia_comercio boolean,
  monto_maximo_compra_chofer numeric
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.perfiles AS profile
    WHERE profile.id = auth.uid()
      AND profile.region_id = p_region_id
      AND profile.tipo_usuario IN ('pasajero', 'chofer')
  ) THEN
    RAISE EXCEPTION 'No tienes acceso a la configuración de mandados de esta región'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT config.permitir_mandados, config.permitir_compra_adelanto,
    config.permitir_compra_chofer, config.permitir_transferencia_comercio,
    config.monto_maximo_compra_chofer
  FROM public.configuracion_mandados_regional AS config
  JOIN public.regiones AS region ON region.id = config.region_id
  WHERE config.region_id = p_region_id AND region.activo AND region.operativa;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Los mandados no están configurados para esta región'
      USING ERRCODE = 'P0001';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.listar_comercios_mandados(p_region_id uuid)
RETURNS TABLE (id uuid, nombre text, direccion text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.perfiles AS profile
    WHERE profile.id = auth.uid()
      AND profile.region_id = p_region_id
      AND profile.tipo_usuario = 'pasajero'
  ) THEN
    RAISE EXCEPTION 'No tienes acceso a comercios de esta región'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT commerce.id, commerce.nombre_establecimiento::text, commerce.direccion_local
  FROM public.comercios AS commerce
  JOIN public.perfiles AS profile ON profile.id = commerce.perfil_id
  WHERE profile.region_id = p_region_id
    AND profile.activo
    AND commerce.activo
  ORDER BY commerce.nombre_establecimiento;
END;
$$;

CREATE OR REPLACE FUNCTION public.crear_mandado(
  p_region_id uuid,
  p_zona_origen_id uuid,
  p_zona_destino_id uuid,
  p_origen_lat numeric,
  p_origen_lng numeric,
  p_origen_referencia text,
  p_destino_lat numeric,
  p_destino_lng numeric,
  p_destino_referencia text,
  p_tipo_mandado text,
  p_descripcion text,
  p_pago_mercancia_metodo text,
  p_monto_mercancia_estimado numeric,
  p_comercio_id uuid,
  p_comercio_nombre text,
  p_idempotency_key text
)
RETURNS public.mandados
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_profile public.perfiles%ROWTYPE;
  v_config public.configuracion_mandados_regional%ROWTYPE;
  v_comercio_nombre text;
  v_estado_pago text;
  v_result public.mandados%ROWTYPE;
  v_existing public.mandados%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Inicia sesión para solicitar un mandado' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_profile FROM public.perfiles
  WHERE id = auth.uid() AND tipo_usuario = 'pasajero' AND activo;
  IF NOT FOUND OR v_profile.region_id IS DISTINCT FROM p_region_id THEN
    RAISE EXCEPTION 'La región del mandado no coincide con tu cuenta'
      USING ERRCODE = '42501';
  END IF;

  SELECT config.* INTO v_config FROM public.configuracion_mandados_regional AS config
  JOIN public.regiones AS region ON region.id = config.region_id
  WHERE config.region_id = p_region_id AND region.activo AND region.operativa;
  IF NOT FOUND OR NOT v_config.permitir_mandados THEN
    RAISE EXCEPTION 'Los mandados no están habilitados para esta región'
      USING ERRCODE = 'P0001';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.zonas AS zone
    WHERE zone.id = p_zona_origen_id AND zone.region_id = p_region_id
      AND zone.activa AND zone.operativa
  ) OR NOT EXISTS (
    SELECT 1 FROM public.zonas AS zone
    WHERE zone.id = p_zona_destino_id AND zone.region_id = p_region_id
      AND zone.activa AND zone.operativa
  ) THEN
    RAISE EXCEPTION 'El origen y el destino deben ser zonas operativas de tu región'
      USING ERRCODE = '22023';
  END IF;

  IF length(trim(coalesce(p_descripcion, ''))) NOT BETWEEN 2 AND 250
    OR length(trim(coalesce(p_origen_referencia, ''))) NOT BETWEEN 2 AND 500
    OR length(trim(coalesce(p_destino_referencia, ''))) NOT BETWEEN 2 AND 500
    OR length(trim(coalesce(p_idempotency_key, ''))) NOT BETWEEN 1 AND 160 THEN
    RAISE EXCEPTION 'Revisa la descripción, referencias e identificador de solicitud'
      USING ERRCODE = '22023';
  END IF;

  IF p_tipo_mandado = 'solo_llevar' THEN
    IF p_pago_mercancia_metodo IS DISTINCT FROM 'no_aplica'
      OR p_monto_mercancia_estimado IS NOT NULL OR p_comercio_id IS NOT NULL THEN
      RAISE EXCEPTION 'Solo llevar no requiere pago ni monto de mercancía'
        USING ERRCODE = '22023';
    END IF;
    v_estado_pago := 'no_aplica';
    v_comercio_nombre := NULL;
  ELSIF p_tipo_mandado = 'compra_adelanto' THEN
    IF NOT v_config.permitir_compra_adelanto
      OR p_pago_mercancia_metodo IS NULL
      OR p_pago_mercancia_metodo NOT IN ('transferencia_comercio', 'efectivo_adelantado')
      OR p_monto_mercancia_estimado IS NULL OR p_monto_mercancia_estimado <= 0 THEN
      RAISE EXCEPTION 'La compra con adelanto no está habilitada o sus datos son inválidos'
        USING ERRCODE = '22023';
    END IF;
    IF p_pago_mercancia_metodo = 'transferencia_comercio'
      AND NOT v_config.permitir_transferencia_comercio THEN
      RAISE EXCEPTION 'La transferencia al comercio no está habilitada en esta región'
        USING ERRCODE = 'P0001';
    END IF;
    IF p_comercio_id IS NOT NULL THEN
      SELECT commerce.nombre_establecimiento INTO v_comercio_nombre
      FROM public.comercios AS commerce
      JOIN public.perfiles AS profile ON profile.id = commerce.perfil_id
      WHERE commerce.id = p_comercio_id
        AND commerce.activo AND profile.activo
        AND profile.region_id = p_region_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'El comercio seleccionado no pertenece a esta región'
          USING ERRCODE = '22023';
      END IF;
    ELSE
      v_comercio_nombre := nullif(trim(p_comercio_nombre), '');
      IF v_comercio_nombre IS NULL THEN
        RAISE EXCEPTION 'Escribe el nombre del comercio'
          USING ERRCODE = '22023';
      END IF;
    END IF;
    v_estado_pago := CASE
      WHEN p_pago_mercancia_metodo = 'transferencia_comercio' AND p_comercio_id IS NULL
        THEN 'declarado_por_cliente'
      ELSE 'pendiente'
    END;
  ELSIF p_tipo_mandado = 'compra_chofer' THEN
    IF NOT v_config.permitir_compra_chofer
      OR p_pago_mercancia_metodo IS DISTINCT FROM 'chofer_pone'
      OR p_monto_mercancia_estimado IS NULL OR p_monto_mercancia_estimado <= 0 THEN
      RAISE EXCEPTION 'La compra con dinero del chofer no está habilitada o sus datos son inválidos'
        USING ERRCODE = '22023';
    END IF;
    IF p_monto_mercancia_estimado > v_config.monto_maximo_compra_chofer THEN
      RAISE EXCEPTION 'El monto supera el máximo regional; usa dinero adelantado o transferencia al comercio'
        USING ERRCODE = 'P0001';
    END IF;
    IF p_comercio_id IS NOT NULL THEN
      SELECT commerce.nombre_establecimiento INTO v_comercio_nombre
      FROM public.comercios AS commerce
      JOIN public.perfiles AS profile ON profile.id = commerce.perfil_id
      WHERE commerce.id = p_comercio_id
        AND commerce.activo AND profile.activo
        AND profile.region_id = p_region_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'El comercio seleccionado no pertenece a esta región'
          USING ERRCODE = '22023';
      END IF;
    ELSE
      v_comercio_nombre := nullif(trim(p_comercio_nombre), '');
      IF v_comercio_nombre IS NULL THEN
        RAISE EXCEPTION 'Escribe el nombre del comercio'
          USING ERRCODE = '22023';
      END IF;
    END IF;
    v_estado_pago := 'pendiente';
  ELSE
    RAISE EXCEPTION 'Tipo de mandado no válido' USING ERRCODE = '22023';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(
    auth.uid()::text || ':' || p_idempotency_key, 0
  ));
  SELECT * INTO v_existing FROM public.mandados AS existing
  WHERE existing.cliente_id = auth.uid()
    AND existing.idempotency_key = p_idempotency_key
  FOR UPDATE;
  IF FOUND THEN
    IF v_existing.region_id = p_region_id
      AND v_existing.zona_origen_id = p_zona_origen_id
      AND v_existing.zona_destino_id = p_zona_destino_id
      AND v_existing.tipo_mandado = p_tipo_mandado
      AND v_existing.descripcion = trim(p_descripcion)
      AND v_existing.pago_mercancia_metodo = p_pago_mercancia_metodo
      AND v_existing.origen_lat = p_origen_lat
      AND v_existing.origen_lng = p_origen_lng
      AND v_existing.origen_referencia = trim(p_origen_referencia)
      AND v_existing.destino_lat = p_destino_lat
      AND v_existing.destino_lng = p_destino_lng
      AND v_existing.destino_referencia = trim(p_destino_referencia)
      AND v_existing.monto_mercancia_estimado IS NOT DISTINCT FROM p_monto_mercancia_estimado
      AND v_existing.comercio_id IS NOT DISTINCT FROM p_comercio_id
      AND v_existing.comercio_nombre IS NOT DISTINCT FROM
        (CASE WHEN p_comercio_id IS NULL THEN nullif(trim(p_comercio_nombre), '')
          ELSE v_existing.comercio_nombre END) THEN
      RETURN v_existing;
    END IF;
    RAISE EXCEPTION 'La clave de solicitud ya fue usada con otros datos'
      USING ERRCODE = 'P0003';
  END IF;

  INSERT INTO public.mandados (
    region_id, cliente_id, tipo_mandado, descripcion,
    zona_origen_id, origen_lat, origen_lng, origen_referencia,
    zona_destino_id, destino_lat, destino_lng, destino_referencia,
    comercio_id, comercio_nombre, pago_mercancia_metodo,
    monto_mercancia_estimado, monto_adelantado, pago_mercancia_estado,
    compra_estado, idempotency_key
  )
  VALUES (
    p_region_id, auth.uid(), p_tipo_mandado, trim(p_descripcion),
    p_zona_origen_id, p_origen_lat, p_origen_lng, trim(p_origen_referencia),
    p_zona_destino_id, p_destino_lat, p_destino_lng, trim(p_destino_referencia),
    p_comercio_id, v_comercio_nombre, p_pago_mercancia_metodo,
    p_monto_mercancia_estimado,
    CASE WHEN p_pago_mercancia_metodo = 'efectivo_adelantado'
      THEN p_monto_mercancia_estimado ELSE NULL END,
    v_estado_pago,
    CASE WHEN p_tipo_mandado = 'solo_llevar' THEN 'no_aplica' ELSE 'por_comprar' END,
    trim(p_idempotency_key)
  )
  RETURNING * INTO v_result;

  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.obtener_precio_sugerido_mandado(
  p_region_id uuid,
  p_zona_origen_id uuid,
  p_zona_destino_id uuid,
  p_tipo_mandado text
)
RETURNS TABLE (observaciones bigint, mediana numeric)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1 FROM public.perfiles AS profile
    WHERE profile.id = auth.uid() AND profile.region_id = p_region_id
      AND profile.tipo_usuario IN ('pasajero', 'chofer')
  ) THEN
    RAISE EXCEPTION 'No tienes acceso a precios de mandados de esta región'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH paid AS (
    SELECT mandate.precio_mandado
    FROM public.mandados AS mandate
    WHERE mandate.region_id = p_region_id
      AND mandate.zona_origen_id = p_zona_origen_id
      AND mandate.zona_destino_id = p_zona_destino_id
      AND mandate.tipo_mandado = p_tipo_mandado
      AND mandate.estado = 'entregado'
      AND mandate.pago_mandado_estado = 'pagado'
      AND mandate.precio_mandado IS NOT NULL
  )
  SELECT count(*)::bigint,
    CASE WHEN count(*) >= 10 THEN percentile_cont(0.5) WITHIN GROUP (ORDER BY precio_mandado)
      ELSE NULL END
  FROM paid;
END;
$$;

CREATE OR REPLACE FUNCTION public.listar_mandados_disponibles()
RETURNS TABLE (
  id uuid,
  region_id uuid,
  zona_origen_id uuid,
  zona_destino_id uuid,
  tipo_mandado text,
  descripcion text,
  pago_mercancia_metodo text,
  monto_mercancia_estimado numeric,
  comercio_nombre text,
  monto_maximo_compra_chofer numeric,
  solicitado_en timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_driver_id uuid;
BEGIN
  SELECT driver.id INTO v_driver_id
  FROM public.choferes AS driver
  JOIN public.perfiles AS profile ON profile.id = driver.perfil_id
  WHERE profile.id = auth.uid() AND profile.tipo_usuario = 'chofer' AND profile.activo;
  IF v_driver_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una cuenta de chofer' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.turnos_chofer AS turn
    WHERE turn.chofer_id = v_driver_id AND turn.estado = 'activo'
      AND turn.acepta_mandados
  ) THEN
    RAISE EXCEPTION 'Inicia un turno que acepte mandados para ver solicitudes'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT mandate.id, mandate.region_id, mandate.zona_origen_id,
    mandate.zona_destino_id, mandate.tipo_mandado, mandate.descripcion::text,
    mandate.pago_mercancia_metodo, mandate.monto_mercancia_estimado,
    mandate.comercio_nombre, config.monto_maximo_compra_chofer,
    mandate.solicitado_en
  FROM public.mandados AS mandate
  JOIN public.perfiles AS profile ON profile.id = auth.uid()
  JOIN public.configuracion_mandados_regional AS config
    ON config.region_id = mandate.region_id
  JOIN public.regiones AS region ON region.id = mandate.region_id
  WHERE mandate.estado = 'solicitado'
    AND mandate.region_id = profile.region_id
    AND region.activo AND region.operativa AND config.permitir_mandados
  ORDER BY mandate.solicitado_en;
END;
$$;

CREATE OR REPLACE FUNCTION public.obtener_contacto_mandado(p_mandado_id uuid)
RETURNS TABLE (nombre text, telefono text)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RETURN QUERY
  SELECT profile.nombre::text, profile.telefono::text
  FROM public.mandados AS mandate
  JOIN public.perfiles AS profile ON profile.id = mandate.cliente_id
  WHERE mandate.id = p_mandado_id
    AND (
      mandate.cliente_id = auth.uid()
      OR mandate.chofer_id IN (
        SELECT driver.id FROM public.choferes AS driver
        WHERE driver.perfil_id = auth.uid()
      )
    )
    AND mandate.estado IN ('aceptado', 'recogido', 'en_camino', 'entregado');
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El contacto solo está disponible para participantes de un mandado aceptado'
      USING ERRCODE = '42501';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.transicionar_mandado(
  p_mandado_id uuid,
  p_accion text,
  p_precio_mandado numeric DEFAULT NULL,
  p_monto_mercancia numeric DEFAULT NULL,
  p_pago_mandado_estado text DEFAULT NULL,
  p_motivo text DEFAULT NULL,
  p_foto_url text DEFAULT NULL,
  p_cambio_entregado numeric DEFAULT NULL
)
RETURNS public.mandados
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_mandado public.mandados%ROWTYPE;
  v_config public.configuracion_mandados_regional%ROWTYPE;
  v_turno public.turnos_chofer%ROWTYPE;
  v_driver_id uuid;
  v_now timestamptz := now();
  v_result public.mandados%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Inicia sesión para actualizar el mandado' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_mandado FROM public.mandados
  WHERE id = p_mandado_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No se encontró el mandado' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO v_config FROM public.configuracion_mandados_regional
  WHERE region_id = v_mandado.region_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Los mandados no están configurados para esta región'
      USING ERRCODE = 'P0001';
  END IF;

  IF p_accion = 'proponer_precio' THEN
    SELECT driver.id INTO v_driver_id FROM public.choferes AS driver
    JOIN public.perfiles AS profile ON profile.id = driver.perfil_id
    WHERE profile.id = auth.uid() AND profile.tipo_usuario = 'chofer' AND profile.activo;
    IF v_driver_id IS NULL OR v_mandado.estado <> 'solicitado'
      OR p_precio_mandado IS NULL OR p_precio_mandado <= 0 THEN
      RAISE EXCEPTION 'El mandado ya no está disponible o el precio no es válido'
        USING ERRCODE = 'P0001';
    END IF;
    SELECT * INTO v_turno FROM public.turnos_chofer AS turn
    JOIN public.perfiles AS profile ON profile.id = auth.uid()
    WHERE turn.chofer_id = v_driver_id AND turn.estado = 'activo'
      AND turn.acepta_mandados AND profile.region_id = v_mandado.region_id
    ORDER BY turn.inicio DESC LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Inicia un turno activo que acepte mandados en esta región'
        USING ERRCODE = '42501';
    END IF;
    IF v_mandado.tipo_mandado = 'compra_chofer'
      AND v_mandado.monto_mercancia_estimado > v_config.monto_maximo_compra_chofer THEN
      RAISE EXCEPTION 'El monto supera el máximo regional para dinero del chofer'
        USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.mandados
    SET estado = 'precio_propuesto', precio_mandado = p_precio_mandado,
      chofer_propuesto_id = v_driver_id, turno_propuesto_id = v_turno.id,
      vehiculo_propuesto_id = v_turno.vehiculo_id,
      precio_propuesto_en = v_now, actualizado_en = v_now
    WHERE id = p_mandado_id RETURNING * INTO v_result;
    RETURN v_result;
  END IF;

  IF p_accion = 'aceptar_precio' THEN
    IF auth.uid() <> v_mandado.cliente_id OR v_mandado.estado <> 'precio_propuesto' THEN
      RAISE EXCEPTION 'No puedes confirmar esta propuesta'
        USING ERRCODE = '42501';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.turnos_chofer AS turn
      WHERE turn.id = v_mandado.turno_propuesto_id
        AND turn.chofer_id = v_mandado.chofer_propuesto_id
        AND turn.estado = 'activo' AND turn.acepta_mandados
    ) THEN
      RAISE EXCEPTION 'El turno del chofer ya no está disponible; solicita otra propuesta'
        USING ERRCODE = 'P0001';
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended(v_mandado.chofer_propuesto_id::text, 0));
    IF EXISTS (
      SELECT 1 FROM public.viajes AS trip
      WHERE trip.chofer_id = v_mandado.chofer_propuesto_id
        AND trip.estado IN ('asignado', 'en_camino', 'llegue', 'iniciado')
    ) OR EXISTS (
      SELECT 1 FROM public.mandados AS other
      WHERE other.chofer_id = v_mandado.chofer_propuesto_id
        AND other.id <> p_mandado_id
        AND other.estado IN ('aceptado', 'recogido', 'en_camino')
    ) THEN
      RAISE EXCEPTION 'El chofer ya tiene otro servicio activo'
        USING ERRCODE = 'P0001';
    END IF;
    PERFORM public.validar_tope_deuda_comision(
      v_mandado.region_id, 'chofer', v_mandado.chofer_propuesto_id
    );
    UPDATE public.mandados
    SET estado = 'aceptado', chofer_id = chofer_propuesto_id,
      vehiculo_id = vehiculo_propuesto_id, turno_id = turno_propuesto_id,
      aceptado_en = v_now, actualizado_en = v_now
    WHERE id = p_mandado_id RETURNING * INTO v_result;
    RETURN v_result;
  END IF;

  IF p_accion = 'rechazar' THEN
    IF auth.uid() <> v_mandado.cliente_id
      AND auth.uid() NOT IN (
        SELECT driver.perfil_id FROM public.choferes AS driver
        WHERE driver.id = v_mandado.chofer_propuesto_id
      ) THEN
      RAISE EXCEPTION 'No puedes rechazar esta propuesta'
        USING ERRCODE = '42501';
    END IF;
    IF v_mandado.estado NOT IN ('solicitado', 'precio_propuesto')
      OR length(trim(coalesce(p_motivo, ''))) NOT BETWEEN 2 AND 500 THEN
      RAISE EXCEPTION 'Escribe un motivo; esta solicitud ya no se puede rechazar'
        USING ERRCODE = '22023';
    END IF;
    UPDATE public.mandados
    SET estado = 'rechazado', motivo_rechazo = trim(p_motivo),
      actualizado_en = v_now
    WHERE id = p_mandado_id RETURNING * INTO v_result;
    RETURN v_result;
  END IF;

  SELECT driver.id INTO v_driver_id FROM public.choferes AS driver
  WHERE driver.perfil_id = auth.uid();

  IF p_accion = 'confirmar_adelanto' THEN
    IF v_driver_id IS DISTINCT FROM v_mandado.chofer_id
      OR v_mandado.estado <> 'aceptado'
      OR v_mandado.pago_mercancia_metodo <> 'efectivo_adelantado' THEN
      RAISE EXCEPTION 'No puedes confirmar este adelanto'
        USING ERRCODE = '42501';
    END IF;
    UPDATE public.mandados
    SET pago_mercancia_estado = 'recibido_por_chofer',
      adelanto_recibido_en = v_now, actualizado_en = v_now
    WHERE id = p_mandado_id RETURNING * INTO v_result;
    RETURN v_result;
  END IF;

  IF p_accion = 'confirmar_transferencia_externa' THEN
    IF v_driver_id IS DISTINCT FROM v_mandado.chofer_id
      OR v_mandado.estado <> 'aceptado'
      OR v_mandado.pago_mercancia_metodo <> 'transferencia_comercio'
      OR v_mandado.comercio_id IS NOT NULL
      OR v_mandado.pago_mercancia_estado <> 'declarado_por_cliente' THEN
      RAISE EXCEPTION 'No puedes confirmar esta transferencia'
        USING ERRCODE = '42501';
    END IF;
    UPDATE public.mandados
    SET pago_mercancia_estado = 'recibido_por_chofer',
      mercancia_confirmada_chofer_en = v_now, actualizado_en = v_now
    WHERE id = p_mandado_id RETURNING * INTO v_result;
    RETURN v_result;
  END IF;

  IF p_accion = 'confirmar_monto_compra' THEN
    IF v_driver_id IS DISTINCT FROM v_mandado.chofer_id
      OR v_mandado.estado <> 'aceptado'
      OR v_mandado.tipo_mandado = 'solo_llevar'
      OR p_monto_mercancia IS NULL OR p_monto_mercancia <= 0 THEN
      RAISE EXCEPTION 'No puedes registrar el monto de esta compra'
        USING ERRCODE = '42501';
    END IF;
    IF v_mandado.tipo_mandado = 'compra_chofer'
      AND p_monto_mercancia > v_config.monto_maximo_compra_chofer THEN
      RAISE EXCEPTION 'El monto real supera el máximo regional; cancela con motivo o pide un adelanto'
        USING ERRCODE = 'P0001';
    END IF;
    IF v_mandado.pago_mercancia_metodo = 'efectivo_adelantado'
      AND p_monto_mercancia > coalesce(v_mandado.monto_adelantado, 0) THEN
      RAISE EXCEPTION 'El monto real supera el adelanto recibido; acuerda un nuevo adelanto antes de comprar'
        USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.mandados
    SET compra_estado = 'esperando_confirmacion',
      monto_mercancia_confirmado = p_monto_mercancia,
      foto_ticket_url = nullif(trim(p_foto_url), ''),
      monto_compra_confirmado_en = v_now,
      actualizado_en = v_now
    WHERE id = p_mandado_id RETURNING * INTO v_result;
    RETURN v_result;
  END IF;

  IF p_accion = 'confirmar_compra' THEN
    IF auth.uid() <> v_mandado.cliente_id
      OR v_mandado.compra_estado <> 'esperando_confirmacion'
      OR v_mandado.estado <> 'aceptado' THEN
      RAISE EXCEPTION 'No puedes confirmar el monto de esta compra'
        USING ERRCODE = '42501';
    END IF;
    UPDATE public.mandados
    SET compra_estado = 'comprado',
      pago_mercancia_estado = CASE
        WHEN pago_mercancia_metodo = 'chofer_pone' THEN 'pagado_al_entregar'
        ELSE pago_mercancia_estado
      END,
      compra_confirmada_en = v_now,
      actualizado_en = v_now
    WHERE id = p_mandado_id RETURNING * INTO v_result;
    RETURN v_result;
  END IF;

  IF p_accion = 'recogido' THEN
    IF v_driver_id IS DISTINCT FROM v_mandado.chofer_id
      OR v_mandado.estado <> 'aceptado' THEN
      RAISE EXCEPTION 'Solo el chofer asignado puede recoger este mandado'
        USING ERRCODE = '42501';
    END IF;
    IF v_mandado.tipo_mandado <> 'solo_llevar'
      AND (
        v_mandado.compra_estado <> 'comprado'
        OR (
          v_mandado.pago_mercancia_metodo = 'transferencia_comercio'
          AND v_mandado.pago_mercancia_estado <> 'confirmado_por_comercio'
          AND v_mandado.pago_mercancia_estado <> 'recibido_por_chofer'
        )
        OR (
          v_mandado.pago_mercancia_metodo = 'efectivo_adelantado'
          AND v_mandado.pago_mercancia_estado <> 'recibido_por_chofer'
        )
      ) THEN
      RAISE EXCEPTION 'Confirma el monto de la compra y el pago de mercancía antes de recoger'
        USING ERRCODE = 'P0001';
    END IF;
    UPDATE public.mandados
    SET estado = 'recogido', recogido_en = v_now,
      foto_carga_url = nullif(trim(p_foto_url), ''), actualizado_en = v_now
    WHERE id = p_mandado_id RETURNING * INTO v_result;
    RETURN v_result;
  END IF;

  IF p_accion = 'en_camino' THEN
    IF v_driver_id IS DISTINCT FROM v_mandado.chofer_id OR v_mandado.estado <> 'recogido' THEN
      RAISE EXCEPTION 'Solo el chofer asignado puede iniciar el traslado'
        USING ERRCODE = '42501';
    END IF;
    UPDATE public.mandados
    SET estado = 'en_camino', en_camino_en = v_now, actualizado_en = v_now
    WHERE id = p_mandado_id RETURNING * INTO v_result;
    RETURN v_result;
  END IF;

  IF p_accion = 'entregado' THEN
    IF v_driver_id IS DISTINCT FROM v_mandado.chofer_id
      OR v_mandado.estado <> 'en_camino'
      OR p_pago_mandado_estado IS NULL
      OR p_pago_mandado_estado NOT IN ('pagado', 'no_pagado') THEN
      RAISE EXCEPTION 'Solo el chofer asignado puede finalizar el mandado e indicar el pago'
        USING ERRCODE = '42501';
    END IF;
    IF p_pago_mandado_estado = 'no_pagado'
      AND length(trim(coalesce(p_motivo, ''))) NOT BETWEEN 2 AND 500 THEN
      RAISE EXCEPTION 'Escribe el motivo del pago pendiente'
        USING ERRCODE = '22023';
    END IF;
    IF p_cambio_entregado IS NOT NULL AND p_cambio_entregado < 0 THEN
      RAISE EXCEPTION 'El cambio no puede ser negativo' USING ERRCODE = '22023';
    END IF;
    IF v_mandado.pago_mercancia_metodo = 'efectivo_adelantado'
      AND coalesce(p_cambio_entregado, 0) >
        greatest(coalesce(v_mandado.monto_adelantado, 0)
          - coalesce(v_mandado.monto_mercancia_confirmado, 0), 0) THEN
      RAISE EXCEPTION 'El cambio no puede superar el adelanto menos el monto de compra'
        USING ERRCODE = '22023';
    END IF;
    UPDATE public.mandados
    SET estado = 'entregado', entregado_en = v_now,
      pago_mandado_estado = p_pago_mandado_estado,
      pago_mercancia_estado = CASE
        WHEN pago_mercancia_metodo = 'chofer_pone'
          AND p_pago_mandado_estado = 'no_pagado' THEN 'pendiente'
        ELSE pago_mercancia_estado
      END,
      cambio_entregado = coalesce(p_cambio_entregado, cambio_entregado),
      foto_entrega_url = nullif(trim(p_foto_url), ''),
      motivo_pago_pendiente = CASE WHEN p_pago_mandado_estado = 'no_pagado'
        THEN trim(p_motivo) ELSE motivo_pago_pendiente END,
      actualizado_en = v_now
    WHERE id = p_mandado_id RETURNING * INTO v_result;
    RETURN v_result;
  END IF;

  IF p_accion = 'cancelar' THEN
    IF v_mandado.estado NOT IN ('solicitado', 'precio_propuesto', 'aceptado', 'recogido')
      OR length(trim(coalesce(p_motivo, ''))) NOT BETWEEN 2 AND 500 THEN
      RAISE EXCEPTION 'Escribe un motivo; este mandado ya no se puede cancelar'
        USING ERRCODE = '22023';
    END IF;
    IF auth.uid() <> v_mandado.cliente_id
      AND v_driver_id IS DISTINCT FROM coalesce(v_mandado.chofer_id, v_mandado.chofer_propuesto_id) THEN
      RAISE EXCEPTION 'Solo quienes participan pueden cancelar este mandado'
        USING ERRCODE = '42501';
    END IF;
    IF auth.uid() = v_mandado.cliente_id
      AND v_mandado.compra_estado IN ('esperando_confirmacion', 'comprado') THEN
      INSERT INTO public.incidencias (
        region_id, tipo, origen_id, origen_tipo, descripcion, urgencia
      )
      VALUES (
        v_mandado.region_id, 'otro', auth.uid(), 'pasajero',
        format('Cancelación del mandado %s después de iniciar o confirmar una compra: %s',
          v_mandado.id, trim(p_motivo)),
        'media'
      );
    END IF;
    UPDATE public.mandados
    SET estado = 'cancelado', cancelado_en = v_now, cancelado_por = auth.uid(),
      motivo_cancelacion = trim(p_motivo), actualizado_en = v_now
    WHERE id = p_mandado_id RETURNING * INTO v_result;
    RETURN v_result;
  END IF;

  RAISE EXCEPTION 'Acción de mandado no reconocida' USING ERRCODE = '22023';
END;
$$;

CREATE OR REPLACE FUNCTION public.confirmar_transferencia_mandado(p_mandado_id uuid)
RETURNS public.mandados
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_mandado public.mandados%ROWTYPE;
  v_comercio_id uuid;
  v_result public.mandados%ROWTYPE;
BEGIN
  SELECT commerce.id INTO v_comercio_id
  FROM public.comercios AS commerce
  JOIN public.perfiles AS profile ON profile.id = commerce.perfil_id
  WHERE profile.id = auth.uid() AND profile.tipo_usuario = 'comercio'
    AND profile.activo AND commerce.activo;
  IF v_comercio_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una cuenta de comercio activa'
      USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_mandado FROM public.mandados
  WHERE id = p_mandado_id FOR UPDATE;
  IF NOT FOUND OR v_mandado.comercio_id IS DISTINCT FROM v_comercio_id
    OR v_mandado.pago_mercancia_metodo <> 'transferencia_comercio'
    OR v_mandado.pago_mercancia_estado <> 'pendiente'
    OR v_mandado.estado NOT IN ('solicitado', 'precio_propuesto', 'aceptado') THEN
    RAISE EXCEPTION 'No hay una transferencia pendiente dirigida a este comercio'
      USING ERRCODE = '42501';
  END IF;

  UPDATE public.mandados
  SET pago_mercancia_estado = 'confirmado_por_comercio',
    transferencia_confirmada_en = now(), actualizado_en = now()
  WHERE id = p_mandado_id RETURNING * INTO v_result;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.listar_transferencias_mandados_comercio()
RETURNS TABLE (
  id uuid,
  descripcion text,
  monto_mercancia_estimado numeric,
  monto_mercancia_confirmado numeric,
  pago_mercancia_estado text,
  estado text,
  creado_en timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_comercio_id uuid;
BEGIN
  SELECT commerce.id INTO v_comercio_id
  FROM public.comercios AS commerce
  JOIN public.perfiles AS profile ON profile.id = commerce.perfil_id
  WHERE profile.id = auth.uid() AND profile.tipo_usuario = 'comercio'
    AND profile.activo AND commerce.activo;
  IF v_comercio_id IS NULL THEN
    RAISE EXCEPTION 'Se requiere una cuenta de comercio activa'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT mandate.id, mandate.descripcion::text, mandate.monto_mercancia_estimado,
    mandate.monto_mercancia_confirmado, mandate.pago_mercancia_estado,
    mandate.estado, mandate.creado_en
  FROM public.mandados AS mandate
  WHERE mandate.comercio_id = v_comercio_id
    AND mandate.pago_mercancia_metodo = 'transferencia_comercio'
    AND mandate.estado IN ('solicitado', 'precio_propuesto', 'aceptado')
  ORDER BY mandate.creado_en DESC;
END;
$$;

CREATE OR REPLACE FUNCTION public.bloquear_servicio_activo_duplicado()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NEW.estado IN ('asignado', 'en_camino', 'llegue', 'iniciado')
    AND NEW.chofer_id IS NOT NULL
    AND (TG_OP = 'INSERT' OR NEW.chofer_id IS DISTINCT FROM OLD.chofer_id
      OR NEW.estado IS DISTINCT FROM OLD.estado) THEN
    PERFORM pg_advisory_xact_lock(hashtextextended(NEW.chofer_id::text, 0));
    IF EXISTS (
      SELECT 1 FROM public.mandados AS mandate
      WHERE mandate.chofer_id = NEW.chofer_id
        AND mandate.estado IN ('aceptado', 'recogido', 'en_camino')
    ) THEN
      RAISE EXCEPTION 'El chofer ya tiene un mandado activo'
        USING ERRCODE = 'P0001';
    END IF;
  END IF;
  IF NEW.turno_chofer_id IS NOT NULL AND NEW.estado IN (
    'asignado', 'en_camino', 'llegue', 'iniciado'
  ) AND NOT EXISTS (
    SELECT 1 FROM public.turnos_chofer AS turn
    WHERE turn.id = NEW.turno_chofer_id AND turn.acepta_pasajeros
  ) THEN
    RAISE EXCEPTION 'El turno actual no acepta viajes de pasajeros'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER viajes_bloquear_servicio_activo_duplicado
  BEFORE INSERT OR UPDATE OF estado, chofer_id, turno_chofer_id ON public.viajes
  FOR EACH ROW EXECUTE FUNCTION public.bloquear_servicio_activo_duplicado();

CREATE OR REPLACE FUNCTION public.bloquear_comision_mandado_no_pagado()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NEW.estado = 'entregado' AND OLD.estado IS DISTINCT FROM NEW.estado
    AND NEW.pago_mandado_estado = 'pagado' THEN
    PERFORM public.registrar_movimiento_comision(
      NEW.region_id, 'chofer', NEW.chofer_id, 'mandado', NEW.id, NEW.entregado_en
    );
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER mandados_generar_comision_entregado_pagado
  AFTER UPDATE OF estado ON public.mandados
  FOR EACH ROW EXECUTE FUNCTION public.bloquear_comision_mandado_no_pagado();

CREATE OR REPLACE FUNCTION public.validar_turno_pasajeros_solicitud()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NEW.estado IN ('ofertada', 'aceptada') AND NOT EXISTS (
    SELECT 1 FROM public.turnos_chofer AS turn
    WHERE turn.id = NEW.turno_chofer_id
      AND turn.chofer_id = NEW.chofer_id
      AND turn.estado = 'activo'
      AND turn.acepta_pasajeros
  ) THEN
    RAISE EXCEPTION 'El turno actual no acepta viajes de pasajeros'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER solicitudes_viaje_validar_modo_turno
  BEFORE UPDATE OF estado, turno_chofer_id ON public.solicitudes_viaje
  FOR EACH ROW EXECUTE FUNCTION public.validar_turno_pasajeros_solicitud();

CREATE OR REPLACE FUNCTION public.bloquear_cierre_turno_con_mandado_activo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF OLD.estado = 'activo' AND NEW.estado = 'finalizado'
    AND EXISTS (
      SELECT 1 FROM public.mandados AS mandate
      WHERE mandate.turno_id = OLD.id
        AND mandate.estado IN ('aceptado', 'recogido', 'en_camino')
    ) THEN
    RAISE EXCEPTION 'Finaliza o cancela el mandado activo antes de cerrar tu turno'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER turnos_chofer_bloquear_cierre_con_mandado
  BEFORE UPDATE OF estado ON public.turnos_chofer
  FOR EACH ROW EXECUTE FUNCTION public.bloquear_cierre_turno_con_mandado_activo();

CREATE OR REPLACE FUNCTION public.solicitud_disponible_para_chofer(p_solicitud_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.solicitudes_viaje AS request
    JOIN public.perfiles AS passenger_profile
      ON passenger_profile.id = (
        SELECT passenger.perfil_id FROM public.pasajeros AS passenger
        WHERE passenger.id = request.pasajero_id
      )
    JOIN public.choferes AS driver ON driver.perfil_id = auth.uid()
    JOIN public.perfiles AS driver_profile ON driver_profile.id = driver.perfil_id
    JOIN public.regiones AS region ON region.id = request.region_id
    WHERE request.id = p_solicitud_id
      AND request.estado = 'pendiente'
      AND driver_profile.region_id = request.region_id
      AND driver_profile.tipo_usuario = 'chofer'
      AND driver_profile.activo
      AND passenger_profile.region_id = request.region_id
      AND region.operativa AND region.activo
      AND (
        NOT EXISTS (
          SELECT 1 FROM public.turnos_chofer AS active_turn
          WHERE active_turn.chofer_id = driver.id AND active_turn.estado = 'activo'
        )
        OR EXISTS (
          SELECT 1 FROM public.turnos_chofer AS passenger_turn
          WHERE passenger_turn.chofer_id = driver.id
            AND passenger_turn.estado = 'activo' AND passenger_turn.acepta_pasajeros
        )
      )
  );
$$;

REVOKE ALL ON FUNCTION public.obtener_config_mandados_region(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.listar_comercios_mandados(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.crear_mandado(uuid, uuid, uuid, numeric, numeric, text, numeric, numeric, text, text, text, text, numeric, uuid, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.obtener_precio_sugerido_mandado(uuid, uuid, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.listar_mandados_disponibles() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.obtener_contacto_mandado(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.transicionar_mandado(uuid, text, numeric, numeric, text, text, text, numeric) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.confirmar_transferencia_mandado(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.listar_transferencias_mandados_comercio() FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.obtener_config_mandados_region(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.listar_comercios_mandados(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.crear_mandado(uuid, uuid, uuid, numeric, numeric, text, numeric, numeric, text, text, text, text, numeric, uuid, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.obtener_precio_sugerido_mandado(uuid, uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.listar_mandados_disponibles() TO authenticated;
GRANT EXECUTE ON FUNCTION public.obtener_contacto_mandado(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.transicionar_mandado(uuid, text, numeric, numeric, text, text, text, numeric) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirmar_transferencia_mandado(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.listar_transferencias_mandados_comercio() TO authenticated;
