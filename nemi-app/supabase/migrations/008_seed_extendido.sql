-- Migración 008: Seed data extendido para pruebas
-- Agrega mas tokens FCM y preferencias de notificación

-- Agregar más tokens de dispositivo para pruebas - usando perfiles existentes
-- Selecciona los primeros usuarios de cada tipo y les asigna tokens adicionales
INSERT INTO tokens_dispositivo (perfil_id, fcm_token, tipo_dispositivo, activo)
SELECT perfil_id, fcm_token, tipo_dispositivo, true
FROM (
  VALUES
    ((SELECT id FROM perfiles WHERE tipo_usuario = 'pasajero' LIMIT 1), 'fcm_token_pasajero_01', 'android'),
    ((SELECT id FROM perfiles WHERE tipo_usuario = 'pasajero' LIMIT 1 OFFSET 1), 'fcm_token_pasajero_02', 'ios'),
    ((SELECT id FROM perfiles WHERE tipo_usuario = 'chofer' LIMIT 1), 'fcm_token_chofer_01', 'android'),
    ((SELECT id FROM perfiles WHERE tipo_usuario = 'comercio' LIMIT 1), 'fcm_token_comercio_01', 'android'),
    ((SELECT id FROM perfiles WHERE tipo_usuario = 'repartidor' LIMIT 1), 'fcm_token_repartidor_01', 'android'),
    ((SELECT id FROM perfiles WHERE tipo_usuario = 'soporte' LIMIT 1), 'fcm_token_soporte_01', 'web')
) AS data(perfil_id, fcm_token, tipo_dispositivo)
WHERE perfil_id IS NOT NULL
ON CONFLICT DO NOTHING;

-- Agregar más preferencias de notificación usando perfiles existentes
INSERT INTO preferencias_notificacion (perfil_id, tipo_usuario, notificaciones_push, notificaciones_whatsapp, notificaciones_operativas)
SELECT id, tipo_usuario, true, 
  CASE WHEN tipo_usuario IN ('chofer', 'soporte') THEN true ELSE false END,
  true
FROM perfiles
WHERE tipo_usuario IN ('pasajero', 'chofer', 'comercio', 'repartidor', 'soporte')
ON CONFLICT DO NOTHING;

-- Agregar relaciones persona-vehículo para los choferes
INSERT INTO relaciones_persona_vehiculo (persona_id, vehiculo_id, tipo_relacion, fecha_inicio)
SELECT p.id, v.id, 'solo_yo', CURRENT_TIMESTAMP
FROM perfiles p, vehiculos v
WHERE p.tipo_usuario = 'chofer' AND v.tipo = 'moto'
LIMIT 1
ON CONFLICT (persona_id, vehiculo_id) DO NOTHING;

INSERT INTO relaciones_persona_vehiculo (persona_id, vehiculo_id, tipo_relacion, fecha_inicio)
SELECT p.id, v.id, 'compartida', CURRENT_TIMESTAMP
FROM perfiles p, vehiculos v
WHERE p.tipo_usuario = 'chofer' AND v.tipo = 'combi'
LIMIT 1 OFFSET 1
ON CONFLICT (persona_id, vehiculo_id) DO NOTHING;

-- Agregar relaciones repartidor-comercio
INSERT INTO relaciones_repartidor_comercio (repartidor_id, comercio_id, fecha_inicio, estado)
SELECT pr.id, pc.id, CURRENT_TIMESTAMP, 'activa'
FROM perfiles pr, perfiles pc
WHERE pr.tipo_usuario = 'repartidor' AND pc.tipo_usuario = 'comercio'
LIMIT 2
ON CONFLICT (repartidor_id, comercio_id) DO NOTHING;



