-- 028: Corrección R1 — protección de transiciones y participantes de public.viajes.
--
-- Contexto: la verificación 20261214T195500-r1-effective-retest confirmó que un usuario
-- autenticado podía modificar con UPDATE directo estado, chofer_id, pasajero_id y
-- turno_chofer_id de sus viajes, saltar transiciones y reabrir viajes cancelados.
--
-- Cambios (incrementales, sin DROP/TRUNCATE ni cambios de datos):
--   1. RPC transicionar_estado_viaje(): única vía del chofer para avanzar/cancelar un viaje.
--   2. Trigger viajes_proteger_transiciones: máquina de estados en PostgreSQL para todos los
--      roles y bloqueo de columnas de participantes/estado para anon y authenticated.
--   3. cancel_service(): se rechaza cancelar viajes terminales sin registrar una cancelación
--      atribuible (brecha documentada). Firma y permisos sin cambios.
--   4. REVOKE UPDATE/DELETE/TRUNCATE/TRIGGER/REFERENCES sobre viajes para anon y authenticated.
--      SELECT, RLS, triggers existentes y las RPC SECURITY DEFINER se conservan.
--
-- Reversión: GRANT UPDATE, DELETE ON public.viajes TO authenticated; DROP TRIGGER
-- viajes_proteger_transiciones; DROP FUNCTION transicionar_estado_viaje; restaurar
-- cancel_service desde 010. Ninguna operación modifica datos históricos.

-- ---------------------------------------------------------------------------
-- 1. Máquina de estados y protección de columnas
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.proteger_transiciones_viaje()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.estado IS DISTINCT FROM OLD.estado
    AND NOT (
      (OLD.estado = 'asignado' AND NEW.estado IN ('en_camino', 'cancelado'))
      OR (OLD.estado = 'en_camino' AND NEW.estado IN ('llegue', 'cancelado'))
      OR (OLD.estado = 'llegue' AND NEW.estado IN ('iniciado', 'cancelado'))
      OR (OLD.estado = 'iniciado' AND NEW.estado IN ('completado', 'cancelado'))
    ) THEN
    RAISE EXCEPTION 'Transición de viaje no permitida: % -> %', OLD.estado, NEW.estado
      USING ERRCODE = '22023';
  END IF;

  IF current_user IN ('anon', 'authenticated')
    AND (
      NEW.estado IS DISTINCT FROM OLD.estado
      OR NEW.pasajero_id IS DISTINCT FROM OLD.pasajero_id
      OR NEW.chofer_id IS DISTINCT FROM OLD.chofer_id
      OR NEW.solicitud_id IS DISTINCT FROM OLD.solicitud_id
      OR NEW.turno_chofer_id IS DISTINCT FROM OLD.turno_chofer_id
      OR NEW.distancia_km IS DISTINCT FROM OLD.distancia_km
      OR NEW.inicio_viaje IS DISTINCT FROM OLD.inicio_viaje
      OR NEW.fin_viaje IS DISTINCT FROM OLD.fin_viaje
      OR NEW.razon_cancelacion IS DISTINCT FROM OLD.razon_cancelacion
      OR NEW.quien_cancelo IS DISTINCT FROM OLD.quien_cancelo
    ) THEN
    RAISE EXCEPTION 'El estado y los participantes del viaje solo cambian mediante operaciones autorizadas'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS viajes_proteger_transiciones ON public.viajes;
CREATE TRIGGER viajes_proteger_transiciones
  BEFORE UPDATE ON public.viajes
  FOR EACH ROW EXECUTE FUNCTION public.proteger_transiciones_viaje();

-- ---------------------------------------------------------------------------
-- 2. RPC de transición del chofer
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.transicionar_estado_viaje(
  p_viaje_id uuid,
  p_nuevo_estado text,
  p_razon text DEFAULT NULL
)
RETURNS public.viajes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ahora timestamptz := now();
  v_viaje public.viajes%ROWTYPE;
  v_chofer_id uuid;
  v_region_chofer uuid;
  v_turno_estado text;
  v_razon text := nullif(btrim(coalesce(p_razon, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada' USING ERRCODE = '28000';
  END IF;
  IF p_nuevo_estado IS NULL
    OR p_nuevo_estado NOT IN ('en_camino', 'llegue', 'iniciado', 'completado', 'cancelado') THEN
    RAISE EXCEPTION 'Estado solicitado inválido' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_viaje FROM public.viajes WHERE id = p_viaje_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Viaje no encontrado' USING ERRCODE = 'P0002';
  END IF;

  SELECT c.id, p.region_id
  INTO v_chofer_id, v_region_chofer
  FROM public.choferes c
  JOIN public.perfiles p ON p.id = c.perfil_id
  WHERE c.perfil_id = v_uid;

  IF v_chofer_id IS NULL THEN
    RAISE EXCEPTION 'Solo el chofer asignado puede cambiar el estado del viaje; el pasajero cancela con cancel_service'
      USING ERRCODE = '42501';
  END IF;
  IF v_viaje.chofer_id IS DISTINCT FROM v_chofer_id
    OR (v_viaje.region_id IS NOT NULL AND v_region_chofer IS DISTINCT FROM v_viaje.region_id) THEN
    RAISE EXCEPTION 'No eres el chofer asignado de este viaje' USING ERRCODE = '42501';
  END IF;

  -- Operación repetida: sin cambios ni auditoría duplicada.
  IF v_viaje.estado = p_nuevo_estado THEN
    RETURN v_viaje;
  END IF;

  IF NOT (
    (v_viaje.estado = 'asignado' AND p_nuevo_estado IN ('en_camino', 'cancelado'))
    OR (v_viaje.estado = 'en_camino' AND p_nuevo_estado IN ('llegue', 'cancelado'))
    OR (v_viaje.estado = 'llegue' AND p_nuevo_estado IN ('iniciado', 'cancelado'))
    OR (v_viaje.estado = 'iniciado' AND p_nuevo_estado IN ('completado', 'cancelado'))
  ) THEN
    RAISE EXCEPTION 'Transición de viaje no permitida: % -> %', v_viaje.estado, p_nuevo_estado
      USING ERRCODE = '22023';
  END IF;

  IF p_nuevo_estado = 'cancelado' AND v_razon IS NULL THEN
    RAISE EXCEPTION 'La razón de cancelación es obligatoria' USING ERRCODE = '22023';
  END IF;

  IF p_nuevo_estado <> 'cancelado' THEN
    SELECT t.estado INTO v_turno_estado
    FROM public.turnos_chofer t
    WHERE t.id = v_viaje.turno_chofer_id AND t.chofer_id = v_chofer_id;
    IF v_turno_estado IS NULL OR v_turno_estado = 'finalizado' THEN
      RAISE EXCEPTION 'El viaje requiere un turno vigente del chofer' USING ERRCODE = '42501';
    END IF;
  END IF;

  UPDATE public.viajes
  SET estado = p_nuevo_estado,
      inicio_viaje = CASE WHEN p_nuevo_estado = 'iniciado' THEN v_ahora ELSE inicio_viaje END,
      fin_viaje = CASE WHEN p_nuevo_estado = 'completado' THEN v_ahora ELSE fin_viaje END,
      razon_cancelacion = CASE WHEN p_nuevo_estado = 'cancelado' THEN v_razon ELSE razon_cancelacion END,
      quien_cancelo = CASE WHEN p_nuevo_estado = 'cancelado' THEN 'chofer' ELSE quien_cancelo END,
      actualizado_en = v_ahora
  WHERE id = p_viaje_id
  RETURNING * INTO v_viaje;

  INSERT INTO public.auditoria (perfil_id, accion, tabla, registro_id, detalles)
  VALUES (
    v_uid,
    'viaje_transicion',
    'viajes',
    p_viaje_id,
    jsonb_build_object('estado_nuevo', p_nuevo_estado, 'rol', 'chofer', 'razon', v_razon)
  );

  RETURN v_viaje;
END;
$$;

REVOKE ALL ON FUNCTION public.transicionar_estado_viaje(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transicionar_estado_viaje(uuid, text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. cancel_service: no registrar cancelaciones sobre viajes terminales
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_service(
  p_id_servicio uuid,
  p_tipo_servicio character varying,
  p_motivo character varying,
  p_atribuible boolean DEFAULT true,
  p_idempotency_key character varying DEFAULT NULL::character varying
)
RETURNS TABLE(exito boolean, numero_cancelacion integer, nivel character varying, pausa_activa boolean, pausa_hasta timestamp with time zone, mensaje character varying)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_usuario_id uuid;
  v_region_id uuid;
  v_estado_servicio text;
  v_numero_en_30d integer;
  v_nivel varchar;
  v_pausa_fecha timestamp with time zone;
  v_ahora timestamp with time zone;
  v_cancelacion_id uuid;
  v_ya_existe boolean;
BEGIN
  v_ahora := now();
  v_usuario_id := auth.uid();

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

  IF p_tipo_servicio = 'viaje' THEN
    SELECT perfil.region_id, viaje.estado::text INTO v_region_id, v_estado_servicio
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

  -- Un viaje terminal no se cancela ni cuenta como cancelación atribuible.
  IF p_tipo_servicio = 'viaje' AND v_estado_servicio IN ('cancelado', 'completado') THEN
    exito := false;
    numero_cancelacion := 0;
    nivel := 'error';
    pausa_activa := false;
    mensaje := 'El viaje ya no es cancelable';
    RETURN NEXT;
    RETURN;
  END IF;

  SELECT COUNT(*) INTO v_numero_en_30d
  FROM cancelaciones c
  WHERE c.usuario_id = v_usuario_id
    AND c.atribuible = true
    AND c.revertida = false
    AND c.creado_en >= v_ahora - INTERVAL '30 days';
  IF p_atribuible THEN
    v_numero_en_30d := v_numero_en_30d + 1;
  END IF;

  v_nivel := CASE
    WHEN v_numero_en_30d <= 3 THEN 'aviso'
    WHEN v_numero_en_30d = 4 THEN 'advertencia'
    ELSE 'pausa'
  END;

  INSERT INTO cancelaciones (
    usuario_id, region_id, tipo_servicio, id_servicio, motivo, atribuible, revertida,
    numero_en_30d, nivel, idempotency_key, pausa_desde, pausa_hasta, creado_en, actualizado_en
  ) VALUES (
    v_usuario_id, v_region_id, p_tipo_servicio, p_id_servicio, p_motivo, p_atribuible, false,
    v_numero_en_30d, v_nivel, p_idempotency_key,
    CASE WHEN v_numero_en_30d >= 5 THEN v_ahora ELSE NULL END,
    CASE WHEN v_numero_en_30d >= 5 THEN v_ahora + INTERVAL '24 hours' ELSE NULL END,
    v_ahora, v_ahora
  )
  RETURNING id INTO v_cancelacion_id;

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

  exito := true;
  numero_cancelacion := v_numero_en_30d;
  nivel := v_nivel;
  pausa_activa := (v_nivel = 'pausa');
  pausa_hasta := CASE WHEN v_nivel = 'pausa' THEN v_ahora + INTERVAL '24 hours' ELSE NULL END;
  mensaje := 'Cancelación registrada como ' || v_nivel;

  RETURN NEXT;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 3b. confirmar_pago_viaje: un viaje legado (regla_precio_version NULL) ya no elude la
--     validación por comparación con NULL. Lógica, firma y permisos sin otros cambios.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.confirmar_pago_viaje(p_viaje_id uuid)
RETURNS public.viajes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_trip public.viajes%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;
  SELECT * INTO v_trip
  FROM public.viajes
  WHERE id = p_viaje_id
  FOR UPDATE;
  IF NOT FOUND
    OR v_trip.regla_precio_version IS DISTINCT FROM 'pasajero_v1'
    OR v_trip.estado <> 'completado' THEN
    RAISE EXCEPTION 'Solo se puede confirmar el pago de un viaje nuevo completado'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.pasajeros
    WHERE id = v_trip.pasajero_id AND perfil_id = auth.uid()
  ) THEN
    UPDATE public.viajes
    SET pago_confirmado_pasajero_en = coalesce(pago_confirmado_pasajero_en, now())
    WHERE id = p_viaje_id
    RETURNING * INTO v_trip;
  ELSIF EXISTS (
    SELECT 1 FROM public.choferes
    WHERE id = v_trip.chofer_id AND perfil_id = auth.uid()
  ) THEN
    UPDATE public.viajes
    SET pago_confirmado_chofer_en = coalesce(pago_confirmado_chofer_en, now())
    WHERE id = p_viaje_id
    RETURNING * INTO v_trip;
  ELSE
    RAISE EXCEPTION 'Solo los participantes del viaje pueden confirmar el pago'
      USING ERRCODE = '42501';
  END IF;
  RETURN v_trip;
END;
$function$;

-- ---------------------------------------------------------------------------
-- 4. Permisos mínimos sobre viajes (después de migrar los consumidores)
-- ---------------------------------------------------------------------------
REVOKE UPDATE, DELETE, TRUNCATE, TRIGGER, REFERENCES ON public.viajes FROM PUBLIC, anon, authenticated;
