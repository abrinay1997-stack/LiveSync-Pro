import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { requireUser } from '../lib/session';
import { badRequest, isRecord, readJson } from '../lib/http';
import { INTERVALS, PLANS, priceForPlan, stripeClient, type BillingInterval, type PlanKey } from '../lib/stripe';
import { enforceRateLimit } from '../lib/rateLimit';
import { audit } from '../lib/audit';

/**
 * Pagos. A diferencia de las Edge Functions legadas, el usuario SIEMPRE sale de la sesión:
 * nunca se acepta userId/email del cliente (corrige IDOR S2/S3 de docs/SEGURIDAD.md).
 */
export const billingRoutes = new Hono<AppEnv>()
  .post('/checkout', async (c) => {
    const user = requireUser(c);
    await enforceRateLimit(c.env.DB, `checkout:${user.id}`, 20, 3600);
    const body = await readJson(c, 2_000);
    const plan = isRecord(body) ? (body.plan as PlanKey) : undefined;
    if (!plan || !PLANS.includes(plan)) throw badRequest('VALIDATION', 'Plan inválido');
    // Sin intervalo (clientes anteriores): anual.
    const interval = (isRecord(body) && body.interval !== undefined ? body.interval : 'year') as BillingInterval;
    if (!INTERVALS.includes(interval)) throw badRequest('VALIDATION', 'Intervalo inválido (month o year)');
    const priceId = priceForPlan(c.env, plan, interval);
    if (!priceId) {
      const name = { core: 'Pro', partner: 'Partner', corporate: 'Corporativo PRO' }[plan];
      throw badRequest(
        'PRICE_NOT_CONFIGURED',
        `El pago ${interval === 'month' ? 'mensual' : 'anual'} del plan ${name} aún no está disponible. Prueba el otro periodo o escribe a soporte.`,
      );
    }

    const stripe = stripeClient(c.env);
    let customerId = user.stripe_customer_id;
    if (!customerId) {
      const customer = await stripe.customers.create(
        { email: user.email, metadata: { livesync_user_id: user.id, supabase_user_id: user.id } },
        { idempotencyKey: `customer-${user.id}` },
      );
      customerId = customer.id;
      await c.env.DB.prepare(
        `UPDATE users SET stripe_customer_id = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
      )
        .bind(customerId, user.id)
        .run();
    }
    const origin = new URL(c.req.url).origin;
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/?checkout=success`,
      cancel_url: `${origin}/?checkout=cancelled`,
      client_reference_id: user.id,
      subscription_data: { metadata: { livesync_user_id: user.id, supabase_user_id: user.id } },
      allow_promotion_codes: true,
      billing_address_collection: 'auto',
      customer_update: { address: 'auto', name: 'auto' },
    });
    await audit(c.env.DB, user.id, 'billing.checkout_started', session.id, { plan, interval });
    return c.json({ url: session.url });
  })

  .post('/portal', async (c) => {
    const user = requireUser(c);
    await enforceRateLimit(c.env.DB, `portal:${user.id}`, 20, 3600);
    if (!user.stripe_customer_id) {
      throw badRequest('NO_STRIPE_CUSTOMER', 'No tienes una suscripción gestionada por Stripe');
    }
    const stripe = stripeClient(c.env);
    const session = await stripe.billingPortal.sessions.create({
      customer: user.stripe_customer_id,
      return_url: new URL(c.req.url).origin,
    });
    return c.json({ url: session.url });
  });
