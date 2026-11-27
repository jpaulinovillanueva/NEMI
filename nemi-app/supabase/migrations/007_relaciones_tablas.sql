-- Migración 007: Tablas de relaciones persona-vehículo y repartidor-comercio
-- Estas tablas permitengestionar la relación entre personas y vehículos
-- y entre repartidores y comercios

-- Tabla de relaciones persona-vehículo
CREATE TABLE IF NOT EXISTS relaciones_persona_vehiculo (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  persona_id UUID NOT NULL REFERENCES perfiles(id) ON DELETE CASCADE,
  vehiculo_id UUID NOT NULL REFERENCES vehiculos(id) ON DELETE CASCADE,
  tipo_relacion VARCHAR(20) NOT NULL CHECK (tipo_relacion IN ('solo_yo', 'compartida', 'rentada', 'familiar', 'trabajo', 'temporal')),
  fecha_inicio TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  fecha_fin TIMESTAMP WITH TIME ZONE,
  creado_en TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(persona_id, vehiculo_id)
);

-- Tabla de relaciones repartidor-comercio
CREATE TABLE IF NOT EXISTS relaciones_repartidor_comercio (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  repartidor_id UUID NOT NULL REFERENCES perfiles(id) ON DELETE CASCADE,
  comercio_id UUID NOT NULL REFERENCES perfiles(id) ON DELETE CASCADE,
  fecha_inicio TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  fecha_fin TIMESTAMP WITH TIME ZONE,
  estado VARCHAR(20) DEFAULT 'activa' CHECK (estado IN ('activa', 'pausada', 'terminada')),
  creado_en TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  actualizado_en TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(repartidor_id, comercio_id)
);

-- Indices para performance
CREATE INDEX idx_relaciones_persona_vehiculo_persona ON relaciones_persona_vehiculo(persona_id);
CREATE INDEX idx_relaciones_persona_vehiculo_vehiculo ON relaciones_persona_vehiculo(vehiculo_id);
CREATE INDEX idx_relaciones_repartidor_comercio_repartidor ON relaciones_repartidor_comercio(repartidor_id);
CREATE INDEX idx_relaciones_repartidor_comercio_comercio ON relaciones_repartidor_comercio(comercio_id);

-- RLS para relaciones_persona_vehiculo
ALTER TABLE relaciones_persona_vehiculo ENABLE ROW LEVEL SECURITY;

CREATE POLICY "relaciones_persona_vehiculo_select_own_or_support" ON relaciones_persona_vehiculo
  FOR SELECT
  USING (
    auth.uid() = persona_id
    OR EXISTS (
      SELECT 1 FROM perfiles p 
      WHERE p.id = auth.uid() 
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

CREATE POLICY "relaciones_persona_vehiculo_insert_own" ON relaciones_persona_vehiculo
  FOR INSERT
  WITH CHECK (auth.uid() = persona_id);

CREATE POLICY "relaciones_persona_vehiculo_update_own" ON relaciones_persona_vehiculo
  FOR UPDATE
  USING (auth.uid() = persona_id)
  WITH CHECK (auth.uid() = persona_id);

CREATE POLICY "relaciones_persona_vehiculo_delete_own" ON relaciones_persona_vehiculo
  FOR DELETE
  USING (auth.uid() = persona_id);

-- RLS para relaciones_repartidor_comercio
ALTER TABLE relaciones_repartidor_comercio ENABLE ROW LEVEL SECURITY;

CREATE POLICY "relaciones_repartidor_comercio_select_own" ON relaciones_repartidor_comercio
  FOR SELECT
  USING (
    auth.uid() = repartidor_id
    OR auth.uid() = comercio_id
    OR EXISTS (
      SELECT 1 FROM perfiles p 
      WHERE p.id = auth.uid() 
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

CREATE POLICY "relaciones_repartidor_comercio_insert_comercio" ON relaciones_repartidor_comercio
  FOR INSERT
  WITH CHECK (
    auth.uid() = comercio_id
    OR EXISTS (
      SELECT 1 FROM perfiles p 
      WHERE p.id = auth.uid() 
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

CREATE POLICY "relaciones_repartidor_comercio_update_comercio" ON relaciones_repartidor_comercio
  FOR UPDATE
  USING (
    auth.uid() = comercio_id
    OR EXISTS (
      SELECT 1 FROM perfiles p 
      WHERE p.id = auth.uid() 
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  )
  WITH CHECK (
    auth.uid() = comercio_id
    OR EXISTS (
      SELECT 1 FROM perfiles p 
      WHERE p.id = auth.uid() 
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );

CREATE POLICY "relaciones_repartidor_comercio_delete_comercio" ON relaciones_repartidor_comercio
  FOR DELETE
  USING (
    auth.uid() = comercio_id
    OR EXISTS (
      SELECT 1 FROM perfiles p 
      WHERE p.id = auth.uid() 
      AND p.tipo_usuario IN ('soporte', 'admin')
    )
  );
