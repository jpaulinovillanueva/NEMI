-- 031: Corrección incremental A-03, A-05, A-08 y A-10 de la auditoría independiente de 029.
--
-- A-03: numero_en_30d y nivel de cancelaciones son un dato HISTÓRICO (calculado cuando ocurrió la
--       cancelación) y no se reescriben tras una reversión. El estado vigente se obtiene con la
--       nueva RPC de lectura obtener_resumen_cancelaciones(), que cuenta solo cancelaciones
--       atribuibles, no revertidas y dentro de la ventana móvil de 30 días.
-- A-05: cancel_service valida idempotency_key (no vacía, <= 255) y responde con un conflicto de
--       dominio estable cuando la clave ya pertenece a otra operación u otro usuario, sin SQL crudo,
--       sin nombre de índice y sin datos ajenos. Un unique_violation concurrente se captura y se
--       traduce a la misma respuesta; el índice único global no se modifica.
-- A-08: quien_cancelo = NULL en un viaje cuya auditoría contiene accion = 'viaje_resuelto_bloqueado'
--       significa cancelación administrativa de soporte regional; el actor está en auditoria.perfil_id.
--       No se modifica el CHECK ni resolver_viaje_bloqueado().
-- A-10: se retira EXECUTE de anon (y PUBLIC) sobre cancel_service; authenticated lo conserva.
--
-- Sin DROP, sin cambios de datos, RLS ni triggers. Firma y tipo de retorno de cancel_service iguales.
-- Reversión: reaplicar cancel_service de 030, GRANT EXECUTE ... TO anon (si fuera necesario),
-- DROP FUNCTION public.obtener_resumen_cancelaciones(uuid) y COMMENT ... IS NULL.

-- ---------------------------------------------------------------------------
-- 1. cancel_service: idempotency_key validada y conflictos controlados (A-05)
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
SET search_path TO pg_catalog, pg_temp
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
  v_ahora := pg_catalog.now();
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

  IF p_idempotency_key IS NOT NULL
     AND (pg_catalog.btrim(p_idempotency_key) = '' OR pg_catalog.length(p_idempotency_key) > 255) THEN
    exito := false;
    numero_cancelacion := 0;
    nivel := 'error';
    pausa_activa := false;
    mensaje := 'Clave de idempotencia inválida';
    RETURN NEXT;
    RETURN;
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_usuario_id::text)::bigint);

  IF p_idempotency_key IS NOT NULL THEN
    SELECT c.id INTO v_cancelacion_id
    FROM public.cancelaciones c
    WHERE c.idempotency_key = p_idempotency_key
      AND c.usuario_id = v_usuario_id
      AND c.tipo_servicio = p_tipo_servicio
      AND c.id_servicio = p_id_servicio
    LIMIT 1;

    IF v_cancelacion_id IS NOT NULL THEN
      v_ya_existe := true;
    ELSIF EXISTS (SELECT 1 FROM public.cancelaciones c WHERE c.idempotency_key = p_idempotency_key) THEN
      -- La clave ya pertenece a otra operación u otro usuario: respuesta genérica, sin detalle ajeno.
      exito := false;
      numero_cancelacion := 0;
      nivel := 'error';
      pausa_activa := false;
      mensaje := 'Clave de idempotencia en conflicto';
      RETURN NEXT;
      RETURN;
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
    FROM public.cancelaciones c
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
  FROM public.cancelaciones c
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
    FROM public.viajes viaje
    JOIN public.pasajeros pasajero ON pasajero.id = viaje.pasajero_id
    JOIN public.perfiles perfil ON perfil.id = pasajero.perfil_id
    WHERE viaje.id = p_id_servicio
      AND pasajero.perfil_id = v_usuario_id
    FOR UPDATE OF viaje;
  ELSIF p_tipo_servicio = 'pedido' THEN
    SELECT perfil.region_id, pedido.estado::text INTO v_region_id, v_estado_servicio
    FROM public.pedidos pedido
    JOIN public.comercios comercio ON comercio.id = pedido.comercio_id
    JOIN public.perfiles perfil ON perfil.id = comercio.perfil_id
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

  -- Un servicio terminal no se cancela ni cuenta como cancelación atribuible.
  IF p_tipo_servicio = 'viaje' AND v_estado_servicio IN ('cancelado', 'completado') THEN
    exito := false;
    numero_cancelacion := 0;
    nivel := 'error';
    pausa_activa := false;
    mensaje := 'El viaje ya no es cancelable';
    RETURN NEXT;
    RETURN;
  END IF;

  IF p_tipo_servicio = 'pedido' AND v_estado_servicio IN ('cancelado', 'entregado') THEN
    exito := false;
    numero_cancelacion := 0;
    nivel := 'error';
    pausa_activa := false;
    mensaje := 'El pedido ya no es cancelable';
    RETURN NEXT;
    RETURN;
  END IF;

  -- Toda cancelación voluntaria es atribuible; p_atribuible se ignora (ver 029).
  SELECT COUNT(*) + 1 INTO v_numero_en_30d
  FROM public.cancelaciones c
  WHERE c.usuario_id = v_usuario_id
    AND c.atribuible = true
    AND c.revertida = false
    AND c.creado_en >= v_ahora - INTERVAL '30 days';

  v_nivel := CASE
    WHEN v_numero_en_30d <= 3 THEN 'aviso'
    WHEN v_numero_en_30d = 4 THEN 'advertencia'
    ELSE 'pausa'
  END;

  BEGIN
    INSERT INTO public.cancelaciones (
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
  EXCEPTION WHEN unique_violation THEN
    -- Carrera con otro usuario que usó la misma clave: sin SQLERRM, sin índice, sin datos ajenos.
    exito := false;
    numero_cancelacion := 0;
    nivel := 'error';
    pausa_activa := false;
    mensaje := 'Clave de idempotencia en conflicto';
    RETURN NEXT;
    RETURN;
  END;

  IF p_tipo_servicio = 'viaje' THEN
    UPDATE public.viajes
    SET estado = 'cancelado',
        razon_cancelacion = p_motivo,
        quien_cancelo = 'pasajero',
        actualizado_en = v_ahora
    WHERE id = p_id_servicio AND estado NOT IN ('cancelado', 'completado');
  ELSIF p_tipo_servicio = 'pedido' THEN
    UPDATE public.pedidos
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

-- A-10: anon no necesita ejecutar cancel_service (exige auth.uid()). authenticated conserva EXECUTE.
REVOKE EXECUTE ON FUNCTION public.cancel_service(uuid, character varying, character varying, boolean, character varying)
  FROM PUBLIC, anon;

-- ---------------------------------------------------------------------------
-- 2. A-03: estado vigente de cancelaciones, calculado en servidor
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.obtener_resumen_cancelaciones(p_usuario_id uuid DEFAULT NULL)
RETURNS TABLE(
  usuario_id uuid,
  contador_vigente integer,
  nivel_vigente character varying,
  pausa_activa boolean,
  pausa_hasta timestamp with time zone,
  ventana_dias integer
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path TO pg_catalog, pg_temp
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_objetivo uuid;
  v_ahora timestamp with time zone := pg_catalog.now();
  v_actor_tipo text;
  v_actor_region uuid;
  v_objetivo_region uuid;
  v_contador integer;
  v_pausa timestamp with time zone;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada' USING ERRCODE = '28000';
  END IF;

  v_objetivo := COALESCE(p_usuario_id, v_uid);

  IF v_objetivo <> v_uid THEN
    SELECT p.tipo_usuario, p.region_id INTO v_actor_tipo, v_actor_region
    FROM public.perfiles p WHERE p.id = v_uid;
    SELECT p.region_id INTO v_objetivo_region FROM public.perfiles p WHERE p.id = v_objetivo;
    -- Perfil inexistente y perfil de otra región son indistinguibles.
    IF v_actor_tipo IS DISTINCT FROM 'soporte'
       OR v_actor_region IS NULL
       OR v_objetivo_region IS DISTINCT FROM v_actor_region THEN
      RAISE EXCEPTION 'No autorizado para consultar este resumen' USING ERRCODE = '42501';
    END IF;
  END IF;

  SELECT COUNT(*)::integer INTO v_contador
  FROM public.cancelaciones c
  WHERE c.usuario_id = v_objetivo
    AND c.atribuible = true
    AND c.revertida = false
    AND c.creado_en >= v_ahora - INTERVAL '30 days';

  SELECT c.pausa_hasta INTO v_pausa
  FROM public.cancelaciones c
  WHERE c.usuario_id = v_objetivo
    AND c.pausa_desde IS NOT NULL
    AND c.pausa_hasta > v_ahora
    AND c.revertida = false
  ORDER BY c.creado_en DESC
  LIMIT 1;

  usuario_id := v_objetivo;
  contador_vigente := v_contador;
  nivel_vigente := CASE
    WHEN v_contador = 0 THEN 'ninguno'
    WHEN v_contador <= 3 THEN 'aviso'
    WHEN v_contador = 4 THEN 'advertencia'
    ELSE 'pausa'
  END;
  pausa_activa := v_pausa IS NOT NULL;
  pausa_hasta := v_pausa;
  ventana_dias := 30;
  RETURN NEXT;
END;
$function$;

REVOKE ALL ON FUNCTION public.obtener_resumen_cancelaciones(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.obtener_resumen_cancelaciones(uuid) TO authenticated;

COMMENT ON COLUMN public.cancelaciones.numero_en_30d IS
  'Dato histórico calculado al registrar la cancelación. No es el contador vigente: usar obtener_resumen_cancelaciones().';
COMMENT ON COLUMN public.cancelaciones.nivel IS
  'Dato histórico calculado al registrar la cancelación. No es el nivel vigente: usar obtener_resumen_cancelaciones().';
COMMENT ON COLUMN public.viajes.quien_cancelo IS
  'pasajero | chofer | NULL. NULL junto con una fila auditoria accion=viaje_resuelto_bloqueado (tabla=viajes, registro_id=viaje.id) indica cancelación administrativa de soporte regional; el actor es auditoria.perfil_id.';
