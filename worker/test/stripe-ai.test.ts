import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import Stripe from 'stripe';
import { call, createUser, isoDaysFromNow, sessionCookie, setup, teardown, type TestCtx } from './helpers';
import { museStream, stubFetch, withMuse } from './aiHelpers';
import { handleStripeEvent } from '../src/routes/stripeWebhook';
import { parseConversation } from '../src/routes/ai';
import { costMicroUsd } from '../src/ai/pricing';
import type { UserRow } from '../src/env';

const WEBHOOK_SECRET = 'whsec_test_secret';
let t: TestCtx;
beforeAll(async () => {
  t = await setup({ STRIPE_SECRET_KEY: 'sk_test_dummy', STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET });
});
afterAll(async () => teardown(t));
afterEach(() => vi.unstubAllGlobals());

const reload = (id: string) => t.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>();
const periodEnd = Math.floor(Date.now() / 1000) + 365 * 86400;

function fakeStripe(sub: Partial<Stripe.Subscription>): Stripe {
  return { subscriptions: { retrieve: async () => sub } } as unknown as Stripe;
}
function subscription(userId: string, price: string, extra: Partial<Stripe.Subscription> = {}): Stripe.Subscription {
  return {
    id: 'sub_123',
    customer: 'cus_123',
    status: 'active',
    cancel_at_period_end: false,
    metadata: { supabase_user_id: userId },
    items: { data: [{ price: { id: price }, current_period_end: periodEnd }] },
    ...extra,
  } as unknown as Stripe.Subscription;
}

describe('webhook Stripe', () => {
  it('rechaza firma inválida o ausente', async () => {
    expect((await call(t, 'POST', '/api/stripe/webhook', { body: '{}', origin: null })).status).toBe(400);
    const bad = await call(t, 'POST', '/api/stripe/webhook', { body: '{}', origin: null, headers: { 'stripe-signature': 't=1,v1=abc' } });
    expect(bad.status).toBe(400);
  });

  it('firma válida se procesa una sola vez (idempotencia)', async () => {
    const payload = JSON.stringify({ id: 'evt_dup_1', object: 'event', type: 'customer.created', data: { object: {} } });
    const header = Stripe.webhooks.generateTestHeaderString({ payload, secret: WEBHOOK_SECRET });
    const r1 = await call(t, 'POST', '/api/stripe/webhook', { body: payload, origin: null, headers: { 'stripe-signature': header } });
    expect(await r1.json()).toEqual({ received: true });
    const r2 = await call(t, 'POST', '/api/stripe/webhook', { body: payload, origin: null, headers: { 'stripe-signature': header } });
    expect(await r2.json()).toEqual({ received: true, duplicate: true });
  });

  it('checkout completado activa el plan corporativo con rol owner', async () => {
    const u = await createUser(t);
    const sub = subscription(u.id, 'price_corp');
    await handleStripeEvent(t.env, fakeStripe(sub), {
      id: 'evt_c1',
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_1', subscription: 'sub_123', customer: 'cus_123', amount_total: 49900, metadata: {} } },
    } as unknown as Stripe.Event);
    const f = (await reload(u.id))!;
    expect(f.subscription_status).toBe('active');
    expect(f.subscription_tier).toBe('corporate');
    expect(f.role).toBe('owner');
    expect(f.stripe_customer_id).toBe('cus_123');
    expect(Math.abs(Date.parse(f.subscription_end_date!) / 1000 - periodEnd)).toBeLessThan(2);
    const ev = await t.env.DB.prepare('SELECT * FROM subscription_events WHERE user_id = ?').bind(u.id).first<any>();
    expect(ev.event_type).toBe('created');
  });

  it('precio desconocido nunca otorga nivel corporativo', async () => {
    const u = await createUser(t);
    await handleStripeEvent(t.env, fakeStripe(subscription(u.id, 'price_malicioso')), {
      id: 'evt_c2',
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_2', subscription: 'sub_123', customer: 'cus_999', metadata: {} } },
    } as unknown as Stripe.Event);
    expect((await reload(u.id))!.subscription_tier).toBe('standard');
  });

  it('baja de suscripción expira al usuario, salvo partner', async () => {
    const u = await createUser(t, { subscription_status: 'active', stripe_customer_id: 'cus_del', subscription_end_date: isoDaysFromNow(10) });
    await handleStripeEvent(t.env, fakeStripe({}), {
      id: 'evt_d1',
      type: 'customer.subscription.deleted',
      data: { object: subscription(u.id, 'price_core', { customer: 'cus_del' }) },
    } as unknown as Stripe.Event);
    expect((await reload(u.id))!.subscription_status).toBe('expired');

    const p = await createUser(t, { subscription_status: 'partner', stripe_customer_id: 'cus_partner' });
    await handleStripeEvent(t.env, fakeStripe({}), {
      id: 'evt_d2',
      type: 'customer.subscription.deleted',
      data: { object: subscription(p.id, 'price_core', { customer: 'cus_partner' }) },
    } as unknown as Stripe.Event);
    expect((await reload(p.id))!.subscription_status).toBe('partner');
  });

  it('pago atrasado marca past_due (sin acceso)', async () => {
    const u = await createUser(t, { subscription_status: 'active', stripe_customer_id: 'cus_pd', subscription_end_date: isoDaysFromNow(10) });
    await handleStripeEvent(t.env, fakeStripe({}), {
      id: 'evt_u1',
      type: 'customer.subscription.updated',
      data: { object: subscription(u.id, 'price_core', { customer: 'cus_pd', status: 'past_due' }) },
    } as unknown as Stripe.Event);
    const me = await (await call(t, 'GET', '/api/auth/me', { cookie: await sessionCookie(t, (await reload(u.id))!) })).json<any>();
    expect(me.user.subscription_status).toBe('past_due');
    expect(me.user.has_access).toBe(false);
  });
});

describe('billing', () => {
  it('portal sin cliente Stripe → 400 (y nunca acepta userId del cliente)', async () => {
    const u = await createUser(t, { subscription_status: 'active' });
    const res = await call(t, 'POST', '/api/billing/portal', { cookie: await sessionCookie(t, u), body: { userId: 'otro' } });
    expect(res.status).toBe(400);
    expect((await res.json<any>()).error.code).toBe('NO_STRIPE_CUSTOMER');
  });
  it('checkout con plan inválido → 400', async () => {
    const u = await createUser(t);
    expect((await call(t, 'POST', '/api/billing/checkout', { cookie: await sessionCookie(t, u), body: { plan: 'gratis' } })).status).toBe(400);
  });
});

describe('IA', () => {
  it('valida la conversación', () => {
    expect(() => parseConversation({ messages: [] })).toThrow();
    expect(() => parseConversation({ messages: [{ role: 'system', content: 'x' }] })).toThrow();
    expect(() => parseConversation({ messages: [{ role: 'assistant', content: 'hola' }] })).toThrow();
    expect(() => parseConversation({ messages: [{ role: 'user', content: 'x'.repeat(130_000) }] })).toThrow();
    expect(parseConversation({ messages: [{ role: 'user', content: 'hola' }] }).messages).toHaveLength(1);
    // Cambio de diseño 2026-10-21: el servidor decide el proveedor; cualquier `provider` del cuerpo se ignora.
    const parsed = parseConversation({ provider: 'anthropic', messages: [{ role: 'user', content: 'hola' }] });
    expect(parsed).not.toHaveProperty('provider');
    expect(() => parseConversation({ provider: 'cualquier-cosa', messages: [{ role: 'user', content: 'hola' }] })).not.toThrow();
  });

  it('costo: Opus 5.5 a $4/$20 por millón', () => {
    expect(costMicroUsd('claude-opus-5-5', { inputTokens: 1_000_000, outputTokens: 0 })).toBe(4_000_000);
    expect(costMicroUsd('claude-opus-5-5', { inputTokens: 0, outputTokens: 1000 })).toBe(20_000);
  });

  it('sin proveedor configurado → 503 (plan Gratis y de pago; las preguntas de bienvenida no se consumen)', async () => {
    const trial = await createUser(t);
    const r1 = await call(t, 'POST', '/api/ai/chat', { cookie: await sessionCookie(t, trial), body: { messages: [{ role: 'user', content: 'hola' }] } });
    expect(r1.status).toBe(503);
    expect((await r1.json<any>()).error).toEqual({ code: 'AI_NOT_CONFIGURED', message: 'El asistente de IA no está disponible en este momento.' });
    const u = await createUser(t, { subscription_status: 'active', subscription_end_date: isoDaysFromNow(5) });
    const r2 = await call(t, 'POST', '/api/ai/chat', { cookie: await sessionCookie(t, u), body: { messages: [{ role: 'user', content: 'hola' }] } });
    expect(r2.status).toBe(503);
  });

  it('presupuesto diario agotado → 429', async () => {
    const t2 = { ...t, env: withMuse(t) };
    const u = await createUser(t, { subscription_status: 'active', subscription_end_date: isoDaysFromNow(5) });
    await t.env.DB.prepare('INSERT INTO ai_usage (user_id, provider, model, cost_micro_usd) VALUES (?, ?, ?, ?)').bind(u.id, 'muse', 'm', 600_000).run();
    const r = await call(t2, 'POST', '/api/ai/chat', { cookie: await sessionCookie(t, u), body: { messages: [{ role: 'user', content: 'hola' }] } });
    expect(r.status).toBe(429);
    expect((await r.json<any>()).error.code).toBe('AI_BUDGET_EXCEEDED');
  });

  it('streaming SSE registra uso y costo; el system prompt va primero y el contexto del proyecto en el último mensaje', async () => {
    const { calls } = stubFetch(() => museStream(['El delay ', 'es 58 ms.'], { prompt_tokens: 1000, completion_tokens: 20 }));
    const t2 = { ...t, env: withMuse(t) };
    const u = await createUser(t, { subscription_status: 'active', subscription_end_date: isoDaysFromNow(5) });
    const res = await call(t2, 'POST', '/api/ai/chat', {
      cookie: await sessionCookie(t, u),
      body: { messages: [{ role: 'user', content: '¿Qué delay pongo a la torre a 20 m?' }], context: { towers: [{ distance: 20 }] } },
    });
    expect(res.headers.get('content-type')).toContain('text/event-stream');
    const text = await res.text();
    await Promise.all(t.waits);
    expect(text).toContain('"type":"delta","text":"El delay "');
    expect(text).toContain('"type":"done"');
    const sent = calls[0].body.messages;
    expect(sent[0].role).toBe('system');
    expect(sent.at(-1).content).toContain('<project_context>');
    const usage = await t.env.DB.prepare('SELECT * FROM ai_usage WHERE user_id = ?').bind(u.id).first<any>();
    expect(usage.input_tokens).toBe(1000);
    expect(usage.cost_micro_usd).toBeGreaterThan(0);
  });
});

describe('base de conocimiento (BM25)', async () => {
  const { buildIndex, searchKnowledge, tokenize, knowledgeBlock } = await import('../src/ai/knowledge');
  const idx = buildIndex([
    { id: 'a', source: 'ciencia', title: 'Absorción atmosférica ISO 9613-1', text: 'La absorción del aire depende de la humedad relativa y la temperatura; crece con la frecuencia.', url: null, citation: 'ISO 9613-1:1993' },
    { id: 'b', source: 'manual', title: 'Delay towers', text: 'Las torres de delay se alinean con el sistema principal sumando la precedencia.', url: 'https://manual.livesyncpro.com/#towers', citation: 'Manual' },
    { id: 'c', source: 'ciencia', title: 'Subwoofers cardioides', text: 'Un arreglo cardioide cancela la energía trasera mediante delay y polaridad.', url: null, citation: null },
  ]);
  it('normaliza acentos y plurales', () => {
    expect(tokenize('Absorción ATMOSFÉRICA de las Torres')).toEqual(['absorcion', 'atmosferica', 'torr']);
  });
  it('recupera el documento pertinente primero', () => {
    expect(searchKnowledge('¿cuánta absorción del aire con humedad alta?', 3, 0, idx)[0].id).toBe('a');
    expect(searchKnowledge('alinear torres de delay', 3, 0, idx)[0].id).toBe('b');
    expect(searchKnowledge('xyz qwerty', 3, 0, idx)).toHaveLength(0);
  });
  it('el bloque cita la fuente', () => {
    const block = knowledgeBlock(searchKnowledge('cardioide trasera', 1, 0, idx))!;
    expect(block).toContain('<knowledge>');
    expect(block).toContain('Subwoofers cardioides');
  });
  it('el corpus empaquetado responde preguntas del manual', () => {
    expect(searchKnowledge('cómo crear un equipo corporativo', 3).length).toBeGreaterThan(0);
  });
  it('las citas enlazan a la plataforma unificada (/manual/#id, /ciencia/#id) y conservan la fuente original', async () => {
    const corpus = (await import('../knowledge/corpus.json')).default as Array<{ source: string; url: string | null; source_url?: string | null }>;
    for (const d of corpus) {
      expect(d.url).toMatch(d.source === 'manual' ? /^\/manual\/#[\w-]+$/ : /^\/ciencia\/#[\w%-]+$/);
    }
    expect(corpus.some((d) => d.source === 'ciencia' && /^https:\/\//.test(d.source_url ?? ''))).toBe(true);
    expect(corpus.every((d) => !d.source_url || d.source_url.startsWith('https://'))).toBe(true);
    const hit = searchKnowledge('absorción atmosférica humedad ISO 9613', 5).find((h) => h.source === 'ciencia' && h.source_url);
    if (hit) expect(knowledgeBlock([hit])).toContain(hit.source_url!);
  });
});
