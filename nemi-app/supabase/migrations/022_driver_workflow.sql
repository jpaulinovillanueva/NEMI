CREATE POLICY "asignaciones_vehiculo_select_own_or_support" ON public.asignaciones_vehiculo
  FOR SELECT TO authenticated
  USING (
    chofer_id IN (SELECT id FROM public.choferes WHERE perfil_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.perfiles
      WHERE id = auth.uid() AND tipo_usuario IN ('soporte', 'admin')
    )
  );

GRANT SELECT ON public.asignaciones_vehiculo TO authenticated;

CREATE OR REPLACE FUNCTION public.solicitud_disponible_para_chofer(p_solicitud_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.solicitudes_viaje solicitud
    JOIN public.pasajeros pasajero ON pasajero.id = solicitud.pasajero_id
    JOIN public.perfiles perfil_pasajero ON perfil_pasajero.id = pasajero.perfil_id
    JOIN public.choferes chofer ON chofer.perfil_id = auth.uid()
    JOIN public.perfiles perfil_chofer ON perfil_chofer.id = chofer.perfil_id
    WHERE solicitud.id = p_solicitud_id
      AND solicitud.estado = 'pendiente'
      AND perfil_pasajero.region_id = perfil_chofer.region_id
  );
$$;

REVOKE ALL ON FUNCTION public.solicitud_disponible_para_chofer(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.solicitud_disponible_para_chofer(uuid) TO authenticated;

CREATE POLICY "solicitudes_viaje_select_available_same_region" ON public.solicitudes_viaje
  FOR SELECT TO authenticated
  USING (
    estado = 'pendiente'
    AND public.solicitud_disponible_para_chofer(id)
  );

CREATE OR REPLACE FUNCTION public.aceptar_solicitud_viaje(
  p_solicitud_id uuid,
  p_turno_chofer_id uuid
)
RETURNS public.viajes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_chofer public.choferes%ROWTYPE;
  v_turno public.turnos_chofer%ROWTYPE;
  v_solicitud public.solicitudes_viaje%ROWTYPE;
  v_region_chofer uuid;
  v_region_pasajero uuid;
  v_tarifa_base numeric(10, 2);
  v_tarifa_por_km numeric(10, 2);
  v_viaje public.viajes%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada' USING ERRCODE = '28000';
  END IF;

  SELECT * INTO v_chofer
  FROM public.choferes
  WHERE perfil_id = auth.uid();
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solo un chofer puede aceptar solicitudes' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_turno
  FROM public.turnos_chofer
  WHERE id = p_turno_chofer_id
    AND chofer_id = v_chofer.id
    AND estado = 'activo'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Se requiere un turno activo propio' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_solicitud
  FROM public.solicitudes_viaje
  WHERE id = p_solicitud_id
  FOR UPDATE;
  IF NOT FOUND OR v_solicitud.estado <> 'pendiente' THEN
    RAISE EXCEPTION 'La solicitud ya no está disponible' USING ERRCODE = 'P0001';
  END IF;

  SELECT region_id INTO v_region_chofer
  FROM public.perfiles
  WHERE id = v_chofer.perfil_id;

  SELECT perfil.region_id INTO v_region_pasajero
  FROM public.pasajeros pasajero
  JOIN public.perfiles perfil ON perfil.id = pasajero.perfil_id
  WHERE pasajero.id = v_solicitud.pasajero_id;

  IF v_region_chofer IS NULL OR v_region_pasajero IS NULL OR v_region_chofer <> v_region_pasajero THEN
    RAISE EXCEPTION 'La solicitud pertenece a otra región' USING ERRCODE = '42501';
  END IF;

  SELECT tarifa_base, tarifa_por_km
  INTO v_tarifa_base, v_tarifa_por_km
  FROM public.configuracion_regional
  WHERE region_id = v_region_chofer;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No hay tarifas configuradas para la región' USING ERRCODE = 'P0002';
  END IF;

  INSERT INTO public.viajes (
    solicitud_id, pasajero_id, chofer_id, turno_chofer_id,
    origen_lat, origen_lng, origen_referencia,
    destino_lat, destino_lng, destino_referencia, distancia_km,
    tarifa_base, tarifa_por_km, tarifa_total, tarifa_chofer, tarifa_plataforma, estado
  ) VALUES (
    v_solicitud.id, v_solicitud.pasajero_id, v_chofer.id, v_turno.id,
    v_solicitud.origen_lat, v_solicitud.origen_lng, v_solicitud.origen_referencia,
    v_solicitud.destino_lat, v_solicitud.destino_lng, v_solicitud.destino_referencia,
    v_solicitud.distancia_estimada, v_tarifa_base, v_tarifa_por_km,
    v_tarifa_base + v_solicitud.distancia_estimada * v_tarifa_por_km,
    (v_tarifa_base + v_solicitud.distancia_estimada * v_tarifa_por_km) * 0.8,
    (v_tarifa_base + v_solicitud.distancia_estimada * v_tarifa_por_km) * 0.2,
    'asignado'
  )
  RETURNING * INTO v_viaje;

  UPDATE public.solicitudes_viaje
  SET estado = 'aceptada', actualizado_en = now()
  WHERE id = v_solicitud.id;

  RETURN v_viaje;
END;
$$;

REVOKE ALL ON FUNCTION public.aceptar_solicitud_viaje(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.aceptar_solicitud_viaje(uuid, uuid) TO authenticated;
