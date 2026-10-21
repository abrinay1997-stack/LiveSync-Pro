/**
 * Registro de ejecuciones del asistente de configuración (POST/GET/DELETE /api/config-runs).
 *
 * - Solo con sesión; cada registro pertenece a su autor: nadie más puede leerlo, listarlo ni borrarlo (404 idéntico
 *   al de un id inexistente, para no revelar qué ids existen).
 * - El cliente construye el registro y no es de fiar: se valida su forma, se acota su tamaño y se REDACTAN claves
 *   sospechosas de secretos y correos antes de guardar (lib/redact.ts).
 * - Retención: máx. MAX_RUNS_PER_USER por usuario (se borran los más antiguos) y MAX_RUN_AGE_DAYS días (al escribir y
 *   en el cron diario). Al borrar un proyecto se borran sus registros.
 */
import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { requireUser } from '../lib/session';
import { badRequest, isRecord, notFound, readJson, ApiError } from '../lib/http';
import { enforceRateLimit } from '../lib/rateLimit';
import { audit } from '../lib/audit';
import { sanitizeJson } from '../lib/redact';
import { accessFor } from '../lib/entitlements';
import { getInventory } from '../ai/inventory';
import { sanitizeConfig } from '../ai/configSanitize';
import { MAX_RUN_AGE_DAYS, MAX_RUN_RECORD_BYTES, MAX_RUNS_PER_USER } from '../../../shared/schema/types';
import type { ConfigRunSummary, RunMode } from '../../../shared/schema/types';

/**
 * Cuotas de almacenamiento del registro (auditoría 2026-10-21, M3): la D1 es una sola para todo el servicio, así que el
 * plan Gratis no puede guardar más que su cuota de proyectos (3 × 64 KB) y los planes de pago tienen un tope de bytes.
 */
export const FREE_MAX_RUNS = 10;
export const FREE_MAX_RUN_BYTES = 80_000;
export const MAX_RUNS_TOTAL_BYTES = 12_000_000;

const MODES: readonly RunMode[] = ['wizard', 'review', 'audit'];
/** Ids aceptados: los genera el cliente (UUID); se admite cualquier id corto y seguro. */
const RUN_ID = /^[A-Za-z0-9_-]{8,64}$/;
const PROJECT_ID = /^[A-Za-z0-9_-]{1,100}$/;
const MAX_LIST = 200;

const utf8Bytes = (s: string) => new TextEncoder().encode(s).length;

interface RunRow {
  id: string;
  project_id: string | null;
  mode: RunMode;
  created_at: string;
  summary_json: string;
  record_json: string;
  bytes: number;
}

const isArr = (v: unknown): v is unknown[] => Array.isArray(v);
const len = (v: unknown) => (isArr(v) ? v.length : 0);

/**
 * Comprueba que el cuerpo es un ConfigRunRecord razonable (campos obligatorios y tipos) y calcula su resumen.
 * No valida el contenido de la configuración (es del propio usuario): solo la forma del registro.
 */
function parseRecord(body: unknown): { record: Record<string, unknown>; summary: Omit<ConfigRunSummary, 'id' | 'savedAt' | 'bytes'>; clientId: string | null } {
  if (!isRecord(body)) throw badRequest('VALIDATION', 'El registro debe ser un objeto');
  const str = (k: string, max: number) => {
    const v = body[k];
    if (typeof v !== 'string' || !v.trim() || v.length > max) throw badRequest('VALIDATION', `Campo inválido: ${k}`);
    return v;
  };
  const obj = (k: string) => {
    if (!isRecord(body[k])) throw badRequest('VALIDATION', `Campo inválido: ${k}`);
    return body[k] as Record<string, unknown>;
  };
  const arr = (k: string) => {
    const v = body[k];
    if (!isArr(v) || v.length > 2_000) throw badRequest('VALIDATION', `Campo inválido: ${k}`);
    return v;
  };
  const clientId = typeof body.id === 'string' && RUN_ID.test(body.id) ? body.id : null;
  const schemaVersion = str('schemaVersion', 20);
  const engineVersion = str('engineVersion', 60);
  if (typeof body.createdAt !== 'number' || !Number.isFinite(body.createdAt) || body.createdAt <= 0) throw badRequest('VALIDATION', 'Campo inválido: createdAt');
  if (body.projectId !== null && (typeof body.projectId !== 'string' || !PROJECT_ID.test(body.projectId))) throw badRequest('VALIDATION', 'Campo inválido: projectId');
  if (typeof body.mode !== 'string' || !MODES.includes(body.mode as RunMode)) throw badRequest('VALIDATION', 'Campo inválido: mode');
  if (body.request !== undefined && typeof body.request !== 'string') throw badRequest('VALIDATION', 'Campo inválido: request');
  obj('initialConfig');
  if (body.finalConfig !== undefined) obj('finalConfig');
  if (body.engine !== undefined && !isRecord(body.engine)) throw badRequest('VALIDATION', 'Campo inválido: engine');
  if (body.ai !== undefined && !isRecord(body.ai)) throw badRequest('VALIDATION', 'Campo inválido: ai');
  arr('rules');
  const decisions = arr('decisions');
  const changes = arr('changes');
  const issues = arr('issues');
  const findings = arr('findings');
  arr('comparisons');
  arr('limitations');
  arr('progress');
  const timings = obj('timings');
  if (typeof timings.totalMs !== 'number' || !Number.isFinite(timings.totalMs)) throw badRequest('VALIDATION', 'Campo inválido: timings.totalMs');

  const ai = isRecord(body.ai) ? body.ai : null;
  const engine = isRecord(body.engine) ? body.engine : null;
  const request = typeof body.request === 'string' ? body.request.slice(0, 2_000) : undefined;
  // Las configuraciones del registro se reducen a las rutas del inventario: nada de nombre del cliente ni texto libre (M1).
  const inv = getInventory();
  const record: Record<string, unknown> = {
    ...body,
    schemaVersion,
    engineVersion,
    ...(request !== undefined ? { request } : {}),
    initialConfig: sanitizeConfig(body.initialConfig, inv),
    ...(body.finalConfig !== undefined ? { finalConfig: sanitizeConfig(body.finalConfig, inv) } : {}),
  };
  return {
    clientId,
    record,
    summary: {
      createdAt: body.createdAt,
      projectId: body.projectId as string | null,
      mode: body.mode as RunMode,
      ...(request ? { request: request.slice(0, 200) } : {}),
      proposals: len(ai?.proposals),
      rejected: len(ai?.rejected),
      decisions: decisions.length,
      changes: changes.length,
      issues: issues.length,
      findings: findings.length,
      aiUsed: ai?.used === true,
      engineRan: engine?.ran === true,
      totalMs: timings.totalMs,
    },
  };
}

function toSummary(row: Omit<RunRow, 'record_json'>): ConfigRunSummary {
  let base: Omit<ConfigRunSummary, 'id' | 'savedAt' | 'bytes'>;
  try {
    base = JSON.parse(row.summary_json);
  } catch {
    base = { createdAt: 0, projectId: row.project_id, mode: row.mode, proposals: 0, rejected: 0, decisions: 0, changes: 0, issues: 0, findings: 0, aiUsed: false, engineRan: false, totalMs: 0 };
  }
  return { ...base, id: row.id, savedAt: row.created_at, bytes: row.bytes };
}

export const configRunRoutes = new Hono<AppEnv>()
  // Guardar (o actualizar el propio registro con el mismo id). Devuelve el id definitivo: úsalo siempre.
  .post('/', async (c) => {
    const user = requireUser(c);
    await enforceRateLimit(c.env.DB, `config-run:${user.id}`, 60, 3600);
    const free = !(await accessFor(c.env.DB, user)).hasAccess;
    const maxRecordBytes = free ? FREE_MAX_RUN_BYTES : MAX_RUN_RECORD_BYTES;
    const body = await readJson(c, MAX_RUN_RECORD_BYTES);
    const { record, summary, clientId } = parseRecord(body);
    const { value: clean, redactions } = sanitizeJson(record);
    const serialize = (id: string) => JSON.stringify({ ...clean, id });
    const summaryJson = JSON.stringify(sanitizeJson(summary).value);

    const db = c.env.DB;
    const insert = async (id: string, upsert: boolean) => {
      const json = serialize(id);
      const bytes = utf8Bytes(json);
      if (bytes > maxRecordBytes) throw new ApiError(413, 'PAYLOAD_TOO_LARGE', 'El registro excede el tamaño permitido');
      const row = await db
        .prepare(
          `INSERT INTO config_runs (id, user_id, project_id, mode, summary_json, record_json, bytes)
           VALUES (?, ?, ?, ?, ?, ?, ?)
           ${
             upsert
               ? `ON CONFLICT(id) DO UPDATE SET project_id = excluded.project_id, mode = excluded.mode,
                    summary_json = excluded.summary_json, record_json = excluded.record_json, bytes = excluded.bytes
                  WHERE config_runs.user_id = excluded.user_id`
               : ''
           }
           RETURNING id`,
        )
        .bind(id, user.id, summary.projectId, summary.mode, summaryJson, json, bytes)
        .first<{ id: string }>();
      return row ? { id: row.id, bytes } : null;
    };

    // Si el id ya es de OTRO usuario, no se toca su registro: se guarda con un id nuevo.
    const saved = (clientId ? await insert(clientId, true) : null) ?? (await insert(crypto.randomUUID(), false));
    if (!saved) throw new ApiError(500, 'INTERNAL', 'No se pudo guardar el registro');

    // Retención: tope por usuario y antigüedad máxima (solo sus propios registros).
    await db.batch([
      db
        .prepare(
          `DELETE FROM config_runs WHERE user_id = ? AND id NOT IN (
             SELECT id FROM config_runs WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?)`,
        )
        .bind(user.id, user.id, free ? FREE_MAX_RUNS : MAX_RUNS_PER_USER),
      // Tope de bytes por usuario: se conservan los más recientes hasta MAX_RUNS_TOTAL_BYTES (el último nunca se borra).
      db
        .prepare(
          `DELETE FROM config_runs WHERE user_id = ? AND id IN (
             SELECT id FROM (SELECT id, SUM(bytes) OVER (ORDER BY created_at DESC, rowid DESC) AS running
                             FROM config_runs WHERE user_id = ?) WHERE running > ?)`,
        )
        .bind(user.id, user.id, free ? FREE_MAX_RUNS * FREE_MAX_RUN_BYTES : MAX_RUNS_TOTAL_BYTES),
      db
        .prepare('DELETE FROM config_runs WHERE user_id = ? AND created_at < ?')
        .bind(user.id, new Date(Date.now() - MAX_RUN_AGE_DAYS * 86_400_000).toISOString()),
    ]);
    await audit(db, user.id, 'config_run.save', saved.id, { mode: summary.mode, bytes: saved.bytes, redactions });
    return c.json({ id: saved.id });
  })

  .get('/', async (c) => {
    const user = requireUser(c);
    const projectId = c.req.query('project_id');
    if (projectId && !PROJECT_ID.test(projectId)) throw badRequest('VALIDATION', 'project_id inválido');
    const stmt = projectId
      ? c.env.DB.prepare(
          'SELECT id, project_id, mode, created_at, summary_json, bytes FROM config_runs WHERE user_id = ? AND project_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?',
        ).bind(user.id, projectId, MAX_LIST)
      : c.env.DB.prepare(
          'SELECT id, project_id, mode, created_at, summary_json, bytes FROM config_runs WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?',
        ).bind(user.id, MAX_LIST);
    const rows = await stmt.all<Omit<RunRow, 'record_json'>>();
    return c.json({ runs: rows.results.map(toSummary) });
  })

  .get('/:id', async (c) => {
    const user = requireUser(c);
    const id = c.req.param('id');
    if (!RUN_ID.test(id)) throw notFound();
    const row = await c.env.DB.prepare('SELECT * FROM config_runs WHERE id = ? AND user_id = ?').bind(id, user.id).first<RunRow>();
    if (!row) throw notFound();
    let run: unknown;
    try {
      run = JSON.parse(row.record_json);
    } catch {
      throw new ApiError(500, 'INTERNAL', 'Registro dañado');
    }
    return c.json({ run, saved_at: row.created_at });
  })

  .delete('/:id', async (c) => {
    const user = requireUser(c);
    const id = c.req.param('id');
    if (!RUN_ID.test(id)) throw notFound();
    const res = await c.env.DB.prepare('DELETE FROM config_runs WHERE id = ? AND user_id = ?').bind(id, user.id).run();
    if (!res.meta.changes) throw notFound();
    await audit(c.env.DB, user.id, 'config_run.delete', id);
    return c.json({ ok: true });
  });
