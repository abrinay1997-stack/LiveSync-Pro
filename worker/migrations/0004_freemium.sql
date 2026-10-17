-- Plan gratuito (docs/ESTRATEGIA_CRECIMIENTO.md): las peticiones de IA del plan Gratis se marcan para
-- aplicar el tope global diario del plan (AI_FREE_DAILY_USD) y contar las preguntas de bienvenida.
ALTER TABLE ai_usage ADD COLUMN plan TEXT NOT NULL DEFAULT 'paid';
CREATE INDEX idx_ai_usage_plan ON ai_usage(plan, created_at);
