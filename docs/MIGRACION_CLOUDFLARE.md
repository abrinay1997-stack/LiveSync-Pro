# Migración Supabase + Netlify → Cloudflare

Objetivo: **todo LiveSync Pro en Cloudflare** — una sola plataforma, sin dependencias que se
pausen solas, con secretos centralizados, IA integrada y costo predecible.

## 1. Arquitectura destino

```
                    livesyncpro.com (zona DNS en Cloudflare)
                                   │
                    ┌──────────────┴──────────────┐
                    │   Worker "livesync-pro"     │
                    │  ┌───────────┐ ┌─────────┐  │
  navegador ───────►│  │ /api/*    │ │ assets  │  │  SPA Vite (dist/) servida
                    │  │ (Hono)    │ │ (SPA)   │  │  desde el edge
                    │  └─────┬─────┘ └─────────┘  │
                    └────────┼────────────────────┘
          ┌──────────────────┼───────────────────────────────┐
          ▼                  ▼                ▼               ▼
     D1 (SQLite)       Workers AI       Anthropic/OpenAI   Stripe / Google OAuth
  usuarios, sesiones,  (Meta Llama)     (API keys como     / Resend
  proyectos, equipos,                    secretos)
  licencias, uso IA
```

| Pieza legado | Reemplazo en Cloudflare |
|---|---|
| Netlify (hosting SPA) | Worker con Static Assets (`worker/wrangler.jsonc` → `assets.directory = ../dist`) |
| manual.livesyncpro.com y data-livesync.netlify.app | `/manual/` y `/ciencia/` dentro de `dist/` (`npm run build:platform`) |
| Supabase Auth (Google) | OAuth propio en el Worker (`/api/auth/google/*`), sesiones en D1 |
| Supabase Postgres + RLS + RPC | D1 + autorización en handlers (`worker/src/routes/*`) |
| Edge Functions Stripe | `/api/billing/checkout`, `/api/billing/portal`, `/api/stripe/webhook` |
| Secretos en Supabase/Netlify | `wrangler secret put` (cifrados en Cloudflare) |
| (no existía) IA | `/api/ai/chat` → Anthropic, OpenAI, Meta (Workers AI), con presupuesto por usuario |

## 2. Pasos (en orden) — el dueño solo interviene en los marcados 👤

1. ✅ Restaurar Supabase (estaba pausado) para poder exportar.
2. ✅ Esquema D1 (`worker/migrations/0001_init.sql`).
3. ✅ Worker: auth, proyectos, equipos, licencias, billing, webhook, IA + 58 tests con D1 local.
4. ✅ Frontend: `lib/api.ts` reemplaza a `supabase-js` (sin cambiar la UX). E2E verificado.
> Pasos 5, 7 y 8 explicados para no programadores, con nombres exactos y fases: `docs/GUIA_VARIABLES_DESPLIEGUE.md`.

5. 👤 **Dar acceso a Cloudflare** (una de dos):
   - Reconectar el conector *Cloudflare Developer Platform* en claude.ai → Settings → Connectors; o
   - Crear un API Token (plantilla "Edit Cloudflare Workers" + permisos D1 Edit y Zone DNS Edit)
     y guardarlo como secretos del repo en GitHub: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`.
     El workflow `.github/workflows/deploy-cloudflare.yml` despliega solo.
6. ✅ (automático) El workflow crea las D1 `livesync-pro` / `livesync-pro-staging` si no existen y
   aplica migraciones (`worker/scripts/ensure-cloudflare.mjs`).
7. 👤 **Google OAuth**: en Google Cloud Console → Credentials, añadir redirect URI
   `https://livesyncpro.com/api/auth/google/callback` (y la de staging). Cargar
   `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` como secretos del Worker.
8. 👤 Cargar secretos (como secretos de GitHub; el workflow los sube y genera `SESSION_SECRET`): `STRIPE_SECRET_KEY`,
   `STRIPE_WEBHOOK_SECRET`, `RESEND_API_KEY`, `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`.
9. ✅ Herramienta lista: `worker/scripts/export-supabase.sql` → `worker/scripts/supabase-to-d1.ts`
   (validada contra la BD real: 16 usuarios, 6 equipos, 17 proyectos, 15 licencias, sin huérfanos
   ni emails duplicados). **El archivo resultante contiene PII: no se versiona** (`scripts/out/`).
10. Desplegar a **staging**, importar datos, probar: login Google con usuario existente → ve sus
    proyectos; equipo; canje de licencia; checkout Stripe en modo test; webhook.
11. 👤 **DNS** (guía detallada en `docs/DNS_CLOUDFLARE.md`): mover `livesyncpro.com` a Cloudflare (cambiar nameservers en el registrador) o,
    si ya está, apuntar el dominio al Worker (`routes` con `custom_domain`). El manual y la base
    científica ya viajan dentro del Worker (`/manual/`, `/ciencia/`, CLAUDE.md §4.4): tras
    verificarlos en producción, crear en Cloudflare → Rules → Redirect Rules (o Bulk Redirects)
    `manual.livesyncpro.com/*` → `https://livesyncpro.com/manual/` (301, el `#ancla` se conserva en
    el navegador) y redirigir `data-livesync.netlify.app` a `https://livesyncpro.com/ciencia/`
    (`_redirects` de Netlify). `support.`, `axiom.`, `spl.` y `lab.` siguen en Netlify hasta migrarlos.
12. 👤 Stripe → Webhooks: endpoint `https://livesyncpro.com/api/stripe/webhook`, eventos
    `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`,
    `customer.subscription.updated`, `customer.subscription.deleted`.
13. Corte: re-exportar Supabase (delta final), importar, cambiar DNS, monitorear 48 h.
14. Desmantelar: pausar Supabase tras 30 días sin incidentes; quitar `@supabase/supabase-js`.

## 3. Mapeo de datos Supabase → D1

| Supabase | D1 | Notas |
|---|---|---|
| `auth.users` + `public.profiles` | `users` | Se preserva `id`. `google_sub` = `auth.identities.provider_id` (provider google). 5 usuarios auth sin perfil → se crean como `trial`. `full_name` → `name`. |
| `public.teams` (`team_code`, `owner_id`, `name`) | `teams` (`id` = `team_code`, `join_code` nuevo) | El código legado de 4 dígitos deja de servir para unirse (era adivinable); el dueño ve su nuevo código en la app. |
| `public.projects` | `projects` | `data` jsonb → TEXT JSON; `client` (siempre NULL) → `data._meta_client` ya existente. |
| `public.license_keys` (`type`, `status`, `duration_days`, `redeemed_by`) | `license_keys` + `license_redemptions` | `type` se normaliza a minúsculas (`Corporate` → `corporate`). `status='used'` → `redemptions = max_redemptions = 1`. `status='disabled'` → `max_redemptions = 0`. |
| `public.subscription_events` | `subscription_events` | 0 filas al 16-oct-2026. |

## 4. Riesgos y mitigación

- **Pausa de Supabase durante la migración** (7 días sin tráfico): re-restaurar desde el
  dashboard o con el conector antes de exportar.
- **Usuarios con login por email** (1 identidad `email`): el nuevo sistema solo ofrece Google;
  ese usuario podrá entrar con Google si el email coincide y está verificado.
- **Pagos en curso**: Stripe no cambia de cuenta; solo el endpoint del webhook. Durante el corte
  ambos webhooks (Supabase y Cloudflare) pueden coexistir; el de Cloudflare es idempotente.
- **Rollback**: Netlify y Supabase siguen intactos hasta el paso 14; revertir DNS basta.
