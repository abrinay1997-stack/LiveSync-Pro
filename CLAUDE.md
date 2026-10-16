# CLAUDE.md — LiveSync Pro (contexto permanente para agentes)

> Léelo completo al iniciar cada sesión. Es la memoria del proyecto: si algo cambia
> (arquitectura, estado de la migración, decisiones), **actualiza este archivo en el mismo commit**.

## 1. Misión

LiveSync Pro (https://livesyncpro.com) es una plataforma web para **diseñar, predecir, alinear y operar
sistemas de audio en vivo** (line arrays, subwoofers, delay towers, acústica de sala, propagación
atmosférica, rigging, electricidad, logística). Objetivo del dueño: convertirse en **el estándar
universal de la medición y predicción de audio en vivo**, superando a d&b ArrayCalc, L-Acoustics
Soundvision, Meyer MAPP 3D y AFMG EASE Focus 3 en precisión, integración e inteligencia (IA).

Principio rector: **la verdad física primero**. Cada fórmula debe tener referencia (norma/paper),
test numérico contra valores de referencia y declaración explícita de sus límites. Nunca inventar
números (no `Math.random()` en resultados, no constantes mágicas sin fuente).

Idioma: la UI, los mensajes y la documentación están en **español**. El código y los identificadores
en inglés.

## 2. Ecosistema (3 repos, todos en GitHub `abrinay1997-stack/*`)

| Repo | Qué es | Hoy se sirve en |
|---|---|---|
| `LiveSync-Pro` (este) | App principal: motor físico + UI + cuentas/pagos | livesyncpro.com (Netlify, sitio `livesyncpro`) |
| `Manual-LiveSync-PRO` | Manual de usuario (React, contenido en `data/part*.ts`) | manual.livesyncpro.com (Netlify) |
| `LiveSync-PRO-Dataset-Explorer` | Base de conocimiento científico (101 conceptos en `data_*.ts`) | data-livesync.netlify.app |

Otros subdominios en Netlify (sin repo en esta sesión): `axiom.`, `spl.`, `support.`, `lab.livesyncpro.com`.
Visión: unificar todo en **una sola plataforma en Cloudflare** (app + manual + conocimiento + IA).

## 3. Stack y comandos (este repo)

- Frontend: React 18 + TypeScript + Vite 5, Tailwind por CDN (`index.html`), Three.js, Recharts, jsPDF.
- Tests: Vitest 1.6 + jsdom. La suite de física (`tests/`) debe pasar siempre (152+ tests).
- Node 22.

```bash
npm ci                 # dependencias del frontend
npx tsc --noEmit       # typecheck (excluye worker/ y docs/)
npx vitest run         # suite de física (tests/unit/physics, tests/regression)
npm run build          # tsc && vite build → dist/
```

Backend Cloudflare (carpeta `worker/`, paquete npm independiente):

```bash
cd worker && npm ci
npx tsc --noEmit       # typecheck del Worker
npx vitest run         # tests de API contra D1 local (Miniflare/workerd)
# Local completo (API + SPA + D1 local, sin Workers AI): requiere `npm run build` en la raíz
npx wrangler d1 migrations apply livesync-pro --local --env dev
npx wrangler dev --env dev   # crear worker/.dev.vars con SESSION_SECRET, GOOGLE_CLIENT_ID/SECRET
```

En desarrollo del frontend, `npm run dev` (Vite :3000) redirige `/api` a `wrangler dev` (:8787).

CI/CD (`.github/workflows/`): `ci.yml` corre ambas suites en cada push/PR. `deploy-cloudflare.yml`
despliega **staging** automáticamente en push a `main` y **producción solo manualmente**
(workflow_dispatch). Necesita los secretos de GitHub `CLOUDFLARE_API_TOKEN` y
`CLOUDFLARE_ACCOUNT_ID`; `worker/scripts/ensure-cloudflare.mjs` crea la D1 si falta, inyecta su id
y sube los secretos del Worker presentes en GitHub (GOOGLE_*, STRIPE_*, RESEND_API_KEY,
ANTHROPIC_API_KEY, OPENAI_API_KEY; SESSION_SECRET se genera solo).

## 4. Arquitectura

### 4.1 Motor físico (`utils/physics/**`, `utils/systemEngine.ts`, `utils/heatmapEngine.ts`)
Todo corre en el navegador. Entrada: `AppState` (`types.ts`). Salida: `CalculationResult`.
Módulos: `atmospheric.ts` (ISO 9613-1, velocidad del sonido), `acoustics.ts` (RT60, modos, STI,
reflexiones), `coupling.ts` (suma compleja de elementos, directividad, beamforming), `splEngine.ts`,
`alignment.ts`/`delays.ts`/`timeAlignment/` (delays, precedencia), `subwoofer/` (arreglos cardioide,
end-fire, gradiente), `crossoverIntegration/`, `roomEQ.ts`, `electrical.ts`, `rigging.ts`,
`unifiedAnalysis/` (agregador de diagnósticos y recomendaciones).

**Estado científico:** ver `docs/auditorias/2026-10-fisica/INFORME.md` (auditoría 16-oct-2026,
verificada numéricamente; scripts en la misma carpeta). Hay **2 CRÍTICOS y ~10 HIGH abiertos**
(signo del splay en `coupling.ts:457`, dimensionamiento eléctrico sin ampacidad, consumo eléctrico
8× sobreestimado, delay sub↔main sin geometría, trim de torres, directividad, heatmap ~20 dB
optimista, `roomEQ` con `Math.min` invertido, RT60 sin absorción de público, ganancia de suma
`20log(1+cosφ)` incorrecta, área de viento). Auditorías previas: `INFORME_AUDITORIA_CALCULOS.md`,
`CORRECCIONES_APLICADAS.md`, `AUDITORIA_RECTIFICACION.md`.
Algunos tests **fijan comportamiento erróneo** (p. ej. `gainShading.test.ts`): al corregir la física,
actualiza el test con el valor físicamente correcto y cita la referencia en el test.

### 4.2 Cuentas, proyectos y pagos — EN MIGRACIÓN Supabase → Cloudflare
- **Legado (aún en producción):** Supabase proyecto `LivesSyncPro` (ref `ggxghpvfdbvhikvszuuk`,
  us-east-2). Auth Google OAuth, tablas `profiles`, `projects`, `teams`, `license_keys`,
  `subscription_events`; RPCs `join_team_secure`, `redeem_license_key`, `create_corporate_team_action`,
  `remove_team_member`, `dissolve_team`, `get_team_owner_status`; Edge Functions Stripe en
  `supabase/functions/` (se conservan hasta el corte). En `main` el frontend aún usa supabase-js;
  en la rama de migración ya habla solo con el Worker (`lib/api.ts`).
  - El plan gratuito **pausa el proyecto tras 7 días sin uso** → la app queda "caída" (login y
    proyectos fallan). Fue restaurado el 16-oct-2026 para la migración.
  - Datos (16-oct-2026): 16 usuarios auth (11 con perfil), 17 proyectos, 6 equipos, 15 licencias.
- **Destino:** `worker/` = un Cloudflare Worker (Hono) que sirve la SPA (`../dist`) y la API
  `/api/*`, con **D1** (`worker/migrations/`), sesiones propias (cookie HttpOnly), Google OAuth
  propio (PKCE), Stripe (checkout/portal/webhook) y **gateway de IA** (Anthropic, OpenAI, Meta Llama
  vía Workers AI) con secretos en Cloudflare. Plan detallado: `docs/MIGRACION_CLOUDFLARE.md`.
- **Migración de datos:** `worker/scripts/export-supabase.sql` (un JSON con todo) →
  `node worker/scripts/supabase-to-d1.ts export.json > import.sql` →
  `wrangler d1 execute livesync-pro --remote --file import.sql`. Los archivos con datos van en
  `worker/scripts/out/` (ignorada por git). Probado con fixture en `worker/test/migration.test.ts`.
- **⚠️ No mergear la rama de migración a `main` antes del corte:** Netlify publicaría un frontend
  que espera `/api/*` y la app quedaría sin login. El corte es: desplegar el Worker en
  producción + importar datos + mover DNS, y recién entonces mergear.

### 4.3 Asistente de IA (`worker/src/ai/`, `/api/ai/*`)
Claude Opus 5.5 por defecto (`claude-opus-5-5`, SDK oficial, streaming, prompt caching del system
prompt, `fallbacks: "default"` ante rechazos), OpenAI (`gpt-5`, configurable) y Meta Llama 4
vía Workers AI. Presupuesto diario por usuario (`AI_DAILY_BUDGET_USD`, por defecto 0.50) y costo
registrado en `ai_usage`. El contexto del proyecto viaja en `<project_context>` dentro del mensaje
del usuario (nunca en el system prompt, para no romper la caché). Precios en `ai/pricing.ts`
(verificar OpenAI/Workers AI antes de producción). Pendiente: UI del chat y RAG con la base de
conocimiento (`knowledge/*.jsonl` de los repos Manual y Dataset Explorer).

## 5. Seguridad — reglas no negociables

1. **Secretos solo en Cloudflare** (`wrangler secret put`) o en variables de entorno del proveedor.
   Nunca en el repo, nunca en el bundle del cliente (`VITE_*` es público), nunca en logs.
2. **El servidor decide el acceso.** El cliente jamás escribe `subscription_status`, `tier`, `role`,
   `team_id` ni fechas de licencia. Esto corrige las fallas del sistema legado (ver
   `docs/SEGURIDAD.md`): RLS de `profiles` permitía autoasignarse licencia; `stripe-portal` y
   `stripe-checkout` confiaban en `userId` del body (IDOR); bypass por `localStorage.livesync_auth_token`;
   códigos de equipo de 4 dígitos adivinables; `profiles` legible por cualquier usuario.
3. Toda mutación pasa por: sesión válida → verificación de propiedad → validación de entrada →
   rate limit en acciones sensibles → `audit_log`.
4. Webhooks: verificar firma (Stripe) e idempotencia (`stripe_events`).
5. IA: presupuesto diario por usuario (`ai_usage`), sin exponer API keys, sin enviar PII innecesaria.
6. No publicar datos personales de usuarios (exports de BD) en git ni en artefactos.

## 6. Convenciones de trabajo

- Rama de desarrollo por sesión (la indica el sistema); commits pequeños y descriptivos en español
  o inglés; push frecuente (el contenedor de la sesión es efímero).
- Antes de push: `npx tsc --noEmit && npx vitest run` en raíz y en `worker/`.
- Cambios de física: incluir referencia (norma/paper/ecuación), test con valor numérico de
  referencia y nota en `docs/auditorias/`.
- No eliminar funcionalidades del usuario sin reemplazo; la migración debe ser transparente
  (los IDs de usuarios y proyectos de Supabase se preservan en D1).
- Equipo de agentes reutilizable en `.claude/agents/` (física, auditoría de seguridad, auditoría
  de cálculos, supervisor). Úsalos para revisar cambios grandes.

## 7. Estado actual y próximos pasos (actualizar en cada sesión)

Última actualización: **2026-10-16**.

Hecho:
- [x] Diagnóstico: Supabase estaba pausado (causa de la caída); restaurado. 3 repos leídos.
- [x] Auditoría física verificada numéricamente (`docs/auditorias/2026-10-fisica/`).
- [x] Auditoría de seguridad del sistema legado (`docs/SEGURIDAD.md`): 2 críticos, 4 altos.
- [x] Backend Cloudflare completo (`worker/`): auth Google PKCE, sesiones, proyectos, equipos,
      licencias, Stripe, webhook, gateway IA. 58 tests contra D1 local.
- [x] Frontend migrado a `lib/api.ts`; supabase-js y @google/genai eliminados. E2E verificado
      en workerd + Chromium.
- [x] Herramienta de migración de datos Supabase → D1 (validada contra la BD real sin extraer PII).
- [x] CI + despliegue automatizado a Cloudflare (`.github/workflows/`).
- [x] Equipo de agentes (`.claude/agents/`) y hook de inicio de sesión (`.claude/hooks/`).
- [x] Física: corregido el signo del splay (CRÍTICO, `coupling.ts`).

En curso / siguiente:
- [ ] Física: dimensionamiento eléctrico (ampacidad IEC 60364-5-52), consumo eléctrico real,
      `roomEQ` (`Math.max`), ganancia de suma `10·log(2+2cosφ)`, RT60 con público y aire; luego los
      demás HIGH/MEDIUM del informe (delay sub↔main con geometría, trim de torres, directividad,
      heatmap por bandas, área de viento, modelos de altavoz con IDs estables).
- [ ] 👤 Dueño: crear API token de Cloudflare y guardarlo en GitHub (`CLOUDFLARE_API_TOKEN`,
      `CLOUDFLARE_ACCOUNT_ID`), o reconectar el conector Cloudflare en claude.ai.
- [ ] 👤 Dueño: Google OAuth redirect URI `https://livesyncpro.com/api/auth/google/callback`
      (+ la de staging) y cargar `GOOGLE_CLIENT_ID/SECRET`; claves Stripe, Resend, Anthropic, OpenAI.
- [ ] Staging → importar datos → probar → DNS de livesyncpro.com a Cloudflare → webhook de Stripe
      → mergear a `main` → apagar Supabase/Netlify tras 30 días.
- [ ] UI del asistente de IA en la app + RAG (Vectorize) con Manual + Dataset Explorer.
- [ ] Unificar manual y base de conocimiento dentro de livesyncpro.com (rutas `/manual`, `/ciencia`).
- [ ] Compilar Tailwind (hoy por CDN) y dividir el bundle (>500 kB).

Limitaciones del entorno de agentes (cloud): la red bloquea `api.cloudflare.com` y los dominios
`*.livesyncpro.com`; el despliegue a Cloudflare se hace por GitHub Actions o por el conector.
El contenedor se reinicia sin aviso: **commit + push después de cada paso**.
