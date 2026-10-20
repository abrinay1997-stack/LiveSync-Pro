import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { app } from '../src/index';
import type { Env, UserRow } from '../src/env';
import { randomToken, sha256Hex } from '../src/lib/crypto';

export const ORIGIN = 'https://livesyncpro.com';

export interface TestCtx {
  mf: Miniflare;
  env: Env;
  waits: Promise<unknown>[];
}

/** Separa un archivo de migración en sentencias (sin comentarios). */
export function splitSql(sql: string): string[] {
  const noComments = sql
    .split('\n')
    .filter((l) => !l.trim().startsWith('--'))
    .join('\n');
  return noComments
    .split(/;\s*\n/)
    .map((s) => s.trim().replace(/;$/, ''))
    .filter(Boolean);
}

export async function setup(overrides: Partial<Env> = {}): Promise<TestCtx> {
  const mf = new Miniflare(
    convertV4MiniflareOptions({
      modules: true,
      script: 'export default { fetch() { return new Response("") } }',
      d1Databases: ['DB'],
      compatibilityDate: '2026-10-01',
    }),
  );
  const db = (await mf.getD1Database('DB')) as unknown as D1Database;
  const dir = join(__dirname, '..', 'migrations');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    for (const stmt of splitSql(readFileSync(join(dir, file), 'utf8'))) {
      await db.prepare(stmt).run();
    }
  }
  const env: Env = {
    DB: db,
    ASSETS: { fetch: async () => new Response('<!doctype html>spa', { headers: { 'content-type': 'text/html' } }) } as unknown as Fetcher,
    APP_ORIGIN: ORIGIN,
    STRIPE_PRICE_CORE: 'price_core',
    STRIPE_PRICE_PARTNER: 'price_partner',
    STRIPE_PRICE_CORPORATE: 'price_corp',
    STRIPE_PRICE_CORE_MONTHLY: 'price_core_m',
    STRIPE_PRICE_CORE_ANNUAL: 'price_core_y',
    STRIPE_PRICE_PARTNER_MONTHLY: 'price_partner_m',
    STRIPE_PRICE_PARTNER_ANNUAL: 'price_partner_y',
    STRIPE_PRICE_CORPORATE_MONTHLY: 'price_corp_m',
    STRIPE_PRICE_CORPORATE_ANNUAL: 'price_corp_y',
    AI_DAILY_BUDGET_USD: '0.50',
    AI_DEFAULT_PROVIDER: 'anthropic',
    SESSION_SECRET: 'test-session-secret-0123456789abcdef0123456789',
    GOOGLE_CLIENT_ID: 'google-client-id.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET: 'google-secret',
    ...overrides,
  };
  return { mf, env, waits: [] };
}

export async function teardown(t: TestCtx) {
  await Promise.allSettled(t.waits);
  await t.mf.dispose();
}

let seq = 0;
export async function createUser(t: TestCtx, fields: Partial<UserRow> = {}): Promise<UserRow> {
  seq++;
  const id = fields.id ?? crypto.randomUUID();
  const row = {
    email: `user${seq}-${id.slice(0, 6)}@example.com`,
    subscription_status: 'trial',
    subscription_tier: 'standard',
    role: 'member',
    ...fields,
    id,
  } as Record<string, unknown>;
  const cols = Object.keys(row);
  await t.env.DB.prepare(`INSERT INTO users (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`)
    .bind(...cols.map((c) => row[c] as string | number | null))
    .run();
  return (await t.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>())!;
}

export async function createTeam(t: TestCtx, owner: UserRow, opts: { id?: string; joinCode?: string; max?: number } = {}) {
  const id = opts.id ?? crypto.randomUUID();
  const joinCode = opts.joinCode ?? `TEAM-${Math.random().toString(36).slice(2, 10).toUpperCase()}`;
  await t.env.DB.prepare('INSERT INTO teams (id, join_code, owner_id, name, max_members) VALUES (?, ?, ?, ?, ?)')
    .bind(id, joinCode, owner.id, 'Equipo test', opts.max ?? 10)
    .run();
  await t.env.DB.prepare(`UPDATE users SET team_id = ?, role = 'owner' WHERE id = ?`).bind(id, owner.id).run();
  return { id, joinCode };
}

export async function joinTeamDirect(t: TestCtx, user: UserRow, teamId: string) {
  await t.env.DB.prepare(`UPDATE users SET team_id = ?, role = 'member' WHERE id = ?`).bind(teamId, user.id).run();
}

/** Crea una sesión válida y devuelve el header Cookie. */
export async function sessionCookie(t: TestCtx, user: UserRow): Promise<string> {
  const token = randomToken(32);
  await t.env.DB.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)')
    .bind(await sha256Hex(token), user.id, new Date(Date.now() + 86400_000).toISOString())
    .run();
  return `__Host-lsp_session=${token}`;
}

export async function call(
  t: TestCtx,
  method: string,
  path: string,
  opts: { cookie?: string; body?: unknown; origin?: string | null; headers?: Record<string, string> } = {},
): Promise<Response> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  if (opts.cookie) headers.cookie = opts.cookie;
  if (opts.origin !== null && method !== 'GET') headers.origin = opts.origin ?? ORIGIN;
  let body: string | undefined;
  if (opts.body !== undefined) {
    body = typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body);
    headers['content-type'] ??= 'application/json';
  }
  const ctx = {
    waitUntil: (p: Promise<unknown>) => void t.waits.push(p),
    passThroughOnException: () => {},
    props: {},
  } as unknown as ExecutionContext;
  return app.fetch(new Request(`${ORIGIN}${path}`, { method, headers, body }), t.env, ctx);
}

export const isoDaysFromNow = (d: number) => new Date(Date.now() + d * 86400_000).toISOString();
