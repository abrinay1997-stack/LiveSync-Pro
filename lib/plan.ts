/**
 * Plan efectivo y funciones del usuario (docs/ESTRATEGIA_CRECIMIENTO.md §3 y §10).
 *
 * El servidor es la fuente de verdad: `GET /api/auth/me` devuelve `plan` y `features`, y los
 * límites que cuestan dinero (nube, IA) los aplica él. Aquí solo se decide qué mostrar.
 * Mientras el servidor no envíe `features`, se deduce del campo `has_access`:
 * con acceso → funciones de pago; sin acceso → plan Gratis.
 */
import type { LaunchPromo, PlanFeatures, PlanId, Project, UserProfile } from '../types';
import type { BillingInterval, PlanKey } from './api';

/** Proyectos propios en la nube del plan Gratis. */
export const FREE_PROJECT_LIMIT = 3;
/** Preguntas de bienvenida al Ingeniero IA del plan Gratis (una sola vez por cuenta). */
export const FREE_AI_TRIAL = 3;
/** Única banda del mapa de cobertura disponible en Gratis (Hz). */
export const FREE_BAND_HZ = 1000;
/** Intervalo de facturación: los tres planes se venden en mensual y en anual. */
export type { BillingInterval } from './api';

/**
 * Precios de lista en USD (decisión del dueño, 2026-10: Pro a 20 USD/mes; los tres planes en mensual y
 * anual; el anual sale por ≈ 2 meses gratis y el plan más grande cuesta menos por persona). Los cobra
 * Stripe con los precios del servidor (STRIPE_PRICE_<PLAN>_MONTHLY / _ANNUAL): si cambian aquí, hay que
 * crear los precios equivalentes en Stripe (docs/GUIA_VARIABLES_DESPLIEGUE.md, fase 2).
 */
export const PLAN_PRICES: Record<PlanKey, { label: string; month: number; year: number }> = {
  core: { label: 'Pro', month: 20, year: 199 },
  partner: { label: 'Partner', month: 25, year: 249 },
  corporate: { label: 'Corporativo PRO', month: 99, year: 990 },
};
/** Miembros de un equipo Corporativo, incluido el Owner (teams.max_members en el servidor). */
export const CORPORATE_SEATS = 10;

export const planPrice = (plan: PlanKey, interval: BillingInterval): number => PLAN_PRICES[plan][interval];
/** Ahorro del anual frente a pagar 12 meses (%): Pro 199 frente a 240 → 17 %. */
export const annualSavingsPct = (plan: PlanKey): number =>
  Math.round((1 - PLAN_PRICES[plan].year / (12 * PLAN_PRICES[plan].month)) * 100);
/** Equivalente mensual del pago anual (USD): Pro 199 / 12 = 16,58. */
export const annualPerMonth = (plan: PlanKey): number => Math.round((PLAN_PRICES[plan].year / 12) * 100) / 100;
/** "USD/mes" o "USD/año". */
export const intervalUnit = (interval: BillingInterval): string => (interval === 'month' ? 'USD/mes' : 'USD/año');
/** "20 USD/mes" / "199 USD/año". */
export const priceLabel = (plan: PlanKey, interval: BillingInterval): string =>
  `${formatUsd(planPrice(plan, interval))} ${intervalUnit(interval)}`;

/** Pie de cada página del PDF del plan Gratis (§5). */
export const FREE_PDF_FOOTER = 'Calculado con LiveSync Pro (plan Gratis) · livesyncpro.com';
export const SITE_URL = 'https://livesyncpro.com';

export type UpgradeReason = 'projects' | 'export_cad' | 'export_pdf' | 'bands' | 'ai' | 'generic';

const FREE_FEATURES: PlanFeatures = {
  cloud_projects_limit: FREE_PROJECT_LIMIT,
  own_projects: 0,
  export_cad: false,
  export_clean_pdf: false,
  full_band_maps: false,
  ai: 'trial',
  ai_trial_remaining: FREE_AI_TRIAL,
  teams: false,
};

const PAID_FEATURES: PlanFeatures = {
  cloud_projects_limit: null,
  own_projects: 0,
  export_cad: true,
  export_clean_pdf: true,
  full_band_maps: true,
  ai: 'full',
  ai_trial_remaining: 0,
  teams: false,
};

type ProfileLike = Pick<UserProfile, 'has_access' | 'plan' | 'features' | 'subscription_tier' | 'subscription_status'>;

/**
 * Funciones efectivas del usuario. Si el servidor envía `features`, mandan sus valores
 * (completados con los del plan por si falta algún campo); si no, se deducen de `has_access`.
 */
export function featuresFor(profile: Partial<ProfileLike> | null | undefined): PlanFeatures {
  const paid = !!profile?.has_access;
  const base: PlanFeatures = paid
    ? { ...PAID_FEATURES, teams: profile?.subscription_tier === 'corporate' }
    : { ...FREE_FEATURES };
  return profile?.features ? { ...base, ...profile.features } : base;
}

/** Plan efectivo: el del servidor o, si no lo envía, el deducido de la suscripción. */
export function planFor(profile: Partial<ProfileLike> | null | undefined): PlanId {
  if (profile?.plan) return profile.plan;
  if (!profile?.has_access) return 'free';
  if (profile.subscription_tier === 'corporate') return 'corporate';
  if (profile.subscription_status === 'partner') return 'partner';
  return 'core';
}

export const isFreePlan = (profile: Partial<ProfileLike> | null | undefined): boolean => planFor(profile) === 'free';

/** Proyectos propios (los de equipo creados por otros no cuentan para el límite). */
export function ownProjectCount(projects: Pick<Project, 'user_id'>[], userId: string | null | undefined): number {
  if (!userId) return 0;
  return projects.filter((p) => p.user_id === userId).length;
}

/** ¿Puede crear un proyecto propio más? `null` en el límite = sin límite comercial. */
export function canCreateProject(features: Pick<PlanFeatures, 'cloud_projects_limit'>, ownCount: number): boolean {
  return features.cloud_projects_limit === null || ownCount < features.cloud_projects_limit;
}

/** Banda disponible en Gratis: 1 kHz o, si el análisis no la tiene, la más cercana en octavas. */
export function freeBandOf(frequencies: number[]): number | null {
  if (frequencies.length === 0) return null;
  if (frequencies.includes(FREE_BAND_HZ)) return FREE_BAND_HZ;
  return frequencies.reduce((best, f) =>
    Math.abs(Math.log2(f / FREE_BAND_HZ)) < Math.abs(Math.log2(best / FREE_BAND_HZ)) ? f : best,
  );
}

export function isBandAllowed(features: Pick<PlanFeatures, 'full_band_maps'>, frequencies: number[], freq: number): boolean {
  return features.full_band_maps || freq === freeBandOf(frequencies);
}

/** Banda que se muestra: la elegida si está permitida; si no, la gratuita (nunca una bloqueada). */
export function visibleBand(
  features: Pick<PlanFeatures, 'full_band_maps'>,
  frequencies: number[],
  selected: number,
): number {
  if (isBandAllowed(features, frequencies, selected)) return selected;
  return freeBandOf(frequencies) ?? selected;
}

/** Restan preguntas de bienvenida; `remaining` del servidor (evento 'done') manda si llega. */
export function afterAiAnswer(features: PlanFeatures, remaining?: number | null): PlanFeatures {
  if (features.ai !== 'trial') return features;
  const next = typeof remaining === 'number' && Number.isFinite(remaining)
    ? Math.max(0, Math.floor(remaining))
    : Math.max(0, features.ai_trial_remaining - 1);
  return { ...features, ai_trial_remaining: next };
}

/** Códigos de error del servidor que llevan a un paywall (§10). */
export function upgradeReasonForError(code: string | null | undefined): UpgradeReason | null {
  switch (code) {
    case 'FREE_PROJECT_LIMIT':
      return 'projects';
    case 'AI_TRIAL_USED':
    case 'AI_FREE_CAPACITY':
      return 'ai';
    case 'LICENSE_REQUIRED':
      return 'generic';
    default:
      return null;
  }
}

/** "1 pregunta gratis" / "3 preguntas gratis". */
export function aiTrialLabel(remaining: number): string {
  return remaining === 1 ? '1 pregunta gratis' : `${remaining} preguntas gratis`;
}

/** Oferta vigente: descarta las caducadas o mal formadas (el servidor ya filtra; esto es defensa). */
export function activePromo(promo: LaunchPromo | null | undefined, now: Date = new Date()): LaunchPromo | null {
  if (!promo || typeof promo.code !== 'string' || !promo.code.trim()) return null;
  if (typeof promo.percent !== 'number' || !(promo.percent > 0 && promo.percent < 100)) return null;
  if (promo.ends_at) {
    const end = new Date(promo.ends_at);
    if (Number.isNaN(end.getTime()) || end.getTime() <= now.getTime()) return null;
  }
  return promo;
}

/** Precio con el descuento de la oferta, redondeado a céntimos (cupón porcentual de Stripe). */
export function discountedPrice(priceUsd: number, percent: number): number {
  return Math.round(priceUsd * (100 - percent)) / 100;
}

/** "67,90" / "97" (sin decimales si es entero). */
export function formatUsd(amount: number): string {
  const whole = Number.isInteger(amount);
  return amount.toLocaleString('es', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 });
}

/** Fecha de fin de la oferta en español ("16 de diciembre de 2026"), o null. */
export function promoEndLabel(promo: LaunchPromo): string | null {
  if (!promo.ends_at) return null;
  const end = new Date(promo.ends_at);
  if (Number.isNaN(end.getTime())) return null;
  return end.toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
}
