/**
 * worker/scripts/stripe-setup.mjs con una API de Stripe SIMULADA en memoria (no hay red): idempotencia, importes iguales a los de la
 * web (lib/plan.ts), nada de modificar precios existentes, claves de prueba/real, y resolución de IDs para el despliegue.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
// @ts-expect-error — módulo .mjs sin tipos
import { PLAN_DEFS, PROMO, assertTargetMode, envName, keyMode, lookupKey, runResolve, runSetup, summaryMarkdown } from '../scripts/stripe-setup.mjs';

type Row = Record<string, any>;

/** Stripe mínimo: productos, precios (con lookup_key), cupones y códigos promocionales. */
function fakeStripe(seed: { prices?: Row[] } = {}) {
  const products: Row[] = [];
  const prices: Row[] = [...(seed.prices ?? [])];
  const coupons: Row[] = [];
  const promos: Row[] = [];
  const calls: { method: string; path: string; params: URLSearchParams }[] = [];
  let n = 0;
  const id = (p: string) => `${p}_${String(++n).padStart(4, '0')}`;
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

  const fetchImpl = async (url: string, init: RequestInit) => {
    const u = new URL(url);
    const path = u.pathname.replace('/v1', '');
    const method = init.method ?? 'GET';
    const params = method === 'GET' ? u.searchParams : new URLSearchParams(String(init.body ?? ''));
    calls.push({ method, path, params });
    if (!/^Bearer (sk|rk)_(test|live)_/.test(String((init.headers as any)?.Authorization))) return json(401, { error: { message: 'sin clave' } });

    if (method === 'GET' && path === '/products') return json(200, { data: products });
    if (method === 'POST' && path === '/products') {
      const p = { id: id('prod'), name: params.get('name'), metadata: { livesync_plan: params.get('metadata[livesync_plan]') } };
      products.push(p);
      return json(200, p);
    }
    if (method === 'GET' && path === '/prices') {
      const keys = params.getAll('lookup_keys[]');
      return json(200, { data: prices.filter((p) => keys.includes(p.lookup_key)) });
    }
    if (method === 'POST' && path === '/prices') {
      const p = { id: id('price'), lookup_key: params.get('lookup_key'), unit_amount: Number(params.get('unit_amount')), currency: params.get('currency'), recurring: { interval: params.get('recurring[interval]') }, product: params.get('product') };
      prices.push(p);
      return json(200, p);
    }
    if (method === 'GET' && path.startsWith('/coupons/')) {
      const c = coupons.find((x) => x.id === path.split('/')[2]);
      return c ? json(200, c) : json(404, { error: { message: 'No such coupon', code: 'resource_missing' } });
    }
    if (method === 'POST' && path === '/coupons') {
      const c = { id: params.get('id'), percent_off: Number(params.get('percent_off')), duration: params.get('duration') };
      coupons.push(c);
      return json(200, c);
    }
    if (method === 'GET' && path === '/promotion_codes') return json(200, { data: promos.filter((p) => p.code === params.get('code')) });
    if (method === 'POST' && path === '/promotion_codes') {
      const p = { id: id('promo'), code: params.get('code'), coupon: { id: params.get('coupon') }, max_redemptions: Number(params.get('max_redemptions')), expires_at: Number(params.get('expires_at')) };
      promos.push(p);
      return json(200, p);
    }
    return json(400, { error: { message: `ruta no simulada ${method} ${path}` } });
  };
  return { fetchImpl: fetchImpl as unknown as typeof fetch, products, prices, coupons, promos, calls };
}

const KEY = 'sk_test_abc123';
const writes = (s: ReturnType<typeof fakeStripe>) => s.calls.filter((c) => c.method !== 'GET');

// lib/plan.ts (la fuente de los importes de la web) arrastra tipos del navegador: se lee como texto en vez de importarlo.
const PLAN_PRICES = (() => {
  const src = readFileSync(join(__dirname, '..', '..', 'lib', 'plan.ts'), 'utf8');
  const block = /export const PLAN_PRICES[^=]*=\s*\{([\s\S]*?)\n\};/.exec(src)?.[1] ?? '';
  const out: Record<string, { month: number; year: number }> = {};
  for (const m of block.matchAll(/(\w+):\s*\{[^}]*month:\s*(\d+),\s*year:\s*(\d+)/g)) out[m[1]] = { month: Number(m[2]), year: Number(m[3]) };
  return out;
})();

describe('importes: los mismos que la web (lib/plan.ts)', () => {
  it('se pudo leer la tabla de precios de la web (3 planes)', () => {
    expect(Object.keys(PLAN_PRICES).sort()).toEqual(['core', 'corporate', 'partner']);
  });

  it('cada precio de Stripe coincide con PLAN_PRICES, en céntimos', () => {
    for (const d of PLAN_DEFS) {
      const web = PLAN_PRICES[d.plan as keyof typeof PLAN_PRICES];
      expect(d.month, `${d.plan} mensual`).toBe(web.month * 100);
      expect(d.year, `${d.plan} anual`).toBe(web.year * 100);
    }
    expect(PLAN_DEFS.map((d: any) => d.plan).sort()).toEqual(Object.keys(PLAN_PRICES).sort());
  });
  it('los nombres de variable son los que entiende el despliegue', () => {
    expect(envName('core', 'month')).toBe('PRICE_CORE_MONTHLY');
    expect(envName('corporate', 'year')).toBe('PRICE_CORPORATE_ANNUAL');
    expect(lookupKey('partner', 'year')).toBe('livesync_partner_year');
  });
});

describe('setup', () => {
  it('crea 3 productos, 6 precios con su lookup_key y la oferta, con los importes correctos', async () => {
    const s = fakeStripe();
    const now = Date.UTC(2026, 10, 29);
    const log = await runSetup({ key: KEY, fetchImpl: s.fetchImpl, now });
    expect(s.products).toHaveLength(3);
    expect(s.prices).toHaveLength(6);
    for (const d of PLAN_DEFS) {
      for (const i of ['month', 'year']) {
        const p = s.prices.find((x) => x.lookup_key === lookupKey(d.plan, i))!;
        expect(p, `${d.plan} ${i}`).toBeTruthy();
        expect(p).toMatchObject({ unit_amount: d[i], currency: 'usd', recurring: { interval: i } });
        expect(log.prices[d.plan][i]).toBe(p.id);
      }
    }
    expect(s.coupons).toEqual([{ id: PROMO.couponId, percent_off: 30, duration: 'forever' }]);
    expect(s.promos[0]).toMatchObject({ code: 'FUNDADORES', max_redemptions: 100, expires_at: Math.floor(now / 1000) + 60 * 86400 });
    expect(log.promo).toMatchObject({ code: 'FUNDADORES', percent: 30, ends: new Date(Date.UTC(2027, 0, 28)).toISOString() });
  });

  it('es IDEMPOTENTE: la segunda vez no crea nada y devuelve los mismos IDs', async () => {
    const s = fakeStripe();
    const first = await runSetup({ key: KEY, fetchImpl: s.fetchImpl });
    const before = writes(s).length;
    const second = await runSetup({ key: KEY, fetchImpl: s.fetchImpl });
    expect(writes(s).length).toBe(before);
    expect(second.created).toEqual([]);
    expect(second.prices).toEqual(first.prices);
    expect(s.prices).toHaveLength(6);
  });

  it('--dry-run solo lee: no escribe nada y dice qué crearía', async () => {
    const s = fakeStripe();
    const log = await runSetup({ key: KEY, fetchImpl: s.fetchImpl, dryRun: true });
    expect(writes(s)).toEqual([]);
    expect(log.created).toEqual([]);
    expect(log.wouldCreate.length).toBeGreaterThanOrEqual(9); // 3 productos + 6 precios (+ oferta)
    expect(summaryMarkdown(log)).toMatch(/simulacro, no se creó nada/);
  });

  it('--no-promo no toca cupones ni códigos', async () => {
    const s = fakeStripe();
    await runSetup({ key: KEY, fetchImpl: s.fetchImpl, withPromo: false });
    expect(s.coupons).toHaveLength(0);
    expect(s.calls.some((c) => c.path.includes('coupon') || c.path.includes('promotion'))).toBe(false);
  });

  it('un precio existente con OTRO importe detiene el proceso y no modifica nada', async () => {
    const wrong = { id: 'price_viejo', lookup_key: lookupKey('core', 'month'), unit_amount: 1500, currency: 'usd', recurring: { interval: 'month' } };
    const s = fakeStripe({ prices: [wrong] });
    await expect(runSetup({ key: KEY, fetchImpl: s.fetchImpl })).rejects.toThrow(/livesync_core_month.*no coincide.*lib\/plan\.ts/s);
    expect(writes(s).filter((c) => c.path === '/prices')).toHaveLength(0);
    expect(s.prices).toEqual([wrong]);
  });

  it('claves: sin clave o con formato raro → error; clave REAL → rechazada salvo autorización explícita', async () => {
    const s = fakeStripe();
    await expect(runSetup({ key: undefined as never, fetchImpl: s.fetchImpl })).rejects.toThrow(/falta o no tiene el formato/);
    await expect(runSetup({ key: 'pk_test_publica', fetchImpl: s.fetchImpl })).rejects.toThrow(/formato/);
    await expect(runSetup({ key: 'sk_live_xyz', fetchImpl: s.fetchImpl })).rejects.toThrow(/REAL/);
    expect(s.calls).toHaveLength(0); // ni una llamada con una clave rechazada
    await expect(runSetup({ key: 'sk_live_xyz', fetchImpl: s.fetchImpl, allowLive: true })).resolves.toMatchObject({ mode: 'live' });
    expect(keyMode('rk_test_1')).toBe('test');
  });

  it('un error de Stripe (401) se propaga con su mensaje', async () => {
    await expect(runSetup({ key: KEY, fetchImpl: (async () => new Response(JSON.stringify({ error: { message: 'Invalid API Key provided' } }), { status: 401 })) as unknown as typeof fetch })).rejects.toThrow(/Invalid API Key/);
  });
});

describe('resolve (despliegue)', () => {
  it('devuelve el ID de cada precio con el nombre de variable del despliegue', async () => {
    const s = fakeStripe();
    await runSetup({ key: KEY, fetchImpl: s.fetchImpl });
    const out = await runResolve({ key: KEY, target: 'staging', fetchImpl: s.fetchImpl });
    expect(Object.keys(out).sort()).toEqual(['PRICE_CORE_ANNUAL', 'PRICE_CORE_MONTHLY', 'PRICE_CORPORATE_ANNUAL', 'PRICE_CORPORATE_MONTHLY', 'PRICE_PARTNER_ANNUAL', 'PRICE_PARTNER_MONTHLY']);
    expect(out.PRICE_CORE_MONTHLY).toBe(s.prices.find((p) => p.lookup_key === 'livesync_core_month')!.id);
    expect(Object.values(out).every((v) => /^price_/.test(v as string))).toBe(true);
  });

  it('solo los que existen; sin clave → nada', async () => {
    const s = fakeStripe({ prices: [{ id: 'price_x1', lookup_key: lookupKey('core', 'month'), unit_amount: 2000, currency: 'usd', recurring: { interval: 'month' } }] });
    expect(await runResolve({ key: KEY, target: 'staging', fetchImpl: s.fetchImpl })).toEqual({ PRICE_CORE_MONTHLY: 'price_x1' });
    expect(await runResolve({ key: '', target: 'staging', fetchImpl: s.fetchImpl })).toEqual({});
  });

  it('modo equivocado: staging rechaza claves reales y producción rechaza claves de prueba (no se llama a Stripe)', async () => {
    const s = fakeStripe();
    await expect(runResolve({ key: 'sk_live_1', target: 'staging', fetchImpl: s.fetchImpl })).rejects.toThrow(/REAL.*staging/);
    await expect(runResolve({ key: 'sk_test_1', target: 'production', fetchImpl: s.fetchImpl })).rejects.toThrow(/PRUEBA.*production/);
    expect(s.calls).toHaveLength(0);
  });

  it('assertTargetMode (también para `setup --target`): staging ↔ prueba, producción ↔ real', () => {
    expect(() => assertTargetMode('sk_live_1', 'staging')).toThrow(/REAL.*staging/);
    expect(() => assertTargetMode('sk_test_1', 'production')).toThrow(/PRUEBA.*production/);
    expect(assertTargetMode('sk_test_1', 'staging')).toBe('test');
    expect(assertTargetMode('sk_live_1', 'production')).toBe('live');
    expect(assertTargetMode('sk_live_1', undefined)).toBe('live'); // sin destino no se comprueba (runSetup ya exige autorización)
  });

  it('un precio con otro importe NO se publica como vigente (error)', async () => {
    const s = fakeStripe({ prices: [{ id: 'price_malo', lookup_key: lookupKey('partner', 'year'), unit_amount: 1, currency: 'usd', recurring: { interval: 'year' } }] });
    await expect(runResolve({ key: KEY, target: 'staging', fetchImpl: s.fetchImpl })).rejects.toThrow(/no coincide/);
  });
});

describe('endurecimiento del cupón y de la salida (auditoría 10-dic, B7)', () => {
  it('un cupón FUNDADORES30 existente con OTRO porcentaje NO se reutiliza como 30 %: se detiene sin escribir', async () => {
    const s = fakeStripe();
    s.coupons.push({ id: PROMO.couponId, percent_off: 100, duration: 'forever' } as any);
    await expect(runSetup({ key: KEY, dryRun: false, withPromo: true, allowLive: false, fetchImpl: s.fetchImpl, now: 1_700_000_000_000 } as any)).rejects.toThrow(/no es de 30 %/);
    expect(s.promos).toHaveLength(0);
  });

  it('un código FUNDADORES que apunta a OTRO cupón no se reutiliza', async () => {
    const s = fakeStripe();
    s.coupons.push({ id: PROMO.couponId, percent_off: 30, duration: 'forever' } as any);
    s.promos.push({ id: 'promo_x', code: PROMO.code, coupon: { id: 'OTRO_CUPON' }, expires_at: 0 } as any);
    await expect(runSetup({ key: KEY, dryRun: false, withPromo: true, allowLive: false, fetchImpl: s.fetchImpl, now: 1_700_000_000_000 } as any)).rejects.toThrow(/apunta a otro cupón/);
  });
});

