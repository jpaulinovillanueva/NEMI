ALTER TABLE public.compartir_viaje
  ADD COLUMN IF NOT EXISTS revoked_at timestamptz,
  ADD COLUMN IF NOT EXISTS revoked_by uuid REFERENCES public.perfiles(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS revocation_reason text;

ALTER TABLE public.compartir_viaje
  DROP CONSTRAINT IF EXISTS compartir_viaje_revocation_pair_check,
  ADD CONSTRAINT compartir_viaje_revocation_pair_check
    CHECK ((revoked_at IS NULL) = (revoked_by IS NULL)),
  DROP CONSTRAINT IF EXISTS compartir_viaje_revocation_reason_check,
  ADD CONSTRAINT compartir_viaje_revocation_reason_check
    CHECK (revoked_at IS NOT NULL OR revocation_reason IS NULL);

CREATE INDEX IF NOT EXISTS idx_compartir_viaje_owner_active
  ON public.compartir_viaje (pasajero_id, expire_en DESC)
  WHERE revoked_at IS NULL;

REVOKE INSERT, UPDATE, DELETE ON public.compartir_viaje FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.crear_compartir_viaje(p_viaje_id uuid)
RETURNS public.compartir_viaje
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_pasajero_id uuid;
  v_viaje_id uuid;
  v_anterior record;
  v_enlace public.compartir_viaje%ROWTYPE;
  v_ahora timestamptz := now();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;
  IF public.current_user_role() IS DISTINCT FROM 'pasajero' THEN
    RAISE EXCEPTION 'Solo el pasajero propietario puede compartir el viaje'
      USING ERRCODE = '42501';
  END IF;

  SELECT pasajero.id
  INTO v_pasajero_id
  FROM public.pasajeros AS pasajero
  WHERE pasajero.perfil_id = v_actor;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No autorizado para compartir este viaje'
      USING ERRCODE = '42501';
  END IF;

  SELECT viaje.id
  INTO v_viaje_id
  FROM public.viajes AS viaje
  WHERE viaje.id = p_viaje_id
    AND viaje.pasajero_id = v_pasajero_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'No autorizado para compartir este viaje'
      USING ERRCODE = '42501';
  END IF;

  FOR v_anterior IN
    SELECT enlace.id
    FROM public.compartir_viaje AS enlace
    WHERE enlace.viaje_id = p_viaje_id
      AND enlace.revoked_at IS NULL
      AND enlace.expire_en > v_ahora
    FOR UPDATE
  LOOP
    UPDATE public.compartir_viaje
    SET revoked_at = v_ahora,
        revoked_by = v_actor,
        revocation_reason = 'Sustituido por un nuevo enlace'
    WHERE id = v_anterior.id;

    INSERT INTO public.auditoria (perfil_id, accion, tabla, registro_id, detalles)
    VALUES (
      v_actor,
      'compartir_viaje_revocado',
      'compartir_viaje',
      v_anterior.id,
      jsonb_build_object(
        'motivo', 'Sustituido por un nuevo enlace',
        'viaje_id', p_viaje_id,
        'revoked_at', v_ahora
      )
    );
  END LOOP;

  INSERT INTO public.compartir_viaje (
    viaje_id,
    pasajero_id,
    token_acceso,
    expire_en,
    accesos
  )
  VALUES (
    p_viaje_id,
    v_pasajero_id,
    gen_random_uuid()::text,
    v_ahora + interval '24 hours',
    0
  )
  RETURNING * INTO v_enlace;

  INSERT INTO public.auditoria (perfil_id, accion, tabla, registro_id, detalles)
  VALUES (
    v_actor,
    'compartir_viaje_creado',
    'compartir_viaje',
    v_enlace.id,
    jsonb_build_object('viaje_id', p_viaje_id, 'expire_en', v_enlace.expire_en)
  );

  RETURN v_enlace;
END;
$$;

REVOKE ALL ON FUNCTION public.crear_compartir_viaje(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crear_compartir_viaje(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.revocar_compartir_viaje(
  p_compartir_viaje_id uuid,
  p_motivo text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_pasajero_perfil_id uuid;
  v_enlace public.compartir_viaje%ROWTYPE;
  v_motivo text := nullif(trim(p_motivo), '');
  v_ahora timestamptz := now();
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;
  IF public.current_user_role() IS DISTINCT FROM 'pasajero' THEN
    RAISE EXCEPTION 'Solo el pasajero propietario puede revocar el enlace'
      USING ERRCODE = '42501';
  END IF;
  IF p_motivo IS NOT NULL AND length(trim(p_motivo)) > 500 THEN
    RAISE EXCEPTION 'El motivo no puede superar 500 caracteres'
      USING ERRCODE = '22023';
  END IF;

  SELECT enlace.*
  INTO v_enlace
  FROM public.compartir_viaje AS enlace
  WHERE enlace.id = p_compartir_viaje_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Enlace no encontrado'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT pasajero.perfil_id
  INTO v_pasajero_perfil_id
  FROM public.pasajeros AS pasajero
  WHERE pasajero.id = v_enlace.pasajero_id;

  IF v_pasajero_perfil_id IS DISTINCT FROM v_actor THEN
    RAISE EXCEPTION 'No autorizado para revocar este enlace'
      USING ERRCODE = '42501';
  END IF;

  IF v_enlace.revoked_at IS NOT NULL THEN
    RETURN v_enlace.id;
  END IF;

  UPDATE public.compartir_viaje
  SET revoked_at = v_ahora,
      revoked_by = v_actor,
      revocation_reason = coalesce(v_motivo, 'Revocado por el propietario')
  WHERE id = v_enlace.id;

  INSERT INTO public.auditoria (perfil_id, accion, tabla, registro_id, detalles)
  VALUES (
    v_actor,
    'compartir_viaje_revocado',
    'compartir_viaje',
    v_enlace.id,
    jsonb_build_object(
      'motivo', coalesce(v_motivo, 'Revocado por el propietario'),
      'viaje_id', v_enlace.viaje_id,
      'revoked_at', v_ahora
    )
  );

  RETURN v_enlace.id;
END;
$$;

REVOKE ALL ON FUNCTION public.revocar_compartir_viaje(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revocar_compartir_viaje(uuid, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.obtener_viaje_compartido(p_token text)
RETURNS TABLE (
  viaje_id uuid,
  estado text,
  origen_lat numeric,
  origen_lng numeric,
  origen_referencia text,
  destino_lat numeric,
  destino_lng numeric,
  destino_referencia text,
  compartido_hasta timestamptz
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF p_token IS NULL OR length(trim(p_token)) < 32 THEN
    RAISE EXCEPTION 'Enlace no encontrado, expirado o revocado'
      USING ERRCODE = 'P0002';
  END IF;

  RETURN QUERY
  WITH enlace_actualizado AS (
    UPDATE public.compartir_viaje AS enlace
    SET accesos = coalesce(enlace.accesos, 0) + 1,
        actualizado_en = now()
    WHERE enlace.token_acceso = p_token
      AND enlace.revoked_at IS NULL
      AND enlace.expire_en > now()
      AND EXISTS (
        SELECT 1
        FROM public.viajes AS viaje
        WHERE viaje.id = enlace.viaje_id
          AND viaje.estado IN ('asignado', 'en_camino', 'llegue', 'iniciado')
      )
    RETURNING enlace.viaje_id, enlace.expire_en
  )
  SELECT
    viaje.id,
    viaje.estado::text,
    viaje.origen_lat::numeric,
    viaje.origen_lng::numeric,
    viaje.origen_referencia,
    viaje.destino_lat::numeric,
    viaje.destino_lng::numeric,
    viaje.destino_referencia,
    enlace_actualizado.expire_en
  FROM enlace_actualizado
  JOIN public.viajes AS viaje ON viaje.id = enlace_actualizado.viaje_id
  WHERE viaje.estado IN ('asignado', 'en_camino', 'llegue', 'iniciado');

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Enlace no encontrado, expirado o revocado'
      USING ERRCODE = 'P0002';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.obtener_viaje_compartido(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.obtener_viaje_compartido(text) TO anon, authenticated;

ALTER TABLE public.sos_eventos
  DROP CONSTRAINT IF EXISTS sos_eventos_estado_check,
  ADD CONSTRAINT sos_eventos_estado_check
    CHECK (estado IN ('abierto', 'en_proceso', 'cancelacion_solicitada', 'resuelto', 'cancelado'));

DROP POLICY IF EXISTS "sos_eventos_insert_own" ON public.sos_eventos;
CREATE POLICY "sos_eventos_insert_own" ON public.sos_eventos
  FOR INSERT TO authenticated
  WITH CHECK (
    origen_id = auth.uid()
    AND origen_tipo = public.current_user_role()
    AND origen_tipo IN ('pasajero', 'chofer')
    AND estado = 'abierto'
  );

REVOKE UPDATE, DELETE ON public.sos_eventos FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.transicionar_sos(
  p_sos_id uuid,
  p_accion text,
  p_motivo text DEFAULT NULL
)
RETURNS public.sos_eventos
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_actor_role text;
  v_actor_region uuid;
  v_origen_region uuid;
  v_evento public.sos_eventos%ROWTYPE;
  v_estado_anterior text;
  v_estado_nuevo text;
  v_motivo text := nullif(trim(p_motivo), '');
BEGIN
  IF v_actor IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;
  IF p_motivo IS NOT NULL AND length(trim(p_motivo)) > 500 THEN
    RAISE EXCEPTION 'El motivo no puede superar 500 caracteres'
      USING ERRCODE = '22023';
  END IF;

  SELECT evento.*
  INTO v_evento
  FROM public.sos_eventos AS evento
  WHERE evento.id = p_sos_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Evento SOS no encontrado'
      USING ERRCODE = 'P0002';
  END IF;

  v_actor_role := public.current_user_role();
  IF v_actor_role IN ('soporte', 'admin') THEN
    IF p_accion NOT IN ('atender', 'resolver') THEN
      RAISE EXCEPTION 'Acción no permitida para soporte'
        USING ERRCODE = '42501';
    END IF;

    IF v_actor_role = 'soporte' THEN
      SELECT perfil.region_id INTO v_actor_region
      FROM public.perfiles AS perfil
      WHERE perfil.id = v_actor;
      SELECT perfil.region_id INTO v_origen_region
      FROM public.perfiles AS perfil
      WHERE perfil.id = v_evento.origen_id;

      IF v_actor_region IS NULL OR v_actor_region IS DISTINCT FROM v_origen_region THEN
        RAISE EXCEPTION 'Evento SOS fuera de la región asignada'
          USING ERRCODE = '42501';
      END IF;
    END IF;
  ELSE
    IF v_evento.origen_id IS DISTINCT FROM v_actor
      OR v_actor_role IS NULL
      OR v_actor_role NOT IN ('pasajero', 'chofer')
      OR p_accion <> 'cancelar' THEN
      RAISE EXCEPTION 'No autorizado para modificar este evento SOS'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  v_estado_anterior := v_evento.estado;
  v_estado_nuevo := v_evento.estado;

  CASE p_accion
    WHEN 'cancelar' THEN
      IF v_evento.estado = 'abierto' THEN
        v_estado_nuevo := 'cancelado';
      ELSIF v_evento.estado = 'en_proceso' THEN
        v_estado_nuevo := 'cancelacion_solicitada';
      ELSIF v_evento.estado IN ('cancelado', 'cancelacion_solicitada') THEN
        RETURN v_evento;
      ELSE
        RAISE EXCEPTION 'El evento SOS ya no puede cancelarse'
          USING ERRCODE = '22023';
      END IF;
    WHEN 'atender' THEN
      IF v_evento.estado = 'en_proceso' THEN
        RETURN v_evento;
      ELSIF v_evento.estado <> 'abierto' THEN
        RAISE EXCEPTION 'El evento SOS no está disponible para atención'
          USING ERRCODE = '22023';
      END IF;
      v_estado_nuevo := 'en_proceso';
    WHEN 'resolver' THEN
      IF v_evento.estado = 'resuelto' THEN
        RETURN v_evento;
      ELSIF v_evento.estado NOT IN ('abierto', 'en_proceso', 'cancelacion_solicitada') THEN
        RAISE EXCEPTION 'El evento SOS no puede resolverse en su estado actual'
          USING ERRCODE = '22023';
      END IF;
      v_estado_nuevo := 'resuelto';
    ELSE
      RAISE EXCEPTION 'Acción SOS no reconocida'
        USING ERRCODE = '22023';
  END CASE;

  IF v_motivo IS NULL THEN
    v_motivo := CASE p_accion
      WHEN 'cancelar' THEN 'Cancelación solicitada por el origen'
      WHEN 'atender' THEN 'Evento tomado por soporte'
      ELSE 'Resolución registrada por soporte'
    END;
  END IF;

  UPDATE public.sos_eventos
  SET estado = v_estado_nuevo,
      resuelto_por = CASE WHEN p_accion = 'resolver' THEN v_actor ELSE resuelto_por END,
      fecha_resolucion = CASE WHEN p_accion = 'resolver' THEN now() ELSE fecha_resolucion END,
      notas_soporte = CASE WHEN p_accion = 'resolver' THEN v_motivo ELSE notas_soporte END
  WHERE id = v_evento.id
  RETURNING * INTO v_evento;

  INSERT INTO public.auditoria (perfil_id, accion, tabla, registro_id, detalles)
  VALUES (
    v_actor,
    'sos_' || p_accion,
    'sos_eventos',
    v_evento.id,
    jsonb_build_object(
      'estado_anterior', v_estado_anterior,
      'estado_nuevo', v_estado_nuevo,
      'motivo', v_motivo,
      'origen_id', v_evento.origen_id,
      'origen_tipo', v_evento.origen_tipo
    )
  );

  RETURN v_evento;
END;
$$;

REVOKE ALL ON FUNCTION public.transicionar_sos(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.transicionar_sos(uuid, text, text) TO authenticated;
