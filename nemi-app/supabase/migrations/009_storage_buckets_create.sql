-- Migración 009: Crear Storage Buckets Privados
-- Crea los 4 buckets privados con políticas de acceso controladas

-- =====================================================
-- CREACIÓN IDEMPOTENTE DE BUCKETS
-- =====================================================

-- Bucket fotos-perfil (máx 5 MB)
INSERT INTO storage.buckets (id, name, public, created_at, updated_at)
VALUES (
  'fotos-perfil',
  'fotos-perfil',
  false,
  now(),
  now()
)
ON CONFLICT (id) DO NOTHING;

-- Bucket fotos-vehiculo (máx 10 MB)
INSERT INTO storage.buckets (id, name, public, created_at, updated_at)
VALUES (
  'fotos-vehiculo',
  'fotos-vehiculo',
  false,
  now(),
  now()
)
ON CONFLICT (id) DO NOTHING;

-- Bucket fotos-incidencia (máx 10 MB)
INSERT INTO storage.buckets (id, name, public, created_at, updated_at)
VALUES (
  'fotos-incidencia',
  'fotos-incidencia',
  false,
  now(),
  now()
)
ON CONFLICT (id) DO NOTHING;

-- Bucket comprobantes (máx 10 MB)
INSERT INTO storage.buckets (id, name, public, created_at, updated_at)
VALUES (
  'comprobantes',
  'comprobantes',
  false,
  now(),
  now()
)
ON CONFLICT (id) DO NOTHING;

-- Storage buckets listos. Se gestionan vía Admin API de Supabase.
