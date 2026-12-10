#!/usr/bin/env node
/**
 * Prepara Cloudflare para desplegar (idempotente). Lo usa el workflow de GitHub Actions.
 *   node scripts/ensure-cloudflare.mjs <staging|production> [--d1-only]
 *
 * 1. Busca la base D1 del entorno; si no existe la crea.
 * 2. Escribe su database_id en wrangler.jsonc (solo en el checkout de CI, no se commitea).
 * 3. Si el Worker no tiene SESSION_SECRET, genera uno aleatorio (256 bits).
 * 4. Sube como secretos del Worker las claves presentes en el entorno del job
 *    (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, STRIPE_*, RESEND_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY,
 *    META_API_KEY). Una OPENAI_API_KEY que no es de OpenAI no se sube (y se borra si ya estaba).
 *    Las ausentes se dejan como estén en Cloudflare (pueden cargarse desde el dashboard).
 *    Una clave de Stripe del modo equivocado (live en staging, test en producción) NO se sube.
 * 5. Calcula la URL pública del entorno (staging: subdominio workers.dev de la cuenta) y la deja
 *    en APP_URL (GITHUB_ENV) para `wrangler deploy --var APP_ORIGIN:…` y la comprobación final.
 * Requiere CLOUDFLARE_API_TOKEN y CLOUDFLARE_ACCOUNT_ID en el entorno.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';

const target = process.argv[2];
if (target !== 'staging' && target !== 'production') {
  console.error('Uso: node scripts/ensure-cloudflare.mjs <staging|production>');
  process.exit(1);
}
const dbName = target === 'staging' ? 'livesync-pro-staging' : 'livesync-pro';
const envArgs = target === 'staging' ? ['--env', 'staging'] : [];

const wrangler = (args, opts = {}) =>
  execFileSync('npx', ['wrangler', ...args], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'], ...opts });

// 1) D1
let dbs = JSON.parse(wrangler(['d1', 'list', '--json']));
let db = dbs.find((d) => d.name === dbName);
if (!db) {
  console.log(`Creando D1 ${dbName}…`);
  wrangler(['d1', 'create', dbName]);
  dbs = JSON.parse(wrangler(['d1', 'list', '--json']));
  db = dbs.find((d) => d.name === dbName);
}
const uuid = db?.uuid ?? db?.id;
if (!uuid) throw new Error(`No se pudo obtener el id de D1 ${dbName}`);
console.log(`D1 ${dbName}: ${uuid}`);

// 2) Parchear wrangler.jsonc
const cfgPath = 'wrangler.jsonc';
const cfg = readFileSync(cfgPath, 'utf8');
const re = new RegExp(`("database_name":\\s*"${dbName}",\\s*"database_id":\\s*")[^"]*(")`, 'g');
const patched = cfg.replace(re, `$1${uuid}$2`);
if (patched === cfg && !cfg.includes(uuid)) throw new Error('No se encontró el bloque D1 en wrangler.jsonc');
writeFileSync(cfgPath, patched);
// --d1-only: solo localizar/crear la base y fijar su id (lo usa la copia de datos de Supabase).
if (process.argv.includes('--d1-only')) process.exit(0);

// 3 y 4) Secretos
let existing = [];
try {
  existing = JSON.parse(wrangler(['secret', 'list', '--format', 'json', ...envArgs])).map((s) => s.name);
} catch {
  existing = []; // el Worker aún no existe: se crearán con el primer deploy
}
const secrets = {};
if (!existing.includes('SESSION_SECRET')) secrets.SESSION_SECRET = randomBytes(32).toString('base64url');
for (const key of [
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'STRIPE_SECRET_KEY',
  'STRIPE_WEBHOOK_SECRET',
  'RESEND_API_KEY',
  'ANTHROPIC_API_KEY',
  'OPENAI_API_KEY',
  'META_API_KEY',
]) {
  if (process.env[key]) secrets[key] = process.env[key];
}
// Una clave que no es de OpenAI (las de OpenAI empiezan por "sk-") no se envía a api.openai.com: no se
// sube y, si una versión anterior la subió, se borra del Worker. Para Meta Muse Spark: META_API_KEY.
if (secrets.OPENAI_API_KEY && !secrets.OPENAI_API_KEY.startsWith('sk-')) {
  console.log('::warning::OPENAI_API_KEY no parece una clave de OpenAI (no empieza por "sk-"): no se sube. Si es de Meta, guárdala como META_API_KEY.');
  delete secrets.OPENAI_API_KEY;
  if (existing.includes('OPENAI_API_KEY')) {
    wrangler(['secret', 'delete', 'OPENAI_API_KEY', ...envArgs]);
    console.log('OPENAI_API_KEY anterior borrada del Worker.');
  }
}

// Staging nunca cobra de verdad y producción nunca usa el modo de prueba.
const stripeKey = typeof secrets.STRIPE_SECRET_KEY === 'string' ? secrets.STRIPE_SECRET_KEY.trim() : secrets.STRIPE_SECRET_KEY;
if (stripeKey) secrets.STRIPE_SECRET_KEY = stripeKey; // sin espacios ni saltos de línea: una clave real con un espacio inicial se colaba en staging
const wrongMode = target === 'staging' ? /^(sk|rk)_live_/ : /^(sk|rk)_test_/;
if (stripeKey && wrongMode.test(stripeKey)) {
  console.log(
    `::error::STRIPE_SECRET_KEY es de modo ${target === 'staging' ? 'LIVE' : 'TEST'} y el destino es ${target}: no se sube. ` +
      'Pon la clave correcta como secreto del environment de GitHub (docs/GUIA_VARIABLES_DESPLIEGUE.md).',
  );
  delete secrets.STRIPE_SECRET_KEY;
  delete secrets.STRIPE_WEBHOOK_SECRET;
}
if (Object.keys(secrets).length) {
  const dir = mkdtempSync(join(tmpdir(), 'lsp-secrets-'));
  const file = join(dir, 'secrets.json');
  try {
    writeFileSync(file, JSON.stringify(secrets), { mode: 0o600 });
    wrangler(['secret', 'bulk', file, ...envArgs]);
    console.log(`Secretos actualizados: ${Object.keys(secrets).join(', ')}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// 5) URL pública del entorno
let appUrl = 'https://livesyncpro.com';
if (target === 'staging') {
  appUrl = '';
  try {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${process.env.CLOUDFLARE_ACCOUNT_ID}/workers/subdomain`, {
      headers: { Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}` },
    });
    const body = await res.json();
    const sub = body?.result?.subdomain;
    if (res.ok && typeof sub === 'string' && /^[a-z0-9-]+$/i.test(sub)) appUrl = `https://livesync-pro-staging.${sub}.workers.dev`;
  } catch {
    /* sin red o sin permiso: se avisa abajo */
  }
  if (!appUrl) {
    console.log(
      '::warning::La cuenta no tiene subdominio workers.dev (o el token no puede leerlo). Actívalo en Cloudflare → ' +
        'Workers & Pages (docs/GUIA_VARIABLES_DESPLIEGUE.md, paso 1.3).',
    );
  }
}
if (appUrl) {
  console.log(`URL del entorno: ${appUrl}`);
  if (process.env.GITHUB_ENV) appendFileSync(process.env.GITHUB_ENV, `APP_URL=${appUrl}\n`);
}
