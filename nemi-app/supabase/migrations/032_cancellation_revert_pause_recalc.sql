-- 032: recálculo de pausa al revertir una cancelación atribuible y lectura de viajes bloqueados.
-- Regla aprobada: tras la reversión se recalcula el contador vigente (atribuibles no revertidas,
-- últimos 30 días). Si queda por debajo de 5, se levanta la pausa por cancelaciones vigente del
-- usuario (la única pausa existente se registra en cancelaciones.pausa_desde/pausa_hasta, creada solo
-- por cancel_service). Si quedan 5 o más, la pausa permanece hasta su vencimiento original.
-- No crea pausas, no extiende ni reinicia las 24 h, no borra historial ni toca numero_en_30d/nivel.

CREATE OR REPLACE FUNCTION public.revertir_cancelacion_atribuible(
  p_cancelacion_id uuid,
  p_motivo text
)
RETURNS public.cancelaciones
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_ahora timestamp with time zone := pg_catalog.now();
  v_actor public.perfiles%ROWTYPE;
  v_cancelacion public.cancelaciones%ROWTYPE;
  v_motivo text := nullif(pg_catalog.btrim(coalesce(p_motivo, '')), '');
  v_vigente integer;
  v_en_ventana boolean;
  v_pausa_levantada boolean := false;
  v_pausa_original timestamp with time zone;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada' USING ERRCODE = '28000';
  END IF;
  SELECT * INTO v_actor FROM public.perfiles WHERE id = v_uid;
  IF NOT FOUND OR v_actor.tipo_usuario <> 'soporte' OR v_actor.region_id IS NULL THEN
    RAISE EXCEPTION 'Solo soporte regional puede revertir cancelaciones' USING ERRCODE = '42501';
  END IF;
  IF v_motivo IS NULL OR pg_catalog.length(v_motivo) > 255 THEN
    RAISE EXCEPTION 'El motivo es obligatorio y admite hasta 255 caracteres' USING ERRCODE = '22023';
  END IF;

  -- Filtrar por región evita distinguir entre inexistente y de otra región.
  SELECT * INTO v_cancelacion
  FROM public.cancelaciones
  WHERE id = p_cancelacion_id AND region_id = v_actor.region_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Cancelación no encontrada en la región de soporte' USING ERRCODE = 'P0002';
  END IF;

  -- Mismo orden de bloqueo que cancel_service: primero el usuario, después las filas.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext(v_cancelacion.usuario_id::text)::bigint);
  SELECT * INTO v_cancelacion
  FROM public.cancelaciones
  WHERE id = p_cancelacion_id AND region_id = v_actor.region_id
  FOR UPDATE;

  IF v_cancelacion.revertida THEN
    RETURN v_cancelacion;
  END IF;
  IF NOT v_cancelacion.atribuible THEN
    RAISE EXCEPTION 'Solo se pueden revertir cancelaciones atribuibles' USING ERRCODE = '22023';
  END IF;

  UPDATE public.cancelaciones
  SET revertida = true, actualizado_en = v_ahora
  WHERE id = p_cancelacion_id
  RETURNING * INTO v_cancelacion;

  v_en_ventana := v_cancelacion.creado_en >= v_ahora - INTERVAL '30 days';

  SELECT pg_catalog.count(*)::integer INTO v_vigente
  FROM public.cancelaciones c
  WHERE c.usuario_id = v_cancelacion.usuario_id
    AND c.atribuible = true
    AND c.revertida = false
    AND c.creado_en >= v_ahora - INTERVAL '30 days';

  IF v_en_ventana AND v_vigente < 5 THEN
    SELECT pg_catalog.max(c.pausa_hasta) INTO v_pausa_original
    FROM public.cancelaciones c
    WHERE c.usuario_id = v_cancelacion.usuario_id
      AND c.pausa_desde IS NOT NULL
      AND c.pausa_hasta > v_ahora
      AND c.revertida = false;

    IF v_pausa_original IS NOT NULL THEN
      -- La pausa termina ahora: nunca se extiende ni se reinicia.
      UPDATE public.cancelaciones c
      SET pausa_hasta = v_ahora, actualizado_en = v_ahora
      WHERE c.usuario_id = v_cancelacion.usuario_id
        AND c.pausa_desde IS NOT NULL
        AND c.pausa_hasta > v_ahora
        AND c.revertida = false;
      v_pausa_levantada := true;
    END IF;
  END IF;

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
      'contador_vigente', v_vigente,
      'pausa_levantada', v_pausa_levantada,
      'pausa_hasta_original', v_pausa_original,
      'motivo', v_motivo
    )
  );

  RETURN v_cancelacion;
END;
$$;

REVOKE ALL ON FUNCTION public.revertir_cancelacion_atribuible(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.revertir_cancelacion_atribuible(uuid, text) TO authenticated;

-- Lectura de viajes activos bloqueados de la región de soporte, con el motivo del bloqueo.
CREATE OR REPLACE FUNCTION public.listar_viajes_bloqueados()
RETURNS TABLE(viaje_id uuid, estado text, motivo_bloqueo text, chofer_id uuid, creado_en timestamp with time zone)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_actor public.perfiles%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada' USING ERRCODE = '28000';
  END IF;
  SELECT * INTO v_actor FROM public.perfiles WHERE id = v_uid;
  IF NOT FOUND OR v_actor.tipo_usuario <> 'soporte' OR v_actor.region_id IS NULL THEN
    RAISE EXCEPTION 'Solo soporte regional puede consultar viajes bloqueados' USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT b.id, b.estado::text, b.motivo, b.chofer_id, b.creado_en
  FROM (
    SELECT v.id, v.estado, v.chofer_id, v.creado_en,
           CASE
             WHEN v.chofer_id IS NULL THEN 'sin_chofer'
             WHEN v.turno_chofer_id IS NULL THEN 'turno_nulo'
             WHEN t.id IS NULL THEN 'turno_inexistente'
             WHEN t.chofer_id IS DISTINCT FROM v.chofer_id THEN 'turno_inconsistente'
             WHEN t.estado = 'finalizado' THEN 'turno_finalizado'
           END AS motivo
    FROM public.viajes v
    LEFT JOIN public.turnos_chofer t ON t.id = v.turno_chofer_id
    WHERE v.region_id = v_actor.region_id
      AND v.estado IN ('asignado', 'en_camino', 'llegue', 'iniciado')
  ) b
  WHERE b.motivo IS NOT NULL
  ORDER BY b.creado_en DESC
  LIMIT 100;
END;
$$;

REVOKE ALL ON FUNCTION public.listar_viajes_bloqueados() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.listar_viajes_bloqueados() TO authenticated;

-- El resumen añade pausa_levantada_reciente (columna nueva, compatible con los consumidores existentes):
-- verdadero si dentro de las 24 h originales de una pausa esta fue retirada por una revisión de soporte.
DROP FUNCTION public.obtener_resumen_cancelaciones(uuid);
CREATE FUNCTION public.obtener_resumen_cancelaciones(p_usuario_id uuid DEFAULT NULL)
RETURNS TABLE(
  usuario_id uuid,
  contador_vigente integer,
  nivel_vigente character varying,
  pausa_activa boolean,
  pausa_hasta timestamp with time zone,
  ventana_dias integer,
  pausa_levantada_reciente boolean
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
  pausa_levantada_reciente := v_pausa IS NULL AND EXISTS (
    SELECT 1 FROM public.cancelaciones c
    WHERE c.usuario_id = v_objetivo
      AND c.pausa_desde IS NOT NULL
      AND c.pausa_desde + INTERVAL '24 hours' > v_ahora
      AND (c.revertida OR c.pausa_hasta < c.pausa_desde + INTERVAL '24 hours')
  );
  RETURN NEXT;
END;
$function$;

REVOKE ALL ON FUNCTION public.obtener_resumen_cancelaciones(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.obtener_resumen_cancelaciones(uuid) TO authenticated;
