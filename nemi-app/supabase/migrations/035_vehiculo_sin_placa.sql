ALTER TABLE public.vehiculos
  ADD COLUMN numero_economico varchar(30),
  ADD COLUMN color varchar(50),
  ALTER COLUMN placa DROP NOT NULL,
  ALTER COLUMN chasis DROP NOT NULL,
  DROP CONSTRAINT vehiculos_placa_key,
  DROP CONSTRAINT vehiculos_chasis_key,
  ADD CONSTRAINT vehiculos_identificador_check
    CHECK (
      NULLIF(btrim(placa), '') IS NOT NULL
      OR NULLIF(btrim(numero_economico), '') IS NOT NULL
    );

CREATE UNIQUE INDEX vehiculos_placa_unique_idx
  ON public.vehiculos (upper(regexp_replace(btrim(placa), '[[:space:]]+', '', 'g')))
  WHERE NULLIF(btrim(placa), '') IS NOT NULL;

CREATE UNIQUE INDEX vehiculos_chasis_unique_idx
  ON public.vehiculos (btrim(chasis))
  WHERE NULLIF(btrim(chasis), '') IS NOT NULL;

CREATE UNIQUE INDEX vehiculos_region_numero_economico_unique_idx
  ON public.vehiculos (region_id, numero_economico)
  WHERE numero_economico IS NOT NULL;

DROP FUNCTION public.registrar_vehiculo_chofer(
  uuid, text, text, text, integer, text, text, text
);

CREATE FUNCTION public.registrar_vehiculo_chofer(
  p_region_id uuid,
  p_tipo text,
  p_placa text,
  p_chasis text,
  p_capacidad_plazas integer,
  p_tipo_relacion text,
  p_foto_unidad text DEFAULT NULL,
  p_foto_chasis text DEFAULT NULL,
  p_numero_economico text DEFAULT NULL,
  p_color text DEFAULT NULL
)
RETURNS public.vehiculos
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_driver_id uuid;
  v_vehicle public.vehiculos%ROWTYPE;
  v_placa text := NULLIF(upper(regexp_replace(btrim(COALESCE(p_placa, '')), '[[:space:]]+', '', 'g')), '');
  v_chasis text := NULLIF(btrim(COALESCE(p_chasis, '')), '');
  v_numero_economico text := NULLIF(btrim(COALESCE(p_numero_economico, '')), '');
  v_color text := NULLIF(btrim(COALESCE(p_color, '')), '');
  v_foto_unidad text := NULLIF(btrim(COALESCE(p_foto_unidad, '')), '');
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;

  SELECT driver.id INTO v_driver_id
  FROM public.choferes AS driver
  JOIN public.perfiles AS profile ON profile.id = driver.perfil_id
  JOIN public.regiones AS region ON region.id = profile.region_id
  WHERE driver.perfil_id = auth.uid()
    AND profile.tipo_usuario = 'chofer'
    AND profile.region_id = p_region_id
    AND region.activo
    AND region.operativa;
  IF v_driver_id IS NULL THEN
    RAISE EXCEPTION 'Solo un chofer de una región operativa puede registrar vehículos'
      USING ERRCODE = '42501';
  END IF;

  IF p_tipo_relacion NOT IN ('solo_yo', 'compartida', 'rentada', 'familiar', 'trabajo', 'temporal')
    OR (v_placa IS NOT NULL AND length(v_placa) NOT BETWEEN 2 AND 20)
    OR (v_chasis IS NOT NULL AND length(v_chasis) NOT BETWEEN 2 AND 50)
    OR (v_numero_economico IS NOT NULL AND length(v_numero_economico) NOT BETWEEN 1 AND 30) THEN
    RAISE EXCEPTION 'Los datos del vehículo no son válidos'
      USING ERRCODE = '22023';
  END IF;
  IF v_placa IS NULL AND v_numero_economico IS NULL THEN
    RAISE EXCEPTION 'Debes registrar una placa o un número económico'
      USING ERRCODE = '22023';
  END IF;
  IF v_color IS NULL OR length(v_color) > 50 THEN
    RAISE EXCEPTION 'Escribe el color de la unidad (máximo 50 caracteres)'
      USING ERRCODE = '22023';
  END IF;
  IF v_foto_unidad IS NULL OR length(v_foto_unidad) > 500 THEN
    RAISE EXCEPTION 'Agrega una foto de la unidad'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.vehiculos (
    region_id,
    tipo,
    placa,
    chasis,
    capacidad_plazas,
    foto_unidad,
    foto_chasis,
    numero_economico,
    color,
    activo
  )
  VALUES (
    p_region_id,
    lower(trim(p_tipo)),
    v_placa,
    v_chasis,
    p_capacidad_plazas,
    v_foto_unidad,
    NULLIF(btrim(COALESCE(p_foto_chasis, '')), ''),
    v_numero_economico,
    v_color,
    true
  )
  RETURNING * INTO v_vehicle;

  INSERT INTO public.asignaciones_vehiculo (vehiculo_id, chofer_id, tipo_relacion, activo)
  VALUES (v_vehicle.id, v_driver_id, p_tipo_relacion, true);
  RETURN v_vehicle;
END;
$$;

REVOKE ALL ON FUNCTION public.registrar_vehiculo_chofer(
  uuid, text, text, text, integer, text, text, text, text, text
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.registrar_vehiculo_chofer(
  uuid, text, text, text, integer, text, text, text, text, text
) TO authenticated;
