-- Registro de ejecuciones del asistente de configuración (docs/PLAN_IA_CONFIGURADOR.md, decisión 9).
-- Cada fila es un ConfigRunRecord (solicitud, configuración inicial y final, reglas, motor, propuestas de la IA,
-- decisiones del usuario, cambios, hallazgos y tiempos). Sin secretos ni correos: el servidor redacta las claves
-- sospechosas antes de guardar. Solo lo lee y lo borra su propietario. Tope por registro (MAX_RUN_RECORD_BYTES),
-- 200 por usuario y 180 días de antigüedad (se purgan al escribir y en el cron diario).
CREATE TABLE config_runs (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id   TEXT,
  mode         TEXT NOT NULL CHECK (mode IN ('wizard', 'review', 'audit')),
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  summary_json TEXT NOT NULL CHECK (json_valid(summary_json)),
  record_json  TEXT NOT NULL CHECK (json_valid(record_json)),
  bytes        INTEGER NOT NULL
);
CREATE INDEX idx_config_runs_user ON config_runs(user_id, project_id, created_at DESC);
CREATE INDEX idx_config_runs_project ON config_runs(project_id);
CREATE INDEX idx_config_runs_created ON config_runs(created_at);
