-- Local-only synthetic zones. Test users and credentials are managed by the
-- local Auth Admin API fixtures, never by SQL migrations.
INSERT INTO public.zonas (
  region_id,
  nombre,
  nombre_normalizado,
  tipo_zona,
  activa,
  operativa,
  es_sintetica
)
SELECT
  region.id,
  fixture.nombre,
  fixture.nombre,
  'colonia',
  true,
  region.nombre = 'Jonacatepec',
  true
FROM public.regiones AS region
CROSS JOIN (
  VALUES
    ('Zona sintética de origen'),
    ('Zona sintética de destino')
) AS fixture(nombre)
WHERE region.nombre IN ('Jonacatepec', 'Tepoztlán')
ON CONFLICT (region_id, nombre_normalizado)
DO UPDATE SET
  activa = true,
  operativa = EXCLUDED.operativa,
  es_sintetica = true,
  actualizado_en = now();
