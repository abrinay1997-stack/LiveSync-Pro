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
export type BillingInterval = 'month' | 'year';
export const PLANS: PlanKey[] = ['core', 'partner', 'corporate'];
export const INTERVALS: BillingInterval[] = ['month', 'year'];

export interface TierInfo {
  tier: 'standard' | 'corporate';
  role: 'member' | 'owner';
  name: string;
  /** false si el precio no es uno de los planes de LiveSync Pro: nunca otorga acceso. */
  known: boolean;
}

const PLAN_TIER: Record<PlanKey, Pick<TierInfo, 'tier' | 'role'> & { name: string; legacyName: string }> = {
  core: { tier: 'standard', role: 'member', name: 'Pro', legacyName: 'Core Anual' },
  partner: { tier: 'standard', role: 'member', name: 'Partner Estándar', legacyName: 'Partner Estándar' },
  corporate: { tier: 'corporate', role: 'owner', name: 'Corporativo PRO', legacyName: 'Corporativo PRO' },
};

/** Precios vigentes por plan e intervalo (los únicos que se venden). */
function currentPrices(env: Env): Record<PlanKey, Record<BillingInterval, string | undefined>> {
  return {
    core: { month: env.STRIPE_PRICE_CORE_MONTHLY, year: env.STRIPE_PRICE_CORE_ANNUAL },
    partner: { month: env.STRIPE_PRICE_PARTNER_MONTHLY, year: env.STRIPE_PRICE_PARTNER_ANNUAL },
    corporate: { month: env.STRIPE_PRICE_CORPORATE_MONTHLY, year: env.STRIPE_PRICE_CORPORATE_ANNUAL },
  };
}

/** Precios anteriores (anuales de 97/199/499 USD): solo se reconocen, ya no se venden. */
function legacyPrices(env: Env): Record<PlanKey, string | undefined> {
  return { core: env.STRIPE_PRICE_CORE, partner: env.STRIPE_PRICE_PARTNER, corporate: env.STRIPE_PRICE_CORPORATE };
}

export function priceForPlan(env: Env, plan: PlanKey, interval: BillingInterval): string | undefined {
  return currentPrices(env)[plan][interval] || undefined;
}

/**
 * Mapeo precio → nivel (vigentes en mensual y anual, y los anteriores para quien ya los paga).
 * Un precio desconocido NO otorga acceso ni nivel corporativo.
 */
export function tierForPrice(env: Env, priceId: string | undefined): TierInfo {
  if (priceId) {
    const current = currentPrices(env);
    const legacy = legacyPrices(env);
    for (const plan of ['corporate', 'partner', 'core'] as PlanKey[]) {
      const { tier, role, name, legacyName } = PLAN_TIER[plan];
      if (priceId === current[plan].month) return { tier, role, name: `${name} mensual`, known: true };
      if (priceId === current[plan].year) return { tier, role, name: `${name} anual`, known: true };
      if (priceId === legacy[plan]) return { tier, role, name: legacyName, known: true };
    }
  }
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
