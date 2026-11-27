-- NEMI - MIGRATION 006: SEED DATA AUTOMÁTICO
-- Genera usuarios de prueba sintéticos, vehículos, relaciones y datos mínimos para testing
-- Ejecutado después de migraciones RLS y Storage (004, 005)

-- =====================================================
-- USUARIOS SINTÉTICOS: PERFILES Y ROLES
-- =====================================================

-- Pasajero 1: María (Jonacatepec)
INSERT INTO public.perfiles (id, nombre, email, telefono, tipo_usuario, region_id, foto_perfil, creado_en, actualizado_en)
VALUES (
  'a2525eeb-2e70-4c3b-a314-28d789f0af46'::uuid,
  'María González',
  'maria@test.nemi.local',
  '+525551234567',
  'pasajero',
  (SELECT id FROM public.regiones WHERE nombre = 'Jonacatepec' LIMIT 1),
  NULL,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

INSERT INTO public.pasajeros (perfil_id, creado_en, actualizado_en)
VALUES (
  'a2525eeb-2e70-4c3b-a314-28d789f0af46'::uuid,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

-- Pasajero 2: Juan (Tepoztlán)
INSERT INTO public.perfiles (id, nombre, email, telefono, tipo_usuario, region_id, foto_perfil, creado_en, actualizado_en)
VALUES (
  '38e106b7-6720-48ac-aa3f-d7849736020f'::uuid,
  'Juan Pérez',
  'juan@test.nemi.local',
  '+525552345678',
  'pasajero',
  (SELECT id FROM public.regiones WHERE nombre = 'Tepoztlán' LIMIT 1),
  NULL,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

INSERT INTO public.pasajeros (perfil_id, creado_en, actualizado_en)
VALUES (
  '38e106b7-6720-48ac-aa3f-d7849736020f'::uuid,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

-- Chofer 1: Carlos (Jonacatepec)
INSERT INTO public.perfiles (id, nombre, email, telefono, tipo_usuario, region_id, foto_perfil, creado_en, actualizado_en)
VALUES (
  '9c276378-b87a-4a86-a0e7-f91908ffb9a8'::uuid,
  'Carlos Mendoza',
  'carlos@test.nemi.local',
  '+525553456789',
  'chofer',
  (SELECT id FROM public.regiones WHERE nombre = 'Jonacatepec' LIMIT 1),
  NULL,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

INSERT INTO public.choferes (perfil_id, creado_en, actualizado_en)
VALUES (
  '9c276378-b87a-4a86-a0e7-f91908ffb9a8'::uuid,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

-- Chofer 2: Roberto (Tepoztlán)
INSERT INTO public.perfiles (id, nombre, email, telefono, tipo_usuario, region_id, foto_perfil, creado_en, actualizado_en)
VALUES (
  'f7eff72e-911f-46cc-b538-fa7674189175'::uuid,
  'Roberto Torres',
  'roberto@test.nemi.local',
  '+525554567890',
  'chofer',
  (SELECT id FROM public.regiones WHERE nombre = 'Tepoztlán' LIMIT 1),
  NULL,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

INSERT INTO public.choferes (perfil_id, creado_en, actualizado_en)
VALUES (
  'f7eff72e-911f-46cc-b538-fa7674189175'::uuid,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

-- Comercio 1: La Cocina (Jonacatepec)
INSERT INTO public.perfiles (id, nombre, email, telefono, tipo_usuario, region_id, foto_perfil, creado_en, actualizado_en)
VALUES (
  'b8bbef0f-ffac-4d98-9832-9a8456eca463'::uuid,
  'La Cocina Restaurante',
  'lacocina@test.nemi.local',
  '+525555678901',
  'comercio',
  (SELECT id FROM public.regiones WHERE nombre = 'Jonacatepec' LIMIT 1),
  NULL,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

INSERT INTO public.comercios (perfil_id, nombre_establecimiento, lat, lng, direccion_local, telefono_negocio, horario_apertura, horario_cierre, creado_en, actualizado_en)
VALUES (
  'b8bbef0f-ffac-4d98-9832-9a8456eca463'::uuid,
  'La Cocina Restaurante',
  18.7791,
  -98.9644,
  'Calle Principal 123',
  '+525555678901',
  '07:00:00'::TIME,
  '23:00:00'::TIME,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

-- Comercio 2: Tienda Don Pepe (Tepoztlán)
INSERT INTO public.perfiles (id, nombre, email, telefono, tipo_usuario, region_id, foto_perfil, creado_en, actualizado_en)
VALUES (
  'e58bf41d-913c-488a-9162-217252f0488b'::uuid,
  'Tienda Don Pepe',
  'donpepe@test.nemi.local',
  '+525556789012',
  'comercio',
  (SELECT id FROM public.regiones WHERE nombre = 'Tepoztlán' LIMIT 1),
  NULL,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

INSERT INTO public.comercios (perfil_id, nombre_establecimiento, lat, lng, direccion_local, telefono_negocio, horario_apertura, horario_cierre, creado_en, actualizado_en)
VALUES (
  'e58bf41d-913c-488a-9162-217252f0488b'::uuid,
  'Tienda Don Pepe',
  18.9808,
  -99.1409,
  'Avenida Central 456',
  '+525556789012',
  '08:00:00'::TIME,
  '21:00:00'::TIME,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

-- Repartidor 1: Luis (Jonacatepec)
INSERT INTO public.perfiles (id, nombre, email, telefono, tipo_usuario, region_id, foto_perfil, creado_en, actualizado_en)
VALUES (
  '4f95201a-6712-4c10-8ef7-cb70bd892d02'::uuid,
  'Luis Sánchez',
  'luis@test.nemi.local',
  '+525557890123',
  'repartidor',
  (SELECT id FROM public.regiones WHERE nombre = 'Jonacatepec' LIMIT 1),
  NULL,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

INSERT INTO public.repartidores (perfil_id, creado_en, actualizado_en)
VALUES (
  '4f95201a-6712-4c10-8ef7-cb70bd892d02'::uuid,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

-- Repartidor 2: Miguel (Tepoztlán)
INSERT INTO public.perfiles (id, nombre, email, telefono, tipo_usuario, region_id, foto_perfil, creado_en, actualizado_en)
VALUES (
  'a345cfb7-9c2e-4e58-93b9-b28309f5e83c'::uuid,
  'Miguel Ramírez',
  'miguel@test.nemi.local',
  '+525558901234',
  'repartidor',
  (SELECT id FROM public.regiones WHERE nombre = 'Tepoztlán' LIMIT 1),
  NULL,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

INSERT INTO public.repartidores (perfil_id, creado_en, actualizado_en)
VALUES (
  'a345cfb7-9c2e-4e58-93b9-b28309f5e83c'::uuid,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

-- Soporte 1: Javier (Jonacatepec)
INSERT INTO public.perfiles (id, nombre, email, telefono, tipo_usuario, region_id, foto_perfil, creado_en, actualizado_en)
VALUES (
  '47ac860b-6176-447b-95e6-0e6297a7573a'::uuid,
  'Javier García',
  'soporte.jonacatepec@test.nemi.local',
  '+525559012345',
  'soporte',
  (SELECT id FROM public.regiones WHERE nombre = 'Jonacatepec' LIMIT 1),
  NULL,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

-- Soporte 2: Patricia (Tepoztlán)
INSERT INTO public.perfiles (id, nombre, email, telefono, tipo_usuario, region_id, foto_perfil, creado_en, actualizado_en)
VALUES (
  '54e79a7a-1910-43ed-ad7d-71377e4f46e4'::uuid,
  'Patricia López',
  'soporte.tepoztlan@test.nemi.local',
  '+525550123456',
  'soporte',
  (SELECT id FROM public.regiones WHERE nombre = 'Tepoztlán' LIMIT 1),
  NULL,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

-- =====================================================
-- VEHÍCULOS Y ASIGNACIONES
-- =====================================================

-- Vehículo 1: Sedan Carlos
INSERT INTO public.vehiculos (id, tipo, placa, chasis, creado_en, actualizado_en)
VALUES (
  '64b5d8a3-ec9e-4d9c-8b1e-9f2a5c1b4e7d'::uuid,
  'carro',
  'ABC-1234',
  'VIN-SEDAN-CARLOS-001',
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

INSERT INTO public.asignaciones_vehiculo (chofer_id, vehiculo_id, tipo_relacion, creado_en, actualizado_en)
VALUES (
  (SELECT id FROM public.choferes WHERE perfil_id = '9c276378-b87a-4a86-a0e7-f91908ffb9a8'::uuid LIMIT 1),
  '64b5d8a3-ec9e-4d9c-8b1e-9f2a5c1b4e7d'::uuid,
  'solo_yo',
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

-- Vehículo 2: Mototaxi Roberto
INSERT INTO public.vehiculos (id, tipo, placa, chasis, creado_en, actualizado_en)
VALUES (
  '85c6e9b4-fd0f-4e8d-9c2f-1a3b6d2c5f8e'::uuid,
  'mototaxi',
  'MX-5678',
  'VIN-MOTOTAXI-ROBERTO-002',
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

INSERT INTO public.asignaciones_vehiculo (chofer_id, vehiculo_id, tipo_relacion, creado_en, actualizado_en)
VALUES (
  (SELECT id FROM public.choferes WHERE perfil_id = 'f7eff72e-911f-46cc-b538-fa7674189175'::uuid LIMIT 1),
  '85c6e9b4-fd0f-4e8d-9c2f-1a3b6d2c5f8e'::uuid,
  'compartida',
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

-- =====================================================
-- RELACIONES REPARTIDOR-COMERCIO
-- =====================================================

INSERT INTO public.asignaciones_repartidor (repartidor_id, comercio_id, creado_en, actualizado_en)
VALUES (
  (SELECT id FROM public.repartidores WHERE perfil_id = '4f95201a-6712-4c10-8ef7-cb70bd892d02'::uuid LIMIT 1),
  (SELECT id FROM public.comercios WHERE perfil_id = 'b8bbef0f-ffac-4d98-9832-9a8456eca463'::uuid LIMIT 1),
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

INSERT INTO public.asignaciones_repartidor (repartidor_id, comercio_id, creado_en, actualizado_en)
VALUES (
  (SELECT id FROM public.repartidores WHERE perfil_id = 'a345cfb7-9c2e-4e58-93b9-b28309f5e83c'::uuid LIMIT 1),
  (SELECT id FROM public.comercios WHERE perfil_id = 'e58bf41d-913c-488a-9162-217252f0488b'::uuid LIMIT 1),
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

-- =====================================================
-- TOKENS DE DISPOSITIVO
-- =====================================================

INSERT INTO public.tokens_dispositivo (id, perfil_id, fcm_token, tipo_dispositivo, creado_en, actualizado_en)
VALUES (
  'a1b2c3d4-e5f6-4a5b-9c8d-1e2f3a4b5c6d'::uuid,
  'a2525eeb-2e70-4c3b-a314-28d789f0af46'::uuid,
  'fcm_token_maria_test_001',
  'web',
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

INSERT INTO public.tokens_dispositivo (id, perfil_id, fcm_token, tipo_dispositivo, creado_en, actualizado_en)
VALUES (
  'b2c3d4e5-f6a7-4b5c-8d9e-2f3a4b5c6d7e'::uuid,
  '9c276378-b87a-4a86-a0e7-f91908ffb9a8'::uuid,
  'fcm_token_carlos_test_001',
  'web',
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

-- =====================================================
-- PREFERENCIAS DE NOTIFICACIÓN
-- =====================================================

INSERT INTO public.preferencias_notificacion (perfil_id, tipo_usuario, notificaciones_push, notificaciones_whatsapp, notificaciones_operativas, creado_en, actualizado_en)
VALUES (
  'a2525eeb-2e70-4c3b-a314-28d789f0af46'::uuid,
  'pasajero',
  true,
  false,
  true,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

INSERT INTO public.preferencias_notificacion (perfil_id, tipo_usuario, notificaciones_push, notificaciones_whatsapp, notificaciones_operativas, creado_en, actualizado_en)
VALUES (
  '9c276378-b87a-4a86-a0e7-f91908ffb9a8'::uuid,
  'chofer',
  true,
  false,
  true,
  NOW(),
  NOW()
) ON CONFLICT DO NOTHING;

-- =====================================================
-- FIN DE MIGRACIÓN 006 - SEED DATA
-- =====================================================
