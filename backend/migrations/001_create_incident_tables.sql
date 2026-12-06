
BEGIN;

-- 1. Usuarios del sistema
CREATE TABLE IF NOT EXISTS users (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    full_name VARCHAR(120) NOT NULL,
    email VARCHAR(255) NOT NULL,
    password_hash TEXT NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'reporter'
        CHECK (role IN ('admin', 'analyst', 'reporter', 'auditor')),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS users_email_unique_idx
ON users (LOWER(email));


-- 2. Registro de incidentes
CREATE TABLE IF NOT EXISTS incidents (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    title VARCHAR(160) NOT NULL,
    description TEXT NOT NULL,
    category VARCHAR(60) NOT NULL,

    impact VARCHAR(20) NOT NULL DEFAULT 'medium'
        CHECK (impact IN ('low', 'medium', 'high', 'critical')),

    urgency VARCHAR(20) NOT NULL DEFAULT 'medium'
        CHECK (urgency IN ('low', 'medium', 'high', 'critical')),

    priority VARCHAR(20) NOT NULL DEFAULT 'medium'
        CHECK (priority IN ('low', 'medium', 'high', 'critical')),

    status VARCHAR(20) NOT NULL DEFAULT 'new'
        CHECK (status IN ('new', 'assigned', 'in_progress', 'resolved', 'closed')),

    reported_by_name VARCHAR(120) NOT NULL,
    reported_by_email VARCHAR(255),

    assigned_to_user_id BIGINT REFERENCES users(id)
        ON DELETE SET NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    resolved_at TIMESTAMPTZ
);


-- 3. Historial de auditoría de incidentes
CREATE TABLE IF NOT EXISTS incident_history (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    incident_id BIGINT NOT NULL REFERENCES incidents(id)
        ON DELETE CASCADE,

    actor_user_id BIGINT REFERENCES users(id)
        ON DELETE SET NULL,

    event_type VARCHAR(60) NOT NULL,
    summary TEXT,

    previous_values JSONB,
    new_values JSONB,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- 4. Índices para optimizar consultas
CREATE INDEX IF NOT EXISTS incidents_status_idx
ON incidents(status);

CREATE INDEX IF NOT EXISTS incidents_priority_idx
ON incidents(priority);

CREATE INDEX IF NOT EXISTS incidents_category_idx
ON incidents(category);

CREATE INDEX IF NOT EXISTS incidents_created_at_idx
ON incidents(created_at DESC);

CREATE INDEX IF NOT EXISTS incident_history_incident_idx
ON incident_history(incident_id);

CREATE INDEX IF NOT EXISTS incident_history_created_at_idx
ON incident_history(created_at DESC);


-- 5. Registro de migraciones aplicadas
CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(100) PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO schema_migrations (version)
VALUES ('001_create_incident_tables')
ON CONFLICT (version) DO NOTHING;

COMMIT;
