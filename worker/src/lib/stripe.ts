import Stripe from 'stripe';
import type { Env } from '../env';
import { ApiError } from './http';

export function stripeClient(env: Env): Stripe {
  if (!env.STRIPE_SECRET_KEY) throw new ApiError(503, 'BILLING_NOT_CONFIGURED', 'Pagos no configurados');
  return new Stripe(env.STRIPE_SECRET_KEY, {
    httpClient: Stripe.createFetchHttpClient(),
    maxNetworkRetries: 2,
  });
}

export type PlanKey = 'core' | 'partner' | 'corporate';

export interface TierInfo {
  tier: 'standard' | 'corporate';
  role: 'member' | 'owner';
  name: string;
  /** false si el precio no es uno de los planes de LiveSync Pro: nunca otorga acceso. */
  known: boolean;
}

export function priceForPlan(env: Env, plan: PlanKey): string | undefined {
  const map: Record<PlanKey, string | undefined> = {
    core: env.STRIPE_PRICE_CORE,
    partner: env.STRIPE_PRICE_PARTNER,
    corporate: env.STRIPE_PRICE_CORPORATE,
  };
  return map[plan] || undefined;
}

/** Mapeo precio → nivel. Un precio desconocido NO otorga nivel corporativo. */
export function tierForPrice(env: Env, priceId: string | undefined): TierInfo {
  if (priceId && priceId === env.STRIPE_PRICE_CORPORATE) return { tier: 'corporate', role: 'owner', name: 'Corporativo PRO', known: true };
  if (priceId && priceId === env.STRIPE_PRICE_PARTNER) return { tier: 'standard', role: 'member', name: 'Partner Estándar', known: true };
  if (priceId && priceId === env.STRIPE_PRICE_CORE) return { tier: 'standard', role: 'member', name: 'Core Anual', known: true };
  return { tier: 'standard', role: 'member', name: 'Plan desconocido', known: false };
}

/** Fin de periodo compatible con API Stripe ≤2024 (raíz) y ≥2025 (por ítem). */
export function periodEnd(sub: Stripe.Subscription): number {
  const legacy = (sub as unknown as { current_period_end?: number }).current_period_end;
  const item = sub.items?.data?.[0] as unknown as { current_period_end?: number } | undefined;
  return legacy ?? item?.current_period_end ?? Math.floor(Date.now() / 1000) + 365 * 86400;
}

/** ID de suscripción de una factura (API ≤2024: invoice.subscription; ≥2025: parent.subscription_details). */
export function invoiceSubscriptionId(inv: Stripe.Invoice): string | null {
  const legacy = (inv as unknown as { subscription?: string | { id: string } | null }).subscription;
  if (legacy) return typeof legacy === 'string' ? legacy : legacy.id;
  const s = inv.parent?.subscription_details?.subscription;
  if (!s) return null;
  return typeof s === 'string' ? s : s.id;
}
