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

api.get('/health', (c) => c.json({ ok: true, service: 'livesync-pro', time: new Date().toISOString() }));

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
      ]),
    );
  },
} satisfies ExportedHandler<Env>;
