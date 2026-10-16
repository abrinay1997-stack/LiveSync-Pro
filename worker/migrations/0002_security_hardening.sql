-- Endurecimiento tras la auditoría de seguridad 2026-10-16.
-- Un dueño = un equipo (evita multiplicar asientos creando equipos en paralelo).
DROP INDEX IF EXISTS idx_teams_owner;
CREATE UNIQUE INDEX idx_teams_owner_unique ON teams(owner_id);
