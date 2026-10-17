import { Hono } from 'hono';
import type { AppEnv } from '../env';

/**
 * Datos públicos (sin sesión). Oferta de lanzamiento "Fundadores" (docs/ESTRATEGIA_CRECIMIENTO.md §6):
 * solo se anuncia si el dueño configuró el código (que debe existir como código promocional en Stripe;
 * el checkout ya acepta códigos con `allow_promotion_codes`) y no ha caducado.
 */
export const publicRoutes = new Hono<AppEnv>().get('/promo', (c) => {
  const code = c.env.LAUNCH_PROMO_CODE?.trim() ?? '';
  const percent = Number(c.env.LAUNCH_PROMO_PERCENT);
  const endsRaw = c.env.LAUNCH_PROMO_ENDS?.trim() || null;
  const ends = endsRaw && Number.isFinite(Date.parse(endsRaw)) ? new Date(endsRaw).toISOString() : null;
  const valid = /^[A-Z0-9_-]{3,40}$/i.test(code) && Number.isFinite(percent) && percent > 0 && percent <= 100;
  if (!valid || (endsRaw && !ends) || (ends && Date.parse(ends) < Date.now())) return c.json({ promo: null });
  c.header('Cache-Control', 'public, max-age=300');
  return c.json({ promo: { code: code.toUpperCase(), percent, ends_at: ends } });
});
