BEGIN;
-- Eliminar la restricción anterior de roles
ALTER TABLE users
DROP CONSTRAINT IF EXISTS users_role_check;
-- Convertir los roles anteriores al nuevo modelo
UPDATE users
SET role = 'technician'
WHERE role <> 'admin';
-- Exigir que cada usuario tenga un rol explícito
ALTER TABLE users
ALTER COLUMN role DROP DEFAULT;
-- Permitir únicamente administrador y técnico
ALTER TABLE users
ADD CONSTRAINT users_role_check
CHECK (role IN ('admin', 'technician'));
-- Registrar la migración
INSERT INTO schema_migrations (version)
VALUES ('004_restrict_user_roles')
ON CONFLICT (version) DO NOTHING;
COMMIT;
