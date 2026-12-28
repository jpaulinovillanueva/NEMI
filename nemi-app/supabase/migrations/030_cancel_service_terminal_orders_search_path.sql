-- 030: Corrección incremental A-01 y A-02 de la auditoría independiente de 029.
--
-- A-01: cancel_service() rechazaba pedidos terminales solo "de facto" (el UPDATE no afectaba filas),
--       pero antes ya había insertado una cancelación atribuible, incrementado el contador y
--       posiblemente activado la pausa. Ahora la rama de pedidos lee el estado bajo FOR UPDATE y
--       rechaza 'entregado' y 'cancelado' antes de cualquier consecuencia. La idempotencia
--       (misma key, usuario y servicio) se evalúa antes, por lo que los reintentos legítimos
--       siguen devolviendo el resultado original.
-- A-02: la función SECURITY DEFINER pasa de search_path = public a pg_catalog, pg_temp y todos los
--       objetos de aplicación se califican con el esquema public. pg_temp queda al final, de modo
--       que ningún objeto temporal ni de un esquema escribible puede sombrear tablas, funciones u
--       operadores usados por la función.
--
-- Solo se redefine cancel_service con la misma firma y tipo de retorno. Sin DROP, sin cambios de
-- datos, RLS, triggers, GRANT ni REVOKE (CREATE OR REPLACE conserva los privilegios existentes).
-- Reversión: volver a aplicar la definición de cancel_service de 029.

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
