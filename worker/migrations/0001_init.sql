-- LiveSync Pro — esquema D1 (SQLite) que reemplaza Supabase (auth.users + public.*)
-- Convenciones:
--   * Fechas en ISO-8601 UTC (TEXT), generadas con strftime('%Y-%m-%dT%H:%M:%fZ','now').
--   * Booleanos como INTEGER 0/1.
--   * JSON como TEXT (validado con json_valid).
--   * IDs de usuario/proyecto son UUID v4 (se preservan los de Supabase en la migración).
--   * D1 aplica claves foráneas siempre; la importación inserta users → teams → users.team_id.


-- ---------------------------------------------------------------------------
-- Usuarios (auth.users + public.profiles fusionados)
-- La verdad sobre licencias vive SOLO aquí y SOLO la escribe el servidor
-- (webhook de Stripe, canje de licencias, gestión de equipos).
-- ---------------------------------------------------------------------------
CREATE TABLE users (
  id                     TEXT PRIMARY KEY,
  email                  TEXT NOT NULL UNIQUE COLLATE NOCASE,
  google_sub             TEXT UNIQUE,
  name                   TEXT,
  avatar_url             TEXT,
  role                   TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'owner')),
  is_admin               INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
  subscription_status    TEXT NOT NULL DEFAULT 'trial'
                         CHECK (subscription_status IN ('trial', 'active', 'partner', 'expired', 'past_due', 'cancelled')),
  subscription_tier      TEXT NOT NULL DEFAULT 'standard' CHECK (subscription_tier IN ('standard', 'corporate')),
  subscription_end_date  TEXT,
  payment_method         TEXT NOT NULL DEFAULT 'none',
  stripe_customer_id     TEXT UNIQUE,
  stripe_subscription_id TEXT,
  stripe_price_id        TEXT,
  cancel_at_period_end   INTEGER NOT NULL DEFAULT 0 CHECK (cancel_at_period_end IN (0, 1)),
  team_id                TEXT REFERENCES teams(id) ON DELETE SET NULL,
  created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_login_at          TEXT
);
CREATE INDEX idx_users_team ON users(team_id);

-- ---------------------------------------------------------------------------
-- Equipos corporativos. `id` conserva el código legado (TEAM-XXXX) para los
-- equipos migrados; `join_code` es un código nuevo de alta entropía (el legado
-- de 4 dígitos era adivinable por fuerza bruta).
-- ---------------------------------------------------------------------------
CREATE TABLE teams (
  id          TEXT PRIMARY KEY,
  join_code   TEXT NOT NULL UNIQUE,
  owner_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  max_members INTEGER NOT NULL DEFAULT 10,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_teams_owner ON teams(owner_id);

-- ---------------------------------------------------------------------------
-- Sesiones (cookie HttpOnly). Se guarda SOLO el hash SHA-256 del token.
-- ---------------------------------------------------------------------------
CREATE TABLE sessions (
  id           TEXT PRIMARY KEY,             -- sha256(token) en hex
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at   TEXT NOT NULL,
  last_seen_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  user_agent   TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE INDEX idx_sessions_expires ON sessions(expires_at);

-- ---------------------------------------------------------------------------
-- Proyectos (estado completo del diseño del sistema en JSON).
-- `version` permite control de concurrencia optimista en edición en equipo.
-- ---------------------------------------------------------------------------
CREATE TABLE projects (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  team_id    TEXT REFERENCES teams(id) ON DELETE SET NULL,
  name       TEXT NOT NULL,
  data       TEXT NOT NULL CHECK (json_valid(data)),
  version    INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_projects_user ON projects(user_id, updated_at DESC);
CREATE INDEX idx_projects_team ON projects(team_id, updated_at DESC);

-- ---------------------------------------------------------------------------
-- Licencias canjeables (partners, promociones, ventas manuales).
-- ---------------------------------------------------------------------------
CREATE TABLE license_keys (
  code             TEXT PRIMARY KEY,          -- siempre en MAYÚSCULAS
  tier             TEXT NOT NULL DEFAULT 'standard' CHECK (tier IN ('standard', 'corporate')),
  status_granted   TEXT NOT NULL DEFAULT 'active' CHECK (status_granted IN ('active', 'partner')),
  duration_days    INTEGER,                   -- NULL = sin vencimiento (partner)
  max_redemptions  INTEGER NOT NULL DEFAULT 1,
  redemptions      INTEGER NOT NULL DEFAULT 0,
  expires_at       TEXT,                      -- fecha límite para canjear
  note             TEXT,
  created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE license_redemptions (
  code        TEXT NOT NULL REFERENCES license_keys(code) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  redeemed_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (code, user_id)
);

-- ---------------------------------------------------------------------------
-- Auditoría de suscripciones (portado de public.subscription_events).
-- ---------------------------------------------------------------------------
CREATE TABLE subscription_events (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id         TEXT REFERENCES users(id) ON DELETE SET NULL,
  event_type      TEXT NOT NULL,
  stripe_event_id TEXT,
  old_tier        TEXT,
  new_tier        TEXT,
  old_status      TEXT,
  new_status      TEXT,
  amount_cents    INTEGER,
  metadata        TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata)),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_sub_events_user ON subscription_events(user_id, created_at DESC);

-- Idempotencia de webhooks de Stripe (Stripe reintenta eventos).
CREATE TABLE stripe_events (
  id          TEXT PRIMARY KEY,               -- evt_...
  type        TEXT NOT NULL,
  received_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ---------------------------------------------------------------------------
-- Uso de IA (control de costos por usuario y global).
-- ---------------------------------------------------------------------------
CREATE TABLE ai_usage (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider           TEXT NOT NULL,
  model              TEXT NOT NULL,
  input_tokens       INTEGER NOT NULL DEFAULT 0,
  output_tokens      INTEGER NOT NULL DEFAULT 0,
  cache_read_tokens  INTEGER NOT NULL DEFAULT 0,
  cache_write_tokens INTEGER NOT NULL DEFAULT 0,
  cost_micro_usd     INTEGER NOT NULL DEFAULT 0, -- millonésimas de USD
  created_at         TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_ai_usage_user_day ON ai_usage(user_id, created_at);

-- ---------------------------------------------------------------------------
-- Rate limiting de ventana fija (login, canje, unirse a equipo, IA).
-- ---------------------------------------------------------------------------
CREATE TABLE rate_limits (
  key          TEXT NOT NULL,
  window_start INTEGER NOT NULL,              -- epoch segundos
  count        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (key, window_start)
);

-- ---------------------------------------------------------------------------
-- Bitácora de seguridad (acciones sensibles).
-- ---------------------------------------------------------------------------
CREATE TABLE audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT,
  action     TEXT NOT NULL,
  target     TEXT,
  metadata   TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(metadata)),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_audit_user ON audit_log(user_id, created_at DESC);
