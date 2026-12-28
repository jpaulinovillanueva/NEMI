-- 029: Corrección incremental F-01 y F-02 de la auditoría independiente de 028.
--
-- F-01: cancel_service() ya no usa p_atribuible como autoridad. Toda cancelación voluntaria
--       del participante cuenta para la regla 3/4/5 (ventana móvil de 30 días). El parámetro
--       se conserva solo por compatibilidad de firma y se ignora. La exención proviene
--       únicamente de revertir_cancelacion_atribuible(), operación de soporte regional auditada.
-- F-02: resolver_viaje_bloqueado() ofrece a soporte regional una única salida segura
--       (cancelación administrativa) para viajes activos que no pueden avanzar por turno
--       nulo, inexistente, finalizado o de otro chofer. No relaja transicionar_estado_viaje().
--
-- Sin DROP, sin cambios de datos, sin cambios de RLS ni de privilegios sobre tablas.
-- Reversión: restaurar cancel_service desde 028 y DROP FUNCTION de las dos RPC nuevas.

-- ---------------------------------------------------------------------------
-- 1. cancel_service: atribución decidida en PostgreSQL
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

  -- Toda cancelación voluntaria es atribuible; p_atribuible se ignora (ver encabezado).
  SELECT COUNT(*) + 1 INTO v_numero_en_30d
  FROM cancelaciones c
  WHERE c.usuario_id = v_usuario_id
    AND c.atribuible = true
    AND c.revertida = false
    AND c.creado_en >= v_ahora - INTERVAL '30 days';

  v_nivel := CASE
    WHEN v_numero_en_30d <= 3 THEN 'aviso'
    WHEN v_numero_en_30d = 4 THEN 'advertencia'
    ELSE 'pausa'
  END;

  INSERT INTO cancelaciones (
    usuario_id, region_id, tipo_servicio, id_servicio, motivo, atribuible, revertida,
    numero_en_30d, nivel, idempotency_key, pausa_desde, pausa_hasta, creado_en, actualizado_en
  ) VALUES (
    v_usuario_id, v_region_id, p_tipo_servicio, p_id_servicio, p_motivo, true, false,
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
-- 2. Exención/reversión de una cancelación atribuible por soporte regional
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.revertir_cancelacion_atribuible(
  p_cancelacion_id uuid,
  p_motivo text
)
RETURNS public.cancelaciones
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_actor public.perfiles%ROWTYPE;
  v_cancelacion public.cancelaciones%ROWTYPE;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada' USING ERRCODE = '28000';
  END IF;
  SELECT * INTO v_actor FROM public.perfiles WHERE id = v_uid;
  IF NOT FOUND OR v_actor.tipo_usuario <> 'soporte' OR v_actor.region_id IS NULL THEN
    RAISE EXCEPTION 'Solo soporte regional puede revertir cancelaciones' USING ERRCODE = '42501';
  END IF;
  IF v_motivo IS NULL OR length(v_motivo) > 255 THEN
    RAISE EXCEPTION 'El motivo es obligatorio y admite hasta 255 caracteres' USING ERRCODE = '22023';
  END IF;

  -- Filtrar por región evita distinguir entre inexistente y de otra región.
  SELECT * INTO v_cancelacion
  FROM public.cancelaciones
  WHERE id = p_cancelacion_id AND region_id = v_actor.region_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cancelación no encontrada en la región de soporte' USING ERRCODE = 'P0002';
  END IF;

  IF v_cancelacion.revertida THEN
    RETURN v_cancelacion;
  END IF;

  UPDATE public.cancelaciones
  SET revertida = true, actualizado_en = now()
  WHERE id = p_cancelacion_id
  RETURNING * INTO v_cancelacion;

  INSERT INTO public.auditoria (perfil_id, accion, tabla, registro_id, detalles)
  VALUES (
    v_uid,
    'cancelacion_revertida',
    'cancelaciones',
    p_cancelacion_id,
    jsonb_build_object(
      'region_id', v_cancelacion.region_id,
      'usuario_afectado', v_cancelacion.usuario_id,
      'clasificacion_anterior', jsonb_build_object(
        'atribuible', v_cancelacion.atribuible, 'revertida', false,
        'numero_en_30d', v_cancelacion.numero_en_30d, 'nivel', v_cancelacion.nivel),
      'clasificacion_nueva', jsonb_build_object(
        'atribuible', v_cancelacion.atribuible, 'revertida', true),
      'motivo', v_motivo
    )
  );

  RETURN v_cancelacion;
END;
$$;

REVOKE ALL ON FUNCTION public.revertir_cancelacion_atribuible(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revertir_cancelacion_atribuible(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- 3. Recuperación excepcional de viajes bloqueados (solo cancelación administrativa)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.resolver_viaje_bloqueado(
  p_viaje_id uuid,
  p_razon text
)
RETURNS public.viajes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_actor public.perfiles%ROWTYPE;
  v_viaje public.viajes%ROWTYPE;
  v_turno_estado text;
  v_turno_chofer uuid;
  v_motivo_bloqueo text;
  v_razon text := nullif(btrim(coalesce(p_razon, '')), '');
  v_estado_anterior text;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada' USING ERRCODE = '28000';
  END IF;
  SELECT * INTO v_actor FROM public.perfiles WHERE id = v_uid;
  IF NOT FOUND OR v_actor.tipo_usuario <> 'soporte' OR v_actor.region_id IS NULL THEN
    RAISE EXCEPTION 'Solo soporte regional puede resolver viajes bloqueados' USING ERRCODE = '42501';
  END IF;
  IF v_razon IS NULL OR length(v_razon) > 400 THEN
    RAISE EXCEPTION 'La razón es obligatoria y admite hasta 400 caracteres' USING ERRCODE = '22023';
  END IF;

  -- Un viaje sin región o de otra región es indistinguible de uno inexistente.
  SELECT * INTO v_viaje
  FROM public.viajes
  WHERE id = p_viaje_id AND region_id = v_actor.region_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Viaje no encontrado en la región de soporte' USING ERRCODE = 'P0002';
  END IF;

  -- Repetición de una resolución ya aplicada: sin cambios ni auditoría duplicada.
  IF v_viaje.estado = 'cancelado' AND EXISTS (
    SELECT 1 FROM public.auditoria
    WHERE tabla = 'viajes' AND registro_id = p_viaje_id AND accion = 'viaje_resuelto_bloqueado'
  ) THEN
    RETURN v_viaje;
  END IF;

  IF v_viaje.estado NOT IN ('asignado', 'en_camino', 'llegue', 'iniciado') THEN
    RAISE EXCEPTION 'Un viaje terminal no puede resolverse ni reabrirse' USING ERRCODE = '22023';
  END IF;

  IF v_viaje.chofer_id IS NULL THEN
    v_motivo_bloqueo := 'sin_chofer';
  ELSIF v_viaje.turno_chofer_id IS NULL THEN
    v_motivo_bloqueo := 'turno_nulo';
  ELSE
    SELECT t.estado, t.chofer_id INTO v_turno_estado, v_turno_chofer
    FROM public.turnos_chofer t WHERE t.id = v_viaje.turno_chofer_id;
    IF NOT FOUND THEN
      v_motivo_bloqueo := 'turno_inexistente';
    ELSIF v_turno_chofer IS DISTINCT FROM v_viaje.chofer_id THEN
      v_motivo_bloqueo := 'turno_inconsistente';
    ELSIF v_turno_estado = 'finalizado' THEN
      v_motivo_bloqueo := 'turno_finalizado';
    END IF;
  END IF;
  IF v_motivo_bloqueo IS NULL THEN
    RAISE EXCEPTION 'El viaje no está bloqueado: puede avanzar con transicionar_estado_viaje'
      USING ERRCODE = '22023';
  END IF;

  v_estado_anterior := v_viaje.estado;
  UPDATE public.viajes
  SET estado = 'cancelado',
      razon_cancelacion = 'Resolución administrativa de soporte: ' || v_razon,
      actualizado_en = now()
  WHERE id = p_viaje_id
  RETURNING * INTO v_viaje;

  INSERT INTO public.auditoria (perfil_id, accion, tabla, registro_id, detalles)
  VALUES (
    v_uid,
    'viaje_resuelto_bloqueado',
    'viajes',
    p_viaje_id,
    jsonb_build_object(
      'region_id', v_actor.region_id,
      'estado_anterior', v_estado_anterior,
      'estado_nuevo', 'cancelado',
      'motivo_bloqueo', v_motivo_bloqueo,
      'razon', v_razon
    )
  );

  RETURN v_viaje;
END;
$$;

REVOKE ALL ON FUNCTION public.resolver_viaje_bloqueado(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.resolver_viaje_bloqueado(uuid, text) TO authenticated;
