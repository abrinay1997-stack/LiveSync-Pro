import { Hono } from 'hono';
import type { AppEnv, UserRow } from '../env';
import { requireUser } from '../lib/session';
import { accessFor, FREE_PROJECT_LIMIT } from '../lib/entitlements';
import { badRequest, forbidden, isRecord, isUuid, notFound, readJson, conflict } from '../lib/http';
import { enforceRateLimit } from '../lib/rateLimit';

/** Un proyecto real ocupa ~2 KB; 256 KB deja margen amplio sin permitir abuso de almacenamiento. */
const MAX_PROJECT_BYTES = 256_000;
/** Cuota de proyectos propios por usuario (auditoría 2026-10-16, MEDIO 8: agotamiento de D1). */
const MAX_PROJECTS_PER_USER = 500;
/**
 * Plan Gratis: 64 KB por proyecto (uno real ocupa unos pocos KB). Evita que cuentas gratuitas llenen
 * D1 (auditoría 2026-10-18, BAJO 3). Un proyecto que ya era más grande puede seguir guardándose hasta
 * su tamaño actual: no se quita nada a nadie.
 */
const FREE_MAX_PROJECT_BYTES = 64_000;
const MAX_NAME = 200;

interface ProjectRow {
  id: string;
  user_id: string;
  team_id: string | null;
  name: string;
  data: string;
  version: number;
  created_at: string;
  updated_at: string;
}

function toApi(p: ProjectRow) {
  let data: unknown = {};
  try {
    data = JSON.parse(p.data);
  } catch {
    data = {};
  }
  return {
    id: p.id,
    user_id: p.user_id,
    team_id: p.team_id,
    name: p.name,
    data,
    version: p.version,
    created_at: p.created_at,
    updated_at: p.updated_at,
  };
}

/** ¿Puede el usuario leer/editar este proyecto? (dueño, o miembro del equipo del proyecto). */
function canEdit(user: UserRow, p: Pick<ProjectRow, 'user_id' | 'team_id'>): boolean {
  return p.user_id === user.id || (!!p.team_id && p.team_id === user.team_id);
}


export const projectRoutes = new Hono<AppEnv>()
  // Lista: propios + del equipo. La lectura no exige licencia activa (el usuario es dueño de sus datos).
  .get('/', async (c) => {
    const user = requireUser(c);
    const rows = user.team_id
      ? await c.env.DB.prepare(
          `SELECT * FROM projects WHERE user_id = ? OR team_id = ? ORDER BY updated_at DESC LIMIT 500`,
        )
          .bind(user.id, user.team_id)
          .all<ProjectRow>()
      : await c.env.DB.prepare(`SELECT * FROM projects WHERE user_id = ? ORDER BY updated_at DESC LIMIT 500`)
          .bind(user.id)
          .all<ProjectRow>();
    return c.json({ projects: rows.results.map(toApi) });
  })

  .get('/:id', async (c) => {
    const user = requireUser(c);
    const id = c.req.param('id');
    if (!isUuid(id)) throw notFound();
    const p = await c.env.DB.prepare('SELECT * FROM projects WHERE id = ?').bind(id).first<ProjectRow>();
    if (!p || !canEdit(user, p)) throw notFound();
    return c.json({ project: toApi(p) });
  })

  // Upsert idempotente (crear o guardar). Body: { name, data, team_id?: string|null, base_version?: number }
  .put('/:id', async (c) => {
    const user = requireUser(c);
    // Plan Gratis: proyectos propios hasta FREE_PROJECT_LIMIT; los de equipo requieren plan de pago.
    const access = await accessFor(c.env.DB, user);
    // El autoguardado envía como máximo ~1 petición cada 2 s mientras se edita.
    await enforceRateLimit(c.env.DB, `project-write:${user.id}`, 300, 600);
    const id = c.req.param('id');
    if (!isUuid(id)) throw badRequest('VALIDATION', 'ID de proyecto inválido');
    const body = await readJson(c, MAX_PROJECT_BYTES + 10_000);
    if (!isRecord(body)) throw badRequest('VALIDATION', 'Cuerpo inválido');

    const name = typeof body.name === 'string' ? body.name.trim().slice(0, MAX_NAME) : '';
    if (!name) throw badRequest('VALIDATION', 'El proyecto necesita un nombre');
    if (!isRecord(body.data)) throw badRequest('VALIDATION', 'Datos del proyecto inválidos');
    const data = JSON.stringify(body.data);
    if (data.length > MAX_PROJECT_BYTES) throw badRequest('PAYLOAD_TOO_LARGE', 'Proyecto demasiado grande');

    let teamId: string | null = null;
    if (body.team_id !== undefined && body.team_id !== null) {
      if (typeof body.team_id !== 'string' || body.team_id !== user.team_id) {
        throw forbidden('NOT_TEAM_MEMBER', 'No perteneces a ese equipo');
      }
      teamId = body.team_id;
    }
    const baseVersion = typeof body.base_version === 'number' ? body.base_version : null;

    const existing = await c.env.DB.prepare('SELECT * FROM projects WHERE id = ?').bind(id).first<ProjectRow>();
    if (!access.hasAccess && data.length > Math.max(FREE_MAX_PROJECT_BYTES, existing?.data.length ?? 0)) {
      throw badRequest('PAYLOAD_TOO_LARGE', 'Proyecto demasiado grande para el plan Gratis (máx. 64 KB)');
    }
    if (!access.hasAccess) {
      if (existing && existing.user_id !== user.id) {
        if (canEdit(user, existing)) throw forbidden('PLAN_REQUIRED', 'Editar proyectos del equipo requiere un plan de pago');
        throw notFound();
      }
      // Un dueño en plan Gratis conserva la visibilidad que ya tenía, pero no comparte proyectos nuevos.
      if (teamId !== null && existing?.team_id !== teamId) {
        throw forbidden('PLAN_REQUIRED', 'Compartir proyectos con un equipo requiere un plan de pago');
      }
    }
    if (!existing) {
      // Inserción condicionada: el límite se respeta aunque lleguen peticiones simultáneas.
      const limit = access.hasAccess ? MAX_PROJECTS_PER_USER : FREE_PROJECT_LIMIT;
      const inserted = await c.env.DB.prepare(
        `INSERT INTO projects (id, user_id, team_id, name, data)
         SELECT ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM projects WHERE user_id = ?) < ?
         ON CONFLICT(id) DO NOTHING`,
      )
        .bind(id, user.id, teamId, name, data, user.id, limit)
        .run();
      if (!inserted.meta.changes) {
        // Otra petición creó ese id a la vez (p. ej. autoguardado duplicado): el cliente reintenta.
        if (await c.env.DB.prepare('SELECT 1 FROM projects WHERE id = ?').bind(id).first()) {
          throw conflict('CONCURRENT_CREATE', 'El proyecto se estaba creando en paralelo; vuelve a guardar');
        }
        if (!access.hasAccess) {
          throw forbidden('FREE_PROJECT_LIMIT', `El plan Gratis incluye ${FREE_PROJECT_LIMIT} proyectos en la nube. Pásate a Pro para crear proyectos ilimitados.`);
        }
        throw forbidden('PROJECT_QUOTA', `Alcanzaste el máximo de ${MAX_PROJECTS_PER_USER} proyectos. Elimina alguno para crear otro.`);
      }
    } else {
      if (!canEdit(user, existing)) throw notFound();
      // Solo el dueño puede cambiar la visibilidad (compartir/descompartir con el equipo).
      const nextTeam = existing.user_id === user.id ? teamId : existing.team_id;
      if (baseVersion !== null && baseVersion !== existing.version) {
        return c.json(
          { error: { code: 'VERSION_CONFLICT', message: 'El proyecto fue modificado por otra persona' }, project: toApi(existing) },
          409,
        );
      }
      await c.env.DB.prepare(
        `UPDATE projects SET name = ?, data = ?, team_id = ?, version = version + 1,
                updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
          WHERE id = ?`,
      )
        .bind(name, data, nextTeam, id)
        .run();
    }
    const saved = (await c.env.DB.prepare('SELECT * FROM projects WHERE id = ?').bind(id).first<ProjectRow>())!;
    return c.json({ project: toApi(saved) });
  })

  // Borrar: solo el dueño (igual que la política RLS legada).
  .delete('/:id', async (c) => {
    const user = requireUser(c);
    const id = c.req.param('id');
    if (!isUuid(id)) throw notFound();
    const res = await c.env.DB.prepare('DELETE FROM projects WHERE id = ? AND user_id = ?').bind(id, user.id).run();
    if (!res.meta.changes) throw notFound();
    // Los registros del asistente de configuración de ese proyecto contienen su configuración: se borran con él.
    await c.env.DB.prepare('DELETE FROM config_runs WHERE project_id = ?').bind(id).run();
    return c.json({ ok: true });
  });
