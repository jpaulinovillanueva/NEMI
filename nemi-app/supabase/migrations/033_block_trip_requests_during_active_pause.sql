-- 033: bloqueo defensivo de nuevas solicitudes de viaje durante una pausa activa.
-- Una clave reutilizada por el mismo usuario devuelve la solicitud original.
-- Una clave nueva durante una pausa queda bloqueada antes del INSERT.

CREATE OR REPLACE FUNCTION public.crear_solicitud_viaje(
  p_region_id uuid,
  p_zona_origen_id uuid,
  p_zona_destino_id uuid,
  p_origen_lat numeric,
  p_origen_lng numeric,
  p_origen_referencia text,
  p_destino_lat numeric,
  p_destino_lng numeric,
  p_destino_referencia text,
  p_distancia_estimada numeric,
  p_plazas_ocupadas integer,
  p_bebes_sin_plaza integer,
  p_idempotency_key text
)
RETURNS public.solicitudes_viaje
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_profile public.perfiles%ROWTYPE;
  v_passenger_id uuid;
  v_max_passengers integer;
  v_pause_until timestamp with time zone;
  v_existing public.solicitudes_viaje%ROWTYPE;
  v_result public.solicitudes_viaje%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_profile
  FROM public.perfiles
  WHERE id = auth.uid();
  IF NOT FOUND OR v_profile.tipo_usuario <> 'pasajero'
    OR v_profile.region_id IS DISTINCT FROM p_region_id THEN
    RAISE EXCEPTION 'La región del servicio debe ser la región autorizada del pasajero'
      USING ERRCODE = '42501';
  END IF;

  SELECT id INTO v_passenger_id
  FROM public.pasajeros
  WHERE perfil_id = auth.uid();
  IF v_passenger_id IS NULL THEN
    RAISE EXCEPTION 'No existe un perfil de pasajero válido'
      USING ERRCODE = '42501';
  END IF;

  IF p_idempotency_key IS NULL
    OR pg_catalog.length(pg_catalog.btrim(p_idempotency_key)) NOT BETWEEN 8 AND 200 THEN
    RAISE EXCEPTION 'Se requiere una clave de idempotencia válida'
      USING ERRCODE = '22023';
  END IF;

  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(v_profile.id::text)::bigint
  );
  PERFORM pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtext(pg_catalog.btrim(p_idempotency_key))::bigint
  );

  SELECT * INTO v_existing
  FROM public.solicitudes_viaje
  WHERE idempotency_key = pg_catalog.btrim(p_idempotency_key)
  LIMIT 1
  FOR UPDATE;
  IF FOUND THEN
    IF v_existing.pasajero_id IS DISTINCT FROM v_passenger_id THEN
      RAISE EXCEPTION 'IDEMPOTENCY_KEY_CONFLICT'
        USING ERRCODE = 'P0003';
    END IF;
    IF v_existing.region_id IS DISTINCT FROM p_region_id
      OR v_existing.zona_origen_id IS DISTINCT FROM p_zona_origen_id
      OR v_existing.zona_destino_id IS DISTINCT FROM p_zona_destino_id
      OR v_existing.origen_lat IS DISTINCT FROM p_origen_lat
      OR v_existing.origen_lng IS DISTINCT FROM p_origen_lng
      OR v_existing.origen_referencia IS DISTINCT FROM pg_catalog.btrim(p_origen_referencia)
      OR v_existing.destino_lat IS DISTINCT FROM p_destino_lat
      OR v_existing.destino_lng IS DISTINCT FROM p_destino_lng
      OR v_existing.destino_referencia IS DISTINCT FROM pg_catalog.btrim(p_destino_referencia)
      OR v_existing.distancia_estimada IS DISTINCT FROM p_distancia_estimada
      OR v_existing.plazas_ocupadas IS DISTINCT FROM p_plazas_ocupadas
      OR v_existing.bebes_sin_plaza IS DISTINCT FROM p_bebes_sin_plaza THEN
      RAISE EXCEPTION 'IDEMPOTENCY_KEY_CONFLICT'
        USING ERRCODE = 'P0003';
    END IF;
    RETURN v_existing;
  END IF;

  SELECT c.pausa_hasta INTO v_pause_until
  FROM public.cancelaciones c
  WHERE c.usuario_id = v_profile.id
    AND c.pausa_desde IS NOT NULL
    AND c.pausa_hasta IS NOT NULL
    AND c.pausa_hasta > pg_catalog.now()
    AND c.revertida = false
  ORDER BY c.creado_en DESC
  LIMIT 1;
  IF v_pause_until IS NOT NULL THEN
    RAISE EXCEPTION 'PAUSA_CANCELACIONES_ACTIVA: Cuenta en pausa por cancelaciones'
      USING ERRCODE = 'P0001';
  END IF;

  SELECT config.max_pasajeros_cobrables
  INTO v_max_passengers
  FROM public.configuracion_regional AS config
  JOIN public.regiones AS region ON region.id = config.region_id
  WHERE config.region_id = v_profile.region_id
    AND region.activo
    AND region.operativa;
  IF v_max_passengers IS NULL THEN
    RAISE EXCEPTION 'La región no está habilitada para el piloto'
      USING ERRCODE = '42501';
  END IF;

  IF p_plazas_ocupadas IS NULL OR p_plazas_ocupadas < 1
    OR p_plazas_ocupadas > v_max_passengers
    OR p_bebes_sin_plaza IS NULL OR p_bebes_sin_plaza < 0 THEN
    RAISE EXCEPTION 'La cantidad de plazas o bebés no es válida para esta región'
      USING ERRCODE = '22023';
  END IF;
  IF p_origen_lat IS NULL OR p_destino_lat IS NULL
    OR p_origen_lng IS NULL OR p_destino_lng IS NULL
    OR p_origen_lat NOT BETWEEN -90 AND 90 OR p_destino_lat NOT BETWEEN -90 AND 90
    OR p_origen_lng NOT BETWEEN -180 AND 180 OR p_destino_lng NOT BETWEEN -180 AND 180
    OR p_distancia_estimada IS NULL OR p_distancia_estimada < 0
    OR pg_catalog.length(pg_catalog.btrim(pg_catalog.coalesce(p_origen_referencia, ''))) NOT BETWEEN 1 AND 500
    OR pg_catalog.length(pg_catalog.btrim(pg_catalog.coalesce(p_destino_referencia, ''))) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'La ruta contiene datos no válidos'
      USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.zonas
    WHERE id = p_zona_origen_id
      AND region_id = v_profile.region_id
      AND activa AND operativa
  ) OR (
    p_zona_destino_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.zonas
      WHERE id = p_zona_destino_id
        AND region_id = v_profile.region_id
        AND activa AND operativa
    )
  ) THEN
    RAISE EXCEPTION 'Las zonas deben estar activas y pertenecer a la región del servicio'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.solicitudes_viaje (
    pasajero_id,
    origen_lat,
    origen_lng,
    origen_referencia,
    destino_lat,
    destino_lng,
    destino_referencia,
    distancia_estimada,
    tarifa_estimada,
    estado,
    region_id,
    zona_origen_id,
    zona_destino_id,
    plazas_ocupadas,
    bebes_sin_plaza,
    idempotency_key
  )
  VALUES (
    v_passenger_id,
    p_origen_lat,
    p_origen_lng,
    pg_catalog.btrim(p_origen_referencia),
    p_destino_lat,
    p_destino_lng,
    pg_catalog.btrim(p_destino_referencia),
    p_distancia_estimada,
    NULL,
    'pendiente',
    v_profile.region_id,
    p_zona_origen_id,
    p_zona_destino_id,
    p_plazas_ocupadas,
    p_bebes_sin_plaza,
    pg_catalog.btrim(p_idempotency_key)
  )
  ON CONFLICT (pasajero_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL
    DO NOTHING
  RETURNING * INTO v_result;
  IF NOT FOUND THEN
    SELECT * INTO v_result
    FROM public.solicitudes_viaje
    WHERE pasajero_id = v_passenger_id
      AND idempotency_key = pg_catalog.btrim(p_idempotency_key);
  END IF;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.crear_solicitud_viaje(
  uuid, uuid, uuid, numeric, numeric, text, numeric, numeric, text, numeric, integer, integer, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.crear_solicitud_viaje(
  uuid, uuid, uuid, numeric, numeric, text, numeric, numeric, text, numeric, integer, integer, text
) TO authenticated;
