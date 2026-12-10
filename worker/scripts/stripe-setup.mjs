#!/usr/bin/env node
/**
 * Stripe: prepara los productos, los 6 precios y (opcional) la oferta Fundadores, y resuelve los IDs de precio en el despliegue.
 *
 *   STRIPE_SECRET_KEY=sk_test_… node scripts/stripe-setup.mjs setup [--target=staging|production] [--dry-run] [--no-promo]
 *   STRIPE_SECRET_KEY=sk_test_… node scripts/stripe-setup.mjs resolve [staging|production] >> "$GITHUB_ENV"
 *
 * `setup` es IDEMPOTENTE: busca cada producto y cada precio por su `lookup_key` (`livesync_<plan>_<month|year>`) y solo crea lo que
 * falta. Nunca modifica ni borra nada: si un precio existente tiene otro importe, se detiene y lo explica (un precio de Stripe no
 * se edita; cambiarlo es una decisión del dueño). Los importes salen de lib/plan.ts (PLAN_PRICES), la fuente única de la web.
 * Por defecto SOLO trabaja con claves de PRUEBA (`sk_test_`/`rk_test_`); una clave real exige STRIPE_ALLOW_LIVE=yes.
 *
 * `resolve` imprime `RESOLVED_PRICE_<PLAN>_<MONTHLY|ANNUAL>=price_…` (una por línea) para que el despliegue los entregue al Worker
 * sin copiar IDs a mano. No imprime ningún secreto. Staging rechaza claves reales y producción rechaza claves de prueba.
 *
 * Sin dependencias: usa fetch (Node 22). El código se exporta para probarlo con una API simulada (worker/test/stripe-setup.test.ts).
 */

/** Importes en USD (céntimos). DEBEN coincidir con lib/plan.ts: lo comprueba worker/test/stripe-setup.test.ts. */
export const PLAN_DEFS = [
  { plan: 'core', product: 'LiveSync Pro', month: 2000, year: 19900 },
  { plan: 'partner', product: 'LiveSync Pro Partner', month: 2500, year: 24900 },
  { plan: 'corporate', product: 'LiveSync Pro Corporativo PRO (hasta 10 personas)', month: 9900, year: 99000 },
];
export const INTERVALS = ['month', 'year'];
export const lookupKey = (plan, interval) => `livesync_${plan}_${interval}`;
export const envName = (plan, interval) => `PRICE_${plan.toUpperCase()}_${interval === 'month' ? 'MONTHLY' : 'ANNUAL'}`;

export const PROMO = { couponId: 'FUNDADORES30', code: 'FUNDADORES', percent: 30, maxRedemptions: 100, days: 60 };

const API = 'https://api.stripe.com/v1';

export function keyMode(key) {
  if (/^(sk|rk)_test_/.test(key ?? '')) return 'test';
  if (/^(sk|rk)_live_/.test(key ?? '')) return 'live';
  return null;
}

/** Aplana parámetros anidados al formato de formulario de Stripe (`recurring[interval]`, `lookup_keys[]`). */
function form(params) {
  const out = new URLSearchParams();
  const add = (k, v) => {
    if (v === undefined || v === null) return;
    if (Array.isArray(v)) v.forEach((x) => add(`${k}[]`, x));
    else if (typeof v === 'object') Object.entries(v).forEach(([kk, vv]) => add(`${k}[${kk}]`, vv));
    else out.append(k, String(v));
  };
  Object.entries(params ?? {}).forEach(([k, v]) => add(k, v));
  return out;
}

export function stripeApi({ key, fetchImpl = fetch }) {
  return async (method, path, params) => {
    const qs = method === 'GET' && params ? `?${form(params)}` : '';
    const res = await fetchImpl(`${API}${path}${qs}`, {
      method,
      headers: { Authorization: `Bearer ${key}`, ...(method === 'GET' ? {} : { 'Content-Type': 'application/x-www-form-urlencoded' }) },
      body: method === 'GET' ? undefined : form(params).toString(),
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      /* respuesta no JSON */
    }
    if (!res.ok) {
      const err = new Error(data?.error?.message ?? `Stripe respondió ${res.status}`);
      err.status = res.status;
      err.code = data?.error?.code;
      throw err;
    }
    return data;
  };
}

/** Precios vigentes por `lookup_key` (los 6 que vende la web). Devuelve { livesync_core_month: price, … } con los que existen. */
export async function findPrices(api) {
  const keys = PLAN_DEFS.flatMap((d) => INTERVALS.map((i) => lookupKey(d.plan, i)));
  const res = await api('GET', '/prices', { lookup_keys: keys, active: true, limit: 100 });
  return Object.fromEntries((res?.data ?? []).map((p) => [p.lookup_key, p]));
}

function checkPrice(price, def, interval) {
  const want = def[interval];
  if (price.unit_amount !== want || price.currency !== 'usd' || price.recurring?.interval !== interval) {
    throw new Error(
      `El precio ${price.lookup_key} (${price.id}) existe pero no coincide: Stripe tiene ${price.unit_amount} ${price.currency}/${price.recurring?.interval}, ` +
        `la web (lib/plan.ts) pide ${want} usd/${interval}. No lo modifico: archívalo en Stripe o cambia el importe en la web, y repite.`,
    );
  }
}

/** Crea lo que falta. `dryRun`: solo lee y dice qué crearía. */
export async function runSetup({ key, fetchImpl = fetch, dryRun = false, withPromo = true, now = Date.now(), allowLive = false }) {
  const mode = keyMode(key);
  if (!mode) throw new Error('STRIPE_SECRET_KEY falta o no tiene el formato de una clave de Stripe (sk_test_… / rk_test_…).');
  if (mode === 'live' && !allowLive) throw new Error('La clave es de modo REAL (live). Este script solo trabaja con claves de prueba salvo que se autorice (STRIPE_ALLOW_LIVE=yes).');
  const api = stripeApi({ key, fetchImpl });
  const log = { mode, dryRun, created: [], reused: [], wouldCreate: [], prices: {}, promo: null };
  const record = (kind, what) => (dryRun && kind === 'created' ? log.wouldCreate : log[kind]).push(what);

  // Productos (se reconocen por metadata.livesync_plan)
  const products = await api('GET', '/products', { active: true, limit: 100 });
  const productFor = {};
  for (const p of products?.data ?? []) if (p.metadata?.livesync_plan) productFor[p.metadata.livesync_plan] = p;

  const existing = await findPrices(api);
  for (const def of PLAN_DEFS) {
    let product = productFor[def.plan];
    if (!product && !dryRun) product = await api('POST', '/products', { name: def.product, metadata: { livesync_plan: def.plan } });
    record(productFor[def.plan] ? 'reused' : 'created', `producto ${def.product}`);
    log.prices[def.plan] = {};
    for (const interval of INTERVALS) {
      const lk = lookupKey(def.plan, interval);
      const found = existing[lk];
      if (found) {
        checkPrice(found, def, interval);
        record('reused', `precio ${lk} (${found.id})`);
        log.prices[def.plan][interval] = found.id;
      } else if (dryRun) {
        record('created', `precio ${lk} (${def[interval] / 100} USD/${interval === 'month' ? 'mes' : 'año'})`);
        log.prices[def.plan][interval] = null;
      } else {
        const created = await api('POST', '/prices', {
          product: product.id,
          currency: 'usd',
          unit_amount: def[interval],
          recurring: { interval },
          lookup_key: lk,
          nickname: `${def.product} · ${interval === 'month' ? 'mensual' : 'anual'}`,
        });
        record('created', `precio ${lk} (${created.id})`);
        log.prices[def.plan][interval] = created.id;
      }
    }
  }

  if (withPromo) {
    let coupon = null;
    try {
      coupon = await api('GET', `/coupons/${PROMO.couponId}`);
    } catch (e) {
      if (e.status !== 404) throw e;
    }
    if (!coupon) {
      if (!dryRun) coupon = await api('POST', '/coupons', { id: PROMO.couponId, percent_off: PROMO.percent, duration: 'forever', name: `Fundadores ${PROMO.percent} %` });
      record('created', `cupón ${PROMO.couponId} (${PROMO.percent} % para siempre)`);
    } else {
      // Un cupón con otro porcentaje o con otra duración NO se reutiliza como «30 %»: se informa y se detiene (no se modifica nada).
      if (coupon.percent_off !== PROMO.percent || coupon.duration !== 'forever' || coupon.valid === false) {
        throw new Error(`El cupón ${PROMO.couponId} ya existe pero no es de ${PROMO.percent} % para siempre y válido (percent_off=${coupon.percent_off}, duration=${coupon.duration}, valid=${coupon.valid}). Revísalo en Stripe: no se reutiliza.`);
      }
      record('reused', `cupón ${PROMO.couponId}`);
    }
    const codes = await api('GET', '/promotion_codes', { code: PROMO.code, active: true, limit: 1 });
    let code = codes?.data?.[0] ?? null;
    // El cupón del código llega como objeto (`coupon`) o, en las versiones nuevas de la API, como `promotion.coupon` (objeto o id).
    const codeCoupon = code ? (code.coupon?.id ?? code.coupon ?? code.promotion?.coupon?.id ?? code.promotion?.coupon ?? null) : null;
    if (code && codeCoupon && codeCoupon !== PROMO.couponId) {
      throw new Error(`El código ${PROMO.code} ya existe pero apunta a otro cupón (${codeCoupon}). Revísalo en Stripe: no se reutiliza.`);
    }
    if (!code) {
      const expiresAt = Math.floor(now / 1000) + PROMO.days * 86400;
      if (!dryRun) code = await api('POST', '/promotion_codes', { coupon: PROMO.couponId, code: PROMO.code, max_redemptions: PROMO.maxRedemptions, expires_at: expiresAt });
      record('created', `código ${PROMO.code} (${PROMO.maxRedemptions} canjes, ${PROMO.days} días)`);
      log.promo = { code: PROMO.code, percent: PROMO.percent, ends: new Date(expiresAt * 1000).toISOString() };
    } else {
      record('reused', `código ${PROMO.code}`);
      log.promo = { code: PROMO.code, percent: PROMO.percent, ends: code.expires_at ? new Date(code.expires_at * 1000).toISOString() : null };
    }
  }
  return log;
}

/** Staging solo con claves de PRUEBA y producción solo con claves REALES (como ensure-cloudflare.mjs). Lanza si no coinciden. */
export function assertTargetMode(key, target, action = 'se opera') {
  const mode = keyMode(key);
  const wrong = target === 'staging' ? mode === 'live' : target === 'production' ? mode === 'test' : false;
  if (mode && wrong) throw new Error(`La clave de Stripe es de modo ${mode === 'live' ? 'REAL' : 'de PRUEBA'} y el destino es ${target}: no ${action}.`);
  return mode;
}

/** IDs de precio por nombre de variable del despliegue: { PRICE_CORE_MONTHLY: 'price_…', … } (solo los que existen). */
export async function runResolve({ key, target, fetchImpl = fetch }) {
  const mode = keyMode(key);
  if (!mode) return {};
  assertTargetMode(key, target, 'se resuelven precios');
  const found = await findPrices(stripeApi({ key, fetchImpl }));
  const out = {};
  for (const def of PLAN_DEFS) {
    for (const interval of INTERVALS) {
      const p = found[lookupKey(def.plan, interval)];
      if (!p) continue;
      checkPrice(p, def, interval); // un precio con otro importe no se publica como vigente
      out[envName(def.plan, interval)] = p.id;
    }
  }
  return out;
}

export function summaryMarkdown(log) {
  const lines = [`### Stripe (modo ${log.mode === 'test' ? 'PRUEBA' : 'REAL'})${log.dryRun ? ' — simulacro, no se creó nada' : ''}`, ''];
  const list = (title, items) => items.length && lines.push(`**${title}**`, ...items.map((i) => `- ${i}`), '');
  list('Creado', log.created);
  list('Se crearía', log.wouldCreate);
  list('Ya existía', log.reused);
  if (log.promo) {
    lines.push(
      '**Oferta Fundadores** (si quieres anunciarla en la web, pon estas 3 *variables* del entorno en GitHub y vuelve a desplegar):',
      '',
      `- \`LAUNCH_PROMO_CODE\` = \`${log.promo.code}\``,
      `- \`LAUNCH_PROMO_PERCENT\` = \`${log.promo.percent}\``,
      ...(log.promo.ends ? [`- \`LAUNCH_PROMO_ENDS\` = \`${log.promo.ends}\``] : []),
      '',
    );
  }
  lines.push('Los IDs de precio **no hace falta copiarlos**: el despliegue los busca en Stripe por su `lookup_key`.');
  return lines.join('\n');
}

async function main() {
  const [cmd, arg] = process.argv.slice(2);
  const key = process.env.STRIPE_SECRET_KEY;
  if (cmd === 'setup') {
    const target = (process.argv.find((a) => a.startsWith('--target=')) ?? '').slice(9) || undefined;
    assertTargetMode(key, target, 'se crea nada');
    const log = await runSetup({
      key,
      dryRun: process.argv.includes('--dry-run'),
      withPromo: !process.argv.includes('--no-promo'),
      allowLive: process.env.STRIPE_ALLOW_LIVE === 'yes' || target === 'production',
    });
    const md = summaryMarkdown(log);
    console.log(md);
    if (process.env.GITHUB_STEP_SUMMARY) (await import('node:fs')).appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${md}\n`);
  } else if (cmd === 'resolve') {
    const out = await runResolve({ key, target: arg });
    // Se escribe a $GITHUB_ENV: un valor con saltos de línea o `NOMBRE=valor` inyectaría variables de entorno en el resto del trabajo.
    // Solo se emiten nombres y ids con la forma exacta de Stripe; lo demás se descarta con un aviso.
    for (const [k, v] of Object.entries(out)) {
      if (/^PRICE_[A-Z]+_(MONTHLY|ANNUAL)$/.test(k) && /^price_[A-Za-z0-9]{8,64}$/.test(String(v))) console.log(`RESOLVED_${k}=${v}`);
      else console.error(`::warning::Se descartó un precio con forma no válida (${String(k).slice(0, 40)}).`);
    }
  } else {
    console.error('Uso: node scripts/stripe-setup.mjs <setup [--target=staging|production] [--dry-run] [--no-promo] | resolve [staging|production]>');
    process.exit(2);
  }
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main().catch((e) => {
    console.error(`::error::${e.message}`);
    process.exit(1);
  });
}
