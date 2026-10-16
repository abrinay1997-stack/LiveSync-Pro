-- Reservas de presupuesto de IA (auditoría de seguridad 2026-10-16, MEDIO 4).
-- Cada petición inserta una fila 'pending' con el costo MÁXIMO antes de llamar al proveedor;
-- al terminar (o fallar a mitad) se concilia con el costo real y pending = 0.
ALTER TABLE ai_usage ADD COLUMN pending INTEGER NOT NULL DEFAULT 0;
CREATE INDEX idx_ai_usage_pending ON ai_usage(user_id, pending, created_at);
