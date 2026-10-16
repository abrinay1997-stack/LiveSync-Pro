import { Hono } from 'hono';
import type { AppEnv, UserRow } from '../env';
import { requireUser } from '../lib/session';
import { accessFor, ownerBacksSeats } from '../lib/entitlements';
import { badRequest, conflict, forbidden, isRecord, notFound, readJson } from '../lib/http';
import { randomCode } from '../lib/crypto';
import { enforceRateLimit } from '../lib/rateLimit';
import { audit } from '../lib/audit';

interface TeamRow {
  id: string;
  join_code: string;
  owner_id: string;
  name: string;
  max_members: number;
  created_at: string;
}

async function loadTeam(db: D1Database, teamId: string | null) {
  if (!teamId) return null;
  return db.prepare('SELECT * FROM teams WHERE id = ?').bind(teamId).first<TeamRow>();
}

async function requireOwnedTeam(db: D1Database, user: UserRow): Promise<TeamRow> {
  const team = await loadTeam(db, user.team_id);
  if (!team || team.owner_id !== user.id) throw forbidden('OWNER_ONLY', 'Solo el dueño del equipo puede hacer esto');
  return team;
}

export const teamRoutes = new Hono<AppEnv>()
  // Estado del equipo del usuario. El dueño ve miembros y código; un miembro ve nombre y dueño.
  .get('/me', async (c) => {
    const user = requireUser(c);
    const team = await loadTeam(c.env.DB, user.team_id);
    if (!team) return c.json({ team: null });
    const isOwner = team.owner_id === user.id;
    const owner = await c.env.DB.prepare('SELECT email, name FROM users WHERE id = ?')
      .bind(team.owner_id)
      .first<{ email: string; name: string | null }>();
    const members = isOwner
      ? (
          await c.env.DB.prepare(
            `SELECT id, email, name, role FROM users WHERE team_id = ? ORDER BY role DESC, email`,
          )
            .bind(team.id)
            .all<{ id: string; email: string; name: string | null; role: string }>()
        ).results
      : undefined;
    return c.json({
      team: {
        id: team.id,
        name: team.name,
        owner_email: owner?.email ?? null,
        is_owner: isOwner,
        join_code: isOwner ? team.join_code : undefined,
        max_members: team.max_members,
        members,
      },
    });
  })

  // Crear equipo (requiere licencia corporativa vigente). Idempotente si ya existe.
  .post('/', async (c) => {
    const user = requireUser(c);
    const access = await accessFor(c.env.DB, user);
    if (user.subscription_tier !== 'corporate' || !access.hasAccess || access.inheritedFromTeam) {
      throw forbidden('CORPORATE_REQUIRED', 'Requiere una licencia Corporativa activa');
    }
    const existing = await loadTeam(c.env.DB, user.team_id);
    if (existing) {
      if (existing.owner_id !== user.id) throw conflict('ALREADY_IN_TEAM', 'Ya perteneces a otro equipo');
      return c.json({ team: { id: existing.id, join_code: existing.join_code, name: existing.name }, created: false });
    }
    const id = crypto.randomUUID();
    const joinCode = randomCode(2, 4, 'TEAM');
    const name = `Equipo de ${user.name || user.email}`.slice(0, 120);
    try {
      // UNIQUE(teams.owner_id) garantiza un solo equipo por dueño aunque lleguen peticiones en paralelo.
      await c.env.DB.batch([
        c.env.DB.prepare('INSERT INTO teams (id, join_code, owner_id, name) VALUES (?, ?, ?, ?)').bind(id, joinCode, user.id, name),
        c.env.DB.prepare(
          `UPDATE users SET team_id = ?, role = 'owner', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ? AND team_id IS NULL`,
        ).bind(id, user.id),
      ]);
    } catch (e) {
      const owned = await c.env.DB.prepare('SELECT * FROM teams WHERE owner_id = ?').bind(user.id).first<TeamRow>();
      if (!owned) throw e;
      await c.env.DB.prepare(`UPDATE users SET team_id = ?, role = 'owner' WHERE id = ? AND (team_id IS NULL OR team_id = ?)`)
        .bind(owned.id, user.id, owned.id)
        .run();
      return c.json({ team: { id: owned.id, join_code: owned.join_code, name: owned.name }, created: false });
    }
    await audit(c.env.DB, user.id, 'team.create', id);
    return c.json({ team: { id, join_code: joinCode, name }, created: true });
  })

  // Unirse con código. Rate-limit estricto: los códigos son secretos.
  .post('/join', async (c) => {
    const user = requireUser(c);
    await enforceRateLimit(c.env.DB, `team-join:${user.id}`, 10, 3600);
    const body = await readJson(c, 2_000);
    const code = isRecord(body) && typeof body.code === 'string' ? body.code.trim().toUpperCase() : '';
    if (!code || code.length > 40) throw badRequest('VALIDATION', 'Código requerido');
    if (user.team_id) throw conflict('ALREADY_IN_TEAM', 'Ya perteneces a un equipo. Sal de él primero.');

    const team = await c.env.DB.prepare('SELECT * FROM teams WHERE join_code = ?').bind(code).first<TeamRow>();
    if (!team) {
      await audit(c.env.DB, user.id, 'team.join_failed', null, { reason: 'not_found' });
      throw notFound('El código de equipo no existe');
    }
    const owner = await c.env.DB.prepare('SELECT * FROM users WHERE id = ? AND team_id = ?')
      .bind(team.owner_id, team.id)
      .first<UserRow>();
    if (!ownerBacksSeats(owner)) {
      throw forbidden('OWNER_LICENSE_EXPIRED', 'El dueño del equipo no tiene un plan Corporativo vigente');
    }
    // Una sola sentencia: el cupo se comprueba y se ocupa de forma atómica (D1 serializa escrituras).
    const joined = await c.env.DB.prepare(
      `UPDATE users SET team_id = ?, role = 'member', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
        WHERE id = ? AND team_id IS NULL
          AND (SELECT COUNT(*) FROM users WHERE team_id = ?) < ?`,
    )
      .bind(team.id, user.id, team.id, team.max_members)
      .run();
    if (!joined.meta.changes) {
      throw conflict('TEAM_FULL', `El equipo está lleno (máx. ${team.max_members})`);
    }
    await audit(c.env.DB, user.id, 'team.join', team.id);
    return c.json({ ok: true, team: { id: team.id, name: team.name } });
  })

  // Salir (solo miembros). Sus proyectos compartidos vuelven a ser privados.
  .post('/leave', async (c) => {
    const user = requireUser(c);
    const team = await loadTeam(c.env.DB, user.team_id);
    if (!team) throw badRequest('NOT_IN_TEAM', 'No perteneces a ningún equipo');
    if (team.owner_id === user.id) {
      throw forbidden('OWNER_CANNOT_LEAVE', "El dueño no puede abandonar el equipo. Usa 'Disolver equipo'.");
    }
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE projects SET team_id = NULL WHERE user_id = ? AND team_id = ?').bind(user.id, team.id),
      c.env.DB.prepare(
        `UPDATE users SET team_id = NULL, role = 'member', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
      ).bind(user.id),
    ]);
    await audit(c.env.DB, user.id, 'team.leave', team.id);
    return c.json({ ok: true });
  })

  // Expulsar miembro (solo dueño).
  .delete('/members/:memberId', async (c) => {
    const user = requireUser(c);
    const team = await requireOwnedTeam(c.env.DB, user);
    const memberId = c.req.param('memberId');
    if (memberId === user.id) throw badRequest('CANNOT_KICK_SELF', "No puedes expulsarte a ti mismo. Usa 'Disolver equipo'.");
    const member = await c.env.DB.prepare('SELECT id, team_id FROM users WHERE id = ?')
      .bind(memberId)
      .first<{ id: string; team_id: string | null }>();
    if (!member || member.team_id !== team.id) throw notFound('El usuario no pertenece a tu equipo');
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE projects SET team_id = NULL WHERE user_id = ? AND team_id = ?').bind(memberId, team.id),
      c.env.DB.prepare(
        `UPDATE users SET team_id = NULL, role = 'member', updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
      ).bind(memberId),
    ]);
    await audit(c.env.DB, user.id, 'team.kick', memberId, { team: team.id });
    return c.json({ ok: true });
  })

  // Disolver (solo dueño). El dueño conserva su licencia corporativa.
  .post('/dissolve', async (c) => {
    const user = requireUser(c);
    const team = await requireOwnedTeam(c.env.DB, user);
    const count = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM users WHERE team_id = ? AND id != ?')
      .bind(team.id, user.id)
      .first<{ n: number }>();
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE projects SET team_id = NULL WHERE team_id = ?').bind(team.id),
      c.env.DB.prepare(
        `UPDATE users SET team_id = NULL, role = 'member' WHERE team_id = ? AND id != ?`,
      ).bind(team.id, user.id),
      c.env.DB.prepare(`UPDATE users SET team_id = NULL, role = 'owner' WHERE id = ?`).bind(user.id),
      c.env.DB.prepare('DELETE FROM teams WHERE id = ?').bind(team.id),
    ]);
    await audit(c.env.DB, user.id, 'team.dissolve', team.id, { members_affected: count?.n ?? 0 });
    return c.json({ ok: true, members_affected: count?.n ?? 0 });
  })

  // Regenerar el código de invitación (si se filtró).
  .post('/rotate-code', async (c) => {
    const user = requireUser(c);
    const team = await requireOwnedTeam(c.env.DB, user);
    const joinCode = randomCode(2, 4, 'TEAM');
    await c.env.DB.prepare('UPDATE teams SET join_code = ? WHERE id = ?').bind(joinCode, team.id).run();
    await audit(c.env.DB, user.id, 'team.rotate_code', team.id);
    return c.json({ join_code: joinCode });
  });
