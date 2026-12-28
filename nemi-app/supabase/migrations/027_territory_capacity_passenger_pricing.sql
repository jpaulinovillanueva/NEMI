ALTER TABLE public.regiones
  ADD COLUMN IF NOT EXISTS codigo text,
  ADD COLUMN IF NOT EXISTS pais text NOT NULL DEFAULT 'México',
  ADD COLUMN IF NOT EXISTS zona_horaria text NOT NULL DEFAULT 'America/Mexico_City',
  ADD COLUMN IF NOT EXISTS operativa boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS es_region_prueba boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS vigente_desde timestamptz NOT NULL DEFAULT now();

UPDATE public.regiones
SET codigo = CASE
  WHEN nombre = 'Jonacatepec' THEN 'JONACATEPEC-MOR'
  WHEN nombre = 'Tepoztlán' THEN 'TEPOZTLAN-MOR'
  ELSE upper(regexp_replace(nombre, '[^[:alnum:]]+', '-', 'g'))
END,
    operativa = (nombre = 'Jonacatepec' AND activo),
    es_region_prueba = (nombre = 'Tepoztlán')
WHERE codigo IS NULL
   OR operativa IS DISTINCT FROM (nombre = 'Jonacatepec' AND activo)
   OR es_region_prueba IS DISTINCT FROM (nombre = 'Tepoztlán');

CREATE UNIQUE INDEX IF NOT EXISTS idx_regiones_codigo_unique
  ON public.regiones (codigo)
  WHERE codigo IS NOT NULL;

ALTER TABLE public.regiones
  ADD CONSTRAINT regiones_operativa_no_prueba_check
  CHECK (NOT (operativa AND es_region_prueba));

ALTER TABLE public.configuracion_regional
  ADD COLUMN IF NOT EXISTS max_pasajeros_cobrables integer;

ALTER TABLE public.configuracion_regional
  ADD CONSTRAINT configuracion_regional_max_pasajeros_check
  CHECK (max_pasajeros_cobrables IS NULL OR max_pasajeros_cobrables > 0);

UPDATE public.configuracion_regional AS config
SET max_pasajeros_cobrables = 3
FROM public.regiones AS region
WHERE config.region_id = region.id
  AND region.nombre = 'Jonacatepec'
  AND config.max_pasajeros_cobrables IS NULL;

CREATE OR REPLACE FUNCTION public.normalizar_nombre_zona(
  p_nombre text,
  p_region_id uuid
)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path = public, pg_temp
AS $$
DECLARE
  v_normalizado text;
  v_region text;
BEGIN
  v_normalizado := translate(
    lower(regexp_replace(trim(coalesce(p_nombre, '')), '[[:punct:]]', ' ', 'g')),
    'áéíóúüñ',
    'aeiouun'
  );
  v_normalizado := regexp_replace(v_normalizado, '\s+', ' ', 'g');

  SELECT translate(
    lower(regexp_replace(trim(region.nombre), '[[:punct:]]', ' ', 'g')),
    'áéíóúüñ',
    'aeiouun'
  )
  INTO v_region
  FROM public.regiones AS region
  WHERE region.id = p_region_id;

  IF v_region IS NOT NULL AND left(v_normalizado, length(v_region) + 1) = v_region || ' ' THEN
    v_normalizado := substr(v_normalizado, length(v_region) + 2);
  END IF;

  v_normalizado := regexp_replace(
    v_normalizado,
    '^(colonia|col|localidad|barrio|comunidad)\s+',
    ''
  );
  RETURN trim(regexp_replace(v_normalizado, '\s+', ' ', 'g'));
END;
$$;

CREATE TABLE IF NOT EXISTS public.zonas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  region_id uuid NOT NULL REFERENCES public.regiones(id) ON DELETE RESTRICT,
  nombre text NOT NULL CHECK (length(trim(nombre)) BETWEEN 2 AND 120),
  nombre_normalizado text NOT NULL,
  tipo_zona text NOT NULL CHECK (
    tipo_zona IN ('colonia', 'localidad', 'zona_tarifaria', 'comunidad', 'barrio')
  ),
  codigo_interno text,
  activa boolean NOT NULL DEFAULT true,
  operativa boolean NOT NULL DEFAULT false,
  es_sintetica boolean NOT NULL DEFAULT false,
  vigente_desde timestamptz NOT NULL DEFAULT now(),
  vigente_hasta timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT zonas_vigencia_check CHECK (
    vigente_hasta IS NULL OR vigente_hasta > vigente_desde
  ),
  CONSTRAINT zonas_id_region_unique UNIQUE (id, region_id),
  CONSTRAINT zonas_nombre_region_unique UNIQUE (region_id, nombre_normalizado)
);

CREATE OR REPLACE FUNCTION public.actualizar_nombre_normalizado_zona()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.nombre := trim(NEW.nombre);
  NEW.nombre_normalizado := public.normalizar_nombre_zona(NEW.nombre, NEW.region_id);
  IF NEW.nombre_normalizado = '' THEN
    RAISE EXCEPTION 'El nombre de zona no es válido'
      USING ERRCODE = '22023';
  END IF;
  NEW.actualizado_en := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER zonas_normalizar_nombre
  BEFORE INSERT OR UPDATE OF nombre, region_id ON public.zonas
  FOR EACH ROW
  EXECUTE FUNCTION public.actualizar_nombre_normalizado_zona();

CREATE TABLE IF NOT EXISTS public.alias_zonas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  region_id uuid NOT NULL REFERENCES public.regiones(id) ON DELETE RESTRICT,
  zona_id uuid NOT NULL,
  nombre_original text NOT NULL CHECK (length(trim(nombre_original)) BETWEEN 2 AND 120),
  nombre_normalizado text NOT NULL,
  activo boolean NOT NULL DEFAULT true,
  creado_por uuid REFERENCES public.perfiles(id) ON DELETE SET NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT alias_zonas_zona_region_fk
    FOREIGN KEY (zona_id, region_id) REFERENCES public.zonas(id, region_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_alias_zonas_region_name
  ON public.alias_zonas (region_id, nombre_normalizado)
  WHERE activo;

CREATE OR REPLACE FUNCTION public.actualizar_nombre_normalizado_alias()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.nombre_original := trim(NEW.nombre_original);
  NEW.nombre_normalizado := public.normalizar_nombre_zona(NEW.nombre_original, NEW.region_id);
  IF NEW.nombre_normalizado = '' THEN
    RAISE EXCEPTION 'El nombre alternativo no es válido'
      USING ERRCODE = '22023';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER alias_zonas_normalizar_nombre
  BEFORE INSERT OR UPDATE OF nombre_original, region_id ON public.alias_zonas
  FOR EACH ROW
  EXECUTE FUNCTION public.actualizar_nombre_normalizado_alias();

CREATE TABLE IF NOT EXISTS public.propuestas_zona (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  region_id uuid NOT NULL REFERENCES public.regiones(id) ON DELETE RESTRICT,
  nombre_informado text NOT NULL CHECK (length(trim(nombre_informado)) BETWEEN 2 AND 120),
  nombre_normalizado text NOT NULL,
  ubicacion_opcional jsonb,
  usuario_solicitante uuid NOT NULL REFERENCES public.perfiles(id) ON DELETE RESTRICT,
  estado text NOT NULL DEFAULT 'pendiente' CHECK (
    estado IN ('pendiente', 'en_revision', 'aprobada', 'rechazada', 'fusionada')
  ),
  zona_resultante_id uuid,
  responsable_revision uuid REFERENCES public.perfiles(id) ON DELETE SET NULL,
  fecha_revision timestamptz,
  motivo_revision text,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT propuestas_zona_resultado_region_fk
    FOREIGN KEY (zona_resultante_id, region_id) REFERENCES public.zonas(id, region_id) ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_propuestas_zona_region_estado
  ON public.propuestas_zona (region_id, estado, creado_en DESC);

CREATE INDEX IF NOT EXISTS idx_propuestas_zona_solicitante
  ON public.propuestas_zona (usuario_solicitante, creado_en DESC);

CREATE TABLE IF NOT EXISTS public.configuracion_capacidad_regional (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  region_id uuid NOT NULL REFERENCES public.regiones(id) ON DELETE RESTRICT,
  tipo_vehiculo text NOT NULL,
  capacidad_maxima_plazas integer NOT NULL CHECK (capacidad_maxima_plazas > 0),
  es_provisional boolean NOT NULL DEFAULT false,
  fuente text NOT NULL,
  vigente_desde timestamptz NOT NULL DEFAULT now(),
  vigente_hasta timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT configuracion_capacidad_vigencia_check CHECK (
    vigente_hasta IS NULL OR vigente_hasta > vigente_desde
  ),
  CONSTRAINT configuracion_capacidad_revision_unique
    UNIQUE (region_id, tipo_vehiculo, vigente_desde)
);

CREATE INDEX IF NOT EXISTS idx_capacidad_regional_lookup
  ON public.configuracion_capacidad_regional (
    region_id,
    tipo_vehiculo,
    vigente_desde DESC
  );

INSERT INTO public.configuracion_capacidad_regional (
  region_id,
  tipo_vehiculo,
  capacidad_maxima_plazas,
  es_provisional,
  fuente
)
SELECT region.id, item.tipo, item.capacidad, true, 'VALOR_UI_PREEXISTENTE_LIMITADO_A_TRES'
FROM public.regiones AS region
CROSS JOIN (
  VALUES
    ('mototaxi', 2),
    ('moto', 2),
    ('camioneta', 3),
    ('combi', 3),
    ('carro', 3)
) AS item(tipo, capacidad)
WHERE region.nombre = 'Jonacatepec'
  AND NOT EXISTS (
    SELECT 1
    FROM public.configuracion_capacidad_regional AS existing
    WHERE existing.region_id = region.id
      AND existing.tipo_vehiculo = item.tipo
      AND existing.vigente_hasta IS NULL
  );

CREATE OR REPLACE FUNCTION public.validar_capacidad_vehiculo()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_region_limit integer;
  v_type_limit integer;
BEGIN
  IF NEW.capacidad_plazas IS NULL THEN
    RAISE EXCEPTION 'Registra la capacidad de plazas del vehículo'
      USING ERRCODE = '22023';
  END IF;

  SELECT config.max_pasajeros_cobrables, capacity.capacidad_maxima_plazas
  INTO v_region_limit, v_type_limit
  FROM public.configuracion_regional AS config
  JOIN public.regiones AS region
    ON region.id = config.region_id
  JOIN public.configuracion_capacidad_regional AS capacity
    ON capacity.region_id = config.region_id
   AND capacity.tipo_vehiculo = NEW.tipo
   AND capacity.vigente_desde <= now()
   AND (capacity.vigente_hasta IS NULL OR capacity.vigente_hasta > now())
  WHERE config.region_id = NEW.region_id
    AND region.activo
    AND region.operativa
  ORDER BY capacity.vigente_desde DESC
  LIMIT 1;

  IF v_region_limit IS NULL OR v_type_limit IS NULL THEN
    RAISE EXCEPTION 'No hay capacidad vigente para este vehículo y región'
      USING ERRCODE = '22023';
  END IF;
  IF NEW.capacidad_plazas < 1 OR NEW.capacidad_plazas > least(v_region_limit, v_type_limit) THEN
    RAISE EXCEPTION 'La capacidad declarada supera el límite vigente de la región'
      USING ERRCODE = '22023';
  END IF;
  NEW.capacidad_vigente_desde := coalesce(NEW.capacidad_vigente_desde, now());
  RETURN NEW;
END;
$$;

CREATE TABLE IF NOT EXISTS public.precios_habituales_chofer (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  chofer_id uuid NOT NULL REFERENCES public.choferes(id) ON DELETE RESTRICT,
  region_id uuid NOT NULL REFERENCES public.regiones(id) ON DELETE RESTRICT,
  zona_origen_id uuid NOT NULL,
  zona_destino_id uuid,
  tipo_vehiculo text NOT NULL,
  precio_por_pasajero numeric(10, 2) NOT NULL CHECK (precio_por_pasajero > 0),
  moneda text NOT NULL DEFAULT 'MXN' CHECK (moneda = 'MXN'),
  fuente text NOT NULL DEFAULT 'informado_chofer' CHECK (fuente = 'informado_chofer'),
  activo boolean NOT NULL DEFAULT true,
  vigente_desde timestamptz NOT NULL DEFAULT now(),
  vigente_hasta timestamptz,
  creado_en timestamptz NOT NULL DEFAULT now(),
  actualizado_en timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT precios_habituales_vigencia_check CHECK (
    vigente_hasta IS NULL OR vigente_hasta > vigente_desde
  ),
  CONSTRAINT precios_habituales_origen_region_fk
    FOREIGN KEY (zona_origen_id, region_id) REFERENCES public.zonas(id, region_id) ON DELETE RESTRICT,
  CONSTRAINT precios_habituales_destino_region_fk
    FOREIGN KEY (zona_destino_id, region_id) REFERENCES public.zonas(id, region_id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_precios_habituales_activos
  ON public.precios_habituales_chofer (
    chofer_id,
    region_id,
    zona_origen_id,
    coalesce(zona_destino_id, '00000000-0000-0000-0000-000000000000'::uuid),
    tipo_vehiculo
  )
  WHERE activo AND vigente_hasta IS NULL;

CREATE INDEX IF NOT EXISTS idx_precios_habituales_lookup
  ON public.precios_habituales_chofer (
    chofer_id,
    region_id,
    zona_origen_id,
    zona_destino_id,
    tipo_vehiculo,
    vigente_desde DESC
  );

ALTER TABLE public.perfiles
  ADD COLUMN IF NOT EXISTS zona_habitual_id uuid;

ALTER TABLE public.perfiles
  ADD CONSTRAINT perfiles_zona_region_fk
  FOREIGN KEY (zona_habitual_id, region_id)
  REFERENCES public.zonas(id, region_id)
  ON DELETE RESTRICT;

ALTER TABLE public.vehiculos
  ADD COLUMN IF NOT EXISTS capacidad_plazas integer,
  ADD COLUMN IF NOT EXISTS capacidad_vigente_desde timestamptz;

ALTER TABLE public.vehiculos
  ADD CONSTRAINT vehiculos_capacidad_plazas_check
  CHECK (capacidad_plazas IS NULL OR capacidad_plazas > 0);

CREATE TRIGGER vehiculos_validar_capacidad
  BEFORE INSERT OR UPDATE OF region_id, tipo, capacidad_plazas ON public.vehiculos
  FOR EACH ROW
  EXECUTE FUNCTION public.validar_capacidad_vehiculo();

ALTER TABLE public.solicitudes_viaje
  ALTER COLUMN tarifa_estimada DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS region_id uuid REFERENCES public.regiones(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS zona_origen_id uuid,
  ADD COLUMN IF NOT EXISTS zona_destino_id uuid,
  ADD COLUMN IF NOT EXISTS plazas_ocupadas integer,
  ADD COLUMN IF NOT EXISTS bebes_sin_plaza integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS chofer_id uuid REFERENCES public.choferes(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS turno_chofer_id uuid REFERENCES public.turnos_chofer(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS vehiculo_id uuid REFERENCES public.vehiculos(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS capacidad_efectiva integer,
  ADD COLUMN IF NOT EXISTS precio_por_pasajero_propuesto numeric(10, 2),
  ADD COLUMN IF NOT EXISTS fuente_precio text,
  ADD COLUMN IF NOT EXISTS precio_habitual_id uuid REFERENCES public.precios_habituales_chofer(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS idempotency_key text;

ALTER TABLE public.solicitudes_viaje
  DROP CONSTRAINT IF EXISTS solicitudes_viaje_estado_check,
  ADD CONSTRAINT solicitudes_viaje_estado_check
    CHECK (estado IN ('pendiente', 'ofertada', 'cancelada', 'aceptada', 'rechazada')),
  ADD CONSTRAINT solicitudes_viaje_plazas_check
    CHECK (plazas_ocupadas IS NULL OR plazas_ocupadas BETWEEN 1 AND 100),
  ADD CONSTRAINT solicitudes_viaje_bebes_check
    CHECK (bebes_sin_plaza >= 0),
  ADD CONSTRAINT solicitudes_viaje_capacidad_check
    CHECK (capacidad_efectiva IS NULL OR capacidad_efectiva > 0),
  ADD CONSTRAINT solicitudes_viaje_precio_check
    CHECK (precio_por_pasajero_propuesto IS NULL OR precio_por_pasajero_propuesto > 0),
  ADD CONSTRAINT solicitudes_viaje_fuente_precio_check
    CHECK (fuente_precio IS NULL OR fuente_precio IN ('informado_chofer', 'precio_habitual_chofer')),
  ADD CONSTRAINT solicitudes_viaje_oferta_completa_check
    CHECK (
      estado <> 'ofertada'
      OR (
        chofer_id IS NOT NULL
        AND turno_chofer_id IS NOT NULL
        AND vehiculo_id IS NOT NULL
        AND capacidad_efectiva IS NOT NULL
        AND precio_por_pasajero_propuesto IS NOT NULL
        AND fuente_precio IS NOT NULL
      )
    ),
  ADD CONSTRAINT solicitudes_viaje_zona_origen_region_fk
    FOREIGN KEY (zona_origen_id, region_id) REFERENCES public.zonas(id, region_id) ON DELETE RESTRICT,
  ADD CONSTRAINT solicitudes_viaje_zona_destino_region_fk
    FOREIGN KEY (zona_destino_id, region_id) REFERENCES public.zonas(id, region_id) ON DELETE RESTRICT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_solicitudes_idempotency
  ON public.solicitudes_viaje (pasajero_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_solicitudes_region_estado
  ON public.solicitudes_viaje (region_id, estado, creado_en DESC);

ALTER TABLE public.viajes
  ADD COLUMN IF NOT EXISTS region_id uuid REFERENCES public.regiones(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS zona_origen_id uuid,
  ADD COLUMN IF NOT EXISTS zona_destino_id uuid,
  ADD COLUMN IF NOT EXISTS vehiculo_id uuid REFERENCES public.vehiculos(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS plazas_ocupadas integer,
  ADD COLUMN IF NOT EXISTS bebes_sin_plaza integer,
  ADD COLUMN IF NOT EXISTS capacidad_efectiva integer,
  ADD COLUMN IF NOT EXISTS precio_por_pasajero numeric(10, 2),
  ADD COLUMN IF NOT EXISTS incremento_nocturno_total numeric(10, 2),
  ADD COLUMN IF NOT EXISTS total_acordado numeric(10, 2),
  ADD COLUMN IF NOT EXISTS moneda text,
  ADD COLUMN IF NOT EXISTS fuente_precio text,
  ADD COLUMN IF NOT EXISTS precio_habitual_id uuid REFERENCES public.precios_habituales_chofer(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS regla_precio_version text,
  ADD COLUMN IF NOT EXISTS precio_acordado_en timestamptz,
  ADD COLUMN IF NOT EXISTS pago_confirmado_pasajero_en timestamptz,
  ADD COLUMN IF NOT EXISTS pago_confirmado_chofer_en timestamptz,
  ADD COLUMN IF NOT EXISTS pago_revertido_en timestamptz,
  ADD COLUMN IF NOT EXISTS observacion_precio_excluida boolean NOT NULL DEFAULT false;

ALTER TABLE public.viajes
  ADD CONSTRAINT viajes_precio_por_pasajero_check
    CHECK (precio_por_pasajero IS NULL OR precio_por_pasajero > 0),
  ADD CONSTRAINT viajes_plazas_ocupadas_check
    CHECK (plazas_ocupadas IS NULL OR plazas_ocupadas BETWEEN 1 AND 100),
  ADD CONSTRAINT viajes_bebes_sin_plaza_check
    CHECK (bebes_sin_plaza IS NULL OR bebes_sin_plaza >= 0),
  ADD CONSTRAINT viajes_capacidad_efectiva_check
    CHECK (capacidad_efectiva IS NULL OR capacidad_efectiva > 0),
  ADD CONSTRAINT viajes_snapshot_total_check
    CHECK (total_acordado IS NULL OR total_acordado >= 0),
  ADD CONSTRAINT viajes_incremento_noche_check
    CHECK (incremento_nocturno_total IS NULL OR incremento_nocturno_total = 0),
  ADD CONSTRAINT viajes_moneda_check
    CHECK (moneda IS NULL OR moneda = 'MXN'),
  ADD CONSTRAINT viajes_fuente_precio_check
    CHECK (fuente_precio IS NULL OR fuente_precio IN ('informado_chofer', 'precio_habitual_chofer')),
  ADD CONSTRAINT viajes_version_precio_check
    CHECK (regla_precio_version IS NULL OR regla_precio_version = 'pasajero_v1'),
  ADD CONSTRAINT viajes_zona_origen_region_fk
    FOREIGN KEY (zona_origen_id, region_id) REFERENCES public.zonas(id, region_id) ON DELETE RESTRICT,
  ADD CONSTRAINT viajes_zona_destino_region_fk
    FOREIGN KEY (zona_destino_id, region_id) REFERENCES public.zonas(id, region_id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_viajes_region_zonas
  ON public.viajes (region_id, zona_origen_id, zona_destino_id, estado);

CREATE INDEX IF NOT EXISTS idx_viajes_observacion_precio
  ON public.viajes (
    region_id,
    zona_origen_id,
    zona_destino_id,
    precio_acordado_en DESC
  )
  WHERE regla_precio_version = 'pasajero_v1'
    AND estado = 'completado'
    AND pago_confirmado_pasajero_en IS NOT NULL
    AND pago_confirmado_chofer_en IS NOT NULL
    AND pago_revertido_en IS NULL
    AND observacion_precio_excluida = false;

CREATE OR REPLACE FUNCTION public.validar_zona_habitual_perfil()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF NEW.zona_habitual_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
    FROM public.zonas AS zona
    WHERE zona.id = NEW.zona_habitual_id
      AND zona.region_id = NEW.region_id
      AND zona.activa
      AND zona.operativa
  ) THEN
    RAISE EXCEPTION 'La zona habitual no pertenece a la región activa del perfil'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER perfiles_validar_zona_habitual
  BEFORE INSERT OR UPDATE OF zona_habitual_id, region_id ON public.perfiles
  FOR EACH ROW
  EXECUTE FUNCTION public.validar_zona_habitual_perfil();

CREATE OR REPLACE FUNCTION public.capacidad_efectiva_viaje(
  p_region_id uuid,
  p_tipo_vehiculo text,
  p_vehiculo_id uuid,
  p_en timestamptz DEFAULT now()
)
RETURNS integer
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_region_limit integer;
  v_type_limit integer;
  v_vehicle_limit integer;
BEGIN
  SELECT config.max_pasajeros_cobrables
  INTO v_region_limit
  FROM public.configuracion_regional AS config
  JOIN public.regiones AS region ON region.id = config.region_id
  WHERE config.region_id = p_region_id
    AND region.activo
    AND region.operativa;
  IF v_region_limit IS NULL THEN
    RAISE EXCEPTION 'La región no tiene capacidad operativa configurada'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT capacidad_maxima_plazas
  INTO v_type_limit
  FROM public.configuracion_capacidad_regional
  WHERE region_id = p_region_id
    AND tipo_vehiculo = p_tipo_vehiculo
    AND vigente_desde <= p_en
    AND (vigente_hasta IS NULL OR vigente_hasta > p_en)
  ORDER BY vigente_desde DESC
  LIMIT 1;
  IF v_type_limit IS NULL THEN
    RAISE EXCEPTION 'No hay capacidad vigente para el tipo de vehículo'
      USING ERRCODE = 'P0002';
  END IF;

  SELECT capacidad_plazas
  INTO v_vehicle_limit
  FROM public.vehiculos
  WHERE id = p_vehiculo_id
    AND region_id = p_region_id
    AND tipo = p_tipo_vehiculo
    AND activo;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El vehículo no está activo en la región del servicio'
      USING ERRCODE = '42501';
  END IF;
  IF v_vehicle_limit IS NULL THEN
    RAISE EXCEPTION 'La capacidad de plazas del vehículo debe verificarse antes de ofertar'
      USING ERRCODE = '22023';
  END IF;

  RETURN least(v_region_limit, v_type_limit, v_vehicle_limit);
END;
$$;

REVOKE ALL ON FUNCTION public.capacidad_efectiva_viaje(uuid, text, uuid, timestamptz)
  FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.buscar_coincidencias_zona(
  p_region_id uuid,
  p_nombre text
)
RETURNS TABLE (
  zona_id uuid,
  nombre text,
  tipo_zona text,
  coincidencia text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_normalizado text;
BEGIN
  IF auth.uid() IS NULL
    OR public.current_user_region_id() IS DISTINCT FROM p_region_id
    OR length(trim(coalesce(p_nombre, ''))) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'No autorizado para consultar coincidencias de esta región'
      USING ERRCODE = '42501';
  END IF;
  v_normalizado := public.normalizar_nombre_zona(p_nombre, p_region_id);

  RETURN QUERY
  SELECT match.zona_id, match.nombre, match.tipo_zona, match.coincidencia
  FROM (
    SELECT zona.id AS zona_id, zona.nombre, zona.tipo_zona, 'zona'::text AS coincidencia
    FROM public.zonas AS zona
    WHERE zona.region_id = p_region_id
      AND zona.activa
      AND zona.nombre_normalizado = v_normalizado
    UNION
    SELECT zona.id, zona.nombre, zona.tipo_zona, 'alias'::text
    FROM public.alias_zonas AS alias
    JOIN public.zonas AS zona ON zona.id = alias.zona_id
    WHERE alias.region_id = p_region_id
      AND alias.activo
      AND zona.activa
      AND alias.nombre_normalizado = v_normalizado
  ) AS match
  ORDER BY match.nombre;
END;
$$;

CREATE OR REPLACE FUNCTION public.crear_propuesta_zona(
  p_region_id uuid,
  p_nombre text
)
RETURNS public.propuestas_zona
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile public.perfiles%ROWTYPE;
  v_region public.regiones%ROWTYPE;
  v_result public.propuestas_zona%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;
  SELECT * INTO v_profile
  FROM public.perfiles
  WHERE id = auth.uid();
  IF NOT FOUND
    OR v_profile.tipo_usuario NOT IN ('pasajero', 'chofer', 'comercio', 'repartidor')
    OR v_profile.region_id IS DISTINCT FROM p_region_id THEN
    RAISE EXCEPTION 'La propuesta debe corresponder a la región de tu perfil'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_region
  FROM public.regiones
  WHERE id = p_region_id
    AND activo
    AND (operativa OR es_region_prueba);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'La región no admite propuestas de zona'
      USING ERRCODE = '42501';
  END IF;
  IF length(trim(coalesce(p_nombre, ''))) NOT BETWEEN 2 AND 120 THEN
    RAISE EXCEPTION 'Escribe un nombre de zona de 2 a 120 caracteres'
      USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.propuestas_zona (
    region_id, nombre_informado, nombre_normalizado, usuario_solicitante
  )
  VALUES (
    p_region_id,
    trim(p_nombre),
    public.normalizar_nombre_zona(p_nombre, p_region_id),
    auth.uid()
  )
  RETURNING * INTO v_result;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.revisar_propuesta_zona(
  p_propuesta_id uuid,
  p_decision text,
  p_nombre_canonico text DEFAULT NULL,
  p_tipo_zona text DEFAULT 'colonia',
  p_zona_resultante_id uuid DEFAULT NULL,
  p_motivo text DEFAULT NULL
)
RETURNS public.propuestas_zona
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_actor public.perfiles%ROWTYPE;
  v_propuesta public.propuestas_zona%ROWTYPE;
  v_zona_id uuid;
  v_result public.propuestas_zona%ROWTYPE;
  v_new_status text;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;
  SELECT * INTO v_actor FROM public.perfiles WHERE id = auth.uid();
  IF NOT FOUND
    OR v_actor.tipo_usuario <> 'soporte'
    OR v_actor.region_id IS NULL THEN
    RAISE EXCEPTION 'Solo soporte regional puede revisar propuestas'
      USING ERRCODE = '42501';
  END IF;
  IF p_decision NOT IN ('aprobar', 'rechazar', 'fusionar') THEN
    RAISE EXCEPTION 'Decisión de revisión no válida'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_propuesta
  FROM public.propuestas_zona
  WHERE id = p_propuesta_id
    AND region_id = v_actor.region_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Propuesta no encontrada en la región de soporte'
      USING ERRCODE = 'P0002';
  END IF;
  IF v_propuesta.estado NOT IN ('pendiente', 'en_revision') THEN
    RAISE EXCEPTION 'La propuesta ya fue revisada'
      USING ERRCODE = '22023';
  END IF;
  IF p_motivo IS NOT NULL AND length(trim(p_motivo)) > 500 THEN
    RAISE EXCEPTION 'El motivo no puede superar 500 caracteres'
      USING ERRCODE = '22023';
  END IF;

  IF p_decision = 'aprobar' THEN
    IF length(trim(coalesce(p_nombre_canonico, ''))) NOT BETWEEN 2 AND 120
      OR p_tipo_zona NOT IN ('colonia', 'localidad', 'zona_tarifaria', 'comunidad', 'barrio') THEN
      RAISE EXCEPTION 'Indica un nombre canónico y tipo de zona válidos'
        USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
      SELECT 1
      FROM public.zonas AS zona
      WHERE zona.region_id = v_propuesta.region_id
        AND zona.nombre_normalizado =
          public.normalizar_nombre_zona(p_nombre_canonico, v_propuesta.region_id)
    ) THEN
      RAISE EXCEPTION 'Ya existe una coincidencia; elige fusionar o rechazar'
        USING ERRCODE = '23505';
    END IF;
    INSERT INTO public.zonas (
      region_id, nombre, nombre_normalizado, tipo_zona, activa, operativa, es_sintetica
    )
    VALUES (
      v_propuesta.region_id,
      trim(p_nombre_canonico),
      public.normalizar_nombre_zona(p_nombre_canonico, v_propuesta.region_id),
      p_tipo_zona,
      true,
      true,
      false
    )
    RETURNING id INTO v_zona_id;
    v_new_status := 'aprobada';
  ELSIF p_decision = 'fusionar' THEN
    IF p_zona_resultante_id IS NULL OR NOT EXISTS (
      SELECT 1
      FROM public.zonas AS zona
      WHERE zona.id = p_zona_resultante_id
        AND zona.region_id = v_propuesta.region_id
        AND zona.activa
    ) THEN
      RAISE EXCEPTION 'Selecciona una zona activa de la misma región para fusionar'
        USING ERRCODE = '22023';
    END IF;
    v_zona_id := p_zona_resultante_id;
    INSERT INTO public.alias_zonas (region_id, zona_id, nombre_original, nombre_normalizado, creado_por)
    VALUES (
      v_propuesta.region_id,
      v_zona_id,
      v_propuesta.nombre_informado,
      v_propuesta.nombre_normalizado,
      auth.uid()
    )
    ON CONFLICT (region_id, nombre_normalizado) WHERE activo DO NOTHING;
    v_new_status := 'fusionada';
  ELSE
    v_new_status := 'rechazada';
  END IF;

  UPDATE public.propuestas_zona
  SET estado = v_new_status,
      zona_resultante_id = v_zona_id,
      responsable_revision = auth.uid(),
      fecha_revision = now(),
      motivo_revision = nullif(trim(p_motivo), ''),
      actualizado_en = now()
  WHERE id = p_propuesta_id
  RETURNING * INTO v_result;

  INSERT INTO public.auditoria (perfil_id, accion, tabla, registro_id, detalles)
  VALUES (
    auth.uid(),
    'revision_propuesta_zona_' || v_new_status,
    'propuestas_zona',
    p_propuesta_id,
    jsonb_build_object(
      'region_id', v_propuesta.region_id,
      'zona_resultante_id', v_zona_id,
      'motivo', nullif(trim(p_motivo), '')
    )
  );
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.aceptar_solicitud_viaje(
  p_solicitud_id uuid,
  p_turno_chofer_id uuid
)
RETURNS public.viajes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  RAISE EXCEPTION 'El flujo de tarifa histórica está deshabilitado; propone un precio por pasajero'
    USING ERRCODE = '0A000';
  RETURN NULL;
END;
$$;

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
SET search_path = public, pg_temp
AS $$
DECLARE
  v_profile public.perfiles%ROWTYPE;
  v_passenger_id uuid;
  v_max_passengers integer;
  v_existing public.solicitudes_viaje%ROWTYPE;
  v_result public.solicitudes_viaje%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;
  SELECT * INTO v_profile FROM public.perfiles WHERE id = auth.uid();
  IF NOT FOUND OR v_profile.tipo_usuario <> 'pasajero'
    OR v_profile.region_id IS DISTINCT FROM p_region_id THEN
    RAISE EXCEPTION 'La región del servicio debe ser la región autorizada del pasajero'
      USING ERRCODE = '42501';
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
  SELECT id INTO v_passenger_id
  FROM public.pasajeros
  WHERE perfil_id = auth.uid();
  IF v_passenger_id IS NULL THEN
    RAISE EXCEPTION 'No existe un perfil de pasajero válido'
      USING ERRCODE = '42501';
  END IF;
  IF p_plazas_ocupadas IS NULL OR p_plazas_ocupadas < 1
    OR p_plazas_ocupadas > v_max_passengers
    OR p_bebes_sin_plaza IS NULL OR p_bebes_sin_plaza < 0 THEN
    RAISE EXCEPTION 'La cantidad de plazas o bebés no es válida para esta región'
      USING ERRCODE = '22023';
  END IF;
  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) NOT BETWEEN 8 AND 200 THEN
    RAISE EXCEPTION 'Se requiere una clave de idempotencia válida'
      USING ERRCODE = '22023';
  END IF;
  IF p_origen_lat IS NULL OR p_destino_lat IS NULL
    OR p_origen_lng IS NULL OR p_destino_lng IS NULL
    OR p_origen_lat NOT BETWEEN -90 AND 90 OR p_destino_lat NOT BETWEEN -90 AND 90
    OR p_origen_lng NOT BETWEEN -180 AND 180 OR p_destino_lng NOT BETWEEN -180 AND 180
    OR p_distancia_estimada IS NULL OR p_distancia_estimada < 0
    OR length(trim(coalesce(p_origen_referencia, ''))) NOT BETWEEN 1 AND 500
    OR length(trim(coalesce(p_destino_referencia, ''))) NOT BETWEEN 1 AND 500 THEN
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

  SELECT * INTO v_existing
  FROM public.solicitudes_viaje
  WHERE pasajero_id = v_passenger_id
    AND idempotency_key = trim(p_idempotency_key)
  FOR UPDATE;
  IF FOUND THEN
    RETURN v_existing;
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
    trim(p_origen_referencia),
    p_destino_lat,
    p_destino_lng,
    trim(p_destino_referencia),
    p_distancia_estimada,
    NULL,
    'pendiente',
    v_profile.region_id,
    p_zona_origen_id,
    p_zona_destino_id,
    p_plazas_ocupadas,
    p_bebes_sin_plaza,
    trim(p_idempotency_key)
  )
  ON CONFLICT (pasajero_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL
    DO NOTHING
  RETURNING * INTO v_result;
  IF NOT FOUND THEN
    SELECT * INTO v_result
    FROM public.solicitudes_viaje
    WHERE pasajero_id = v_passenger_id
      AND idempotency_key = trim(p_idempotency_key);
  END IF;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.registrar_vehiculo_chofer(
  p_region_id uuid,
  p_tipo text,
  p_placa text,
  p_chasis text,
  p_capacidad_plazas integer,
  p_tipo_relacion text,
  p_foto_unidad text DEFAULT NULL,
  p_foto_chasis text DEFAULT NULL
)
RETURNS public.vehiculos
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_driver_id uuid;
  v_vehicle public.vehiculos%ROWTYPE;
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
    OR length(trim(coalesce(p_placa, ''))) NOT BETWEEN 2 AND 20
    OR length(trim(coalesce(p_chasis, ''))) NOT BETWEEN 2 AND 50 THEN
    RAISE EXCEPTION 'Los datos del vehículo no son válidos'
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
    activo
  )
  VALUES (
    p_region_id,
    lower(trim(p_tipo)),
    upper(trim(p_placa)),
    trim(p_chasis),
    p_capacidad_plazas,
    p_foto_unidad,
    p_foto_chasis,
    true
  )
  RETURNING * INTO v_vehicle;

  INSERT INTO public.asignaciones_vehiculo (vehiculo_id, chofer_id, tipo_relacion, activo)
  VALUES (v_vehicle.id, v_driver_id, p_tipo_relacion, true);
  RETURN v_vehicle;
END;
$$;

CREATE OR REPLACE FUNCTION public.proponer_precio_solicitud(
  p_solicitud_id uuid,
  p_turno_chofer_id uuid,
  p_precio_por_pasajero numeric,
  p_guardar_precio_habitual boolean DEFAULT false
)
RETURNS public.solicitudes_viaje
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_driver public.choferes%ROWTYPE;
  v_shift public.turnos_chofer%ROWTYPE;
  v_request public.solicitudes_viaje%ROWTYPE;
  v_region_id uuid;
  v_capacity integer;
  v_type text;
  v_price_id uuid;
  v_price_source text;
  v_result public.solicitudes_viaje%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;
  SELECT * INTO v_driver
  FROM public.choferes
  WHERE perfil_id = auth.uid()
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Solo un chofer puede proponer un precio'
      USING ERRCODE = '42501';
  END IF;
  SELECT region_id INTO v_region_id
  FROM public.perfiles
  WHERE id = auth.uid()
    AND tipo_usuario = 'chofer';
  SELECT * INTO v_shift
  FROM public.turnos_chofer
  WHERE id = p_turno_chofer_id
    AND chofer_id = v_driver.id
    AND estado = 'activo'
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Se requiere un turno activo propio'
      USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_request
  FROM public.solicitudes_viaje
  WHERE id = p_solicitud_id
  FOR UPDATE;
  IF NOT FOUND OR v_request.estado NOT IN ('pendiente', 'ofertada') THEN
    RAISE EXCEPTION 'La solicitud no está disponible'
      USING ERRCODE = 'P0001';
  END IF;
  IF v_request.estado = 'ofertada' THEN
    IF v_request.chofer_id = v_driver.id
      AND v_request.turno_chofer_id = v_shift.id
      AND v_request.precio_por_pasajero_propuesto = p_precio_por_pasajero THEN
      RETURN v_request;
    END IF;
    RAISE EXCEPTION 'La solicitud ya tiene una oferta pendiente'
      USING ERRCODE = 'P0001';
  END IF;
  IF v_request.region_id IS NULL OR v_request.region_id <> v_region_id THEN
    RAISE EXCEPTION 'La solicitud pertenece a otra región'
      USING ERRCODE = '42501';
  END IF;
  IF p_precio_por_pasajero IS NULL OR p_precio_por_pasajero <= 0
    OR p_precio_por_pasajero > 9999999.99 THEN
    RAISE EXCEPTION 'El precio por pasajero debe ser mayor que cero'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1
    FROM public.viajes
    WHERE chofer_id = v_driver.id
      AND estado IN ('asignado', 'en_camino', 'llegue', 'iniciado')
  ) OR EXISTS (
    SELECT 1
    FROM public.solicitudes_viaje
    WHERE chofer_id = v_driver.id
      AND estado = 'ofertada'
  ) THEN
    RAISE EXCEPTION 'Resuelve tu oferta o viaje activo antes de aceptar otra solicitud'
      USING ERRCODE = '55000';
  END IF;
  SELECT tipo INTO v_type
  FROM public.vehiculos
  WHERE id = v_shift.vehiculo_id
    AND region_id = v_request.region_id
    AND activo;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El vehículo del turno no corresponde a la región del servicio'
      USING ERRCODE = '42501';
  END IF;
  v_capacity := public.capacidad_efectiva_viaje(
    v_request.region_id,
    v_type,
    v_shift.vehiculo_id,
    now()
  );
  IF v_request.plazas_ocupadas IS NULL OR v_request.plazas_ocupadas > v_capacity THEN
    RAISE EXCEPTION 'La solicitud supera la capacidad efectiva del vehículo'
      USING ERRCODE = '22023';
  END IF;

  IF p_guardar_precio_habitual THEN
    UPDATE public.precios_habituales_chofer
    SET activo = false,
        vigente_hasta = now(),
        actualizado_en = now()
    WHERE chofer_id = v_driver.id
      AND region_id = v_request.region_id
      AND zona_origen_id = v_request.zona_origen_id
      AND zona_destino_id IS NOT DISTINCT FROM v_request.zona_destino_id
      AND tipo_vehiculo = v_type
      AND activo
      AND vigente_hasta IS NULL;

    INSERT INTO public.precios_habituales_chofer (
      chofer_id,
      region_id,
      zona_origen_id,
      zona_destino_id,
      tipo_vehiculo,
      precio_por_pasajero
    )
    VALUES (
      v_driver.id,
      v_request.region_id,
      v_request.zona_origen_id,
      v_request.zona_destino_id,
      v_type,
      p_precio_por_pasajero
    )
    RETURNING id INTO v_price_id;
    v_price_source := 'precio_habitual_chofer';
  ELSE
    v_price_source := 'informado_chofer';
  END IF;

  UPDATE public.solicitudes_viaje
  SET estado = 'ofertada',
      chofer_id = v_driver.id,
      turno_chofer_id = v_shift.id,
      vehiculo_id = v_shift.vehiculo_id,
      capacidad_efectiva = v_capacity,
      precio_por_pasajero_propuesto = p_precio_por_pasajero,
      fuente_precio = v_price_source,
      precio_habitual_id = v_price_id,
      tarifa_estimada = round(v_request.plazas_ocupadas * p_precio_por_pasajero, 2),
      actualizado_en = now()
  WHERE id = v_request.id
  RETURNING * INTO v_result;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirmar_oferta_viaje(p_solicitud_id uuid)
RETURNS public.viajes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_request public.solicitudes_viaje%ROWTYPE;
  v_existing public.viajes%ROWTYPE;
  v_trip public.viajes%ROWTYPE;
  v_current_capacity integer;
  v_type text;
  v_total numeric(10, 2);
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;
  SELECT * INTO v_request
  FROM public.solicitudes_viaje
  WHERE id = p_solicitud_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Oferta no encontrada'
      USING ERRCODE = 'P0002';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.pasajeros AS passenger
    WHERE passenger.id = v_request.pasajero_id
      AND passenger.perfil_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Solo el pasajero solicitante puede confirmar la oferta'
      USING ERRCODE = '42501';
  END IF;
  IF v_request.estado = 'aceptada' THEN
    SELECT * INTO v_existing
    FROM public.viajes
    WHERE solicitud_id = v_request.id;
    IF FOUND THEN
      RETURN v_existing;
    END IF;
  END IF;
  IF v_request.estado <> 'ofertada'
    OR v_request.precio_por_pasajero_propuesto IS NULL
    OR v_request.chofer_id IS NULL
    OR v_request.turno_chofer_id IS NULL
    OR v_request.vehiculo_id IS NULL
    OR v_request.capacidad_efectiva IS NULL THEN
    RAISE EXCEPTION 'La solicitud no tiene una oferta confirmable'
      USING ERRCODE = '22023';
  END IF;
  SELECT tipo INTO v_type
  FROM public.vehiculos
  WHERE id = v_request.vehiculo_id
    AND region_id = v_request.region_id
    AND activo;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'El vehículo de la oferta ya no está disponible'
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM public.turnos_chofer
    WHERE id = v_request.turno_chofer_id
      AND chofer_id = v_request.chofer_id
      AND vehiculo_id = v_request.vehiculo_id
      AND estado = 'activo'
  ) THEN
    RAISE EXCEPTION 'El turno de la oferta ya no está activo'
      USING ERRCODE = '55000';
  END IF;
  v_current_capacity := public.capacidad_efectiva_viaje(
    v_request.region_id,
    v_type,
    v_request.vehiculo_id,
    now()
  );
  IF v_current_capacity IS DISTINCT FROM v_request.capacidad_efectiva
    OR v_request.plazas_ocupadas > v_current_capacity THEN
    RAISE EXCEPTION 'La capacidad cambió; solicita una nueva oferta'
      USING ERRCODE = '55000';
  END IF;

  v_total := round(v_request.plazas_ocupadas * v_request.precio_por_pasajero_propuesto, 2);
  INSERT INTO public.viajes (
    solicitud_id,
    pasajero_id,
    chofer_id,
    turno_chofer_id,
    origen_lat,
    origen_lng,
    origen_referencia,
    destino_lat,
    destino_lng,
    destino_referencia,
    distancia_km,
    tarifa_base,
    tarifa_por_km,
    tarifa_total,
    tarifa_chofer,
    tarifa_plataforma,
    estado,
    region_id,
    zona_origen_id,
    zona_destino_id,
    vehiculo_id,
    plazas_ocupadas,
    bebes_sin_plaza,
    capacidad_efectiva,
    precio_por_pasajero,
    incremento_nocturno_total,
    total_acordado,
    moneda,
    fuente_precio,
    precio_habitual_id,
    regla_precio_version,
    precio_acordado_en
  )
  VALUES (
    v_request.id,
    v_request.pasajero_id,
    v_request.chofer_id,
    v_request.turno_chofer_id,
    v_request.origen_lat,
    v_request.origen_lng,
    v_request.origen_referencia,
    v_request.destino_lat,
    v_request.destino_lng,
    v_request.destino_referencia,
    v_request.distancia_estimada,
    0,
    0,
    v_total,
    v_total,
    0,
    'asignado',
    v_request.region_id,
    v_request.zona_origen_id,
    v_request.zona_destino_id,
    v_request.vehiculo_id,
    v_request.plazas_ocupadas,
    v_request.bebes_sin_plaza,
    v_request.capacidad_efectiva,
    v_request.precio_por_pasajero_propuesto,
    0,
    v_total,
    'MXN',
    v_request.fuente_precio,
    v_request.precio_habitual_id,
    'pasajero_v1',
    now()
  )
  RETURNING * INTO v_trip;

  UPDATE public.solicitudes_viaje
  SET estado = 'aceptada', actualizado_en = now()
  WHERE id = v_request.id;
  RETURN v_trip;
END;
$$;

CREATE OR REPLACE FUNCTION public.rechazar_oferta_viaje(p_solicitud_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_request public.solicitudes_viaje%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;
  SELECT * INTO v_request
  FROM public.solicitudes_viaje
  WHERE id = p_solicitud_id
  FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (
    SELECT 1
    FROM public.pasajeros
    WHERE id = v_request.pasajero_id
      AND perfil_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'Oferta no encontrada para el pasajero autenticado'
      USING ERRCODE = '42501';
  END IF;
  IF v_request.estado = 'rechazada' THEN
    RETURN true;
  END IF;
  IF v_request.estado <> 'ofertada' THEN
    RAISE EXCEPTION 'La solicitud no tiene una oferta pendiente'
      USING ERRCODE = '22023';
  END IF;
  UPDATE public.solicitudes_viaje
  SET estado = 'rechazada', actualizado_en = now()
  WHERE id = p_solicitud_id;
  RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.confirmar_pago_viaje(p_viaje_id uuid)
RETURNS public.viajes
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_trip public.viajes%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;
  SELECT * INTO v_trip
  FROM public.viajes
  WHERE id = p_viaje_id
  FOR UPDATE;
  IF NOT FOUND
    OR v_trip.regla_precio_version <> 'pasajero_v1'
    OR v_trip.estado <> 'completado' THEN
    RAISE EXCEPTION 'Solo se puede confirmar el pago de un viaje nuevo completado'
      USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.pasajeros
    WHERE id = v_trip.pasajero_id AND perfil_id = auth.uid()
  ) THEN
    UPDATE public.viajes
    SET pago_confirmado_pasajero_en = coalesce(pago_confirmado_pasajero_en, now())
    WHERE id = p_viaje_id
    RETURNING * INTO v_trip;
  ELSIF EXISTS (
    SELECT 1 FROM public.choferes
    WHERE id = v_trip.chofer_id AND perfil_id = auth.uid()
  ) THEN
    UPDATE public.viajes
    SET pago_confirmado_chofer_en = coalesce(pago_confirmado_chofer_en, now())
    WHERE id = p_viaje_id
    RETURNING * INTO v_trip;
  ELSE
    RAISE EXCEPTION 'Solo los participantes del viaje pueden confirmar el pago'
      USING ERRCODE = '42501';
  END IF;
  RETURN v_trip;
END;
$$;

CREATE OR REPLACE FUNCTION public.obtener_rango_precio(
  p_zona_origen_id uuid,
  p_zona_destino_id uuid,
  p_tipo_vehiculo text
)
RETURNS TABLE (
  cantidad_observaciones bigint,
  mediana numeric,
  minimo numeric,
  maximo numeric,
  ultima_observacion timestamptz,
  estado_rango text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_region_id uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Se requiere una sesión autenticada'
      USING ERRCODE = '28000';
  END IF;
  v_region_id := public.current_user_region_id();
  IF v_region_id IS NULL
    OR NOT EXISTS (
      SELECT 1
      FROM public.regiones
      WHERE id = v_region_id
        AND activo
        AND operativa
    )
    OR NOT EXISTS (
      SELECT 1
      FROM public.zonas
      WHERE id = p_zona_origen_id
        AND region_id = v_region_id
        AND activa
    )
    OR (
      p_zona_destino_id IS NOT NULL
      AND NOT EXISTS (
        SELECT 1
        FROM public.zonas
        WHERE id = p_zona_destino_id
          AND region_id = v_region_id
          AND activa
      )
    ) THEN
    RAISE EXCEPTION 'La zona no pertenece a la región autorizada'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  WITH observations AS (
    SELECT trip.precio_por_pasajero AS price, trip.precio_acordado_en AS observed_at
    FROM public.viajes AS trip
    JOIN public.choferes AS driver ON driver.id = trip.chofer_id
    JOIN public.perfiles AS driver_profile ON driver_profile.id = driver.perfil_id
    WHERE trip.region_id = v_region_id
      AND trip.zona_origen_id = p_zona_origen_id
      AND trip.zona_destino_id IS NOT DISTINCT FROM p_zona_destino_id
      AND trip.vehiculo_id IS NOT NULL
      AND trip.plazas_ocupadas BETWEEN 1 AND trip.capacidad_efectiva
      AND trip.precio_por_pasajero > 0
      AND trip.precio_por_pasajero <= 9999999.99
      AND trip.regla_precio_version = 'pasajero_v1'
      AND trip.estado = 'completado'
      AND trip.pago_confirmado_pasajero_en IS NOT NULL
      AND trip.pago_confirmado_chofer_en IS NOT NULL
      AND trip.pago_revertido_en IS NULL
      AND NOT trip.observacion_precio_excluida
      AND driver_profile.tipo_usuario = 'chofer'
      AND driver_profile.region_id = v_region_id
      AND driver.activo_en_app
      AND trip.precio_acordado_en IS NOT NULL
      AND (p_tipo_vehiculo IS NULL OR EXISTS (
        SELECT 1 FROM public.vehiculos vehicle
        WHERE vehicle.id = trip.vehiculo_id
          AND vehicle.tipo = p_tipo_vehiculo
      ))
  )
  SELECT
    count(*)::bigint,
    CASE WHEN count(*) >= 10 THEN percentile_cont(0.5) WITHIN GROUP (ORDER BY price)::numeric END,
    CASE WHEN count(*) >= 10 THEN min(price) END,
    CASE WHEN count(*) >= 10 THEN max(price) END,
    max(observed_at),
    CASE
      WHEN count(*) < 10 THEN 'DATOS_INSUFICIENTES'
      WHEN count(*) < 30 THEN 'RANGO_PRELIMINAR'
      WHEN count(*) < 100 THEN 'RANGO_ORIENTATIVO'
      ELSE 'RANGO_CON_MAYOR_ESTABILIDAD'
    END
  FROM observations;
END;
$$;

CREATE OR REPLACE FUNCTION public.snapshot_tarifa_on_viaje_create()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
  v_config record;
  v_region_id uuid;
BEGIN
  IF NEW.regla_precio_version = 'pasajero_v1' THEN
    IF NEW.plazas_ocupadas IS NULL
      OR NEW.precio_por_pasajero IS NULL
      OR NEW.incremento_nocturno_total IS DISTINCT FROM 0
      OR NEW.total_acordado IS NULL
      OR NEW.total_acordado <> round(NEW.plazas_ocupadas * NEW.precio_por_pasajero, 2)
      OR NEW.moneda <> 'MXN' THEN
      RAISE EXCEPTION 'Snapshot de precio por pasajero inválido'
        USING ERRCODE = '23514';
    END IF;
    NEW.tarifa_base := 0;
    NEW.tarifa_por_km := 0;
    NEW.tarifa_total := NEW.total_acordado;
    NEW.tarifa_chofer := NEW.total_acordado;
    NEW.tarifa_plataforma := 0;
    RETURN NEW;
  END IF;

  SELECT profile.region_id INTO v_region_id
  FROM public.choferes AS driver
  JOIN public.perfiles AS profile ON profile.id = driver.perfil_id
  WHERE driver.id = NEW.chofer_id;

  SELECT tarifa_base, tarifa_por_km
  INTO v_config
  FROM public.configuracion_regional
  WHERE region_id = v_region_id;

  NEW.tarifa_base := coalesce(v_config.tarifa_base, 15);
  NEW.tarifa_por_km := coalesce(v_config.tarifa_por_km, 6);
  NEW.tarifa_total := NEW.tarifa_base + (NEW.distancia_km * NEW.tarifa_por_km);
  NEW.tarifa_chofer := NEW.tarifa_total * 0.80;
  NEW.tarifa_plataforma := NEW.tarifa_total * 0.20;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.proteger_snapshot_precio_viaje()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF ROW(
    NEW.region_id,
    NEW.zona_origen_id,
    NEW.zona_destino_id,
    NEW.vehiculo_id,
    NEW.plazas_ocupadas,
    NEW.bebes_sin_plaza,
    NEW.capacidad_efectiva,
    NEW.precio_por_pasajero,
    NEW.incremento_nocturno_total,
    NEW.total_acordado,
    NEW.moneda,
    NEW.fuente_precio,
    NEW.precio_habitual_id,
    NEW.regla_precio_version,
    NEW.precio_acordado_en,
    NEW.tarifa_base,
    NEW.tarifa_por_km,
    NEW.tarifa_total,
    NEW.tarifa_chofer,
    NEW.tarifa_plataforma
  ) IS DISTINCT FROM ROW(
    OLD.region_id,
    OLD.zona_origen_id,
    OLD.zona_destino_id,
    OLD.vehiculo_id,
    OLD.plazas_ocupadas,
    OLD.bebes_sin_plaza,
    OLD.capacidad_efectiva,
    OLD.precio_por_pasajero,
    OLD.incremento_nocturno_total,
    OLD.total_acordado,
    OLD.moneda,
    OLD.fuente_precio,
    OLD.precio_habitual_id,
    OLD.regla_precio_version,
    OLD.precio_acordado_en,
    OLD.tarifa_base,
    OLD.tarifa_por_km,
    OLD.tarifa_total,
    OLD.tarifa_chofer,
    OLD.tarifa_plataforma
  ) THEN
    RAISE EXCEPTION 'El snapshot tarifario del viaje es inmutable'
      USING ERRCODE = '42501';
  END IF;

  IF NEW.pago_confirmado_pasajero_en IS DISTINCT FROM OLD.pago_confirmado_pasajero_en
    AND (
      OLD.pago_confirmado_pasajero_en IS NOT NULL
      OR NEW.pago_confirmado_pasajero_en IS NULL
      OR NEW.estado <> 'completado'
      OR NOT EXISTS (
        SELECT 1 FROM public.pasajeros
        WHERE id = NEW.pasajero_id AND perfil_id = auth.uid()
      )
    ) THEN
    RAISE EXCEPTION 'Solo el pasajero puede confirmar su pago de un viaje completado'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.pago_confirmado_chofer_en IS DISTINCT FROM OLD.pago_confirmado_chofer_en
    AND (
      OLD.pago_confirmado_chofer_en IS NOT NULL
      OR NEW.pago_confirmado_chofer_en IS NULL
      OR NEW.estado <> 'completado'
      OR NOT EXISTS (
        SELECT 1 FROM public.choferes
        WHERE id = NEW.chofer_id AND perfil_id = auth.uid()
      )
    ) THEN
    RAISE EXCEPTION 'Solo el chofer puede confirmar su pago de un viaje completado'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.pago_revertido_en IS DISTINCT FROM OLD.pago_revertido_en
    AND auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'La reversión de pago requiere un proceso autorizado'
      USING ERRCODE = '42501';
  END IF;
  IF NEW.observacion_precio_excluida IS DISTINCT FROM OLD.observacion_precio_excluida
    AND auth.role() <> 'service_role' THEN
    RAISE EXCEPTION 'La exclusión de una observación requiere revisión autorizada'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trigger_snapshot_tarifa_on_viaje_create ON public.viajes;
CREATE TRIGGER trigger_snapshot_tarifa_on_viaje_create
  BEFORE INSERT ON public.viajes
  FOR EACH ROW
  EXECUTE FUNCTION public.snapshot_tarifa_on_viaje_create();

CREATE TRIGGER viajes_proteger_snapshot
  BEFORE UPDATE ON public.viajes
  FOR EACH ROW
  EXECUTE FUNCTION public.proteger_snapshot_precio_viaje();

CREATE OR REPLACE FUNCTION public.solicitud_disponible_para_chofer(p_solicitud_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.solicitudes_viaje AS request
    JOIN public.perfiles AS passenger_profile
      ON passenger_profile.region_id = request.region_id
    JOIN public.choferes AS driver
      ON driver.perfil_id = auth.uid()
    JOIN public.perfiles AS driver_profile
      ON driver_profile.id = driver.perfil_id
    JOIN public.regiones AS region
      ON region.id = request.region_id
    WHERE request.id = p_solicitud_id
      AND request.estado = 'pendiente'
      AND passenger_profile.id = (
        SELECT passenger.perfil_id
        FROM public.pasajeros AS passenger
        WHERE passenger.id = request.pasajero_id
      )
      AND driver_profile.region_id = request.region_id
      AND driver_profile.tipo_usuario = 'chofer'
      AND region.operativa
      AND region.activo
  );
$$;

DROP POLICY IF EXISTS "regiones_select_public" ON public.regiones;
CREATE POLICY regiones_read_available_catalog
  ON public.regiones
  FOR SELECT TO anon, authenticated
  USING (
    activo
    AND (
      operativa
      OR (
        auth.uid() IS NOT NULL
        AND es_region_prueba
        AND id = public.current_user_region_id()
      )
    )
  );

DROP POLICY IF EXISTS "config_regional_select_public" ON public.configuracion_regional;
CREATE POLICY configuracion_regional_read_available_catalog
  ON public.configuracion_regional
  FOR SELECT TO anon, authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.regiones AS region
      WHERE region.id = configuracion_regional.region_id
        AND region.activo
        AND (
          region.operativa
          OR (
            auth.uid() IS NOT NULL
            AND region.es_region_prueba
            AND region.id = public.current_user_region_id()
          )
        )
    )
  );

DROP POLICY IF EXISTS "solicitudes_viaje_select_own_or_support" ON public.solicitudes_viaje;
CREATE POLICY solicitudes_viaje_select_own_or_regional_support
  ON public.solicitudes_viaje
  FOR SELECT TO authenticated
  USING (
    pasajero_id IN (
      SELECT passenger.id
      FROM public.pasajeros AS passenger
      WHERE passenger.perfil_id = auth.uid()
    )
    OR (
      public.current_user_role() = 'soporte'
      AND public.current_user_region_id() = solicitudes_viaje.region_id
    )
  );

DROP POLICY IF EXISTS "solicitudes_viaje_select_available_same_region" ON public.solicitudes_viaje;
CREATE POLICY solicitudes_viaje_select_available_same_region
  ON public.solicitudes_viaje
  FOR SELECT TO authenticated
  USING (
    estado = 'pendiente'
    AND public.solicitud_disponible_para_chofer(id)
  );

DROP POLICY IF EXISTS "solicitudes_viaje_insert_own" ON public.solicitudes_viaje;
CREATE POLICY solicitudes_viaje_no_direct_insert
  ON public.solicitudes_viaje
  FOR INSERT TO authenticated
  WITH CHECK (false);

CREATE OR REPLACE FUNCTION public.proteger_campos_solicitud_viaje()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  IF current_user IN ('postgres', 'service_role') THEN
    RETURN NEW;
  END IF;
  IF ROW(
    NEW.region_id,
    NEW.zona_origen_id,
    NEW.zona_destino_id,
    NEW.plazas_ocupadas,
    NEW.bebes_sin_plaza,
    NEW.chofer_id,
    NEW.turno_chofer_id,
    NEW.vehiculo_id,
    NEW.capacidad_efectiva,
    NEW.precio_por_pasajero_propuesto,
    NEW.fuente_precio,
    NEW.precio_habitual_id,
    NEW.idempotency_key,
    NEW.tarifa_estimada
  ) IS DISTINCT FROM ROW(
    OLD.region_id,
    OLD.zona_origen_id,
    OLD.zona_destino_id,
    OLD.plazas_ocupadas,
    OLD.bebes_sin_plaza,
    OLD.chofer_id,
    OLD.turno_chofer_id,
    OLD.vehiculo_id,
    OLD.capacidad_efectiva,
    OLD.precio_por_pasajero_propuesto,
    OLD.fuente_precio,
    OLD.precio_habitual_id,
    OLD.idempotency_key,
    OLD.tarifa_estimada
  ) THEN
    RAISE EXCEPTION 'La región, ocupación y oferta solo pueden cambiar mediante RPC'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER solicitudes_viaje_proteger_oferta
  BEFORE UPDATE ON public.solicitudes_viaje
  FOR EACH ROW
  EXECUTE FUNCTION public.proteger_campos_solicitud_viaje();

DROP POLICY IF EXISTS "viajes_insert_chofer_only" ON public.viajes;
CREATE POLICY viajes_insert_only_through_rpc
  ON public.viajes
  FOR INSERT TO authenticated
  WITH CHECK (false);

DROP POLICY IF EXISTS "viajes_select_participant_or_support" ON public.viajes;
CREATE POLICY viajes_select_participant_or_regional_support
  ON public.viajes
  FOR SELECT TO authenticated
  USING (
    pasajero_id IN (
      SELECT passenger.id
      FROM public.pasajeros AS passenger
      WHERE passenger.perfil_id = auth.uid()
    )
    OR chofer_id IN (
      SELECT driver.id
      FROM public.choferes AS driver
      WHERE driver.perfil_id = auth.uid()
    )
    OR (
      public.current_user_role() = 'admin'
    )
    OR (
      public.current_user_role() = 'soporte'
      AND public.current_user_region_id() = coalesce(
        viajes.region_id,
        (
          SELECT profile.region_id
          FROM public.pasajeros AS passenger
          JOIN public.perfiles AS profile ON profile.id = passenger.perfil_id
          WHERE passenger.id = viajes.pasajero_id
        )
      )
    )
  );

DROP POLICY IF EXISTS "viajes_update_participant_or_support" ON public.viajes;
CREATE POLICY viajes_update_participant_or_regional_support
  ON public.viajes
  FOR UPDATE TO authenticated
  USING (
    pasajero_id IN (
      SELECT passenger.id
      FROM public.pasajeros AS passenger
      WHERE passenger.perfil_id = auth.uid()
    )
    OR chofer_id IN (
      SELECT driver.id
      FROM public.choferes AS driver
      WHERE driver.perfil_id = auth.uid()
    )
    OR public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'soporte'
      AND public.current_user_region_id() = viajes.region_id
    )
  )
  WITH CHECK (
    pasajero_id IN (
      SELECT passenger.id
      FROM public.pasajeros AS passenger
      WHERE passenger.perfil_id = auth.uid()
    )
    OR chofer_id IN (
      SELECT driver.id
      FROM public.choferes AS driver
      WHERE driver.perfil_id = auth.uid()
    )
    OR public.current_user_role() = 'admin'
    OR (
      public.current_user_role() = 'soporte'
      AND public.current_user_region_id() = viajes.region_id
    )
  );

ALTER TABLE public.zonas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.alias_zonas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.propuestas_zona ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.configuracion_capacidad_regional ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.precios_habituales_chofer ENABLE ROW LEVEL SECURITY;

CREATE POLICY zonas_read_active_region
  ON public.zonas
  FOR SELECT TO anon, authenticated
  USING (
    activa
    AND (
      operativa
      OR (
        auth.uid() IS NOT NULL
        AND region_id = public.current_user_region_id()
      )
    )
    AND EXISTS (
      SELECT 1
      FROM public.regiones AS region
      WHERE region.id = zonas.region_id
        AND region.activo
        AND (
          region.operativa
          OR (
            auth.uid() IS NOT NULL
            AND region.es_region_prueba
            AND region.id = public.current_user_region_id()
          )
        )
    )
  );

CREATE POLICY alias_zonas_read_active_region
  ON public.alias_zonas
  FOR SELECT TO anon, authenticated
  USING (
    activo
    AND EXISTS (
      SELECT 1
      FROM public.zonas AS zona
      WHERE zona.id = alias_zonas.zona_id
        AND zona.activa
        AND (
          zona.operativa
          OR (
            auth.uid() IS NOT NULL
            AND zona.region_id = public.current_user_region_id()
          )
        )
    )
    AND EXISTS (
      SELECT 1
      FROM public.regiones AS region
      WHERE region.id = alias_zonas.region_id
        AND region.activo
        AND (
          region.operativa
          OR (
            auth.uid() IS NOT NULL
            AND region.es_region_prueba
            AND region.id = public.current_user_region_id()
          )
        )
    )
  );

CREATE POLICY propuestas_zona_read_own_or_support_region
  ON public.propuestas_zona
  FOR SELECT TO authenticated
  USING (
    usuario_solicitante = auth.uid()
    OR (
      public.current_user_role() = 'soporte'
      AND public.current_user_region_id() = propuestas_zona.region_id
    )
  );

CREATE POLICY capacidad_regional_read_available
  ON public.configuracion_capacidad_regional
  FOR SELECT TO authenticated
  USING (
    region_id = public.current_user_region_id()
    OR EXISTS (
      SELECT 1 FROM public.regiones AS region
      WHERE region.id = configuracion_capacidad_regional.region_id
        AND region.operativa
        AND region.activo
    )
  );

CREATE POLICY precios_habituales_read_owner
  ON public.precios_habituales_chofer
  FOR SELECT TO authenticated
  USING (
    chofer_id IN (
      SELECT driver.id
      FROM public.choferes AS driver
      WHERE driver.perfil_id = auth.uid()
    )
  );

GRANT SELECT ON public.zonas, public.alias_zonas TO anon, authenticated;
GRANT SELECT ON public.propuestas_zona, public.configuracion_capacidad_regional,
  public.precios_habituales_chofer TO authenticated;
REVOKE INSERT, UPDATE, DELETE ON public.zonas, public.alias_zonas,
  public.propuestas_zona, public.configuracion_capacidad_regional,
  public.precios_habituales_chofer FROM anon, authenticated;
REVOKE INSERT ON public.solicitudes_viaje, public.viajes FROM anon, authenticated;

REVOKE ALL ON FUNCTION public.normalizar_nombre_zona(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.current_user_region_id() TO anon, authenticated;
REVOKE ALL ON FUNCTION public.buscar_coincidencias_zona(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.crear_propuesta_zona(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.revisar_propuesta_zona(uuid, text, text, text, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.crear_solicitud_viaje(
  uuid, uuid, uuid, numeric, numeric, text, numeric, numeric, text, numeric, integer, integer, text
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.registrar_vehiculo_chofer(
  uuid, text, text, text, integer, text, text, text
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.proponer_precio_solicitud(uuid, uuid, numeric, boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.confirmar_oferta_viaje(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.rechazar_oferta_viaje(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.confirmar_pago_viaje(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.obtener_rango_precio(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.aceptar_solicitud_viaje(uuid, uuid) FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.buscar_coincidencias_zona(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.crear_propuesta_zona(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.revisar_propuesta_zona(uuid, text, text, text, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.crear_solicitud_viaje(
  uuid, uuid, uuid, numeric, numeric, text, numeric, numeric, text, numeric, integer, integer, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.registrar_vehiculo_chofer(
  uuid, text, text, text, integer, text, text, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.proponer_precio_solicitud(uuid, uuid, numeric, boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirmar_oferta_viaje(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rechazar_oferta_viaje(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.confirmar_pago_viaje(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.obtener_rango_precio(uuid, uuid, text) TO authenticated;

COMMENT ON TABLE public.zonas IS
  'Catálogo regional de zonas; los nombres sintéticos se reservan a fixtures locales.';
COMMENT ON TABLE public.propuestas_zona IS
  'Propuestas pendientes; solo soporte de la misma región puede aprobar, rechazar o fusionar.';
COMMENT ON TABLE public.configuracion_capacidad_regional IS
  'Límites versionados por región y tipo; las capacidades iniciales del piloto son provisionales.';
COMMENT ON TABLE public.precios_habituales_chofer IS
  'Precio informado por el chofer, no tarifa oficial ni precio obligatorio.';
COMMENT ON COLUMN public.viajes.regla_precio_version IS
  'Versión del cálculo acordado; NULL conserva el esquema histórico, pasajero_v1 usa precio por plaza.';
COMMENT ON COLUMN public.viajes.pago_confirmado_pasajero_en IS
  'Atestación del pasajero sobre pago recibido; no representa procesamiento ni movimiento de dinero.';
COMMENT ON COLUMN public.viajes.pago_confirmado_chofer_en IS
  'Atestación del chofer sobre pago recibido; no representa procesamiento ni movimiento de dinero.';
