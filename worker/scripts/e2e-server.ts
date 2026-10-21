/**
 * Servidor E2E LOCAL: el Worker REAL (rutas, validaciones, presupuesto, registro) con D1 en memoria (Miniflare) y la SPA
 * compilada (`npm run build` en la raíz → dist/), más un proveedor de IA SIMULADO que habla el protocolo real del
 * asistente (NDJSON). Sirve para probar el flujo completo en un navegador sin red, sin claves y sin gastar nada.
 *
 *   npx tsx worker/scripts/e2e-server.ts [--port 8811] [--plan pro|free]
 *   → abre http://localhost:8811/__e2e/login  (inicia sesión como usuario de prueba y redirige a la app)
 *
 * NO es el modelo real: no prueba su calidad, latencia ni formato. Solo ejerce el cable de punta a punta.
 * Solo para desarrollo y pruebas; no se despliega (vive en scripts/, fuera de src/).
 */
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readdirSync } from 'node:fs';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { app } from '../src/index';
import type { Env } from '../src/env';
import { randomToken, sha256Hex } from '../src/lib/crypto';

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const PORT = Number(arg('--port', '8811'));
const PLAN = arg('--plan', 'pro');
const HERE = fileURLToPath(new URL('.', import.meta.url));
const DIST = resolve(HERE, '..', '..', 'dist');
const ORIGIN = `http://localhost:${PORT}`;

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.map': 'application/json', '.txt': 'text/plain',
};

// --- Archivos estáticos (el binding ASSETS del Worker) ---------------------------------------------------------------
function serveAsset(pathname: string): Response {
  const rel = normalize(decodeURIComponent(pathname)).replace(/^([/\\])+/, '');
  let file = join(DIST, rel);
  if (!file.startsWith(DIST)) return new Response('forbidden', { status: 403 });
  if (!existsSync(file) || statSync(file).isDirectory()) {
    const asDir = join(file, 'index.html');
    if (existsSync(file) && statSync(file).isDirectory() && existsSync(asDir)) file = asDir;
    else if (extname(rel)) return new Response('not found', { status: 404 });
    else file = join(DIST, 'index.html'); // SPA
  }
  return new Response(readFileSync(file), { headers: { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' } });
}

// --- Proveedor de IA simulado (Meta Muse Spark, Chat Completions compatible con OpenAI) -------------------------------
const MUSE_URL = 'https://api.meta.ai/v1/chat/completions';
const enc = new TextEncoder();
const log: { at: string; kind: string; detail: string; meta?: Record<string, boolean> }[] = [];

/** Respuesta NDJSON del modo configuración, según palabras de la solicitud del usuario. */
function configureAnswer(userMessage: string, intent: string): string[] {
  const reqMatch = /<user_request>\s*("(?:[^"\\]|\\.)*")/.exec(userMessage);
  let request = '';
  try { request = reqMatch ? (JSON.parse(reqMatch[1]) as string).toLowerCase() : ''; } catch { request = ''; }
  const lines: object[] = [];
  const festival = /festival|aire libre|exterior|5\.?000|plaza/.test(request);
  const theatre = /teatro|auditorio|sala|interior/.test(request);
  if (intent === 'review') {
    lines.push({ type: 'summary', text: 'Revisión: el objetivo de nivel es alto para la distancia y conviene un margen mayor de seguridad en el rigging.' });
    lines.push({ type: 'proposal', path: 'targetSPL', value: 100, rationale: 'Bajar 5 dB el objetivo da margen de headroom sin perder cobertura.', basis: ['engine_rule'], confidence: 'medium' });
  } else if (festival) {
    lines.push({ type: 'summary', text: 'Festival al aire libre para unas 5.000 personas: propongo exterior, 12 cajas por lado y 8 subgraves cardioides.' });
    lines.push({ type: 'proposal', path: 'venueType', value: 'outdoor', rationale: 'Describes un festival al aire libre.', basis: ['user_request'], confidence: 'high' });
    lines.push({ type: 'proposal', path: 'targetSPL', value: 102, rationale: 'Nivel típico de concierto al aire libre a la distancia de FOH (102 dB(A) LAeq).', basis: ['assumption'], confidence: 'medium' });
    lines.push({ type: 'proposal', path: 'targetDistance', value: 40, rationale: 'Distancia de referencia razonable para 5.000 personas.', basis: ['assumption'], confidence: 'medium' });
    lines.push({ type: 'proposal', path: 'paBoxCount', value: 12, rationale: '12 cajas por lado cubren la profundidad pedida.', basis: ['user_request'], confidence: 'medium' });
    lines.push({ type: 'proposal', path: 'subBoxCount', value: 8, rationale: '8 subgraves para el nivel de graves del género.', basis: ['assumption'], confidence: 'medium' });
    lines.push({ type: 'proposal', path: 'subArrayMode', value: 'cardioid', rationale: 'Reduce la energía de graves hacia el escenario.', basis: ['assumption'], confidence: 'medium' });
    lines.push({ type: 'proposal', path: 'riggingCapPerPoint', value: 2000, rationale: 'Supuesto de capacidad por punto; debe verificarlo un rigger.', basis: ['assumption'], confidence: 'low' });
    // Propuestas que el validador DEBE rechazar (el servidor decide, no el modelo):
    lines.push({ type: 'proposal', path: 'fohDistance', value: 9999, rationale: 'Valor fuera de rango (prueba del validador).', basis: ['assumption'], confidence: 'low' });
    lines.push({ type: 'proposal', path: 'subscription_status', value: 'active', rationale: 'Campo que no existe en el inventario (prueba del validador).', basis: ['assumption'], confidence: 'high' });
    lines.push({ type: 'question', text: '¿Qué modelo de PA se va a usar?' });
  } else if (theatre) {
    lines.push({ type: 'summary', text: 'Recinto interior: propongo interior y un objetivo moderado.' });
    lines.push({ type: 'proposal', path: 'venueType', value: 'indoor', rationale: 'Describes un recinto cerrado.', basis: ['user_request'], confidence: 'high' });
    lines.push({ type: 'proposal', path: 'targetSPL', value: 95, rationale: 'Nivel adecuado para palabra y música en sala.', basis: ['assumption'], confidence: 'medium' });
  } else {
    lines.push({ type: 'summary', text: 'Necesito más información para proponer valores.' });
    lines.push({ type: 'question', text: '¿Qué tipo de evento es y cuántas personas asistirán?' });
  }
  return lines.map((l) => JSON.stringify(l) + '\n');
}

function museResponse(body: any): Response {
  const system: string = body?.messages?.find((m: any) => m.role === 'system')?.content ?? '';
  const user: string = [...(body?.messages ?? [])].reverse().find((m: any) => m.role === 'user')?.content ?? '';
  const isConfigure = system.includes('modo de configuración asistida');
  const intent = /Tarea \(intent "(\w+)"\)/.exec(user)?.[1] ?? 'prefill';
  const chunks = isConfigure ? configureAnswer(user, intent) : ['Respuesta de prueba del asistente simulado. ', 'El delay de una torre es la distancia entre el PA y la torre dividida por la velocidad del sonido [1].'];
  log.push({
    at: new Date().toISOString(),
    kind: isConfigure ? `configure/${intent}` : 'chat',
    detail: `system=${system.length} chars, user=${user.length} chars`,
    // Qué datos del motor viajaron (solo booleanos): el resumen (métricas y hallazgos) y NO el resultado crudo.
    meta: {
      engineDigest: /"metricas"/.test(user) && /"hallazgos"/.test(user),
      rawResult: /frequencyResponse|impulseResponse|heatmap/i.test(user),
      noResultsNotice: /no se ha calculado/.test(user),
    },
  });
  return new Response(
    new ReadableStream({
      async start(c) {
        for (const text of chunks) {
          await new Promise((r) => setTimeout(r, 120));
          c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`));
        }
        c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: 'stop' }] })}\n\n`));
        c.enqueue(enc.encode(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 4200, completion_tokens: 380 } })}\n\n`));
        c.enqueue(enc.encode('data: [DONE]\n\n'));
        c.close();
      },
    }),
    { status: 200, headers: { 'content-type': 'text/event-stream' } },
  );
}

const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: any, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  if (url === MUSE_URL) return museResponse(init?.body ? JSON.parse(String(init.body)) : {});
  if (/api\.(anthropic|openai)\.com/.test(url)) {
    log.push({ at: new Date().toISOString(), kind: 'PROHIBIDO', detail: url });
    return new Response('blocked in e2e', { status: 599 });
  }
  return realFetch(input, init);
}) as typeof fetch;

// --- Arranque --------------------------------------------------------------------------------------------------------
/** D1 en memoria con TODAS las migraciones (mismo procedimiento que worker/test/helpers.ts). */
async function startDb(): Promise<{ mf: Miniflare; db: D1Database }> {
  const mf = new Miniflare(convertV4MiniflareOptions({ modules: true, script: 'export default { fetch() { return new Response("") } }', d1Databases: ['DB'], compatibilityDate: '2026-10-01' }));
  const db = (await mf.getD1Database('DB')) as unknown as D1Database;
  const dir = join(HERE, '..', 'migrations');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = readFileSync(join(dir, file), 'utf8').split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
    for (const stmt of sql.split(/;\s*\n/).map((x) => x.trim().replace(/;$/, '')).filter(Boolean)) await db.prepare(stmt).run();
  }
  return { mf, db };
}

const { mf, db } = await startDb();
const env: Env = {
  DB: db,
  ASSETS: { fetch: async (req: Request) => serveAsset(new URL(req.url).pathname) } as unknown as Fetcher,
  APP_ORIGIN: ORIGIN,
  AI_DAILY_BUDGET_USD: '0.50',
  SESSION_SECRET: 'e2e-session-secret-0123456789abcdef0123456789',
  GOOGLE_CLIENT_ID: 'e2e.apps.googleusercontent.com',
  GOOGLE_CLIENT_SECRET: 'e2e-secret',
  META_API_KEY: 'mk-e2e-0123456789abcdef',
} as Env;
const waits: Promise<unknown>[] = [];
const userId = crypto.randomUUID();
const userFields: Record<string, string | number | null> = {
  id: userId, email: 'e2e@example.test', name: 'Ingeniera de pruebas', role: 'member', subscription_tier: 'standard',
  ...(PLAN === 'pro'
    ? { subscription_status: 'active', subscription_end_date: new Date(Date.now() + 30 * 86400_000).toISOString(), payment_method: 'manual' }
    : { subscription_status: 'expired' }),
};
const cols = Object.keys(userFields);
await db.prepare(`INSERT INTO users (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`).bind(...cols.map((c) => userFields[c])).run();
const user = { id: userId };
const t = { env, waits, mf };
const token = randomToken(32);
await db.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)')
  .bind(await sha256Hex(token), user.id, new Date(Date.now() + 86400_000).toISOString())
  .run();

const ctx = { waitUntil: (p: Promise<unknown>) => void t.waits.push(p), passThroughOnException: () => {}, props: {} } as unknown as ExecutionContext;

async function handle(req: IncomingMessage, res: ServerResponse) {
  const url = new URL(req.url ?? '/', ORIGIN);
  if (url.pathname === '/__e2e/login') {
    res.writeHead(302, { 'set-cookie': `lsp_session_dev=${token}; Path=/; HttpOnly; SameSite=Lax`, location: '/' });
    return void res.end();
  }
  if (url.pathname === '/__e2e/log') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return void res.end(JSON.stringify({ calls: log, plan: PLAN, userId: user.id }));
  }
  if (url.pathname === '/__e2e/sql') {
    const q = url.searchParams.get('q') ?? '';
    if (!/^\s*select\b/i.test(q)) { res.writeHead(400); return void res.end('solo SELECT'); }
    const rows = await db.prepare(q).all();
    res.writeHead(200, { 'content-type': 'application/json' });
    return void res.end(JSON.stringify(rows.results));
  }
  const chunks: Buffer[] = [];
  if (req.method !== 'GET' && req.method !== 'HEAD') for await (const c of req) chunks.push(c as Buffer);
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(', ') : v);
  const request = new Request(url, { method: req.method, headers, body: chunks.length ? Buffer.concat(chunks) : undefined });
  const response = await app.fetch(request, t.env, ctx);
  const out: Record<string, string | string[]> = {};
  response.headers.forEach((v, k) => { if (k !== 'set-cookie') out[k] = v; });
  const cookies = response.headers.getSetCookie?.() ?? [];
  if (cookies.length) out['set-cookie'] = cookies;
  res.writeHead(response.status, out);
  if (!response.body) return void res.end();
  const reader = response.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    res.write(value);
  }
  res.end();
}

createServer((req, res) => {
  handle(req, res).catch((e) => {
    console.error('[e2e]', e);
    if (!res.headersSent) res.writeHead(500);
    res.end('error');
  });
}).listen(PORT, '127.0.0.1', () => {
  console.log(`E2E listo en ${ORIGIN} (plan ${PLAN}). Inicia sesión en ${ORIGIN}/__e2e/login`);
});
