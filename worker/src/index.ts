import { Hono } from 'hono';
import type { AppEnv, Env } from './env';
import { errorResponse } from './lib/http';
import { csrfGuard, loadSession } from './lib/session';
import { pruneRateLimits } from './lib/rateLimit';
import { authRoutes } from './routes/auth';
import { projectRoutes } from './routes/projects';
import { teamRoutes } from './routes/teams';
import { licenseRoutes } from './routes/licenses';
import { billingRoutes } from './routes/billing';
import { stripeWebhookRoutes } from './routes/stripeWebhook';
import { aiRoutes } from './routes/ai';
import { cspReportRoutes } from './routes/cspReport';
import { publicRoutes } from './routes/public';
import { aiAvailability } from './ai/gateway';
import { configRunRoutes } from './routes/configRuns';
import { MAX_RUN_AGE_DAYS } from '../../shared/schema/types';

export const app = new Hono<AppEnv>();

const api = new Hono<AppEnv>();

// Cabeceras de seguridad en toda respuesta de la API.
api.use('*', async (c, next) => {
  await next();
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('X-Frame-Options', 'DENY');
  c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  if (!c.res.headers.get('Cache-Control')) c.header('Cache-Control', 'no-store');
});

// Estado del despliegue para el dueño y los monitores: solo booleanos, nunca valores de secretos.
api.get('/health', async (c) => {
  const env = c.env;
  let db = false;
  try {
    await env.DB.prepare('SELECT 1 FROM users LIMIT 0').run(); // falla si faltan las migraciones
    db = true;
  } catch {
    db = false;
  }
  return c.json({
    ok: db,
    service: 'livesync-pro',
    time: new Date().toISOString(),
    configured: {
      database: db,
      login_google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET),
      // El asistente de IA está disponible (proveedor habilitado y con credencial). No se publica cuál.
      ai: aiAvailability(env, false).available,
      payments_stripe: Boolean(env.STRIPE_SECRET_KEY),
      stripe_webhook: Boolean(env.STRIPE_WEBHOOK_SECRET),
      email: Boolean(env.RESEND_API_KEY),
    },
  });
});

// El webhook de Stripe va antes de sesión/CSRF: se autentica por firma, no por cookie.
api.route('/stripe/webhook', stripeWebhookRoutes);
// Informes CSP: sin credenciales ni Origin fiable; solo se registran en los logs.
api.route('/csp-report', cspReportRoutes);

api.use('*', loadSession);
api.use('*', csrfGuard);
api.route('/auth', authRoutes);
api.route('/projects', projectRoutes);
api.route('/teams', teamRoutes);
api.route('/licenses', licenseRoutes);
api.route('/billing', billingRoutes);
api.route('/ai', aiRoutes);
api.route('/config-runs', configRunRoutes);
api.route('/public', publicRoutes);

api.notFound((c) => c.json({ error: { code: 'NOT_FOUND', message: 'Ruta no encontrada' } }, 404));
api.onError(errorResponse);

app.route('/api', api);

// Todo lo que no es /api lo sirven los assets estáticos (SPA). `run_worker_first` solo envía /api/* aquí,
// pero dejamos el fallback por si la configuración cambia.
app.all('*', (c) => c.env.ASSETS.fetch(c.req.raw));

export default {
  fetch: app.fetch,
  // Mantenimiento diario (configurar `triggers.crons` en wrangler.jsonc).
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      Promise.all([
        env.DB.prepare(`DELETE FROM sessions WHERE expires_at < strftime('%Y-%m-%dT%H:%M:%fZ','now')`).run(),
        pruneRateLimits(env.DB),
        // Registros del asistente de configuración: se conservan como máximo MAX_RUN_AGE_DAYS días.
        env.DB.prepare('DELETE FROM config_runs WHERE created_at < ?')
          .bind(new Date(Date.now() - MAX_RUN_AGE_DAYS * 86_400_000).toISOString())
          .run(),
      ]),
    );
  },
} satisfies ExportedHandler<Env>;
