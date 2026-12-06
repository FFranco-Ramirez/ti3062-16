
BEGIN;

-- Agregar fecha de eliminacion logica
ALTER TABLE incidents
ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- Optimizar consultas de incidentes activos
CREATE INDEX IF NOT EXISTS incidents_active_created_at_idx
ON incidents(created_at DESC)
WHERE deleted_at IS NULL;

-- Registrar migracion
INSERT INTO schema_migrations (version)
VALUES ('002_add_soft_delete')
ON CONFLICT (version) DO NOTHING;

COMMIT;
