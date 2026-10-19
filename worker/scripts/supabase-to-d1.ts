/**
 * Convierte la exportación JSON de Supabase (scripts/export-supabase.sql) en SQL de importación para D1.
 *
 *   node scripts/supabase-to-d1.ts scripts/out/export.json > scripts/out/import.sql
 *   npx wrangler d1 execute livesync-pro --remote --file scripts/out/import.sql
 *
 * El resumen (conteos y filas omitidas) se imprime por stderr. La salida contiene PII:
 * se escribe en scripts/out/ (ignorada por git) y se borra tras importar.
 *
 * Reglas de transformación (ver docs/MIGRACION_CLOUDFLARE.md §3):
 *  - Se preservan los IDs de usuarios y proyectos.
 *  - Usuarios sin perfil → trial.
 *  - Equipos: id = team_code legado; join_code nuevo de alta entropía (el legado era adivinable).
 *  - Miembros de equipo (role=member con team_id): su estado propio venía copiado del dueño al
 *    unirse; ahora el acceso se hereda dinámicamente, así que su estado propio pasa a 'expired'
 *    salvo partner o suscripción Stripe propia. Así, si lo expulsan, no conserva acceso.
 *  - Licencias: type → tier en minúsculas; status used → 1/1 canjes; disabled → máx. 0.
 */

// Solo sintaxis TypeScript "borrable" (Node ≥22.18 la ejecuta sin compilar).

export interface SupabaseExport {
  format: string;
  exported_at?: string;
  users: Array<Record<string, any>>;
  teams: Array<Record<string, any>>;
  projects: Array<Record<string, any>>;
  license_keys: Array<Record<string, any>>;
  subscription_events: Array<Record<string, any>>;
}

export interface ConversionSummary {
  users: number;
  users_without_profile: number;
  members_reset_to_inherit: number;
  /** Usuarios con licencia activa sin respaldo verificable: REVISAR A MANO antes del corte. */
  unverified_licenses: number;
  teams: number;
  teams_skipped: number;
  projects: number;
  projects_skipped: number;
  licenses: number;
  redemptions: number;
  events: number;
  warnings: string[];
}

const STATUSES = new Set(['trial', 'active', 'partner', 'expired', 'past_due', 'cancelled']);
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function randomJoinCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  let s = '';
  for (let i = 0; i < 8; i++) {
    if (i === 4) s += '-';
    s += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return `TEAM-${s}`;
}

/** Literal SQL seguro (comillas simples escapadas). */
export function lit(v: unknown): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'boolean') return v ? '1' : '0';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  if (typeof v === 'object') return lit(JSON.stringify(v));
  return `'${String(v).replace(/'/g, "''")}'`;
}

function iso(v: unknown): string | null {
  if (!v) return null;
  const t = Date.parse(String(v));
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/**
 * Vaciado previo de los datos de STAGING (nunca de producción: el workflow lo impide), en orden compatible
 * con las claves foráneas. Sirve para reimportar sobre una base que ya tiene cuentas de prueba: una cuenta
 * creada en staging con el mismo email que un usuario de Supabase chocaría con UNIQUE(email). Tras importar,
 * entrar con Google vincula la cuenta al usuario migrado (mismo ID que en Supabase).
 */
export const RESET_STATEMENTS = [
  'DELETE FROM license_redemptions;',
  'DELETE FROM subscription_events;',
  'DELETE FROM ai_usage;',
  'DELETE FROM audit_log;',
  'DELETE FROM sessions;',
  'DELETE FROM projects;',
  'UPDATE users SET team_id = NULL;',
  'DELETE FROM teams;',
  'DELETE FROM users;',
  'DELETE FROM license_keys;',
  'DELETE FROM stripe_events;',
  'DELETE FROM rate_limits;',
];

/** Resumen sin datos identificables (para registros de CI): solo recuentos. */
export function countsOnly(summary: ConversionSummary): Record<string, number> {
  const { warnings, ...counts } = summary;
  return { ...counts, warnings: warnings.length };
}

function insert(table: string, row: Record<string, unknown>): string {
  const cols = Object.keys(row);
  return `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${cols.map((c) => lit(row[c])).join(', ')});`;
}

export function convertExport(
  data: SupabaseExport,
  opts: { joinCode?: () => string } = {},
): { statements: string[]; summary: ConversionSummary } {
  if (data.format !== 'livesync-supabase-export/v1') throw new Error(`Formato no soportado: ${data.format}`);
  const joinCode = opts.joinCode ?? randomJoinCode;
  const out: string[] = [];
  const summary: ConversionSummary = {
    users: 0,
    users_without_profile: 0,
    members_reset_to_inherit: 0,
    unverified_licenses: 0,
    teams: 0,
    teams_skipped: 0,
    projects: 0,
    projects_skipped: 0,
    licenses: 0,
    redemptions: 0,
    events: 0,
    warnings: [],
  };

  // Evidencia de pago/canje para detectar licencias autoasignadas mediante la falla S1
  // (RLS que permitía al usuario editar su propio subscription_status/tier/fecha).
  const redeemedBy = new Set(
    data.license_keys.filter((l) => String(l.status ?? '').toLowerCase() === 'used' && l.redeemed_by).map((l) => String(l.redeemed_by)),
  );
  const threeYears = Date.now() + 3 * 365 * 86400_000;

  // --- Usuarios (sin team_id; se asigna tras crear equipos por la FK) ---
  const userIds = new Set<string>();
  const emails = new Set<string>();
  const teamOf = new Map<string, string>();
  const ownerIds = new Set(data.teams.map((t) => String(t.owner_id)));
  for (const u of data.users) {
    const email = String(u.email ?? '').trim().toLowerCase();
    if (!email) {
      summary.warnings.push(`usuario ${u.id} sin email: omitido`);
      continue;
    }
    if (emails.has(email)) {
      summary.warnings.push(`email duplicado ${u.id}: omitido`);
      continue;
    }
    emails.add(email);
    userIds.add(String(u.id));
    if (!u.has_profile) summary.users_without_profile++;

    let status = String(u.subscription_status ?? 'trial').toLowerCase();
    if (!STATUSES.has(status)) {
      summary.warnings.push(`estado desconocido '${status}' en ${u.id} → expired`);
      status = 'expired';
    }
    const tier = String(u.subscription_tier ?? 'standard').toLowerCase() === 'corporate' ? 'corporate' : 'standard';
    let role = String(u.role ?? 'member').toLowerCase() === 'owner' ? 'owner' : 'member';
    if (ownerIds.has(String(u.id))) role = 'owner';

    if (u.team_id && role === 'member' && status !== 'partner' && !u.stripe_subscription_id) {
      if (status !== 'expired' && status !== 'trial') summary.members_reset_to_inherit++;
      status = 'expired';
    }
    if (u.team_id) teamOf.set(String(u.id), String(u.team_id));

    if (u.has_profile && (status === 'active' || status === 'partner')) {
      const backed = !!u.stripe_subscription_id || redeemedBy.has(String(u.id));
      const end = Date.parse(String(u.subscription_end_date ?? ''));
      const reasons: string[] = [];
      if (!backed) reasons.push(u.payment_method === 'paypal_legacy' ? 'pago PayPal legado no verificable' : 'sin suscripción Stripe ni canje de licencia');
      if (Number.isFinite(end) && end > threeYears) reasons.push(`vence ${new Date(end).toISOString().slice(0, 10)} (>3 años)`);
      if (reasons.length) {
        summary.unverified_licenses++;
        summary.warnings.push(`REVISAR usuario ${u.id}: licencia ${status}/${tier} — ${reasons.join('; ')}`);
      }
    }

    out.push(
      insert('users', {
        id: u.id,
        email,
        google_sub: u.google_sub ?? null,
        name: u.full_name ?? null,
        avatar_url: u.avatar_url ?? null,
        role,
        subscription_status: u.has_profile ? status : 'trial',
        subscription_tier: tier,
        subscription_end_date: iso(u.subscription_end_date),
        payment_method: u.payment_method ?? 'none',
        stripe_customer_id: u.stripe_customer_id ?? null,
        stripe_subscription_id: u.stripe_subscription_id ?? null,
        stripe_price_id: u.stripe_price_id ?? null,
        cancel_at_period_end: u.cancel_at_period_end ? 1 : 0,
        created_at: iso(u.created_at) ?? new Date().toISOString(),
        updated_at: iso(u.updated_at) ?? iso(u.created_at) ?? new Date().toISOString(),
        last_login_at: iso(u.last_sign_in_at),
      }),
    );
    summary.users++;
  }

  // --- Equipos ---
  const teamIds = new Set<string>();
  const ownersWithTeam = new Set<string>();
  // Un dueño = un equipo (UNIQUE en D1): se conserva el equipo al que el dueño pertenece.
  const sortedTeams = [...data.teams].sort(
    (a, b) => Number(teamOf.get(String(b.owner_id)) === String(b.team_code)) - Number(teamOf.get(String(a.owner_id)) === String(a.team_code)),
  );
  for (const t of sortedTeams) {
    const id = String(t.team_code ?? '').trim();
    if (ownersWithTeam.has(String(t.owner_id))) {
      summary.teams_skipped++;
      summary.warnings.push(`equipo '${id}' omitido: el dueño ${t.owner_id} ya tiene otro equipo`);
      continue;
    }
    if (!id || !userIds.has(String(t.owner_id))) {
      summary.teams_skipped++;
      summary.warnings.push(`equipo '${id}' sin dueño válido: omitido`);
      continue;
    }
    teamIds.add(id);
    ownersWithTeam.add(String(t.owner_id));
    out.push(
      insert('teams', {
        id,
        join_code: joinCode(),
        owner_id: t.owner_id,
        name: t.name || 'Equipo',
        created_at: iso(t.created_at) ?? new Date().toISOString(),
      }),
    );
    summary.teams++;
  }
  for (const [userId, teamId] of teamOf) {
    if (teamIds.has(teamId) && userIds.has(userId)) {
      out.push(`UPDATE users SET team_id = ${lit(teamId)} WHERE id = ${lit(userId)};`);
    } else {
      summary.warnings.push(`usuario ${userId} apuntaba a equipo inexistente '${teamId}': queda sin equipo`);
    }
  }

  // --- Proyectos ---
  for (const p of data.projects) {
    if (!userIds.has(String(p.user_id))) {
      summary.projects_skipped++;
      summary.warnings.push(`proyecto ${p.id} sin dueño válido: omitido`);
      continue;
    }
    const payload: Record<string, unknown> =
      p.data && typeof p.data === 'object' && !Array.isArray(p.data) ? { ...p.data } : {};
    if (p.client && !payload._meta_client) payload._meta_client = p.client;
    out.push(
      insert('projects', {
        id: p.id,
        user_id: p.user_id,
        team_id: p.team_id && teamIds.has(String(p.team_id)) ? p.team_id : null,
        name: String(p.name ?? 'Proyecto').slice(0, 200),
        data: JSON.stringify(payload),
        created_at: iso(p.created_at) ?? new Date().toISOString(),
        updated_at: iso(p.updated_at) ?? iso(p.created_at) ?? new Date().toISOString(),
      }),
    );
    summary.projects++;
  }

  // --- Licencias ---
  for (const l of data.license_keys) {
    const code = String(l.code ?? '').trim().toUpperCase();
    if (!code) continue;
    const status = String(l.status ?? 'available').toLowerCase();
    const used = status === 'used';
    out.push(
      insert('license_keys', {
        code,
        tier: String(l.type ?? 'standard').toLowerCase() === 'corporate' ? 'corporate' : 'standard',
        status_granted: 'active',
        duration_days: Number.isFinite(Number(l.duration_days)) ? Number(l.duration_days) : 365,
        max_redemptions: status === 'disabled' ? 0 : 1,
        redemptions: used ? 1 : 0,
        note: 'migrada de Supabase',
        created_at: iso(l.created_at) ?? new Date().toISOString(),
      }),
    );
    summary.licenses++;
    if (used && l.redeemed_by && userIds.has(String(l.redeemed_by))) {
      out.push(
        insert('license_redemptions', {
          code,
          user_id: l.redeemed_by,
          redeemed_at: iso(l.redeemed_at) ?? new Date().toISOString(),
        }),
      );
      summary.redemptions++;
    }
  }

  // --- Eventos de suscripción ---
  for (const e of data.subscription_events) {
    out.push(
      insert('subscription_events', {
        user_id: e.user_id && userIds.has(String(e.user_id)) ? e.user_id : null,
        event_type: e.event_type ?? 'unknown',
        stripe_event_id: e.stripe_event_id ?? null,
        old_tier: e.old_tier ?? null,
        new_tier: e.new_tier ?? null,
        old_status: e.old_status ?? null,
        new_status: e.new_status ?? null,
        amount_cents: e.amount_cents ?? null,
        metadata: JSON.stringify({ ...(e.metadata ?? {}), currency: e.currency ?? 'usd', migrated: true }),
        created_at: iso(e.created_at) ?? new Date().toISOString(),
      }),
    );
    summary.events++;
  }

  return { statements: out, summary };
}

// --- CLI ---
const isMain =
  typeof process !== 'undefined' && process.argv?.[1] && import.meta.url.endsWith(process.argv[1].split('/').pop() ?? '');
if (isMain) {
  const { readFileSync } = await import('node:fs');
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith('--'));
  if (!file) {
    console.error('Uso: node scripts/supabase-to-d1.ts <export.json> [--reset] [--counts-only]');
    process.exit(1);
  }
  const raw = JSON.parse(readFileSync(file, 'utf8'));
  // Acepta tanto el objeto directo como la fila [{ export: {...} }] que devuelve el SQL Editor.
  const data: SupabaseExport = Array.isArray(raw) ? raw[0].export : raw.export ?? raw;
  const { statements, summary } = convertExport(data);
  process.stdout.write(`-- Importación LiveSync Pro desde Supabase (${data.exported_at ?? 'sin fecha'})\n`);
  if (args.includes('--reset')) process.stdout.write(RESET_STATEMENTS.join('\n') + '\n');
  process.stdout.write(statements.join('\n') + '\n');
  // --counts-only: para CI; los avisos llevan identificadores de usuario y no deben ir a los registros.
  console.error(JSON.stringify(args.includes('--counts-only') ? countsOnly(summary) : summary, null, 2));
}
