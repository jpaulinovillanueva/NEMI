-- NEMI - DATABASE SCHEMA COMPLETO
-- Ejecuta este SQL en tu Supabase, en la sección SQL Editor

-- 1. CREAR EXTENSIONES
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. TABLA: REGIONES
CREATE TABLE regiones (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  nombre VARCHAR(100) NOT NULL,
  estado VARCHAR(100) NOT NULL,
  lat_centro DECIMAL(10, 8) NOT NULL,
  lng_centro DECIMAL(10, 8) NOT NULL,
  zoom_mapa INTEGER DEFAULT 15,
  activo BOOLEAN DEFAULT true,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 3. TABLA: CONFIGURACION REGIONAL
CREATE TABLE configuracion_regional (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  region_id uuid REFERENCES regiones(id) ON DELETE CASCADE,
  tarifa_base DECIMAL(10, 2) NOT NULL,
  tarifa_por_km DECIMAL(10, 2) NOT NULL,
  metodos_pago_permitidos TEXT[] DEFAULT '{"efectivo","transferencia"}',
  documentos_requeridos TEXT[] DEFAULT '{}',
  vocabulario_local JSONB DEFAULT '{}',
  tipos_vehiculo_permitidos TEXT[] DEFAULT '{"mototaxi","moto","camioneta","combi","carro"}',
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(region_id)
);

-- 4. TABLA: PERFILES (Auth)
CREATE TABLE perfiles (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  email VARCHAR(255) NOT NULL UNIQUE,
  tipo_usuario VARCHAR(50) NOT NULL CHECK (tipo_usuario IN ('pasajero', 'chofer', 'comercio', 'repartidor', 'soporte', 'admin')),
  nombre VARCHAR(255) NOT NULL,
  telefono VARCHAR(20) NOT NULL,
  foto_perfil VARCHAR(500),
  activo BOOLEAN DEFAULT true,
  fecha_registro TIMESTAMPTZ DEFAULT NOW(),
  region_id uuid REFERENCES regiones(id) ON DELETE SET NULL,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 5. TABLA: PASAJEROS
CREATE TABLE pasajeros (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  perfil_id uuid UNIQUE REFERENCES perfiles(id) ON DELETE CASCADE,
  calificacion_promedio DECIMAL(3, 2) DEFAULT 5.00,
  total_viajes INTEGER DEFAULT 0,
  cancelaciones_30d INTEGER DEFAULT 0,
  ultima_ubicacion JSONB,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 6. TABLA: CHOFERES
CREATE TABLE choferes (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  perfil_id uuid UNIQUE REFERENCES perfiles(id) ON DELETE CASCADE,
  calificacion_promedio DECIMAL(3, 2) DEFAULT 5.00,
  total_viajes INTEGER DEFAULT 0,
  turno_activo_id uuid,
  activo_en_app BOOLEAN DEFAULT false,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 7. TABLA: VEHICULOS
CREATE TABLE vehiculos (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  region_id uuid REFERENCES regiones(id) ON DELETE CASCADE,
  tipo VARCHAR(50) NOT NULL,
  placa VARCHAR(20) NOT NULL UNIQUE,
  chasis VARCHAR(50) NOT NULL UNIQUE,
  foto_unidad VARCHAR(500),
  foto_chasis VARCHAR(500),
  activo BOOLEAN DEFAULT true,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 8. TABLA: ASIGNACIONES DE VEHICULO
CREATE TABLE asignaciones_vehiculo (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  vehiculo_id uuid REFERENCES vehiculos(id) ON DELETE CASCADE,
  chofer_id uuid REFERENCES choferes(id) ON DELETE CASCADE,
  tipo_relacion VARCHAR(50) NOT NULL CHECK (tipo_relacion IN ('solo_yo', 'compartida', 'rentada', 'familiar', 'trabajo', 'temporal')),
  activo BOOLEAN DEFAULT true,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 9. TABLA: TURNOS CHOFER
CREATE TABLE turnos_chofer (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  chofer_id uuid REFERENCES choferes(id) ON DELETE CASCADE,
  vehiculo_id uuid REFERENCES vehiculos(id) ON DELETE CASCADE,
  inicio TIMESTAMPTZ NOT NULL,
  fin TIMESTAMPTZ,
  activo BOOLEAN DEFAULT true,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 10. TABLA: SOLICITUDES DE VIAJE
CREATE TABLE solicitudes_viaje (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  pasajero_id uuid REFERENCES pasajeros(id) ON DELETE CASCADE,
  origen_lat DECIMAL(10, 8) NOT NULL,
  origen_lng DECIMAL(10, 8) NOT NULL,
  origen_referencia TEXT NOT NULL,
  destino_lat DECIMAL(10, 8) NOT NULL,
  destino_lng DECIMAL(10, 8) NOT NULL,
  destino_referencia TEXT NOT NULL,
  distancia_estimada DECIMAL(10, 3) NOT NULL,
  tarifa_estimada DECIMAL(10, 2) NOT NULL,
  estado VARCHAR(50) NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'cancelada', 'aceptada')),
  razon_cancelacion TEXT,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 11. TABLA: VIAJES
CREATE TABLE viajes (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  solicitud_id uuid REFERENCES solicitudes_viaje(id) ON DELETE SET NULL,
  pasajero_id uuid REFERENCES pasajeros(id) ON DELETE CASCADE,
  chofer_id uuid REFERENCES choferes(id) ON DELETE CASCADE,
  turno_chofer_id uuid REFERENCES turnos_chofer(id) ON DELETE SET NULL,
  origen_lat DECIMAL(10, 8) NOT NULL,
  origen_lng DECIMAL(10, 8) NOT NULL,
  origen_referencia TEXT NOT NULL,
  destino_lat DECIMAL(10, 8) NOT NULL,
  destino_lng DECIMAL(10, 8) NOT NULL,
  destino_referencia TEXT NOT NULL,
  distancia_km DECIMAL(10, 3) NOT NULL,
  tarifa_base DECIMAL(10, 2) NOT NULL,
  tarifa_por_km DECIMAL(10, 2) NOT NULL,
  tarifa_total DECIMAL(10, 2) NOT NULL,
  tarifa_chofer DECIMAL(10, 2) NOT NULL,
  tarifa_plataforma DECIMAL(10, 2) NOT NULL,
  estado VARCHAR(50) NOT NULL DEFAULT 'asignado' CHECK (estado IN ('asignado', 'en_camino', 'llegue', 'iniciado', 'completado', 'cancelado')),
  inicio_viaje TIMESTAMPTZ,
  fin_viaje TIMESTAMPTZ,
  razon_cancelacion TEXT,
  quien_cancelo VARCHAR(20) CHECK (quien_cancelo IN ('pasajero', 'chofer', null)),
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 12. TABLA: COMERCIOS
CREATE TABLE comercios (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  perfil_id uuid UNIQUE REFERENCES perfiles(id) ON DELETE CASCADE,
  nombre_establecimiento VARCHAR(255) NOT NULL,
  lat DECIMAL(10, 8) NOT NULL,
  lng DECIMAL(10, 8) NOT NULL,
  direccion_local TEXT NOT NULL,
  telefono_negocio VARCHAR(20) NOT NULL,
  foto_establecimiento VARCHAR(500),
  horario_apertura TIME NOT NULL,
  horario_cierre TIME NOT NULL,
  activo BOOLEAN DEFAULT true,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 13. TABLA: REPARTIDORES
CREATE TABLE repartidores (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  perfil_id uuid UNIQUE REFERENCES perfiles(id) ON DELETE CASCADE,
  calificacion_promedio DECIMAL(3, 2) DEFAULT 5.00,
  total_entregas INTEGER DEFAULT 0,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 14. TABLA: ASIGNACIONES DE REPARTIDOR A COMERCIO
CREATE TABLE asignaciones_repartidor (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  repartidor_id uuid REFERENCES repartidores(id) ON DELETE CASCADE,
  comercio_id uuid REFERENCES comercios(id) ON DELETE CASCADE,
  activo BOOLEAN DEFAULT true,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 15. TABLA: PEDIDOS
CREATE TABLE pedidos (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  comercio_id uuid REFERENCES comercios(id) ON DELETE CASCADE,
  cliente_nombre VARCHAR(255) NOT NULL,
  cliente_telefono VARCHAR(20) NOT NULL,
  cliente_lat DECIMAL(10, 8) NOT NULL,
  cliente_lng DECIMAL(10, 8) NOT NULL,
  cliente_referencia TEXT NOT NULL,
  articulos JSONB NOT NULL,
  total_pedido DECIMAL(10, 2) NOT NULL,
  estado VARCHAR(50) NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'confirmado', 'preparando', 'listo', 'asignado', 'recogido', 'en_camino', 'entregado', 'cancelado')),
  repartidor_id uuid REFERENCES repartidores(id) ON DELETE SET NULL,
  metodo_pago VARCHAR(50) NOT NULL DEFAULT 'efectivo' CHECK (metodo_pago IN ('efectivo', 'transferencia', 'otro')),
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 16. TABLA: TURNOS DE REPARTO
CREATE TABLE turnos_reparto (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  repartidor_id uuid REFERENCES repartidores(id) ON DELETE CASCADE,
  inicio TIMESTAMPTZ NOT NULL,
  fin TIMESTAMPTZ,
  activo BOOLEAN DEFAULT true,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 17. TABLA: CALIFICACIONES
CREATE TABLE calificaciones (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  origen_tipo VARCHAR(50) NOT NULL CHECK (origen_tipo IN ('pasajero', 'comercio', 'repartidor')),
  origen_id uuid NOT NULL,
  destino_tipo VARCHAR(50) NOT NULL CHECK (destino_tipo IN ('chofer', 'comercio', 'repartidor')),
  destino_id uuid NOT NULL,
  puntuacion INTEGER NOT NULL CHECK (puntuacion >= 1 AND puntuacion <= 5),
  comentario TEXT,
  viaje_id uuid REFERENCES viajes(id) ON DELETE SET NULL,
  pedido_id uuid REFERENCES pedidos(id) ON DELETE SET NULL,
  creado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 18. TABLA: INCIDENCIAS
CREATE TABLE incidencias (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tipo VARCHAR(50) NOT NULL CHECK (tipo IN ('viaje', 'pedido', 'seguridad', 'otro')),
  origen_id uuid NOT NULL,
  origen_tipo VARCHAR(50) NOT NULL CHECK (origen_tipo IN ('pasajero', 'chofer', 'comercio', 'repartidor')),
  descripcion TEXT NOT NULL,
  urgencia VARCHAR(50) NOT NULL DEFAULT 'media' CHECK (urgencia IN ('baja', 'media', 'alta', 'critica')),
  estado VARCHAR(50) NOT NULL DEFAULT 'abierta' CHECK (estado IN ('abierta', 'en_revision', 'resuelta', 'cerrada')),
  asignado_a uuid,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 19. TABLA: EVENTOS SOS
CREATE TABLE sos_eventos (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  origen_id uuid NOT NULL,
  origen_tipo VARCHAR(50) NOT NULL CHECK (origen_tipo IN ('pasajero', 'chofer')),
  lat DECIMAL(10, 8) NOT NULL,
  lng DECIMAL(10, 8) NOT NULL,
  descripcion TEXT,
  creado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 20. TABLA: COMPARTIR VIAJE
CREATE TABLE compartir_viaje (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  viaje_id uuid REFERENCES viajes(id) ON DELETE CASCADE,
  pasajero_id uuid REFERENCES pasajeros(id) ON DELETE CASCADE,
  token_acceso VARCHAR(255) UNIQUE NOT NULL,
  expire_en TIMESTAMPTZ NOT NULL,
  accesos INTEGER DEFAULT 0,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 21. TABLA: TOKENS DISPOSITIVO (FCM)
CREATE TABLE tokens_dispositivo (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  perfil_id uuid REFERENCES perfiles(id) ON DELETE CASCADE,
  fcm_token TEXT NOT NULL UNIQUE,
  tipo_dispositivo VARCHAR(50) NOT NULL CHECK (tipo_dispositivo IN ('android', 'ios', 'web')),
  activo BOOLEAN DEFAULT true,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 22. TABLA: PREFERENCIAS DE NOTIFICACION
CREATE TABLE preferencias_notificacion (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  perfil_id uuid UNIQUE REFERENCES perfiles(id) ON DELETE CASCADE,
  tipo_usuario VARCHAR(50) NOT NULL,
  notificaciones_push BOOLEAN DEFAULT true,
  notificaciones_whatsapp BOOLEAN DEFAULT false,
  notificaciones_operativas BOOLEAN DEFAULT true,
  creado_en TIMESTAMPTZ DEFAULT NOW(),
  actualizado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 23. TABLA: HISTORIAL DE NOTIFICACIONES
CREATE TABLE historial_notificaciones (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  perfil_id uuid REFERENCES perfiles(id) ON DELETE CASCADE,
  tipo VARCHAR(100) NOT NULL,
  titulo VARCHAR(255) NOT NULL,
  cuerpo TEXT NOT NULL,
  datos JSONB,
  leida BOOLEAN DEFAULT false,
  url_accion VARCHAR(500),
  creado_en TIMESTAMPTZ DEFAULT NOW()
);

-- 24. TABLA: AUDITORIA
CREATE TABLE auditoria (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  perfil_id uuid REFERENCES perfiles(id) ON DELETE SET NULL,
  accion VARCHAR(255) NOT NULL,
  tabla VARCHAR(100) NOT NULL,
  registro_id uuid NOT NULL,
  detalles JSONB,
  creado_en TIMESTAMPTZ DEFAULT NOW()
);

-- ========================
-- INDICES PARA PERFORMANCE
-- ========================

CREATE INDEX idx_perfiles_tipo_usuario ON perfiles(tipo_usuario);
CREATE INDEX idx_perfiles_region ON perfiles(region_id);
CREATE INDEX idx_perfiles_email ON perfiles(email);

CREATE INDEX idx_pasajeros_perfil ON pasajeros(perfil_id);
CREATE INDEX idx_choferes_perfil ON choferes(perfil_id);
CREATE INDEX idx_choferes_turno ON choferes(turno_activo_id);

CREATE INDEX idx_vehiculos_region ON vehiculos(region_id);
CREATE INDEX idx_vehiculos_placa ON vehiculos(placa);

CREATE INDEX idx_asignaciones_vehiculo_chofer ON asignaciones_vehiculo(chofer_id);
CREATE INDEX idx_asignaciones_vehiculo_vehiculo ON asignaciones_vehiculo(vehiculo_id);

CREATE INDEX idx_turnos_chofer_chofer ON turnos_chofer(chofer_id);
CREATE INDEX idx_turnos_chofer_activo ON turnos_chofer(activo);

CREATE INDEX idx_solicitudes_viaje_estado ON solicitudes_viaje(estado);
CREATE INDEX idx_solicitudes_viaje_pasajero ON solicitudes_viaje(pasajero_id);

CREATE INDEX idx_viajes_chofer ON viajes(chofer_id);
CREATE INDEX idx_viajes_pasajero ON viajes(pasajero_id);
CREATE INDEX idx_viajes_estado ON viajes(estado);

CREATE INDEX idx_comercios_perfil ON comercios(perfil_id);
CREATE INDEX idx_repartidores_perfil ON repartidores(perfil_id);

CREATE INDEX idx_asignaciones_repartidor_rep ON asignaciones_repartidor(repartidor_id);
CREATE INDEX idx_asignaciones_repartidor_com ON asignaciones_repartidor(comercio_id);

CREATE INDEX idx_pedidos_comercio ON pedidos(comercio_id);
CREATE INDEX idx_pedidos_repartidor ON pedidos(repartidor_id);
CREATE INDEX idx_pedidos_estado ON pedidos(estado);

CREATE INDEX idx_turnos_reparto_repartidor ON turnos_reparto(repartidor_id);
CREATE INDEX idx_turnos_reparto_activo ON turnos_reparto(activo);

CREATE INDEX idx_incidencias_origen ON incidencias(origen_id);
CREATE INDEX idx_incidencias_estado ON incidencias(estado);
CREATE INDEX idx_incidencias_urgencia ON incidencias(urgencia);

CREATE INDEX idx_tokens_dispositivo_perfil ON tokens_dispositivo(perfil_id);
CREATE INDEX idx_historial_notificaciones_perfil ON historial_notificaciones(perfil_id);
CREATE INDEX idx_historial_notificaciones_leida ON historial_notificaciones(leida);

-- ========================
-- ROW LEVEL SECURITY (RLS)
-- ========================

-- Habilitar RLS en todas las tablas
ALTER TABLE perfiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE pasajeros ENABLE ROW LEVEL SECURITY;
ALTER TABLE choferes ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehiculos ENABLE ROW LEVEL SECURITY;
ALTER TABLE asignaciones_vehiculo ENABLE ROW LEVEL SECURITY;
ALTER TABLE turnos_chofer ENABLE ROW LEVEL SECURITY;
ALTER TABLE solicitudes_viaje ENABLE ROW LEVEL SECURITY;
ALTER TABLE viajes ENABLE ROW LEVEL SECURITY;
ALTER TABLE comercios ENABLE ROW LEVEL SECURITY;
ALTER TABLE repartidores ENABLE ROW LEVEL SECURITY;
ALTER TABLE asignaciones_repartidor ENABLE ROW LEVEL SECURITY;
ALTER TABLE pedidos ENABLE ROW LEVEL SECURITY;
ALTER TABLE turnos_reparto ENABLE ROW LEVEL SECURITY;
ALTER TABLE calificaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE incidencias ENABLE ROW LEVEL SECURITY;
ALTER TABLE sos_eventos ENABLE ROW LEVEL SECURITY;
ALTER TABLE compartir_viaje ENABLE ROW LEVEL SECURITY;
ALTER TABLE tokens_dispositivo ENABLE ROW LEVEL SECURITY;
ALTER TABLE preferencias_notificacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE historial_notificaciones ENABLE ROW LEVEL SECURITY;
ALTER TABLE auditoria ENABLE ROW LEVEL SECURITY;

-- Políticas RLS para perfiles (ver solo el propio)
CREATE POLICY "Users can view their own profile"
  ON perfiles FOR SELECT
  USING (auth.uid()::text = id::text);

CREATE POLICY "Users can update their own profile"
  ON perfiles FOR UPDATE
  USING (auth.uid()::text = id::text);

-- Políticas para pasajeros
CREATE POLICY "Pasajeros can view their own data"
  ON pasajeros FOR SELECT
  USING (perfil_id = auth.uid()::uuid);

-- Políticas para choferes
CREATE POLICY "Choferes can view their own data"
  ON choferes FOR SELECT
  USING (perfil_id = auth.uid()::uuid);

-- Políticas para comercios
CREATE POLICY "Comercios can view their own data"
  ON comercios FOR SELECT
  USING (perfil_id = auth.uid()::uuid);

-- Políticas para repartidores
CREATE POLICY "Repartidores can view their own data"
  ON repartidores FOR SELECT
  USING (perfil_id = auth.uid()::uuid);

-- Políticas para notificaciones (ver solo las propias)
CREATE POLICY "Users can view their own notifications"
  ON historial_notificaciones FOR SELECT
  USING (perfil_id = auth.uid()::uuid);

-- ========================
-- TRIGGERS PARA AUDITORIA
-- ========================

CREATE OR REPLACE FUNCTION audit_trigger()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO auditoria (perfil_id, accion, tabla, registro_id, detalles)
  VALUES (
    auth.uid()::uuid,
    TG_OP,
    TG_TABLE_NAME,
    NEW.id,
    jsonb_build_object(
      'old', to_jsonb(OLD),
      'new', to_jsonb(NEW)
    )
  );
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Crear trigger para viajes
CREATE TRIGGER audit_viajes
AFTER INSERT OR UPDATE OR DELETE ON viajes
FOR EACH ROW
EXECUTE FUNCTION audit_trigger();

-- Crear trigger para pedidos
CREATE TRIGGER audit_pedidos
AFTER INSERT OR UPDATE OR DELETE ON pedidos
FOR EACH ROW
EXECUTE FUNCTION audit_trigger();

-- ========================
-- INSERTAR DATOS INICIALES
-- ========================

-- Insertar región Jonacatepec
INSERT INTO regiones (nombre, estado, lat_centro, lng_centro, zoom_mapa)
VALUES ('Jonacatepec', 'Morelos', 18.7881, -98.9032, 15);

-- Obtener ID de Jonacatepec e insertar configuración
INSERT INTO configuracion_regional (region_id, tarifa_base, tarifa_por_km, vocabulario_local, tipos_vehiculo_permitidos)
SELECT id, 15.00, 6.00, 
  jsonb_build_object(
    'mototaxi', 'Mototaxi',
    'moto', 'Moto',
    'camioneta', 'Camioneta',
    'combi', 'Combi',
    'carro', 'Carro'
  ),
  ARRAY['mototaxi', 'moto', 'camioneta', 'combi', 'carro']
FROM regiones WHERE nombre = 'Jonacatepec';
