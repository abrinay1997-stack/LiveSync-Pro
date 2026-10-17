import type { UserRow } from '../env';

export type EffectiveStatus = UserRow['subscription_status'];

export interface Access {
  status: EffectiveStatus;
  hasAccess: boolean;
  tier: UserRow['subscription_tier'];
  role: UserRow['role'];
  teamId: string | null;
  inheritedFromTeam: boolean;
}

/** ¿La fecha de fin ya pasó? Sin fecha = no vence. */
export function isPastEndDate(endDate: string | null, now = Date.now()): boolean {
  if (!endDate) return false;
  const t = Date.parse(endDate);
  return Number.isFinite(t) && t < now;
}

/** Estado propio del usuario sin herencia de equipo. 'partner' nunca vence por fecha. */
export function ownStatus(user: Pick<UserRow, 'subscription_status' | 'subscription_end_date'>, now = Date.now()) {
  let status = user.subscription_status;
  if (status !== 'partner' && isPastEndDate(user.subscription_end_date, now)) status = 'expired';
  return status;
}

export function statusGrantsAccess(status: EffectiveStatus): boolean {
  return status === 'active' || status === 'partner';
}

export type TeamOwnerInfo = Pick<UserRow, 'subscription_status' | 'subscription_end_date' | 'subscription_tier'>;

/** ¿La licencia del dueño respalda asientos de equipo? Solo un plan CORPORATIVO vigente. */
export function ownerBacksSeats(owner: TeamOwnerInfo | null, now = Date.now()): boolean {
  return !!owner && owner.subscription_tier === 'corporate' && statusGrantsAccess(ownStatus(owner, now));
}

/**
 * Calcula el acceso efectivo (portado de `checkSubscription` + `get_team_owner_status`):
 *  1. Estado propio, degradado a 'expired' si venció (excepto partner).
 *  2. Un miembro de equipo hereda 'active' solo si el dueño tiene un plan corporativo vigente
 *     (un plan estándar no sostiene asientos: auditoría de seguridad 2026-10-16, hallazgo ALTO 2).
 */
export function computeAccess(user: UserRow, teamOwner: TeamOwnerInfo | null, now = Date.now()): Access {
  let status = ownStatus(user, now);
  let inherited = false;
  if (user.team_id && user.role === 'member' && ownerBacksSeats(teamOwner, now) && !statusGrantsAccess(status)) {
    status = 'active';
    inherited = true;
  }
  return {
    status,
    hasAccess: statusGrantsAccess(status),
    tier: user.subscription_tier,
    role: user.role,
    teamId: user.team_id,
    inheritedFromTeam: inherited,
  };
}

export async function loadTeamOwner(db: D1Database, teamId: string | null): Promise<TeamOwnerInfo | null> {
  if (!teamId) return null;
  // El dueño debe seguir perteneciendo a ese equipo (u.team_id = t.id): un equipo "huérfano" no hereda.
  return db
    .prepare(
      `SELECT u.subscription_status, u.subscription_end_date, u.subscription_tier
         FROM teams t JOIN users u ON u.id = t.owner_id AND u.team_id = t.id
        WHERE t.id = ?`,
    )
    .bind(teamId)
    .first<TeamOwnerInfo>();
}

export async function accessFor(db: D1Database, user: UserRow): Promise<Access> {
  const owner = user.team_id && user.role === 'member' ? await loadTeamOwner(db, user.team_id) : null;
  return computeAccess(user, owner);
}

/** Perfil público que se envía al frontend (sin datos internos). */
export function publicProfile(user: UserRow, access: Access) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatar_url: user.avatar_url,
    subscription_status: access.status,
    subscription_tier: user.subscription_tier,
    subscription_end_date: user.subscription_end_date,
    payment_method: user.payment_method,
    cancel_at_period_end: !!user.cancel_at_period_end,
    has_stripe_customer: !!user.stripe_customer_id,
    team_id: user.team_id,
    role: user.role,
    is_admin: !!user.is_admin,
    has_access: access.hasAccess,
    inherited_from_team: access.inheritedFromTeam,
  };
}

// ---------------------------------------------------------------------------
// Plan gratuito (docs/ESTRATEGIA_CRECIMIENTO.md §3 y §10). El servidor decide; el cliente solo muestra.
// ---------------------------------------------------------------------------

/** Proyectos propios en la nube del plan Gratis. Los que ya existan se conservan y se pueden editar. */
export const FREE_PROJECT_LIMIT = 3;
/** Preguntas de bienvenida al Ingeniero IA, una vez por cuenta (no se renuevan). */
export const AI_TRIAL_QUESTIONS = 3;

export type PlanId = 'free' | 'core' | 'partner' | 'corporate';

export interface PlanFeatures {
  cloud_projects_limit: number | null;
  own_projects: number;
  export_cad: boolean;
  export_clean_pdf: boolean;
  full_band_maps: boolean;
  ai: 'full' | 'trial';
  ai_trial_remaining: number;
  teams: boolean;
}

export function planFor(access: Access): PlanId {
  if (!access.hasAccess) return 'free';
  if (access.status === 'partner') return 'partner';
  if (access.tier === 'corporate' || access.inheritedFromTeam) return 'corporate';
  return 'core';
}

export function featuresFor(access: Access, counts: { ownProjects: number; aiQuestionsUsed: number }): PlanFeatures {
  const paid = access.hasAccess;
  return {
    cloud_projects_limit: paid ? null : FREE_PROJECT_LIMIT,
    own_projects: counts.ownProjects,
    export_cad: paid,
    export_clean_pdf: paid,
    full_band_maps: paid,
    ai: paid ? 'full' : 'trial',
    ai_trial_remaining: paid ? 0 : Math.max(0, AI_TRIAL_QUESTIONS - counts.aiQuestionsUsed),
    teams: paid && planFor(access) === 'corporate',
  };
}

/**
 * Preguntas de IA consumidas: las que produjeron respuesta (output_tokens > 0) más las que están en
 * curso. Un fallo del proveedor antes de responder no consume una pregunta de bienvenida.
 */
export const AI_QUESTIONS_USED_SQL = `SELECT COUNT(*) AS n FROM ai_usage
  WHERE user_id = ? AND (output_tokens > 0 OR (pending = 1 AND created_at >= ?))`;

export async function usageCounts(db: D1Database, userId: string, pendingSinceIso: string) {
  const [projects, ai] = await db.batch<{ n: number }>([
    db.prepare('SELECT COUNT(*) AS n FROM projects WHERE user_id = ?').bind(userId),
    db.prepare(AI_QUESTIONS_USED_SQL).bind(userId, pendingSinceIso),
  ]);
  return { ownProjects: projects.results[0]?.n ?? 0, aiQuestionsUsed: ai.results[0]?.n ?? 0 };
}
