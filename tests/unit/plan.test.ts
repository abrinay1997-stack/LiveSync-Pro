import { describe, it, expect } from 'vitest';
import {
  FREE_AI_TRIAL,
  FREE_PROJECT_LIMIT,
  PLAN_PRICES,
  annualPerMonth,
  annualSavingsPct,
  priceLabel,
  activePromo,
  afterAiAnswer,
  aiTrialLabel,
  canCreateProject,
  discountedPrice,
  featuresFor,
  formatUsd,
  freeBandOf,
  isBandAllowed,
  isFreePlan,
  ownProjectCount,
  planFor,
  upgradeReasonForError,
  visibleBand,
} from '../../lib/plan';
import type { PlanFeatures } from '../../types';

// Contrato de planes: docs/ESTRATEGIA_CRECIMIENTO.md §3 y §10.
const SERVER_FREE: PlanFeatures = {
  cloud_projects_limit: 3,
  own_projects: 5,
  export_cad: false,
  export_clean_pdf: false,
  full_band_maps: false,
  ai: 'trial',
  ai_trial_remaining: 1,
  teams: false,
};

describe('featuresFor', () => {
  it('sin features y sin acceso → plan Gratis (3 proyectos, 1 kHz, PDF con pie, 3 preguntas)', () => {
    const f = featuresFor({ has_access: false });
    expect(f).toEqual({
      cloud_projects_limit: FREE_PROJECT_LIMIT,
      own_projects: 0,
      export_cad: false,
      export_clean_pdf: false,
      full_band_maps: false,
      ai: 'trial',
      ai_trial_remaining: FREE_AI_TRIAL,
      teams: false,
    });
    expect(FREE_PROJECT_LIMIT).toBe(3);
    expect(FREE_AI_TRIAL).toBe(3);
  });

  it('sin perfil (null/undefined) → plan Gratis', () => {
    expect(featuresFor(null).export_cad).toBe(false);
    expect(featuresFor(undefined).ai).toBe('trial');
  });

  it('sin features y con acceso → funciones de pago (servidor anterior al contrato)', () => {
    const f = featuresFor({ has_access: true, subscription_tier: 'standard' });
    expect(f.cloud_projects_limit).toBeNull();
    expect(f.export_cad).toBe(true);
    expect(f.export_clean_pdf).toBe(true);
    expect(f.full_band_maps).toBe(true);
    expect(f.ai).toBe('full');
    expect(f.teams).toBe(false);
  });

  it('plan corporativo sin features → equipos habilitados', () => {
    expect(featuresFor({ has_access: true, subscription_tier: 'corporate' }).teams).toBe(true);
  });

  it('si el servidor envía features, mandan sus valores', () => {
    expect(featuresFor({ has_access: false, features: SERVER_FREE })).toEqual(SERVER_FREE);
    // Aunque has_access diga otra cosa, el servidor decide las funciones.
    expect(featuresFor({ has_access: true, features: SERVER_FREE }).export_cad).toBe(false);
  });

  it('features parciales se completan con los valores del plan', () => {
    const partial = { export_cad: true } as unknown as PlanFeatures;
    const f = featuresFor({ has_access: false, features: partial });
    expect(f.export_cad).toBe(true);
    expect(f.cloud_projects_limit).toBe(3);
  });
});

describe('planFor / isFreePlan', () => {
  it('usa el plan del servidor si existe', () => {
    expect(planFor({ plan: 'partner', has_access: true })).toBe('partner');
    expect(planFor({ plan: 'free', has_access: false })).toBe('free');
  });
  it('deduce el plan de la suscripción si falta', () => {
    expect(planFor({ has_access: false })).toBe('free');
    expect(planFor({ has_access: true, subscription_tier: 'corporate' })).toBe('corporate');
    expect(planFor({ has_access: true, subscription_status: 'partner' })).toBe('partner');
    expect(planFor({ has_access: true, subscription_status: 'active' })).toBe('core');
  });
  it('isFreePlan', () => {
    expect(isFreePlan(null)).toBe(true);
    expect(isFreePlan({ has_access: true })).toBe(false);
  });
});

describe('proyectos', () => {
  const projects = [{ user_id: 'u1' }, { user_id: 'u1' }, { user_id: 'otro' }, { user_id: undefined }];
  it('cuenta solo los proyectos propios', () => {
    expect(ownProjectCount(projects, 'u1')).toBe(2);
    expect(ownProjectCount(projects, null)).toBe(0);
  });
  it('en Gratis permite crear hasta el 3.º y bloquea el 4.º', () => {
    const free = featuresFor({ has_access: false });
    expect(canCreateProject(free, 0)).toBe(true);
    expect(canCreateProject(free, 2)).toBe(true);
    expect(canCreateProject(free, 3)).toBe(false);
    // Usuarios con más de 3 (licencia vencida) los conservan, pero no crean más.
    expect(canCreateProject(free, 7)).toBe(false);
  });
  it('sin límite comercial (null) siempre permite', () => {
    expect(canCreateProject({ cloud_projects_limit: null }, 499)).toBe(true);
  });
});

describe('bandas del mapa de cobertura', () => {
  const bands = [1000, 2000, 4000, 8000, 16000];
  const free = { full_band_maps: false };
  const pro = { full_band_maps: true };

  it('Gratis: solo 1 kHz', () => {
    expect(freeBandOf(bands)).toBe(1000);
    expect(isBandAllowed(free, bands, 1000)).toBe(true);
    expect(isBandAllowed(free, bands, 2000)).toBe(false);
    expect(isBandAllowed(pro, bands, 16000)).toBe(true);
  });

  it('si el análisis no tiene 1 kHz, la banda gratuita es la más cercana en octavas', () => {
    expect(freeBandOf([500, 2000, 4000])).toBe(500); // ambas a 1 octava: gana la primera
    expect(freeBandOf([800, 4000])).toBe(800);
    expect(freeBandOf([1250, 4000])).toBe(1250);
    expect(freeBandOf([])).toBeNull();
  });

  it('nunca deja la vista en una banda bloqueada', () => {
    expect(visibleBand(free, bands, 4000)).toBe(1000);
    expect(visibleBand(free, bands, 1000)).toBe(1000);
    expect(visibleBand(pro, bands, 4000)).toBe(4000);
  });
});

describe('Ingeniero IA (preguntas de bienvenida)', () => {
  const trial = featuresFor({ has_access: false });
  it('resta una pregunta en local', () => {
    expect(afterAiAnswer(trial).ai_trial_remaining).toBe(2);
    expect(afterAiAnswer({ ...trial, ai_trial_remaining: 0 }).ai_trial_remaining).toBe(0);
  });
  it('usa el valor del servidor (trial_remaining del evento done) si llega', () => {
    expect(afterAiAnswer(trial, 0).ai_trial_remaining).toBe(0);
    expect(afterAiAnswer(trial, 2).ai_trial_remaining).toBe(2);
    expect(afterAiAnswer(trial, -4).ai_trial_remaining).toBe(0);
    expect(afterAiAnswer(trial, Number.NaN).ai_trial_remaining).toBe(2);
  });
  it('no toca el plan completo', () => {
    const full = featuresFor({ has_access: true });
    expect(afterAiAnswer(full, 0)).toBe(full);
  });
  it('etiqueta en singular y plural', () => {
    expect(aiTrialLabel(1)).toBe('1 pregunta gratis');
    expect(aiTrialLabel(3)).toBe('3 preguntas gratis');
    expect(aiTrialLabel(0)).toBe('0 preguntas gratis');
  });
});

describe('errores del servidor → paywall', () => {
  it('mapea los códigos del contrato', () => {
    expect(upgradeReasonForError('FREE_PROJECT_LIMIT')).toBe('projects');
    expect(upgradeReasonForError('AI_TRIAL_USED')).toBe('ai');
    expect(upgradeReasonForError('AI_FREE_CAPACITY')).toBe('ai');
    expect(upgradeReasonForError('LICENSE_REQUIRED')).toBe('generic');
    expect(upgradeReasonForError('RATE_LIMITED')).toBeNull();
    expect(upgradeReasonForError(undefined)).toBeNull();
  });
});

describe('precio y oferta de lanzamiento', () => {
  it('tres planes en mensual y anual: el anual ≈ 2 meses gratis y el plan grande cuesta menos por persona', () => {
    expect(PLAN_PRICES.core).toMatchObject({ month: 20, year: 199 });
    expect(priceLabel('core', 'month')).toBe('20 USD/mes');
    expect(priceLabel('core', 'year')).toBe('199 USD/año');
    expect(annualPerMonth('core')).toBe(16.58); // 199 / 12 = 16,583
    for (const plan of ['core', 'partner', 'corporate'] as const) {
      const { month, year } = PLAN_PRICES[plan];
      expect(year).toBeLessThan(12 * month);
      expect(year).toBeGreaterThanOrEqual(9.9 * month); // como mucho ≈ 2 meses gratis
      expect(annualSavingsPct(plan)).toBe(17); // 199/240, 249/300, 990/1188 → 17 %
    }
    // Corporativo (10 personas) por persona y mes, en mensual, por debajo de Pro.
    expect(PLAN_PRICES.corporate.month / 10).toBeLessThan(PLAN_PRICES.core.month);
  });
  it('precio con descuento porcentual, redondeado a céntimos', () => {
    expect(discountedPrice(97, 30)).toBe(67.9); // 97 × 0,70
    expect(discountedPrice(97, 25)).toBe(72.75);
    expect(formatUsd(67.9)).toBe('67,90');
    expect(formatUsd(97)).toBe('97');
  });
  it('activePromo descarta ofertas caducadas o mal formadas', () => {
    const now = new Date('2026-10-17T12:00:00Z');
    const ok = { code: 'FUNDADORES', percent: 30, ends_at: '2026-12-16T00:00:00Z' };
    expect(activePromo(ok, now)).toEqual(ok);
    expect(activePromo({ ...ok, ends_at: null }, now)).not.toBeNull();
    expect(activePromo({ ...ok, ends_at: '2026-10-01T00:00:00Z' }, now)).toBeNull();
    expect(activePromo({ ...ok, ends_at: 'no-es-fecha' }, now)).toBeNull();
    expect(activePromo({ ...ok, code: ' ' }, now)).toBeNull();
    expect(activePromo({ ...ok, percent: 0 }, now)).toBeNull();
    expect(activePromo({ ...ok, percent: 100 }, now)).toBeNull();
    expect(activePromo(null, now)).toBeNull();
  });
});
