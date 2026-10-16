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
