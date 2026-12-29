ALTER TABLE public.calificaciones
  DROP CONSTRAINT IF EXISTS calificaciones_origen_tipo_check,
  DROP CONSTRAINT IF EXISTS calificaciones_destino_tipo_check,
  ADD COLUMN mandado_id uuid REFERENCES public.mandados(id) ON DELETE CASCADE,
  ADD COLUMN etiqueta_pago text,
  ADD CONSTRAINT calificaciones_origen_tipo_check
    CHECK (origen_tipo IN ('pasajero', 'chofer', 'comercio', 'repartidor')),
  ADD CONSTRAINT calificaciones_destino_tipo_check
    CHECK (destino_tipo IN ('pasajero', 'chofer', 'comercio', 'repartidor')),
  ADD CONSTRAINT calificaciones_mandado_etiqueta_check CHECK (
    (mandado_id IS NULL AND etiqueta_pago IS NULL)
    OR (
      mandado_id IS NOT NULL
      AND (
        (destino_tipo = 'pasajero' AND etiqueta_pago IN ('paga_completo', 'pago_tarde', 'no_pago'))
        OR (destino_tipo = 'chofer' AND etiqueta_pago IS NULL)
      )
    )
  );

CREATE UNIQUE INDEX calificaciones_mandado_origen_unique
  ON public.calificaciones (mandado_id, origen_id)
  WHERE mandado_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.validar_calificacion_mandado()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cliente_id uuid;
  v_chofer_perfil_id uuid;
  v_estado text;
  v_pago_estado text;
BEGIN
  IF NEW.mandado_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF auth.uid() IS NULL OR NEW.origen_id <> auth.uid() THEN
    RAISE EXCEPTION 'No autorizado para calificar este mandado' USING ERRCODE = '42501';
  END IF;

  SELECT mandate.cliente_id, driver.perfil_id, mandate.estado, mandate.pago_mandado_estado
  INTO v_cliente_id, v_chofer_perfil_id, v_estado, v_pago_estado
  FROM public.mandados AS mandate
  LEFT JOIN public.choferes AS driver ON driver.id = mandate.chofer_id
  WHERE mandate.id = NEW.mandado_id;

  IF NOT FOUND OR v_estado <> 'entregado' OR v_chofer_perfil_id IS NULL THEN
    RAISE EXCEPTION 'Solo se puede calificar un mandado entregado' USING ERRCODE = '55000';
  END IF;

  IF auth.uid() = v_cliente_id THEN
    IF NEW.origen_tipo <> 'pasajero'
      OR NEW.destino_tipo <> 'chofer'
      OR NEW.destino_id <> v_chofer_perfil_id
      OR NEW.etiqueta_pago IS NOT NULL THEN
      RAISE EXCEPTION 'La calificación no corresponde a quien pidió el mandado' USING ERRCODE = '42501';
    END IF;
  ELSIF auth.uid() = v_chofer_perfil_id THEN
    IF NEW.origen_tipo <> 'chofer'
      OR NEW.destino_tipo <> 'pasajero'
      OR NEW.destino_id <> v_cliente_id
      OR (
        v_pago_estado = 'no_pagado'
        AND NEW.etiqueta_pago IS DISTINCT FROM 'no_pago'
      )
      OR (
        v_pago_estado = 'pagado'
        AND (
          NEW.etiqueta_pago IS NULL
          OR NEW.etiqueta_pago NOT IN ('paga_completo', 'pago_tarde')
        )
      )
      OR v_pago_estado NOT IN ('pagado', 'no_pagado') THEN
      RAISE EXCEPTION 'La etiqueta de pago debe coincidir con el pago registrado' USING ERRCODE = '22023';
    END IF;
  ELSE
    RAISE EXCEPTION 'No autorizado para calificar este mandado' USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER calificaciones_validar_mandado
  BEFORE INSERT OR UPDATE ON public.calificaciones
  FOR EACH ROW
  EXECUTE FUNCTION public.validar_calificacion_mandado();

CREATE OR REPLACE FUNCTION public.obtener_referencia_cliente_para_mandado(p_mandado_id uuid)
RETURNS TABLE (
  nombre text,
  es_nuevo boolean,
  servicios_completados integer,
  cancelaciones_cliente integer,
  ultimo_servicio timestamptz,
  promedio_estrellas numeric,
  paga_completo integer,
  pago_tarde integer,
  no_pago integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.mandados AS mandate
    JOIN public.choferes AS driver ON driver.id = mandate.chofer_id
      OR (
        mandate.chofer_id IS NULL
        AND mandate.estado IN ('solicitado', 'precio_propuesto')
        AND (mandate.chofer_propuesto_id IS NULL OR mandate.chofer_propuesto_id = driver.id)
      )
    JOIN public.perfiles AS actor ON actor.id = driver.perfil_id
    WHERE mandate.id = p_mandado_id
      AND actor.id = auth.uid()
      AND actor.tipo_usuario = 'chofer'
      AND actor.activo
      AND (
        mandate.chofer_id = driver.id
        OR EXISTS (
          SELECT 1
          FROM public.turnos_chofer AS turn
          JOIN public.vehiculos AS vehicle ON vehicle.id = turn.vehiculo_id
          WHERE turn.chofer_id = driver.id
            AND turn.estado = 'activo'
            AND turn.acepta_mandados
            AND vehicle.region_id = mandate.region_id
        )
      )
  ) THEN
    RAISE EXCEPTION 'No autorizado para consultar la referencia del cliente' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH target_client AS (
    SELECT mandate.cliente_id
    FROM public.mandados AS mandate
    WHERE mandate.id = p_mandado_id
  ),
  service_dates AS (
    SELECT COALESCE(trip.fin_viaje, trip.actualizado_en, trip.creado_en) AS service_at
    FROM public.viajes AS trip
    JOIN public.pasajeros AS passenger ON passenger.id = trip.pasajero_id
    JOIN target_client AS client ON passenger.perfil_id = client.cliente_id
    WHERE trip.estado = 'completado'
    UNION ALL
    SELECT COALESCE(mandate.entregado_en, mandate.actualizado_en, mandate.creado_en)
    FROM public.mandados AS mandate
    JOIN target_client AS client ON client.cliente_id = mandate.cliente_id
    WHERE mandate.estado = 'entregado'
  ),
  verified_ratings AS (
    SELECT rating.puntuacion, rating.etiqueta_pago
    FROM public.calificaciones AS rating
    JOIN target_client AS client ON client.cliente_id = rating.destino_id
    WHERE rating.destino_tipo = 'pasajero'
      AND (
        EXISTS (
          SELECT 1
          FROM public.viajes AS trip
          JOIN public.pasajeros AS passenger ON passenger.id = trip.pasajero_id
          WHERE trip.id = rating.viaje_id
            AND passenger.perfil_id = client.cliente_id
            AND trip.estado = 'completado'
        )
        OR EXISTS (
          SELECT 1
          FROM public.mandados AS mandate
          WHERE mandate.id = rating.mandado_id
            AND mandate.cliente_id = client.cliente_id
            AND mandate.estado = 'entregado'
        )
      )
  ),
  cancellation_count AS (
    SELECT COUNT(*)::integer AS total
    FROM (
      SELECT trip.id
      FROM public.viajes AS trip
      JOIN public.pasajeros AS passenger ON passenger.id = trip.pasajero_id
      JOIN target_client AS client ON passenger.perfil_id = client.cliente_id
      WHERE trip.estado = 'cancelado' AND trip.quien_cancelo = 'pasajero'
      UNION ALL
      SELECT mandate.id
      FROM public.mandados AS mandate
      JOIN target_client AS client ON client.cliente_id = mandate.cliente_id
      WHERE mandate.estado = 'cancelado' AND mandate.cancelado_por = client.cliente_id
    ) AS cancellations
  )
  SELECT
    client_profile.nombre::text,
    NOT EXISTS (SELECT 1 FROM service_dates),
    (SELECT COUNT(*)::integer FROM service_dates),
    cancellation_count.total,
    (SELECT MAX(service_at) FROM service_dates),
    (SELECT ROUND(AVG(puntuacion)::numeric, 2) FROM verified_ratings),
    (SELECT COUNT(*)::integer FROM verified_ratings WHERE etiqueta_pago = 'paga_completo'),
    (SELECT COUNT(*)::integer FROM verified_ratings WHERE etiqueta_pago = 'pago_tarde'),
    (SELECT COUNT(*)::integer FROM verified_ratings WHERE etiqueta_pago = 'no_pago')
  FROM target_client
  JOIN public.perfiles AS client_profile ON client_profile.id = target_client.cliente_id
  CROSS JOIN cancellation_count;
END;
$$;

CREATE OR REPLACE FUNCTION public.calificar_mandado(
  p_mandado_id uuid,
  p_puntuacion integer,
  p_etiqueta_pago text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_cliente_id uuid;
  v_chofer_perfil_id uuid;
  v_estado text;
  v_pago_estado text;
  v_origen_tipo text;
  v_destino_tipo text;
  v_destino_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una cuenta autenticada' USING ERRCODE = '42501';
  END IF;
  IF p_puntuacion NOT BETWEEN 1 AND 5 THEN
    RAISE EXCEPTION 'La calificación debe estar entre 1 y 5 estrellas' USING ERRCODE = '22023';
  END IF;

  SELECT mandate.cliente_id, driver.perfil_id, mandate.estado, mandate.pago_mandado_estado
  INTO v_cliente_id, v_chofer_perfil_id, v_estado, v_pago_estado
  FROM public.mandados AS mandate
  LEFT JOIN public.choferes AS driver ON driver.id = mandate.chofer_id
  WHERE mandate.id = p_mandado_id;

  IF NOT FOUND OR v_estado <> 'entregado' OR v_chofer_perfil_id IS NULL THEN
    RAISE EXCEPTION 'Solo se puede calificar un mandado entregado' USING ERRCODE = '55000';
  END IF;

  IF auth.uid() = v_cliente_id THEN
    v_origen_tipo := 'pasajero';
    v_destino_tipo := 'chofer';
    v_destino_id := v_chofer_perfil_id;
    IF p_etiqueta_pago IS NOT NULL THEN
      RAISE EXCEPTION 'El cliente no registra etiquetas de pago' USING ERRCODE = '22023';
    END IF;
  ELSIF auth.uid() = v_chofer_perfil_id THEN
    v_origen_tipo := 'chofer';
    v_destino_tipo := 'pasajero';
    v_destino_id := v_cliente_id;
    IF (
      v_pago_estado = 'no_pagado'
      AND p_etiqueta_pago IS DISTINCT FROM 'no_pago'
    ) OR (
      v_pago_estado = 'pagado'
      AND (
        p_etiqueta_pago IS NULL
        OR p_etiqueta_pago NOT IN ('paga_completo', 'pago_tarde')
      )
    ) OR v_pago_estado NOT IN ('pagado', 'no_pagado') THEN
      RAISE EXCEPTION 'La etiqueta de pago debe coincidir con el pago registrado' USING ERRCODE = '22023';
    END IF;
  ELSE
    RAISE EXCEPTION 'No autorizado para calificar este mandado' USING ERRCODE = '42501';
  END IF;

  INSERT INTO public.calificaciones (
    origen_tipo, origen_id, destino_tipo, destino_id,
    puntuacion, mandado_id, etiqueta_pago
  ) VALUES (
    v_origen_tipo, auth.uid(), v_destino_tipo, v_destino_id,
    p_puntuacion, p_mandado_id, p_etiqueta_pago
  );
END;
$$;

REVOKE ALL ON FUNCTION public.validar_calificacion_mandado() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.obtener_referencia_cliente_para_mandado(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.calificar_mandado(uuid, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.obtener_referencia_cliente_para_mandado(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.calificar_mandado(uuid, integer, text) TO authenticated;
