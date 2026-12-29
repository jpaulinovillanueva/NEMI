ALTER TABLE public.configuracion_capacidad_regional
  ADD COLUMN capacidad_minima_plazas integer NOT NULL DEFAULT 1,
  ADD CONSTRAINT configuracion_capacidad_minima_check
    CHECK (capacidad_minima_plazas > 0 AND capacidad_minima_plazas <= capacidad_maxima_plazas);

UPDATE public.configuracion_capacidad_regional AS capacity
SET capacidad_minima_plazas = 2,
    capacidad_maxima_plazas = 3,
    es_provisional = false,
    fuente = 'DECISION DEL USUARIO: mototaxi de 2 a 3 plazas'
FROM public.regiones AS region
WHERE capacity.region_id = region.id
  AND capacity.tipo_vehiculo = 'mototaxi'
  AND capacity.vigente_hasta IS NULL
  AND region.activo
  AND region.operativa;

CREATE OR REPLACE FUNCTION public.validar_capacidad_vehiculo()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_region_limit integer;
  v_type_min integer;
  v_type_limit integer;
  v_effective_max integer;
BEGIN
  IF NEW.capacidad_plazas IS NULL THEN
    RAISE EXCEPTION 'Registra la capacidad de plazas del vehículo'
      USING ERRCODE = '22023';
  END IF;

  SELECT config.max_pasajeros_cobrables,
         capacity.capacidad_minima_plazas,
         capacity.capacidad_maxima_plazas
  INTO v_region_limit, v_type_min, v_type_limit
  FROM public.configuracion_regional AS config
  JOIN public.regiones AS region
    ON region.id = config.region_id
  JOIN public.configuracion_capacidad_regional AS capacity
    ON capacity.region_id = config.region_id
   AND capacity.tipo_vehiculo = NEW.tipo
   AND capacity.vigente_desde <= now()
   AND (capacity.vigente_hasta IS NULL OR capacity.vigente_hasta > now())
  WHERE config.region_id = NEW.region_id
    AND region.activo
    AND region.operativa
  ORDER BY capacity.vigente_desde DESC
  LIMIT 1;

  IF v_region_limit IS NULL OR v_type_min IS NULL OR v_type_limit IS NULL THEN
    RAISE EXCEPTION 'No hay capacidad vigente para este vehículo y región'
      USING ERRCODE = '22023';
  END IF;

  v_effective_max := least(v_region_limit, v_type_limit);
  IF v_effective_max < v_type_min THEN
    RAISE EXCEPTION 'No hay un rango de capacidad disponible para este vehículo y región'
      USING ERRCODE = '22023';
  END IF;
  IF NEW.capacidad_plazas < v_type_min OR NEW.capacidad_plazas > v_effective_max THEN
    RAISE EXCEPTION 'La capacidad debe estar entre % y % plazas para este vehículo y región',
      v_type_min, v_effective_max
      USING ERRCODE = '22023';
  END IF;

  NEW.capacidad_vigente_desde := coalesce(NEW.capacidad_vigente_desde, now());
  RETURN NEW;
END;
$$;

CREATE TABLE public.configuracion_comision_regional (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  region_id uuid NOT NULL REFERENCES public.regiones(id) ON DELETE RESTRICT,
  dias_gratis integer NOT NULL CHECK (dias_gratis >= 0),
  cuota_viaje numeric(10, 2) NOT NULL CHECK (cuota_viaje >= 0),
  cuota_mandado numeric(10, 2) NOT NULL CHECK (cuota_mandado >= 0),
  cuota_pedido numeric(10, 2) NOT NULL CHECK (cuota_pedido >= 0),
  tope_deuda numeric(10, 2) NOT NULL CHECK (tope_deuda >= 0),
  fecha_inicio_lanzamiento date,
  cobro_habilitado boolean NOT NULL DEFAULT false,
  vigente_desde timestamptz NOT NULL DEFAULT now(),
  vigente_hasta timestamptz,
  regla_version text NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT configuracion_comision_vigencia_check
    CHECK (vigente_hasta IS NULL OR vigente_hasta > vigente_desde),
  CONSTRAINT configuracion_comision_revision_unique UNIQUE (region_id, vigente_desde)
);

CREATE UNIQUE INDEX configuracion_comision_region_vigente_unique
  ON public.configuracion_comision_regional (region_id)
  WHERE vigente_hasta IS NULL;

INSERT INTO public.configuracion_comision_regional (
  region_id,
  dias_gratis,
  cuota_viaje,
  cuota_mandado,
  cuota_pedido,
  tope_deuda,
  fecha_inicio_lanzamiento,
  cobro_habilitado,
  regla_version
)
SELECT region.id, 60, 1, 1, 2, 50, NULL, false, 'lanzamiento_v1'
FROM public.regiones AS region
WHERE region.activo
  AND region.operativa
  AND NOT EXISTS (
    SELECT 1
    FROM public.configuracion_comision_regional AS existing
    WHERE existing.region_id = region.id
      AND existing.vigente_hasta IS NULL
  );

CREATE TABLE public.movimientos_comision (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  region_id uuid NOT NULL REFERENCES public.regiones(id) ON DELETE RESTRICT,
  responsable_tipo text NOT NULL CHECK (responsable_tipo IN ('chofer', 'comercio')),
  responsable_id uuid NOT NULL,
  servicio_tipo text NOT NULL CHECK (servicio_tipo IN ('viaje', 'mandado', 'pedido')),
  servicio_id uuid NOT NULL,
  monto_simulado numeric(10, 2) NOT NULL DEFAULT 0 CHECK (monto_simulado >= 0),
  monto_cobrable numeric(10, 2) NOT NULL DEFAULT 0 CHECK (monto_cobrable >= 0),
  monto_pagado numeric(10, 2) NOT NULL DEFAULT 0
    CHECK (monto_pagado >= 0 AND monto_pagado <= monto_cobrable),
  estado text NOT NULL CHECK (estado IN ('simulado', 'pendiente', 'pagado', 'anulado')),
  regla_version text NOT NULL,
  fecha_servicio timestamptz NOT NULL,
  fecha_vencimiento timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX movimientos_comision_servicio_unique
  ON public.movimientos_comision (servicio_tipo, servicio_id);
CREATE INDEX movimientos_comision_responsable_estado_idx
  ON public.movimientos_comision (responsable_tipo, responsable_id, estado, fecha_vencimiento);

CREATE TABLE public.pagos_comision (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  region_id uuid NOT NULL REFERENCES public.regiones(id) ON DELETE RESTRICT,
  responsable_tipo text NOT NULL CHECK (responsable_tipo IN ('chofer', 'comercio')),
  responsable_id uuid NOT NULL,
  monto numeric(10, 2) NOT NULL CHECK (monto > 0),
  idempotency_key text NOT NULL UNIQUE CHECK (length(trim(idempotency_key)) BETWEEN 1 AND 255),
  registrado_por uuid NOT NULL REFERENCES public.perfiles(id) ON DELETE RESTRICT,
  creado_en timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.pagos_comision_aplicaciones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pago_id uuid NOT NULL REFERENCES public.pagos_comision(id) ON DELETE RESTRICT,
  movimiento_id uuid NOT NULL REFERENCES public.movimientos_comision(id) ON DELETE RESTRICT,
  monto numeric(10, 2) NOT NULL CHECK (monto > 0),
  creado_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (pago_id, movimiento_id)
);

ALTER TABLE public.configuracion_comision_regional ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.movimientos_comision ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pagos_comision ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pagos_comision_aplicaciones ENABLE ROW LEVEL SECURITY;

CREATE POLICY movimientos_comision_select_own_or_support
  ON public.movimientos_comision FOR SELECT
  USING (
    (responsable_tipo = 'chofer' AND EXISTS (
      SELECT 1
      FROM public.choferes AS driver
      WHERE driver.id = movimientos_comision.responsable_id
        AND driver.perfil_id = auth.uid()
    ))
    OR (responsable_tipo = 'comercio' AND EXISTS (
      SELECT 1
      FROM public.comercios AS store
      WHERE store.id = movimientos_comision.responsable_id
        AND store.perfil_id = auth.uid()
    ))
    OR public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'soporte'
      AND region_id = public.current_user_region_id()
    )
  );

CREATE POLICY pagos_comision_select_support
  ON public.pagos_comision FOR SELECT
  USING (
    public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'soporte'
      AND region_id = public.current_user_region_id()
    )
  );

CREATE POLICY pagos_comision_aplicaciones_select_support
  ON public.pagos_comision_aplicaciones FOR SELECT
  USING (
    public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'soporte'
      AND EXISTS (
        SELECT 1
        FROM public.pagos_comision AS payment
        WHERE payment.id = pagos_comision_aplicaciones.pago_id
          AND payment.region_id = public.current_user_region_id()
      )
    )
  );

REVOKE ALL ON public.configuracion_comision_regional,
  public.movimientos_comision,
  public.pagos_comision,
  public.pagos_comision_aplicaciones
  FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.movimientos_comision,
  public.pagos_comision,
  public.pagos_comision_aplicaciones TO authenticated;

CREATE OR REPLACE FUNCTION public.registrar_movimiento_comision(
  p_region_id uuid,
  p_responsable_tipo text,
  p_responsable_id uuid,
  p_servicio_tipo text,
  p_servicio_id uuid,
  p_fecha_servicio timestamptz
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_config public.configuracion_comision_regional%ROWTYPE;
  v_cuota numeric(10, 2);
  v_cobrable boolean := false;
BEGIN
  SELECT *
  INTO v_config
  FROM public.configuracion_comision_regional AS config
  WHERE config.region_id = p_region_id
    AND config.vigente_desde <= p_fecha_servicio
    AND (config.vigente_hasta IS NULL OR config.vigente_hasta > p_fecha_servicio)
  ORDER BY config.vigente_desde DESC
  LIMIT 1;

  IF NOT FOUND THEN
    INSERT INTO public.movimientos_comision (
      region_id, responsable_tipo, responsable_id, servicio_tipo, servicio_id,
      monto_simulado, monto_cobrable, estado, regla_version, fecha_servicio
    )
    VALUES (
      p_region_id, p_responsable_tipo, p_responsable_id, p_servicio_tipo, p_servicio_id,
      0, 0, 'simulado', 'sin_configuracion', p_fecha_servicio
    )
    ON CONFLICT (servicio_tipo, servicio_id) DO NOTHING;
    RETURN;
  END IF;

  v_cuota := CASE p_servicio_tipo
    WHEN 'viaje' THEN v_config.cuota_viaje
    WHEN 'mandado' THEN v_config.cuota_mandado
    WHEN 'pedido' THEN v_config.cuota_pedido
  END;
  v_cobrable := v_config.cobro_habilitado
    AND v_config.fecha_inicio_lanzamiento IS NOT NULL
    AND p_fecha_servicio::date >= v_config.fecha_inicio_lanzamiento + v_config.dias_gratis;

  INSERT INTO public.movimientos_comision (
    region_id, responsable_tipo, responsable_id, servicio_tipo, servicio_id,
    monto_simulado, monto_cobrable, estado, regla_version, fecha_servicio, fecha_vencimiento
  )
  VALUES (
    p_region_id,
    p_responsable_tipo,
    p_responsable_id,
    p_servicio_tipo,
    p_servicio_id,
    CASE WHEN v_cobrable THEN 0 ELSE v_cuota END,
    CASE WHEN v_cobrable THEN v_cuota ELSE 0 END,
    CASE WHEN v_cobrable AND v_cuota > 0 THEN 'pendiente' ELSE 'simulado' END,
    v_config.regla_version,
    p_fecha_servicio,
    CASE WHEN v_cobrable AND v_cuota > 0 THEN p_fecha_servicio + interval '7 days' ELSE NULL END
  )
  ON CONFLICT (servicio_tipo, servicio_id) DO NOTHING;
END;
$$;

CREATE OR REPLACE FUNCTION public.generar_comision_viaje_completado()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_region_id uuid;
BEGIN
  IF NEW.estado <> 'completado'
    OR (TG_OP = 'UPDATE' AND OLD.estado = 'completado') THEN
    RETURN NEW;
  END IF;
  IF NEW.chofer_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT profile.region_id
  INTO v_region_id
  FROM public.choferes AS driver
  JOIN public.perfiles AS profile ON profile.id = driver.perfil_id
  WHERE driver.id = NEW.chofer_id;
  v_region_id := coalesce(NEW.region_id, v_region_id);
  IF v_region_id IS NULL THEN
    RAISE EXCEPTION 'No se pudo determinar la región del viaje completado'
      USING ERRCODE = '23514';
  END IF;

  PERFORM public.registrar_movimiento_comision(
    v_region_id, 'chofer', NEW.chofer_id, 'viaje', NEW.id, now()
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER viajes_generar_comision_completado
  AFTER INSERT OR UPDATE ON public.viajes
  FOR EACH ROW
  EXECUTE FUNCTION public.generar_comision_viaje_completado();

CREATE OR REPLACE FUNCTION public.generar_comision_pedido_entregado()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_region_id uuid;
BEGIN
  IF NEW.estado <> 'entregado'
    OR (TG_OP = 'UPDATE' AND OLD.estado = 'entregado') THEN
    RETURN NEW;
  END IF;

  SELECT profile.region_id
  INTO v_region_id
  FROM public.comercios AS store
  JOIN public.perfiles AS profile ON profile.id = store.perfil_id
  WHERE store.id = NEW.comercio_id;
  IF v_region_id IS NULL THEN
    RAISE EXCEPTION 'No se pudo determinar la región del pedido entregado'
      USING ERRCODE = '23514';
  END IF;

  PERFORM public.registrar_movimiento_comision(
    v_region_id, 'comercio', NEW.comercio_id, 'pedido', NEW.id, now()
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER pedidos_generar_comision_entregado
  AFTER INSERT OR UPDATE ON public.pedidos
  FOR EACH ROW
  EXECUTE FUNCTION public.generar_comision_pedido_entregado();

CREATE OR REPLACE FUNCTION public.validar_tope_deuda_comision(
  p_region_id uuid,
  p_responsable_tipo text,
  p_responsable_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_config public.configuracion_comision_regional%ROWTYPE;
  v_saldo numeric(10, 2);
BEGIN
  SELECT *
  INTO v_config
  FROM public.configuracion_comision_regional AS config
  WHERE config.region_id = p_region_id
    AND config.vigente_desde <= now()
    AND (config.vigente_hasta IS NULL OR config.vigente_hasta > now())
  ORDER BY config.vigente_desde DESC
  LIMIT 1;
  IF NOT FOUND
    OR NOT v_config.cobro_habilitado
    OR v_config.fecha_inicio_lanzamiento IS NULL
    OR current_date < v_config.fecha_inicio_lanzamiento + v_config.dias_gratis THEN
    RETURN;
  END IF;

  SELECT coalesce(sum(movement.monto_cobrable - movement.monto_pagado), 0)
  INTO v_saldo
  FROM public.movimientos_comision AS movement
  WHERE movement.responsable_tipo = p_responsable_tipo
    AND movement.responsable_id = p_responsable_id
    AND movement.estado = 'pendiente';

  IF v_saldo > v_config.tope_deuda THEN
    RAISE EXCEPTION 'Tu saldo pendiente es $% MXN. Paga tu saldo para seguir usando servicios nuevos.',
      to_char(v_saldo, 'FM999999990.00')
      USING ERRCODE = 'P0001';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.bloquear_oferta_con_deuda_comision()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  IF NEW.estado IN ('ofertada', 'aceptada')
    AND NEW.estado IS DISTINCT FROM OLD.estado
    AND NEW.chofer_id IS NOT NULL
    AND NEW.region_id IS NOT NULL THEN
    PERFORM public.validar_tope_deuda_comision(NEW.region_id, 'chofer', NEW.chofer_id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER solicitudes_viaje_bloquear_deuda_comision
  BEFORE UPDATE OF estado ON public.solicitudes_viaje
  FOR EACH ROW
  EXECUTE FUNCTION public.bloquear_oferta_con_deuda_comision();

CREATE OR REPLACE FUNCTION public.bloquear_pedido_nuevo_con_deuda_comision()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_region_id uuid;
BEGIN
  IF TG_OP = 'UPDATE'
    AND (
      NEW.estado IN ('cancelado', 'entregado')
      OR NEW.repartidor_id IS NULL
      OR NEW.repartidor_id IS NOT DISTINCT FROM OLD.repartidor_id
    ) THEN
    RETURN NEW;
  END IF;
  IF NEW.estado = 'cancelado' THEN
    RETURN NEW;
  END IF;

  SELECT profile.region_id
  INTO v_region_id
  FROM public.comercios AS store
  JOIN public.perfiles AS profile ON profile.id = store.perfil_id
  WHERE store.id = NEW.comercio_id;
  IF v_region_id IS NOT NULL THEN
    PERFORM public.validar_tope_deuda_comision(v_region_id, 'comercio', NEW.comercio_id);
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER pedidos_bloquear_deuda_comision
  BEFORE INSERT OR UPDATE OF repartidor_id ON public.pedidos
  FOR EACH ROW
  EXECUTE FUNCTION public.bloquear_pedido_nuevo_con_deuda_comision();

CREATE OR REPLACE FUNCTION public.obtener_resumen_comision(
  p_responsable_tipo text DEFAULT NULL,
  p_responsable_id uuid DEFAULT NULL
)
RETURNS TABLE (
  responsable_tipo text,
  responsable_id uuid,
  saldo_simulado numeric,
  saldo_pendiente numeric,
  proximo_vencimiento timestamptz,
  cuota_viaje numeric,
  cuota_mandado numeric,
  cuota_pedido numeric,
  tope_deuda numeric,
  cobro_habilitado boolean,
  simulacion_activa boolean,
  configuracion_disponible boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_role text := public.current_user_role();
  v_type text;
  v_id uuid;
  v_region_id uuid;
  v_config public.configuracion_comision_regional%ROWTYPE;
  v_config_found boolean;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;

  IF v_role IN ('chofer', 'comercio') THEN
    IF p_responsable_tipo IS NOT NULL OR p_responsable_id IS NOT NULL THEN
      RAISE EXCEPTION 'Solo puedes consultar el saldo de tu propia cuenta'
        USING ERRCODE = '42501';
    END IF;
    v_type := v_role;
    IF v_type = 'chofer' THEN
      SELECT driver.id, profile.region_id
      INTO v_id, v_region_id
      FROM public.choferes AS driver
      JOIN public.perfiles AS profile ON profile.id = driver.perfil_id
      WHERE profile.id = auth.uid();
    ELSE
      SELECT store.id, profile.region_id
      INTO v_id, v_region_id
      FROM public.comercios AS store
      JOIN public.perfiles AS profile ON profile.id = store.perfil_id
      WHERE profile.id = auth.uid();
    END IF;
  ELSIF v_role IN ('soporte', 'admin') THEN
    IF p_responsable_tipo IS NULL
      OR p_responsable_tipo NOT IN ('chofer', 'comercio')
      OR p_responsable_id IS NULL THEN
      RAISE EXCEPTION 'Indica el tipo y la cuenta cuyo saldo necesitas consultar'
        USING ERRCODE = '22023';
    END IF;
    v_type := p_responsable_tipo;
    IF v_type = 'chofer' THEN
      SELECT driver.id, profile.region_id
      INTO v_id, v_region_id
      FROM public.choferes AS driver
      JOIN public.perfiles AS profile ON profile.id = driver.perfil_id
      WHERE driver.id = p_responsable_id;
    ELSE
      SELECT store.id, profile.region_id
      INTO v_id, v_region_id
      FROM public.comercios AS store
      JOIN public.perfiles AS profile ON profile.id = store.perfil_id
      WHERE store.id = p_responsable_id;
    END IF;
    IF v_role = 'soporte' AND v_region_id IS DISTINCT FROM public.current_user_region_id() THEN
      RAISE EXCEPTION 'Solo puedes consultar saldos de tu región'
        USING ERRCODE = '42501';
    END IF;
  ELSE
    RAISE EXCEPTION 'Tu cuenta no tiene un saldo de comisión'
      USING ERRCODE = '42501';
  END IF;

  IF v_id IS NULL OR v_region_id IS NULL THEN
    RAISE EXCEPTION 'No se encontró la cuenta de comisión'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT *
  INTO v_config
  FROM public.configuracion_comision_regional AS config
  WHERE config.region_id = v_region_id
    AND config.vigente_desde <= now()
    AND (config.vigente_hasta IS NULL OR config.vigente_hasta > now())
  ORDER BY config.vigente_desde DESC
  LIMIT 1;
  v_config_found := FOUND;

  RETURN QUERY
  SELECT
    v_type,
    v_id,
    coalesce(sum(movement.monto_simulado) FILTER (WHERE movement.estado = 'simulado'), 0),
    coalesce(sum(movement.monto_cobrable - movement.monto_pagado)
      FILTER (WHERE movement.estado = 'pendiente'), 0),
    min(movement.fecha_vencimiento) FILTER (WHERE movement.estado = 'pendiente'),
    coalesce(v_config.cuota_viaje, 0),
    coalesce(v_config.cuota_mandado, 0),
    coalesce(v_config.cuota_pedido, 0),
    coalesce(v_config.tope_deuda, 0),
    coalesce(v_config.cobro_habilitado, false),
    NOT v_config_found OR NOT coalesce(v_config.cobro_habilitado, false)
      OR v_config.fecha_inicio_lanzamiento IS NULL
      OR current_date < v_config.fecha_inicio_lanzamiento + v_config.dias_gratis,
    v_config_found
  FROM public.movimientos_comision AS movement
  WHERE movement.responsable_tipo = v_type
    AND movement.responsable_id = v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.registrar_pago_comision(
  p_responsable_tipo text,
  p_responsable_id uuid,
  p_monto numeric,
  p_idempotency_key text
)
RETURNS TABLE (pago_id uuid, monto_aplicado numeric, saldo_pendiente numeric)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_role text := public.current_user_role();
  v_region_id uuid;
  v_payment public.pagos_comision%ROWTYPE;
  v_movement public.movimientos_comision%ROWTYPE;
  v_pending numeric(10, 2);
  v_remaining numeric(10, 2);
  v_apply numeric(10, 2);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;
  IF v_role NOT IN ('soporte', 'admin') THEN
    RAISE EXCEPTION 'Solo soporte o administración puede registrar pagos'
      USING ERRCODE = '42501';
  END IF;
  IF p_responsable_tipo IS NULL
    OR p_responsable_tipo NOT IN ('chofer', 'comercio')
    OR p_responsable_id IS NULL
    OR p_monto IS NULL
    OR p_monto <= 0
    OR p_idempotency_key IS NULL
    OR length(trim(p_idempotency_key)) NOT BETWEEN 1 AND 255 THEN
    RAISE EXCEPTION 'Los datos del pago no son válidos'
      USING ERRCODE = '22023';
  END IF;

  IF p_responsable_tipo = 'chofer' THEN
    SELECT profile.region_id INTO v_region_id
    FROM public.choferes AS driver
    JOIN public.perfiles AS profile ON profile.id = driver.perfil_id
    WHERE driver.id = p_responsable_id;
  ELSE
    SELECT profile.region_id INTO v_region_id
    FROM public.comercios AS store
    JOIN public.perfiles AS profile ON profile.id = store.perfil_id
    WHERE store.id = p_responsable_id;
  END IF;
  IF v_region_id IS NULL THEN
    RAISE EXCEPTION 'No se encontró la cuenta de comisión'
      USING ERRCODE = 'P0002';
  END IF;
  IF v_role = 'soporte' AND v_region_id IS DISTINCT FROM public.current_user_region_id() THEN
    RAISE EXCEPTION 'Solo puedes registrar pagos de cuentas de tu región'
      USING ERRCODE = '42501';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtext(p_responsable_tipo || ':' || p_responsable_id::text)::bigint);
  PERFORM pg_advisory_xact_lock(hashtext(p_idempotency_key)::bigint);
  SELECT * INTO v_payment
  FROM public.pagos_comision AS payment
  WHERE payment.idempotency_key = p_idempotency_key
  FOR UPDATE;
  IF FOUND THEN
    IF v_payment.responsable_tipo <> p_responsable_tipo
      OR v_payment.responsable_id <> p_responsable_id
      OR v_payment.monto <> p_monto THEN
      RAISE EXCEPTION 'La llave de idempotencia ya se usó con otros datos'
        USING ERRCODE = '22023';
    END IF;
    SELECT coalesce(sum(movement.monto_cobrable - movement.monto_pagado), 0)
    INTO v_pending
    FROM public.movimientos_comision AS movement
    WHERE movement.responsable_tipo = p_responsable_tipo
      AND movement.responsable_id = p_responsable_id
      AND movement.estado = 'pendiente';
    pago_id := v_payment.id;
    monto_aplicado := v_payment.monto;
    saldo_pendiente := v_pending;
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT coalesce(sum(movement.monto_cobrable - movement.monto_pagado), 0)
  INTO v_pending
  FROM public.movimientos_comision AS movement
  WHERE movement.responsable_tipo = p_responsable_tipo
    AND movement.responsable_id = p_responsable_id
    AND movement.estado = 'pendiente';
  IF p_monto > v_pending THEN
    RAISE EXCEPTION 'El pago no puede superar el saldo pendiente de $% MXN',
      to_char(v_pending, 'FM999999990.00')
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.pagos_comision (
    region_id, responsable_tipo, responsable_id, monto, idempotency_key, registrado_por
  )
  VALUES (v_region_id, p_responsable_tipo, p_responsable_id, p_monto, p_idempotency_key, auth.uid())
  RETURNING * INTO v_payment;

  v_remaining := p_monto;
  FOR v_movement IN
    SELECT *
    FROM public.movimientos_comision AS movement
    WHERE movement.responsable_tipo = p_responsable_tipo
      AND movement.responsable_id = p_responsable_id
      AND movement.estado = 'pendiente'
    ORDER BY movement.fecha_vencimiento, movement.fecha_servicio, movement.id
    FOR UPDATE
  LOOP
    EXIT WHEN v_remaining <= 0;
    v_apply := least(v_remaining, v_movement.monto_cobrable - v_movement.monto_pagado);
    UPDATE public.movimientos_comision AS movement
    SET monto_pagado = movement.monto_pagado + v_apply,
        estado = CASE
          WHEN movement.monto_pagado + v_apply = movement.monto_cobrable THEN 'pagado'
          ELSE 'pendiente'
        END
    WHERE movement.id = v_movement.id;
    INSERT INTO public.pagos_comision_aplicaciones (pago_id, movimiento_id, monto)
    VALUES (v_payment.id, v_movement.id, v_apply);
    v_remaining := v_remaining - v_apply;
  END LOOP;

  SELECT coalesce(sum(movement.monto_cobrable - movement.monto_pagado), 0)
  INTO v_pending
  FROM public.movimientos_comision AS movement
  WHERE movement.responsable_tipo = p_responsable_tipo
    AND movement.responsable_id = p_responsable_id
    AND movement.estado = 'pendiente';
  pago_id := v_payment.id;
  monto_aplicado := v_payment.monto;
  saldo_pendiente := v_pending;
  RETURN NEXT;
END;
$$;

CREATE OR REPLACE FUNCTION public.snapshot_tarifa_on_viaje_create()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_config record;
  v_region_id uuid;
BEGIN
  IF NEW.regla_precio_version = 'pasajero_v1' THEN
    IF NEW.plazas_ocupadas IS NULL
      OR NEW.precio_por_pasajero IS NULL
      OR NEW.incremento_nocturno_total IS DISTINCT FROM 0
      OR NEW.total_acordado IS NULL
      OR NEW.total_acordado <> round(NEW.plazas_ocupadas * NEW.precio_por_pasajero, 2)
      OR NEW.moneda <> 'MXN' THEN
      RAISE EXCEPTION 'Snapshot de precio por pasajero inválido'
        USING ERRCODE = '23514';
    END IF;
    NEW.tarifa_base := 0;
    NEW.tarifa_por_km := 0;
    NEW.tarifa_total := NEW.total_acordado;
    NEW.tarifa_chofer := NEW.total_acordado;
    NEW.tarifa_plataforma := 0;
    RETURN NEW;
  END IF;

  SELECT coalesce(NEW.region_id, profile.region_id)
  INTO v_region_id
  FROM public.choferes AS driver
  JOIN public.perfiles AS profile ON profile.id = driver.perfil_id
  WHERE driver.id = NEW.chofer_id;
  SELECT config.tarifa_base, config.tarifa_por_km
  INTO v_config
  FROM public.configuracion_regional AS config
  WHERE config.region_id = v_region_id;
  NEW.tarifa_base := coalesce(v_config.tarifa_base, NEW.tarifa_base, 15);
  NEW.tarifa_por_km := coalesce(v_config.tarifa_por_km, NEW.tarifa_por_km, 6);
  NEW.tarifa_total := NEW.tarifa_base + (NEW.distancia_km * NEW.tarifa_por_km);
  NEW.tarifa_chofer := NEW.tarifa_total;
  NEW.tarifa_plataforma := 0;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_movimiento_comision(uuid, text, uuid, text, uuid, timestamptz)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.generar_comision_viaje_completado()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.generar_comision_pedido_entregado()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.validar_tope_deuda_comision(uuid, text, uuid)
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bloquear_oferta_con_deuda_comision()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.bloquear_pedido_nuevo_con_deuda_comision()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.obtener_resumen_comision(text, uuid)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.registrar_pago_comision(text, uuid, numeric, text)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.obtener_resumen_comision(text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_pago_comision(text, uuid, numeric, text) TO authenticated;

COMMENT ON TABLE public.configuracion_comision_regional IS
  'Reglas de comisión versionadas por región; el cobro real permanece apagado hasta activación explícita.';
COMMENT ON TABLE public.movimientos_comision IS
  'Libro idempotente de cuotas simuladas o pendientes; un servicio solo puede crear un movimiento.';
COMMENT ON TABLE public.pagos_comision IS
  'Pagos externos registrados por soporte o administración, con llave de idempotencia.';
