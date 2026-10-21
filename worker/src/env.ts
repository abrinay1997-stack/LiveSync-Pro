/**
 * Bindings y variables del Worker. Los secretos se configuran con
 * `wrangler secret put <NOMBRE>` y NUNCA se versionan ni se exponen al cliente.
 */
export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  AI?: Ai;

  // Variables públicas (wrangler.jsonc → vars)
  APP_ORIGIN: string;
  /**
   * Precios VIGENTES de Stripe (2026-10): cada plan en mensual y anual. Son los únicos que se venden.
   * Opcionales: un intervalo sin precio responde PRICE_NOT_CONFIGURED en el checkout.
   */
  STRIPE_PRICE_CORE_MONTHLY?: string;
  STRIPE_PRICE_CORE_ANNUAL?: string;
  STRIPE_PRICE_PARTNER_MONTHLY?: string;
  STRIPE_PRICE_PARTNER_ANNUAL?: string;
  STRIPE_PRICE_CORPORATE_MONTHLY?: string;
  STRIPE_PRICE_CORPORATE_ANNUAL?: string;
  /**
   * Precios ANTERIORES (anuales de 97/199/499 USD): ya no se venden, pero se reconocen para que quien
   * los paga conserve su plan y su precio en cada renovación.
   */
  STRIPE_PRICE_CORE?: string;
  STRIPE_PRICE_PARTNER?: string;
  STRIPE_PRICE_CORPORATE?: string;
  AI_DAILY_BUDGET_USD?: string;
  /** Tope global diario (USD) de la IA del plan Gratis, sumando todos los usuarios. Por defecto 5. */
  AI_FREE_DAILY_USD?: string;
  /** Oferta de lanzamiento (código promocional de Stripe ya creado por el dueño). Opcionales. */
  LAUNCH_PROMO_CODE?: string;
  LAUNCH_PROMO_PERCENT?: string;
  LAUNCH_PROMO_ENDS?: string;
  /**
   * Proveedores de IA HABILITADOS (lista separada por comas; por defecto 'muse'). Solo los listados Y con credencial
   * pueden usarse; el primero es el preferido. Ids: muse (Meta Model API), anthropic, openai, meta (Llama en Workers AI).
   */
  AI_PROVIDERS?: string;
  /** Modelo de la Meta Model API (por defecto 'muse-spark-1.3-contributor'; p. ej. 'muse-spark-1.3' sin uso para entrenar). */
  META_MODEL?: string;
  /** '1' en staging: un error por respuesta vacía añade la estructura del flujo (campos, contadores; nunca contenido). */
  AI_DEBUG?: string;

  // Secretos
  SESSION_SECRET: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  RESEND_API_KEY?: string;
  /** Credenciales de proveedores DESACTIVADOS por defecto: no se usan salvo que AI_PROVIDERS los incluya. */
  ANTHROPIC_API_KEY?: string;
  OPENAI_API_KEY?: string;
  /** Meta Model API (Muse Spark): el proveedor activo. */
  META_API_KEY?: string;
}

export interface UserRow {
  id: string;
  email: string;
  google_sub: string | null;
  name: string | null;
  avatar_url: string | null;
  role: 'member' | 'owner';
  is_admin: number;
  subscription_status: 'trial' | 'active' | 'partner' | 'expired' | 'past_due' | 'cancelled';
  subscription_tier: 'standard' | 'corporate';
  subscription_end_date: string | null;
  payment_method: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  stripe_price_id: string | null;
  cancel_at_period_end: number;
  team_id: string | null;
  created_at: string;
  updated_at: string;
  last_login_at: string | null;
}

/** Variables de contexto que los middlewares adjuntan a cada request (Hono `c.var`). */
export interface AppVariables {
  user: UserRow | null;
  sessionId: string | null;
}

export type AppEnv = { Bindings: Env; Variables: AppVariables };
