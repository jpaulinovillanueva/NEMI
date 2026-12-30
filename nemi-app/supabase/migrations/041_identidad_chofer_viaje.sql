CREATE OR REPLACE FUNCTION public.obtener_identidad_chofer_viaje(p_viaje_id uuid)
RETURNS TABLE (
  nombre text,
  foto_perfil text,
  calificacion_promedio numeric,
  cantidad_calificaciones bigint,
  numero_economico text,
  color text,
  placa text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.viajes AS ride
    JOIN public.pasajeros AS passenger ON passenger.id = ride.pasajero_id
    JOIN public.perfiles AS requester ON requester.id = passenger.perfil_id
    WHERE ride.id = p_viaje_id
      AND passenger.perfil_id = auth.uid()
      AND requester.tipo_usuario = 'pasajero'
  ) THEN
    RAISE EXCEPTION 'No tienes permiso para consultar los datos del chofer de este viaje'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    driver_profile.nombre::text,
    driver_profile.foto_perfil::text,
    ratings.promedio,
    ratings.cantidad,
    vehicle.numero_economico::text,
    vehicle.color::text,
    vehicle.placa::text
  FROM public.viajes AS ride
  JOIN public.choferes AS driver ON driver.id = ride.chofer_id
  JOIN public.perfiles AS driver_profile ON driver_profile.id = driver.perfil_id
  LEFT JOIN public.turnos_chofer AS shift ON shift.id = ride.turno_chofer_id
  LEFT JOIN public.vehiculos AS vehicle
    ON vehicle.id = coalesce(ride.vehiculo_id, shift.vehiculo_id)
  CROSS JOIN LATERAL (
    SELECT
      avg(rating.puntuacion)::numeric(3, 2) AS promedio,
      count(*)::bigint AS cantidad
    FROM public.calificaciones AS rating
    WHERE rating.destino_tipo = 'chofer'
      AND rating.destino_id = driver.id
      AND rating.viaje_id IS NOT NULL
  ) AS ratings
  WHERE ride.id = p_viaje_id
    AND ride.chofer_id IS NOT NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.obtener_identidad_chofer_viaje(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.obtener_identidad_chofer_viaje(uuid) TO authenticated;
