CREATE OR REPLACE FUNCTION public.create_public_role_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_role text;
  v_region_id uuid;
  v_zona_habitual_id uuid;
  v_comercio jsonb;
  v_lat numeric;
  v_lng numeric;
  v_horario_apertura time;
  v_horario_cierre time;
BEGIN
  IF NEW.raw_user_meta_data ->> 'nemi_public_signup' IS DISTINCT FROM 'true' THEN
    RETURN NEW;
  END IF;

  v_role := NEW.raw_user_meta_data ->> 'user_type';
  IF v_role IS NULL OR v_role NOT IN ('pasajero', 'chofer', 'comercio', 'repartidor') THEN
    RAISE EXCEPTION 'Invalid public registration role' USING ERRCODE = '23514';
  END IF;

  IF NEW.email IS NULL
    OR NULLIF(btrim(NEW.raw_user_meta_data ->> 'full_name'), '') IS NULL
    OR NULLIF(btrim(NEW.raw_user_meta_data ->> 'phone'), '') IS NULL THEN
    RAISE EXCEPTION 'Public registration requires email, name, and phone' USING ERRCODE = '23514';
  END IF;

  BEGIN
    v_region_id := NULLIF(NEW.raw_user_meta_data ->> 'region_id', '')::uuid;
    v_zona_habitual_id := NULLIF(NEW.raw_user_meta_data ->> 'zona_habitual_id', '')::uuid;
  EXCEPTION WHEN invalid_text_representation THEN
    RAISE EXCEPTION 'Public registration has an invalid region' USING ERRCODE = '23514';
  END;

  IF v_region_id IS NULL OR NOT EXISTS (
    SELECT 1
    FROM public.regiones region
    WHERE region.id = v_region_id
      AND region.activo
      AND region.operativa
  ) THEN
    RAISE EXCEPTION 'Public registration requires an active operating region' USING ERRCODE = '23514';
  END IF;

  IF v_role = 'comercio' THEN
    v_comercio := NEW.raw_user_meta_data -> 'comercio';
    IF pg_catalog.jsonb_typeof(v_comercio) IS DISTINCT FROM 'object'
      OR NULLIF(btrim(v_comercio ->> 'nombre_establecimiento'), '') IS NULL
      OR NULLIF(btrim(v_comercio ->> 'direccion_local'), '') IS NULL
      OR pg_catalog.jsonb_typeof(v_comercio -> 'lat') IS DISTINCT FROM 'number'
      OR pg_catalog.jsonb_typeof(v_comercio -> 'lng') IS DISTINCT FROM 'number'
      OR NULLIF(v_comercio ->> 'horario_apertura', '') IS NULL
      OR NULLIF(v_comercio ->> 'horario_cierre', '') IS NULL THEN
      RAISE EXCEPTION 'Public commerce registration requires establishment details' USING ERRCODE = '23514';
    END IF;

    BEGIN
      v_lat := (v_comercio ->> 'lat')::numeric;
      v_lng := (v_comercio ->> 'lng')::numeric;
      v_horario_apertura := (v_comercio ->> 'horario_apertura')::time;
      v_horario_cierre := (v_comercio ->> 'horario_cierre')::time;
    EXCEPTION WHEN invalid_text_representation OR invalid_datetime_format THEN
      RAISE EXCEPTION 'Public commerce registration has invalid location or hours' USING ERRCODE = '23514';
    END;

    IF v_lat NOT BETWEEN -90 AND 90 OR v_lng NOT BETWEEN -180 AND 180 THEN
      RAISE EXCEPTION 'Public commerce registration has invalid coordinates' USING ERRCODE = '23514';
    END IF;
  END IF;

  INSERT INTO public.perfiles (
    id,
    email,
    tipo_usuario,
    nombre,
    telefono,
    region_id,
    zona_habitual_id,
    activo
  ) VALUES (
    NEW.id,
    NEW.email,
    v_role,
    btrim(NEW.raw_user_meta_data ->> 'full_name'),
    btrim(NEW.raw_user_meta_data ->> 'phone'),
    v_region_id,
    v_zona_habitual_id,
    true
  );

  CASE v_role
    WHEN 'pasajero' THEN
      INSERT INTO public.pasajeros (perfil_id) VALUES (NEW.id);
    WHEN 'chofer' THEN
      INSERT INTO public.choferes (perfil_id) VALUES (NEW.id);
    WHEN 'repartidor' THEN
      INSERT INTO public.repartidores (perfil_id) VALUES (NEW.id);
    WHEN 'comercio' THEN
      INSERT INTO public.comercios (
        perfil_id,
        nombre_establecimiento,
        lat,
        lng,
        direccion_local,
        telefono_negocio,
        horario_apertura,
        horario_cierre
      ) VALUES (
        NEW.id,
        btrim(v_comercio ->> 'nombre_establecimiento'),
        v_lat,
        v_lng,
        btrim(v_comercio ->> 'direccion_local'),
        btrim(NEW.raw_user_meta_data ->> 'phone'),
        v_horario_apertura,
        v_horario_cierre
      );
  END CASE;

  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.create_public_role_profile() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS create_public_role_profile_after_auth_insert ON auth.users;
CREATE TRIGGER create_public_role_profile_after_auth_insert
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.create_public_role_profile();
