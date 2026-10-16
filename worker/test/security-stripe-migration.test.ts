/**
 * Auditoría de seguridad 2026-10-16 — webhook Stripe con precio desconocido y migración de licencias.
 * Estos tests expresan el comportamiento SEGURO esperado: fallan mientras la vulnerabilidad exista.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type Stripe from 'stripe';
import { call, createUser, sessionCookie, setup, teardown, type TestCtx } from './helpers';
import { handleStripeEvent } from '../src/routes/stripeWebhook';
import { convertExport, type SupabaseExport } from '../scripts/supabase-to-d1';
import type { UserRow } from '../src/env';

let t: TestCtx;
beforeAll(async () => {
  t = await setup({ STRIPE_SECRET_KEY: 'sk_test_dummy', STRIPE_WEBHOOK_SECRET: 'whsec_x' });
});
afterAll(async () => teardown(t));

const reload = (id: string) => t.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>();

describe('SEC: webhook Stripe — precio que no es de LiveSync', () => {
  it('una suscripción a un precio desconocido no debe otorgar acceso', async () => {
    // Camino real: la Edge Function legada `stripe-checkout` (viva hasta 30 días tras el corte) acepta
    // `priceId` y `userId` arbitrarios del body, y este webhook honra `metadata.supabase_user_id`.
    const u = await createUser(t);
    const sub = {
      id: 'sub_cheap',
      customer: 'cus_cheap',
      status: 'active',
      cancel_at_period_end: false,
      metadata: { supabase_user_id: u.id },
      items: { data: [{ price: { id: 'price_otro_producto_1usd' }, current_period_end: Math.floor(Date.now() / 1000) + 365 * 86400 }] },
    } as unknown as Stripe.Subscription;
    await handleStripeEvent(t.env, { subscriptions: { retrieve: async () => sub } } as unknown as Stripe, {
      id: 'evt_sec_unknown',
      type: 'checkout.session.completed',
      data: { object: { id: 'cs_x', subscription: 'sub_cheap', customer: 'cus_cheap', amount_total: 100, metadata: {} } },
    } as unknown as Stripe.Event);
    const me = (await (await call(t, 'GET', '/api/auth/me', { cookie: await sessionCookie(t, (await reload(u.id))!) })).json<any>()).user;
    expect(me.subscription_tier).toBe('standard'); // (esto sí está cubierto)
    expect(me.has_access).toBe(false); // esperado (seguro)
  });
});

describe('SEC: migración Supabase → D1 conserva licencias autoasignadas (S1)', () => {
  it('un perfil con licencia sin respaldo (sin Stripe, sin canje) debe al menos marcarse para revisión', () => {
    const FORGED = 'cccccccc-0000-4000-8000-000000000001';
    const data: SupabaseExport = {
      format: 'livesync-supabase-export/v1',
      users: [
        {
          id: FORGED,
          email: 'forjado@example.com',
          google_sub: 'g-forged',
          has_profile: true,
          // Lo que permitía la RLS "Users can update own profile" (S1):
          subscription_status: 'active',
          subscription_tier: 'corporate',
          subscription_end_date: '2099-12-31T00:00:00Z',
          payment_method: 'stripe',
          role: 'owner',
          team_id: null,
          stripe_subscription_id: null,
          created_at: '2026-05-01T00:00:00Z',
        },
      ],
      teams: [],
      projects: [],
      license_keys: [],
      subscription_events: [],
    };
    const { statements, summary } = convertExport(data);
    const ins = statements.find((s) => s.includes(FORGED))!;
    expect(ins).toContain("'active'");
    expect(ins).toContain("'corporate'");
    expect(ins).toContain('2099-12-31');
    // Esperado (seguro): no se importa como licencia válida sin respaldo, o al menos se advierte.
    expect(summary.warnings.some((w) => w.includes(FORGED))).toBe(true);
  });
});
