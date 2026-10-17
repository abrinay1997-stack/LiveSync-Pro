import { Hono } from 'hono';
import Stripe from 'stripe';
import type { AppEnv, Env, UserRow } from '../env';
import { invoiceSubscriptionId, periodEnd, stripeClient, tierForPrice } from '../lib/stripe';
import { emails, sendEmail } from '../lib/email';
import { readTextLimited } from '../lib/http';

type Db = D1Database;

async function findUser(db: Db, opts: { userId?: string | null; customerId?: string | null }): Promise<UserRow | null> {
  if (opts.userId) {
    const u = await db.prepare('SELECT * FROM users WHERE id = ?').bind(opts.userId).first<UserRow>();
    if (u) return u;
  }
  if (opts.customerId) {
    return db.prepare('SELECT * FROM users WHERE stripe_customer_id = ?').bind(opts.customerId).first<UserRow>();
  }
  return null;
}

function metaUserId(meta: Stripe.Metadata | null | undefined): string | null {
  return meta?.livesync_user_id || meta?.supabase_user_id || null;
}

function customerIdOf(x: string | { id: string } | null | undefined): string | null {
  if (!x) return null;
  return typeof x === 'string' ? x : x.id;
}

async function logEvent(
  db: Db,
  e: {
    userId: string;
    type: string;
    stripeEventId: string;
    oldTier?: string | null;
    newTier?: string | null;
    oldStatus?: string | null;
    newStatus?: string | null;
    amountCents?: number | null;
    metadata?: Record<string, unknown>;
  },
) {
  await db
    .prepare(
      `INSERT INTO subscription_events (user_id, event_type, stripe_event_id, old_tier, new_tier, old_status, new_status, amount_cents, metadata)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      e.userId,
      e.type,
      e.stripeEventId,
      e.oldTier ?? null,
      e.newTier ?? null,
      e.oldStatus ?? null,
      e.newStatus ?? null,
      e.amountCents ?? null,
      JSON.stringify(e.metadata ?? {}),
    )
    .run();
}

export async function handleStripeEvent(env: Env, stripe: Stripe, event: Stripe.Event): Promise<void> {
  const db = env.DB;
  const origin = env.APP_ORIGIN;

  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;
      const subId = customerIdOf(session.subscription as string | { id: string } | null);
      if (!subId) return;
      const sub = await stripe.subscriptions.retrieve(subId);
      const user = await findUser(db, {
        userId: metaUserId(sub.metadata) || session.client_reference_id || metaUserId(session.metadata),
        customerId: customerIdOf(session.customer as string | { id: string } | null),
      });
      if (!user) {
        console.error('[stripe] user not found for checkout', session.id);
        return;
      }
      const priceId = sub.items.data[0]?.price.id;
      const t = tierForPrice(env, priceId);
      // Solo los precios de LiveSync Pro otorgan acceso (auditoría 2026-10-16, MEDIO 6), y solo
      // con el pago confirmado (los métodos asíncronos se activan después vía invoice.paid).
      if (!t.known || session.payment_status === 'unpaid' || (sub.status !== 'active' && sub.status !== 'trialing')) {
        await logEvent(db, {
          userId: user.id,
          type: t.known ? 'checkout_pending' : 'unknown_price',
          stripeEventId: event.id,
          metadata: { price_id: priceId, payment_status: session.payment_status, sub_status: sub.status },
        });
        return;
      }
      // Un owner con equipo conserva su rol aunque compre un plan estándar.
      const role = t.role === 'owner' || user.role === 'owner' ? 'owner' : 'member';
      await db
        .prepare(
          `UPDATE users SET subscription_status = 'active', subscription_tier = ?, role = ?, subscription_end_date = ?,
                  stripe_customer_id = ?, stripe_subscription_id = ?, stripe_price_id = ?, payment_method = 'stripe',
                  cancel_at_period_end = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now')
            WHERE id = ?`,
        )
        .bind(
          t.tier,
          role,
          new Date(periodEnd(sub) * 1000).toISOString(),
          customerIdOf(session.customer as string | { id: string } | null),
          sub.id,
          priceId ?? null,
          user.id,
        )
        .run();
      await logEvent(db, {
        userId: user.id,
        type: 'created',
        stripeEventId: event.id,
        oldStatus: user.subscription_status,
        newStatus: 'active',
        oldTier: user.subscription_tier,
        newTier: t.tier,
        amountCents: session.amount_total ?? 0,
        metadata: { price_id: priceId, plan_name: t.name },
      });
      await sendEmail(env, user.email, '¡Bienvenido a LiveSync Pro! Tu licencia está activa', emails.welcome(t.name, user.email, origin));
      return;
    }

    case 'invoice.paid': {
      const inv = event.data.object as Stripe.Invoice;
      if (inv.billing_reason === 'subscription_create') return; // lo cubre checkout.session.completed
      const subId = invoiceSubscriptionId(inv);
      const user = await findUser(db, { customerId: customerIdOf(inv.customer as string | { id: string } | null) });
      if (!user || !subId) return;
      const sub = await stripe.subscriptions.retrieve(subId);
      if (!tierForPrice(env, sub.items.data[0]?.price.id).known) return;
      const end = new Date(periodEnd(sub) * 1000);
      await db
        .prepare(
          `UPDATE users SET subscription_status = 'active', subscription_end_date = ?, cancel_at_period_end = 0,
                  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
        )
        .bind(end.toISOString(), user.id)
        .run();
      await logEvent(db, {
        userId: user.id,
        type: 'renewed',
        stripeEventId: event.id,
        oldStatus: user.subscription_status,
        newStatus: 'active',
        amountCents: inv.amount_paid,
      });
      await sendEmail(
        env,
        user.email,
        'Tu suscripción de LiveSync Pro ha sido renovada',
        emails.renewed(end.toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' })),
      );
      return;
    }

    case 'invoice.payment_failed': {
      const inv = event.data.object as Stripe.Invoice;
      const user = await findUser(db, { customerId: customerIdOf(inv.customer as string | { id: string } | null) });
      if (!user) return;
      await logEvent(db, {
        userId: user.id,
        type: 'payment_failed',
        stripeEventId: event.id,
        amountCents: inv.amount_due,
        metadata: { attempt_count: inv.attempt_count },
      });
      await sendEmail(env, user.email, 'Problema con tu pago de LiveSync Pro', emails.paymentFailed(origin));
      return;
    }

    case 'customer.subscription.updated': {
      const sub = event.data.object as Stripe.Subscription;
      const user = await findUser(db, {
        userId: metaUserId(sub.metadata),
        customerId: customerIdOf(sub.customer as string | { id: string }),
      });
      if (!user) return;
      const priceId = sub.items.data[0]?.price.id;
      const t = tierForPrice(env, priceId);
      if (!t.known) {
        await logEvent(db, { userId: user.id, type: 'unknown_price', stripeEventId: event.id, metadata: { price_id: priceId } });
        return;
      }
      const role = t.role === 'owner' || (user.role === 'owner' && user.team_id) ? 'owner' : 'member';
      const status =
        sub.status === 'past_due' || sub.status === 'unpaid'
          ? 'past_due'
          : sub.status === 'active' || sub.status === 'trialing'
            ? 'active'
            : user.subscription_status;
      await db
        .prepare(
          `UPDATE users SET subscription_status = ?, subscription_tier = ?, role = ?, stripe_price_id = ?, stripe_subscription_id = ?,
                  payment_method = 'stripe', cancel_at_period_end = ?, subscription_end_date = ?,
                  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
        )
        .bind(
          status,
          t.tier,
          role,
          priceId ?? null,
          sub.id,
          sub.cancel_at_period_end ? 1 : 0,
          new Date(periodEnd(sub) * 1000).toISOString(),
          user.id,
        )
        .run();
      const type = sub.cancel_at_period_end
        ? 'cancellation_scheduled'
        : user.subscription_tier !== t.tier
          ? t.tier === 'corporate'
            ? 'upgraded'
            : 'downgraded'
          : 'updated';
      await logEvent(db, {
        userId: user.id,
        type,
        stripeEventId: event.id,
        oldTier: user.subscription_tier,
        newTier: t.tier,
        oldStatus: user.subscription_status,
        newStatus: status,
        metadata: { cancel_at_period_end: sub.cancel_at_period_end, stripe_status: sub.status },
      });
      return;
    }

    case 'customer.subscription.deleted': {
      const sub = event.data.object as Stripe.Subscription;
      const user = await findUser(db, {
        userId: metaUserId(sub.metadata),
        customerId: customerIdOf(sub.customer as string | { id: string }),
      });
      if (!user) return;
      // Si el usuario tiene una licencia partner (canje), no se degrada por la baja de Stripe.
      if (user.subscription_status === 'partner') return;
      // La baja de una suscripción antigua no afecta a la vigente.
      if (user.stripe_subscription_id && user.stripe_subscription_id !== sub.id) return;
      await db
        .prepare(
          `UPDATE users SET subscription_status = 'expired', cancel_at_period_end = 0,
                  updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`,
        )
        .bind(user.id)
        .run();
      await logEvent(db, {
        userId: user.id,
        type: 'cancelled',
        stripeEventId: event.id,
        oldStatus: user.subscription_status,
        newStatus: 'expired',
        oldTier: user.subscription_tier,
      });
      await sendEmail(env, user.email, 'Tu suscripción de LiveSync Pro ha finalizado', emails.cancelled(origin));
      return;
    }

    default:
      return;
  }
}

export const stripeWebhookRoutes = new Hono<AppEnv>().post('/', async (c) => {
  const secret = c.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return c.json({ error: 'not configured' }, 503);
  const signature = c.req.header('stripe-signature');
  if (!signature) return c.json({ error: 'missing signature' }, 400);
  // Los eventos de Stripe pesan unos pocos KB; 512 KB deja margen sin permitir cuerpos enormes.
  const body = await readTextLimited(c.req.raw, 512_000);
  const stripe = stripeClient(c.env);

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(body, signature, secret, undefined, Stripe.createSubtleCryptoProvider());
  } catch {
    return c.json({ error: 'invalid signature' }, 400);
  }

  // Idempotencia: Stripe reintenta; procesar cada evento una sola vez.
  const inserted = await c.env.DB.prepare('INSERT OR IGNORE INTO stripe_events (id, type) VALUES (?, ?)')
    .bind(event.id, event.type)
    .run();
  if (!inserted.meta.changes) return c.json({ received: true, duplicate: true });

  try {
    await handleStripeEvent(c.env, stripe, event);
  } catch (e) {
    console.error('[stripe] handler failed', event.type, event.id, e);
    await c.env.DB.prepare('DELETE FROM stripe_events WHERE id = ?').bind(event.id).run();
    return c.json({ error: 'handler failed' }, 500);
  }
  return c.json({ received: true });
});
