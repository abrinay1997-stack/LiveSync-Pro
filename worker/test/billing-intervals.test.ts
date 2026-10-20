import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import Stripe from 'stripe';
import { call, createUser, sessionCookie, setup, teardown, type TestCtx } from './helpers';
import { handleStripeEvent } from '../src/routes/stripeWebhook';
import { priceForPlan, tierForPrice } from '../src/lib/stripe';
import type { UserRow } from '../src/env';

/**
 * Planes mensual y anual (2026-10): Pro, Partner y Corporativo se venden en los dos intervalos
 * (STRIPE_PRICE_<PLAN>_MONTHLY / _ANNUAL). Los precios anteriores (anuales de 97/199/499 USD,
 * STRIPE_PRICE_<PLAN>) ya no se venden pero siguen reconocidos: quien los paga conserva su plan.
 */
let t: TestCtx;
beforeAll(async () => {
  t = await setup({ STRIPE_SECRET_KEY: 'sk_test_dummy' });
});
afterAll(async () => teardown(t));

const reload = (id: string) => t.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>();
const periodEnd = Math.floor(Date.now() / 1000) + 30 * 86400;
const sub = (userId: string, price: string) =>
  ({
    id: `sub_${price}`,
    customer: `cus_${price}`,
    status: 'active',
    cancel_at_period_end: false,
    metadata: { supabase_user_id: userId },
    items: { data: [{ price: { id: price }, current_period_end: periodEnd }] },
  }) as unknown as Stripe.Subscription;

describe('precios por plan e intervalo', () => {
  it('cada plan tiene su precio mensual y anual; los anteriores no se venden', () => {
    expect(priceForPlan(t.env, 'core', 'month')).toBe('price_core_m');
    expect(priceForPlan(t.env, 'core', 'year')).toBe('price_core_y');
    expect(priceForPlan(t.env, 'partner', 'month')).toBe('price_partner_m');
    expect(priceForPlan(t.env, 'corporate', 'year')).toBe('price_corp_y');
    expect(priceForPlan({ ...t.env, STRIPE_PRICE_CORE_ANNUAL: undefined }, 'core', 'year')).toBeUndefined();
  });

  it('mensual, anual y anterior dan el mismo nivel; un precio ajeno no da acceso', () => {
    expect(tierForPrice(t.env, 'price_core_m')).toMatchObject({ tier: 'standard', role: 'member', name: 'Pro mensual', known: true });
    expect(tierForPrice(t.env, 'price_core_y')).toMatchObject({ name: 'Pro anual', known: true });
    expect(tierForPrice(t.env, 'price_core')).toMatchObject({ name: 'Core Anual', known: true });
    expect(tierForPrice(t.env, 'price_partner_m')).toMatchObject({ tier: 'standard', name: 'Partner Estándar mensual' });
    for (const p of ['price_corp_m', 'price_corp_y', 'price_corp']) {
      expect(tierForPrice(t.env, p)).toMatchObject({ tier: 'corporate', role: 'owner', known: true });
    }
    expect(tierForPrice(t.env, 'price_otro').known).toBe(false);
    expect(tierForPrice(t.env, undefined).known).toBe(false);
  });

  it('un precio sin configurar (cadena vacía o ausente) nunca coincide', () => {
    const env = { ...t.env, STRIPE_PRICE_CORPORATE_MONTHLY: '', STRIPE_PRICE_CORPORATE_ANNUAL: undefined };
    expect(tierForPrice(env, '').known).toBe(false);
    expect(tierForPrice(env, undefined).known).toBe(false);
  });
});

describe('webhook con los precios nuevos', () => {
  it('Corporativo mensual activa el nivel corporativo con rol owner', async () => {
    const u = await createUser(t);
    const s = sub(u.id, 'price_corp_m');
    await handleStripeEvent(t.env, { subscriptions: { retrieve: async () => s } } as unknown as Stripe, {
      id: 'evt_int_1',
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_int_1', subscription: s.id, customer: s.customer, amount_total: 9900, metadata: {} } },
    } as unknown as Stripe.Event);
    const f = (await reload(u.id))!;
    expect(f.subscription_status).toBe('active');
    expect(f.subscription_tier).toBe('corporate');
    expect(f.role).toBe('owner');
    expect(f.stripe_price_id).toBe('price_corp_m');
  });

  it('un cliente con el precio anterior conserva el plan al renovar', async () => {
    const u = await createUser(t, { subscription_status: 'active', stripe_customer_id: 'cus_price_core' });
    await handleStripeEvent(t.env, {} as Stripe, {
      id: 'evt_int_2',
      type: 'customer.subscription.updated',
      data: { object: sub(u.id, 'price_core') },
    } as unknown as Stripe.Event);
    const f = (await reload(u.id))!;
    expect(f.subscription_status).toBe('active');
    expect(f.stripe_price_id).toBe('price_core');
  });
});

describe('checkout', () => {
  it('intervalo inválido → 400', async () => {
    const u = await createUser(t);
    const res = await call(t, 'POST', '/api/billing/checkout', { cookie: await sessionCookie(t, u), body: { plan: 'core', interval: 'week' } });
    expect(res.status).toBe(400);
    expect((await res.json<any>()).error.code).toBe('VALIDATION');
  });

  it('intervalo sin precio configurado → PRICE_NOT_CONFIGURED (no cobra un precio anterior)', async () => {
    const t2 = await setup({ STRIPE_SECRET_KEY: 'sk_test_dummy', STRIPE_PRICE_CORE_MONTHLY: undefined });
    try {
      const u = await createUser(t2);
      const res = await call(t2, 'POST', '/api/billing/checkout', { cookie: await sessionCookie(t2, u), body: { plan: 'core', interval: 'month' } });
      expect(res.status).toBe(400);
      const err = (await res.json<any>()).error;
      expect(err.code).toBe('PRICE_NOT_CONFIGURED');
      expect(err.message).toContain('mensual');
    } finally {
      await teardown(t2);
    }
  });
});
