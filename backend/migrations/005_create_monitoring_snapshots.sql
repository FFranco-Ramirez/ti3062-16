BEGIN;

CREATE TABLE IF NOT EXISTS monitoring_snapshots (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    server_name VARCHAR(32) NOT NULL
        CHECK (server_name IN ('web-16', 'bd-16')),
    status VARCHAR(16) NOT NULL
        CHECK (status IN ('online', 'offline')),
    observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    cpu_percent DOUBLE PRECISION,
    memory_total_bytes BIGINT,
    memory_used_bytes BIGINT,
    memory_percent DOUBLE PRECISION,
    disk_total_bytes BIGINT,
    disk_used_bytes BIGINT,
    disk_percent DOUBLE PRECISION,
    network_rx_bytes_total BIGINT,
    network_tx_bytes_total BIGINT,
    load1 DOUBLE PRECISION,
    uptime_seconds BIGINT,
    error_message TEXT
);

CREATE INDEX IF NOT EXISTS monitoring_snapshots_server_observed_idx
ON monitoring_snapshots (server_name, observed_at DESC);

INSERT INTO schema_migrations (version)
VALUES ('005_create_monitoring_snapshots')
ON CONFLICT (version) DO NOTHING;

COMMIT;
