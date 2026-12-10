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
| `Manual-LiveSync-PRO` (público) | Manual de usuario (React, contenido en `data/part*.ts`) | manual.livesyncpro.com (Netlify) → destino `livesyncpro.com/manual/` |
| `LiveSync-PRO-Dataset-Explorer` (público) | Base de conocimiento científico (136 conceptos en `data_*.ts`) | data-livesync.netlify.app → destino `livesyncpro.com/ciencia/` |

Otros subdominios en Netlify: `axiom.` (repo público `LiveSync-Axiom`), `spl.` (`LiveSync-PRO-SPL-METER`),
`support.`, `lab.livesyncpro.com`; repos públicos relacionados: `LiveSync-Desing`,
`LiveSync-PRO-x-Audio-Concept` (no adjuntos a la sesión; se leen con `git clone` anónimo).
Visión: unificar todo en **una sola plataforma en Cloudflare** (app + manual + conocimiento + IA).
Hecho para manual y ciencia (§4.4); los demás sitios pueden sumarse igual.

## 3. Stack y comandos (este repo)

- Frontend: React 18 + TypeScript + Vite 5, Tailwind 3 compilado en el build (`tailwind.config.js`,
  `index.css`, + `tailwindcss-animate`), Three.js, Recharts, jsPDF. Cabeceras de seguridad de la SPA en
  `public/_headers`.
- Tests: Vitest 1.6 + jsdom. La suite (`tests/`) debe pasar siempre (física, asistente, auditoría, esquema: 1070+ tests).
- Node 22.

```bash
npm ci                 # dependencias del frontend
npx tsc --noEmit       # typecheck (excluye worker/ y docs/)
npx vitest run         # suite de física (tests/unit/physics, tests/regression)
npm run build          # tsc && vite build → dist/
npm run build:platform # build + manual y ciencia dentro de dist/ (scripts/build-platform.mjs, §4.4)
npm run inventory      # regenera worker/knowledge/app-inventory.json (lo que lee la IA); `inventory:check` lo exige en CI (§4.6)
npx tsx scripts/run-config-audit.ts   # auditoría técnica del configurador → docs/auditorias/2026-10-configurador/RESULTADOS.{json,md} (~3,5 min)
npx tsx worker/scripts/e2e-server.ts --port 8811 &  # (tras npm run build) Worker real + IA SIMULADA para probar en navegador
node scripts/e2e/configurator.mjs --base http://localhost:8811   # recorrido E2E en Chromium (capturas + e2e-resultado.json)
```

Backend Cloudflare (carpeta `worker/`, paquete npm independiente):

```bash
cd worker && npm ci
npm run typecheck      # typecheck del Worker (src con tipos Workers + tests/scripts con tipos Node)
npx vitest run         # tests de API contra D1 local (Miniflare/workerd), 106+ incluidos los de seguridad
node scripts/sync-knowledge.mjs   # regenera knowledge/corpus.json desde los repos Manual y Dataset
# Local completo (API + SPA + D1 local, sin Workers AI): requiere `npm run build` en la raíz
npx wrangler d1 migrations apply livesync-pro --local --env dev
npx wrangler dev --env dev   # crear worker/.dev.vars con SESSION_SECRET, GOOGLE_CLIENT_ID/SECRET
```

En desarrollo del frontend, `npm run dev` (Vite :3000) redirige `/api` a `wrangler dev` (:8787).

CI/CD (`.github/workflows/`): `ci.yml` corre ambas suites en cada push/PR. `deploy-cloudflare.yml`
despliega **staging** automáticamente en push a `main` **o a la rama de la migración**
(`claude/affectionate-faraday-gr7n50`; ignora cambios solo de docs/*.md) y **producción solo
manualmente** (workflow_dispatch, solo desde `main`). Sin los secretos de repositorio
`CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` el job `check` omite todo (no gasta minutos).
`worker/scripts/ensure-cloudflare.mjs` crea la D1 si falta, inyecta su id, sube los secretos del Worker
presentes en GitHub (GOOGLE_*, STRIPE_*, RESEND_API_KEY, ANTHROPIC_API_KEY, OPENAI_API_KEY;
SESSION_SECRET se genera solo; descarta una clave de Stripe del modo equivocado) y calcula la URL del
entorno (staging: `livesync-pro-staging.<subdominio de la cuenta>.workers.dev`) → `wrangler deploy
--var APP_ORIGIN:…` (+ `STRIPE_PRICE_*` desde las *variables* del environment de GitHub, para los
precios de prueba de staging). Al final consulta `/api/health`, que publica solo booleanos de
configuración (`configured.database`, `login_google`, `ai`, `payments_stripe`…).
**Guía para el dueño** (no programador) de qué secreto va dónde: `docs/GUIA_VARIABLES_DESPLIEGUE.md`.

## 4. Arquitectura

### 4.1 Motor físico (`utils/physics/**`, `utils/systemEngine.ts`, `utils/heatmapEngine.ts`)
Todo corre en el navegador, **fuera del hilo principal**: la simulación, el análisis unificado y la malla
del mapa 3D se ejecutan en un Web Worker (`workers/physics.worker.ts`, tareas en `utils/physicsTasks.ts`,
cliente con respaldo en el hilo principal en `utils/physicsClient.ts`). Al enviar el resultado, la lista de
contribuidores por punto de los mapas de beamforming (~55 MB) se sustituye por `phaseCoherence`
(`compactForTransfer`, ~2.8 MB). Entrada: `AppState` (`types.ts`). Salida: `CalculationResult`.
Módulos: `atmospheric.ts` (ISO 9613-1, velocidad del sonido), `acoustics.ts` (RT60, modos, STI,
reflexiones), `coupling.ts` (suma compleja de elementos, directividad, beamforming), `splEngine.ts`,
`alignment.ts`/`delays.ts`/`timeAlignment/` (delays, precedencia), `subwoofer/` (arreglos cardioide,
end-fire, gradiente), `crossoverIntegration/`, `roomEQ.ts`, `electrical.ts`, `rigging.ts`,
`unifiedAnalysis/` (agregador de diagnósticos y recomendaciones).

**Precisión en tres niveles** (para el dueño y para no prometer de más): `docs/PRECISION_CALCULOS.md` —
matemática verificada, física corregida y referenciada, **validación contra la realidad pendiente** (datos
medidos GLL/CLF, comparación con ArrayCalc/Soundvision y mediciones de campo).
**Estado científico:** ver `docs/auditorias/2026-10-fisica/INFORME.md` (auditoría 16-oct-2026,
verificada numéricamente; scripts en la misma carpeta; sección "Correcciones aplicadas").
Corregidos el 16-oct: signo del splay (CRÍTICO), dimensionamiento eléctrico por ampacidad
IEC 60364-5-52 + PE (CRÍTICO), consumo real de amplificadores (1/8 de potencia), topes del Room EQ,
ganancia de suma coherente `10·log(2+2cosφ)`, RT60 con público/aire/Eyring continuo.
Corregidos el 17-oct: delay sub↔main con geometría real en FOH (`calculateSubMainAlignment`), trim de
torres en el punto de referencia del delay con Δ de Haas (`calculateTowerGainTrim`), modelos de
altavoz con ids estables y resolvedor único `findSpeakerModel` (constants.ts) con avisos explícitos.
Tercera tanda del 17-oct (correcciones 10–18): viento por modelo y estática de la brida, bobina 20·log,
neutro con armónicos (Anexo E), salidas fabricadas eliminadas (sin `Math.random()`), unidades ft→m,
geometría de cadena, directividad por elemento (`elementDirectivity.ts`), mapa por bandas con factor de
cresta (`bandHeatmap.ts`) y mapa 3D con el nivel real (`systemLevelMap.ts`). Suite: 310 tests.
Ronda 3C del 18-oct (correcciones 19–23): STI IEC 60268-16 ed. 4 con campo directo y ruido de fondo,
modos sin truncar con Schroeder, Cramer + viento por trayecto con azimut del escenario, subgraves con
fuentes imagen (SBIR) y cobertura HF del arreglo curvo. Suite: 364 tests.
Ronda 4 del 18-oct (correcciones 24–28): coupling lf/hf con la cadena real (el signo de θ no alteraba el
resultado: dos inversiones compensadas), suma de línea del `splEngine` caja a caja por bandas de 1/3 oct
(`thirdOctave.ts`), reflexión de suelo con Q esférico Chien–Soroka + Delany–Bazley (`groundReflection.ts`,
desactivada por defecto), métricas del panel de análisis en una sola base (LAeq ponderado A sobre el área
del mapa) y Q de Molloy. Suite: 443 tests.
Ronda 4B del 19-oct (correcciones 29–39, auditoría independiente de la ronda 4): fuente única de métricas
en operación (`systemLevelMetrics.ts`: cobertura con el sistema ajustado al objetivo, capacidad/headroom
aparte; panel, PDF y mapa 3D coinciden), torres y front fill en LAeq dB(A), mapa 3D por bandas en A
(nodos exactos + corrección interpolada), objetivo por banda ponderado A, avisos de HF sin el falso
"grating lobes", Molloy sin el ángulo de sitio, efecto suelo desde el centro acústico, público sobre el
suelo de debajo en graves y opción "césped compactado". Suite: 478 tests.
Ronda 5 del 20-oct (correcciones 40–43 y 5B-1…5B-3; informes `RONDA5A_*.md`, `RONDA5B_*.md`): subs cardioide
y end-fire en el `splEngine` (`subwoofer/subArrayLayout.ts`, fuente única de la geometría), trim de torres con
LAeq por bandas en A, lóbulos de rejilla por vía con el ARF de WST (`lineArraySampling.ts`; fin del falso
"CRÍTICO 983 Hz" en K2), delay sub↔main del end-fire desde su centro acústico equivalente, STI cotejado con
pyrato (IEC 60268-16), clases Nord2000 confirmadas y mecánica del array (`rigging.calculateArrayMechanics`:
CdG, pickpoint, motores, eslabones; UI con los puntos del bumper); auditoría independiente (`AUDITORIA_RONDA5.md`):
el retardo del main (subs detrás o end-fire) pasa a torres, front fill y preset (corrección 44). Suite: 546 tests.
Ronda 6 del 29-nov (decisiones del dueño delegadas, H-02/H-05/H-06/H-09; informe `docs/auditorias/2026-10-configurador/INFORME.md` §5.1,
revisadas por una auditoría independiente): altura de torre = cota ABSOLUTA de la caja superior (motor, vista 3D y DXF coinciden;
por defecto = altura del PA, máx. 30); umbrales de rigging 60/80 % en `shared/schema/limits.ts` aplicados al punto MÁS cargado y al bridle
(criterio de LiveSync, NO una norma; referencia a contrastar: DGUV Información 215-313); amplificador genérico con PF 0.70 y 3.er armónico
topado en 1/√3 (neutro ≤ √3 × fase; sin tope daba 71 %); **viento en dos campos**: `windSpeed` = media (acústica: retardos, refracción) y
`windGustMs` = ráfaga de diseño (rigging y límites operativos; 0 = sin dato → se usa la media), `lib/weather.ts` pide m/s, comprueba
`current_units` y rellena ambos. Suite: 1073 tests (raíz) y 363 (worker).
**Abiertos:** capacidad real del generador ante el arranque (el veredicto `generatorCanHandle`, siempre «CRÍTICO», se retiró el 10-dic: ahora el arranque se juzga
contra el breaker principal con IEC 60898-1 Tabla 7, `inrushBreakerAdvice`; falta un modelo de generador con su reactancia subtransitoria, ISO 8528),
perfil «carga sobre personas» (50 % del WLL en eslingas/cadenas/grilletes, DGUV 215-313), ráfaga del EVENTO (máximo de la ventana, no del
instante) y perfil de altura (EN 1991-1-4), mapa por bandas con 5 subfrecuencias (p95 1.5–3 dB por celda; modo `subFrequencies: 'adaptive'`
disponible pero ~8× más lento), texto oficial del STI (espectro 250/500 Hz, ed. 5), torres sin inclinación,
WLL de eslabón y factores EN 17206/DGUV, disposiciones de subs de `subArrayStats`/DXF/`SubPolarPlot` distintas
de la configurada, CSA con filas sin equilibrar (M1: falta el preset de la caja trasera), geometría de vías de
las columnas (B4), `splReferenceSpace` por modelo y datos medidos GLL/CLF por modelo (lista completa al final
del INFORME).
Auditorías previas: `INFORME_AUDITORIA_CALCULOS.md`, `CORRECCIONES_APLICADAS.md`, `AUDITORIA_RECTIFICACION.md`.
Algunos tests **fijan comportamiento erróneo**: al corregir la física, actualiza el test con el valor
físicamente correcto y cita la referencia en el test.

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
  `node worker/scripts/supabase-to-d1.ts export.json [--reset] [--counts-only] > import.sql` →
  `wrangler d1 execute <db> --remote --file import.sql`. Automatizado en `.github/workflows/import-data.yml`
  (secreto `SUPABASE_DB_URL`, "Session pooler"): staging se lanza con un push que cambie
  `worker/import-requests/staging.json` y **vacía antes staging** (`RESET_STATEMENTS`); producción solo a mano
  desde `main` y se niega si ya hay usuarios. Los datos nunca tocan git, artifacts ni registros (solo
  recuentos; los errores de SQL se resumen sin la sentencia). Si se trabaja a mano, los archivos van en
  `worker/scripts/out/` (ignorada por git). Probado en `worker/test/migration.test.ts`.
- **⚠️ No mergear la rama de migración a `main` antes del corte:** Netlify publicaría un frontend
  que espera `/api/*` y la app quedaría sin login. El corte es: desplegar el Worker en
  producción + importar datos + mover DNS, y recién entonces mergear.

### 4.3 Asistente de IA (`worker/src/ai/`, `/api/ai/*`, `/api/config-runs`)
**Un solo proveedor activo, detrás de una capa interna** (decisión 2026-10-21, `docs/PLAN_IA_CONFIGURADOR.md`): la
variable `AI_PROVIDERS` (por defecto `muse`) lista los proveedores que PUEDEN usarse y solo se usa el primero que
además tenga credencial; sin `META_API_KEY` el asistente responde 503 `AI_NOT_CONFIGURED` y **nunca** recurre a otro en
silencio. El activo es **Meta Muse Spark** (Meta Model API `https://api.meta.ai/v1`, compatible con OpenAI; secreto
`META_API_KEY`; modelo `muse-spark-1.3-contributor`, sustituible con `META_MODEL`; el tier `-contributor` permite a Meta
usar las conversaciones para mejorar sus modelos: la UI y `/privacidad/` lo avisan). Claude (`claude-opus-5-5`, SDK
oficial), OpenAI (`gpt-5`, claves `sk-…`) y Llama 4 (Workers AI) siguen en `ai/providers.ts` pero **desactivados**:
reactivarlos = añadir su id a `AI_PROVIDERS` en todos los entornos de `wrangler.jsonc` + su secreto (los Claude 5.x razonan
y el razonamiento cuenta en `max_tokens`: Sonnet 5.5 con `thinking: between_tools`, Opus 5.5 con 8.000 tokens). La
interfaz no elige proveedor ni modelo (la petición ignora `provider`); ni la API ni los mensajes al usuario los nombran
(`/api/ai/status` → `{plan, ai, trial_remaining, available, shares_data, …}`; `/api/health` → `ai: boolean`). Errores
neutros ("El asistente no pudo completar la solicitud (código 502)…", detalle solo en `console.error`), un reintento ante
5xx o red solo si aún no se entregó texto, 60 s de tiempo máximo (`AI_TIMEOUT`, **sin datos**: cada fragmento lo reinicia), respuesta JSON sin
streaming admitida. **Respuesta vacía (staging 21-oct, igual que Opus 5.5 el 19-oct):** un modelo que razona puede gastar `max_tokens`
pensando y no escribir nada; `streamChat` lee `content` como cadena o como lista de partes, registra un diagnóstico SIN contenido
(`[ai/muse] respuesta sin texto` con nombres de campos, `finish`, tokens de razonamiento) y el chat responde `AI_EMPTY_RESPONSE`
(la pregunta de bienvenida no se descuenta); la burbuja del asistente nunca muestra el indicador de carga si no hay `busy`. Límites de
salida de Muse: 8.000 (Pro) / 4.000 (Gratis) por ese motivo (`MAX_OUTPUT_TOKENS`, `freeMaxOutputTokens`).
`ai/gateway.ts` es la capa única de `/chat` y `/configure`: selección de proveedor, plan Gratis (una pregunta de
bienvenida cuenta igual en ambos), rate limit, **reserva atómica** del costo máximo en `ai_usage` (máx. 2 peticiones en
curso por usuario), presupuesto diario (`AI_DAILY_BUDGET_USD`, 0.50) y SSE con **progreso real** (`shared/schema/progress.ts`:
cada paso solo tras ejecutarse; en Workers el reloj solo avanza con E/S, así que los pasos de solo CPU miden ~0 ms).
Identidad en `ai/systemPrompt.ts` (estable): "el asistente de IA de LiveSync Pro", sin afirmar autoría del modelo; en el chat
no modifica el proyecto. **La IA propone, el código valida, el usuario decide:** `POST /api/ai/configure` (intents
`prefill`/`review`) pide propuestas en NDJSON, el parser tolerante (`ai/configureParser.ts`) las extrae y cada una pasa por
`validateProposal` (`shared/schema/validate.ts`) contra el inventario (`knowledge/app-inventory.json`, generado por
`scripts/generate-app-inventory.ts`; `ai/inventory.ts`) y la configuración recibida; el servidor nunca escribe en el
proyecto. **Registro de ejecuciones:** `/api/config-runs` (D1 `config_runs`, migración 0005; solo el propietario, redacta
secretos y correos, ≤ 120 kB, 200 por usuario, 180 días). El contexto del proyecto viaja en `<project_context>` (con `<`
escapado) dentro del mensaje del usuario (nunca en el system prompt, para no romper la caché). **Privacidad (auditoría 21-oct,
`docs/SEGURIDAD.md`):** solo salen las entradas del motor. El cliente descarta el nombre del cliente (`_meta_client`), el nombre del
proyecto, `fohConfig.notes` y `fohInfrastructure` (`shared/schema/privacy.ts: stripPrivate`) y el servidor no se fía:
`ai/configSanitize.ts` reduce `config` y el contexto del chat a las rutas del inventario (también para `config_runs`).
`config_runs` tiene cuota por plan (Gratis 10 × 80 kB; de pago 200 y 12 MB). Los supuestos que mejoran un margen de seguridad
(viento, amplificador, perfil de carga) son `confirm`. **Principio de diseño (dueño, 21-oct): el motor calcula, la IA lee y recomienda.** La IA nunca recalcula (quema tokens y duplica al
motor): recibe el RESUMEN del motor (`lib/audit/digest.ts: buildEngineDigest` = `metricas` + `hallazgos` priorizados con `parametros` y
`accion`) en `<project_context>`/`<engine_results>` y propone cambios de parámetros; el chat calcula con el motor si no hay resultados
(`onEnsureResult`) y el botón «Analizar mi diseño y proponer cambios» abre el asistente en `entry='analyze'` (sin preguntas: el motor calcula,
la IA propone, el usuario elige, antes→después con el motor, aplicar con historial). **Respuesta vacía del modelo real:** salvaguarda de un
reintento sin streaming (Muse) y, en staging, `AI_DEBUG=1` añade al error la ESTRUCTURA del flujo (sin contenido) para diagnosticarlo con una captura.
**Base de conocimiento:**
`worker/knowledge/corpus.json` (47 secciones del manual + 136 conceptos científicos) con recuperación BM25 en memoria
(`ai/knowledge.ts`, genérica); el modelo cita `[n]` y la UI muestra las fuentes. UI: `components/ai/AssistantPanel.tsx`.
Precios en `ai/pricing.ts` (verificar antes de producción).

### 4.5 Planes: Gratis y Pro (`docs/ESTRATEGIA_CRECIMIENTO.md`)
"La física es gratis": el plan **Gratis** (sin tarjeta) tiene el motor completo, 3 proyectos propios en la
nube (`FREE_PROJECT_LIMIT`, inserción atómica; los proyectos que ya existían se conservan y se editan),
mapa por bandas solo a 1 kHz, PDF con pie y **3 preguntas de bienvenida** al Ingeniero IA de por vida
(el mismo proveedor único, ≤ 2.000 tokens, reserva atómica con tope global diario `AI_FREE_DAILY_USD`, filas
`ai_usage.plan = 'free'`, migración 0004; conversación corta, reserva con cota superior en bytes, tope de
0.10 USD por pregunta y 10 por IP/día; `AI_FREE_DAILY_USD="0"` la apaga). **Pro** desbloquea exportación DXF y PDF sin
marca, nube ilimitada, todas las bandas e IA completa (salida máx. 4.000 tokens). El servidor publica
`plan` y `features` en `/api/auth/me` (`lib/entitlements.ts: planFor, featuresFor`); `has_access`
sigue siendo "plan de pago vigente". Oferta "Fundadores": código promocional de Stripe +
`LAUNCH_PROMO_*` → `GET /api/public/promo`. Tests: `worker/test/freemium.test.ts`.
**Precios (decisión del dueño, 20-oct): los tres planes en mensual y anual** — Pro 20 USD/mes o 199/año, Partner
25 o 249, Corporativo PRO (hasta 10 personas) 99 o 990; el anual ≈ 2 meses gratis. Importes en una sola fuente
(`lib/plan.ts: PLAN_PRICES`, selector `components/billing/IntervalToggle.tsx` en landing, Planes, paywall,
Directorio y Project Hub). Servidor: `STRIPE_PRICE_<PLAN>_MONTHLY` / `_ANNUAL` (los únicos que se venden; checkout
con `interval`) y los anteriores `STRIPE_PRICE_<PLAN>` (anuales de 97/199/499) solo reconocidos para quien ya los
paga (`lib/stripe.ts: tierForPrice`). Tests: `worker/test/billing-intervals.test.ts`. El tope mensual de IA ya
no hace falta con el modelo barato (tope diario de 0.50 USD por usuario; verificar precios en staging).

### 4.6 Configurador asistido, inventario técnico y auditoría (`shared/schema/`, `components/wizard/`, `scripts/audit/`)
Plan y estado: `docs/PLAN_IA_CONFIGURADOR.md`. Informe con evidencias: `docs/auditorias/2026-10-configurador/INFORME.md`.
- **Inventario técnico** (`shared/schema/{params,rules,inventory}.ts`, código puro sin dependencias de React ni del motor):
  107 parámetros (uno por hoja de `AppState`, con etiqueta literal de la interfaz, unidad, rango válido y habitual, opciones
  explicadas, catálogo, `appliesWhen`, módulos que lo usan, permiso de la IA `propose`/`confirm`/`readonly` y limitaciones),
  60 reglas deterministas (`runRules`), 22 módulos, 67 resultados y 8 catálogos de equipos. `scripts/generate-app-inventory.ts`
  lo vuelca a `worker/knowledge/app-inventory.json` (el Worker NO importa `shared/schema/inventory.ts`). **Tras cambiar
  `params.ts`, `rules.ts`, `inventory.ts` o `AppState`, ejecuta `npm run inventory`** (CI falla si está desactualizado).
  Al corregir un comportamiento del motor que el registro describe como limitación, actualiza el texto del registro.
- **La IA propone, el código valida, el usuario decide** (`shared/schema/validate.ts`: `validateProposal`, `diffStates`,
  `undoChangeSet`): rechaza rutas peligrosas (`__proto__`), campos del servidor, rangos, tipos, equipos fuera del catálogo y
  altas/bajas de torres; las de seguridad (`aiAccess: 'confirm'`) exigen confirmación aparte. `null` es válido solo donde el
  valor por defecto del parámetro es `null`. Corpus hostil en `scripts/audit/inventoryProbes.ts` (`tests/unit/audit/proposalFuzz.test.ts`).
- **Asistente guiado** (`components/wizard/`): UNA pregunta por pantalla, fondo `#0a0a0a`, píldoras, barra de porcentaje y Enter
  para continuar (diseño pedido por el dueño; no volver al formato denso). Secuencia en `lib/wizard/steps.ts`
  (`WIZARD_QUESTIONS`: básicas → «¿quieres afinar?» → detalle `advanced` → revisión); se adapta (sala solo en interior, subs
  solo con subs…). Servicios inyectados (`WizardServices`): inventario, reglas, motor (Web Worker), cliente de IA, registro.
  `ConfigWizardHost` los prepara al abrirse. Historial de cambios (`AppState.configHistory`, máx. 20) con deshacer; no se envía a la IA.
- **Entradas inválidas**: `utils/physics/units.ts: sanitizeStateInputs` (dentro de `normalizeStateUnits`) sustituye `NaN`/`null`/
  `Infinity` y recuentos negativos por el valor por defecto en la frontera del motor.
- **Auditoría técnica** (`scripts/audit/*`, `scripts/run-config-audit.ts`): 8 escenarios profesionales, pruebas metamórficas,
  invarianza de unidades, ISO 9613-1/-2, rendimiento y perfil de CPU, análisis de capacidades por ausencia de parámetros,
  sondeos de rango con el inventario (≈400 ejecuciones), cobertura del contexto de la IA y propuestas hostiles. Sin referencia
  fiable un caso es «no concluyente», nunca aprobado. Referencias físicas independientes en `lib/audit/reference.ts`
  (velocidad del sonido por mezcla de gases ideales: la comparación con aire seco daba falsos fallos con calor y humedad).
- **Panel de hallazgos** (`components/audit/*`): críticos / avisos / recomendaciones, pruebas y cambios con deshacer (el deshacer
  valida cada valor contra el inventario: `undoChangeSet(state, id, inv)`; el historial viaja en el proyecto y no es de fiar).
- **E2E** (`worker/scripts/e2e-server.ts` + `scripts/e2e/configurator.mjs`): Worker real + D1 en memoria + SPA compilada + proveedor
  de IA SIMULADO que habla el protocolo NDJSON real. Ejerce el cable de punta a punta; NO prueba el modelo real.

### 4.4 Plataforma unificada (`/manual/`, `/ciencia/`)
El manual y la base científica se **compilan dentro de `dist/`** de la app y los sirve el mismo
Worker (assets estáticos): un dominio, un despliegue, sin Workers ni DNS extra.
`scripts/build-platform.mjs` lee `platform.json` (repo + **commit fijado** de cada sitio), compila
cada repo con `vite build --base ./ --outDir dist/<ruta>` y `SITE_URL=https://livesyncpro.com/<ruta>/`
(canonical), y falla si el HTML resultante tiene rutas absolutas. Ambos sitios navegan por hash
(`/manual/#seccion`, `/ciencia/#id_concepto`), así que no necesitan reglas de servidor; `/manual`
redirige a `/manual/` (307 de Workers Assets, conserva el hash). Caché inmutable de
`/manual/assets/*` y `/ciencia/assets/*` en `public/_headers`. Sin CDN de terceros en runtime
(Tailwind compilado y KaTeX empaquetado en ambos repos).
- Publicar cambios del manual o de la ciencia: commit/push en su repo → aquí
  `node scripts/build-platform.mjs --pin` (con los repos hermanos en el commit deseado) → commit.
  El CI y el deploy clonan los repos públicos en esos commits (`satellites/`, ignorada) y compilan
  con `--strict`.
- Las citas del asistente enlazan a las páginas internas (`url`: `/manual/#id`, `/ciencia/#id`) y a
  la fuente original (`source_url`: paper/DOI); lo genera `worker/scripts/sync-knowledge.mjs`.
- Enlaces en la UI: `lib/brand.ts` (`MANUAL_URL`, `SCIENCE_URL`), en la landing y en Ayuda.
- Logo: original del dueño en la raíz (`LogoLiveSyncPro.png`, 600×521, onda blanca sobre transparente);
  derivados en `public/` de los 3 repos: `logo-livesyncpro.png` (256 px), `favicon.png`, `apple-touch-icon.png`
  y, en la app, `og-image.png` (tarjeta 1200×630 para redes). Sin CDN de terceros en runtime.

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

Última actualización: **2026-11-29** (rama de migración al día; **GitHub Actions no ejecutaba jobs el 29-nov** —fallan en 1 s sin pasos ni registros, incluso con una confirmación solo de documentos—, así que staging seguía con el código del 21-oct; causa no confirmada, probable bloqueo de facturación/uso de Actions de la cuenta: comprobar primero). Informe de estado y hoja de ruta para el dueño: `docs/ESTADO_PROYECTO.md`
(programación ≈ 92 %, operación ≈ 35 %, total ≈ 75–80 %). Staging en línea y probado por el dueño:
`https://livesync-pro-staging.abrinay1997.workers.dev` (login Google; la IA de producción es solo Muse Spark contributor, §4.3).

Hecho:
- [x] Diagnóstico: Supabase estaba pausado (causa de la caída); restaurado. 3 repos leídos.
- [x] Auditoría física verificada numéricamente + 9 correcciones CRÍTICAS/HIGH (ver §4.1).
- [x] Auditoría de seguridad del sistema legado (`docs/SEGURIDAD.md`): 2 críticos, 4 altos.
- [x] Backend Cloudflare completo (`worker/`) + auditoría independiente del backend nuevo:
      2 ALTOS y 7 MEDIOS corregidos con tests de explotación (77 tests contra D1 local).
- [x] Frontend migrado a `lib/api.ts`; supabase-js y @google/genai eliminados; Tailwind compilado.
- [x] Asistente "Ingeniero IA" con streaming, contexto del proyecto y base de conocimiento citada.
- [x] Herramienta de migración Supabase → D1 (validada contra la BD real sin extraer PII).
- [x] CI + despliegue automatizado y endurecido (`.github/workflows/`).
- [x] Equipo de agentes (`.claude/agents/`) y hook de inicio de sesión (`.claude/hooks/`).
- [x] Manual y Dataset Explorer: CLAUDE.md propio, contenido corregido, procedencia real restaurada,
      exportación JSONL para la IA, configuración de Cloudflare.

En curso / siguiente:
- [ ] Física: resto de HIGH/MEDIUM (§4.1 "Abiertos").
- [ ] 👤 Dueño: seguir `docs/GUIA_VARIABLES_DESPLIEGUE.md` — fase 1 (token y Account ID de Cloudflare,
      subdominio workers.dev, Google OAuth con las URIs de staging/apex/www, Anthropic) → primer staging;
      fase 2 (Stripe en modo prueba por environment `staging`); fase 3 (producción, con el corte).
- [x] Asientos del Corporativo: 10 personas en toda la UI, como el servidor (`teams.max_members`) y el manual.
- [x] Planes mensual y anual en los tres planes (§4.5); falta que el dueño cree los 6 precios en Stripe
      (guía, fase 2). El tope mensual de IA ya no hace falta: con Muse Spark contributor (≈0,10/0,20 USD por millón de
      tokens) el tope diario de 0,50 USD por usuario es inalcanzable en la práctica (verificar precios en staging).
- [ ] Revisar a mano las licencias marcadas `REVISAR` por `supabase-to-d1.ts` antes del corte.
- [ ] 👤 Dueño: trasladar el DNS de livesyncpro.com a Cloudflare sin cambiar destinos (guía paso a paso
      y registros a conservar en `docs/DNS_CLOUDFLARE.md`; ojo con MX/TXT del correo y con DNSSEC).
- [ ] Staging → importar datos → probar → DNS de livesyncpro.com a Cloudflare → webhook de Stripe
      → apagar Edge Functions de Supabase → mergear a `main` → apagar Supabase/Netlify tras 30 días.
- [x] Manual y base científica dentro de livesyncpro.com (`/manual/`, `/ciencia/`, §4.4), probado
      en workerd + Chromium; citas de la IA enlazadas a las fichas internas. Falta el corte de DNS y
      las redirecciones de los subdominios (docs/MIGRACION_CLOUDFLARE.md, paso 11).
- [x] Logo del dueño alojado en los 3 repos (favicon, apple-touch, tarjeta para redes); fuera el CDN de aweber.
- [ ] Al mergear los repos satélite a su `main`, volver a fijar `platform.json` (`--pin`).
- [x] CSP estricta en modo informe + `/api/csp-report`; fuentes locales; importmap de AI Studio
      eliminado (docs/SEGURIDAD.md, "CSP estricta").
- [ ] Pasar la CSP a obligatoria tras verificarla en staging.
- [x] Directorio: PayPal (sin registro en el servidor) sustituido por Stripe Checkout (partner/corporate).
- [x] Bundle dividido: entrada 2.07 MB → 327 kB (la landing ya no descarga Three.js, Recharts,
      jsPDF ni el motor); vistas con `React.lazy`, motor/PDF/DXF con `import()` (App.tsx,
      ResultsView.tsx). Verificado: hub → cálculo → 3D → PDF/DXF sin errores.
- [x] Freemium completo (§4.5): servidor (plan Gratis/Pro, límites atómicos, IA de bienvenida con tope
      global, oferta de lanzamiento) e interfaz (`lib/plan.ts`, `components/billing/*`: UpgradeModal,
      PlansView, PromoBanner, PlanContext; pie del PDF en `utils/pdfWatermark.ts`; bandas con candado;
      landing con plan Gratis). Verificado de punta a punta en workerd + Chromium con un usuario Gratis.
- [x] Manual actualizado al freemium (§2.2 Planes, §2.3 cómo se desbloquea Pro), `platform.json` re-fijado
      y corpus de la IA regenerado.
- [ ] 👤 Dueño: crear en Stripe el cupón 30 % `forever` y el código FUNDADORES (100 canjes, 60 días) y
      fijar `LAUNCH_PROMO_*` en el Worker; revisar la estrategia y los precios.
- [x] jsPDF 2.5 → 4.2.1 + jspdf-autotable 5 (`npm audit --omit=dev`: 0 vulnerabilidades; había
      avisos críticos/altos en jspdf ≤4.2.0). PDF: símbolos fuera de WinAnsi saneados
      (`utils/pdfText.ts`), polar junto a su tabla, tabla de drift con sus 3 columnas.
- [x] IA centralizada (§4.3), inventario técnico, asistente guiado minimalista de una pregunta por pantalla, panel de
      hallazgos, registro de ejecuciones y auditoría técnica (§4.6). Verificado en Chromium con IA simulada.
- [ ] 👤 Dueño / staging: **el modelo real devolvió una respuesta vacía** (21-oct): repetir «Revisa mi diseño y dime los 3 mayores riesgos» y enviar captura del
      error (staging lleva `AI_DEBUG=1`: añade `[diagnóstico de staging: …]` con la estructura del flujo, sin contenido); sin ella la causa sigue sin confirmar.
- [ ] 👤 Dueño / staging: probar con el **modelo real** (Muse Spark) lo que aquí no se pudo: formato NDJSON y tasa de
      `AI_BAD_FORMAT`, latencia, `stream_options`, prompt largo, errores 401/429 de Meta, identidad, precios y la facturación
      de la cuenta de Meta (lista exacta en `docs/auditorias/2026-10-configurador/INFORME.md` §7). Borrar de GitHub/Cloudflare
      `ANTHROPIC_API_KEY` y `OPENAI_API_KEY` si no se van a usar (siguen subiéndose si existen).
- [x] Defectos del inventario H-02, H-05, H-06 y H-09 resueltos el 29-nov con la autoridad delegada por el dueño (§4.1, ronda 6) y una
      auditoría independiente (10 hallazgos F1–F10, corregidos o documentados en `INFORME.md` §5.1). Quedan los H-xx de menor gravedad
      en `docs/auditorias/2026-10-configurador/INVENTARIO_HALLAZGOS.md`.
- [x] Eliminar la cuenta (`DELETE /api/auth/account`, `components/account/DeleteAccountDialog.tsx`): confirmación por correo, se niega con una
      suscripción de pago vigente o un equipo con miembros, borra en cascada y deja facturación y bitácora sin datos personales
      (`worker/test/account-delete.test.ts`).
- [x] Stripe automatizado (`worker/scripts/stripe-setup.mjs`, workflow manual «Preparar Stripe», paso «Resolver precios de Stripe» del despliegue):
      3 productos y 6 precios por `lookup_key` (`livesync_<plan>_<month|year>`), oferta Fundadores opcional, idempotente, staging solo con
      claves de prueba y producción solo con reales. `docs/GUIA_VARIABLES_DESPLIEGUE.md` fase 2 y `docs/RUNBOOK_CORTE.md` (lista de pruebas de
      staging, corte, abortar, vuelta atrás).
- [x] GitHub Actions funciona desde que el dueño hizo el repo PÚBLICO (29-nov); staging al día con el código del 29-nov. Acciones a v5 (Node 24).
- [x] **Seguridad 10-dic** (auditoría independiente del código nuevo + `docs/SEGURIDAD.md`): la mitigación documentada del Supabase LEGADO **nunca se había
      aplicado** (S1 autoasignarse licencia, S6 perfiles legibles, S7 funciones para anon, con la receta ya pública): aplicada y verificada el 10-dic
      (`docs/seguridad/2026-12-10_supabase_profiles_lockdown.sql`, con «salir del equipo» preservado y marcha atrás). Worker: borrado de cuenta con sesión ≤ 15 min,
      cliente de Stripe eliminado, `paying` sin el bypass `partner`, `rate_limits` limpio; `venueType` `confirm` para la IA; endurecimiento de weather/Stripe scripts;
      `SECURITY.md`, `CODEOWNERS`, `.gitignore`. Residuo bajo: Edge Functions `stripe-portal`/`stripe-checkout` toman `userId` del cuerpo (desaparece con el corte).
- [ ] 👤 Dueño (GitHub): secretos sensibles (`SUPABASE_DB_URL`, token de Cloudflare, clave real de Stripe) en *environments* con ramas permitidas y revisores; activar
      *Private vulnerability reporting* y *Require review from Code Owners*; sustituir `support@livesync.pro` (el dominio NO existe: cualquiera podría registrarlo y recibir
      solicitudes de privacidad); decidir si el repo sigue público (el historial ya lo es). Faltan además `SUPABASE_DB_URL` (staging) y `STRIPE_SECRET_KEY` (staging) para la copia de datos y Stripe.

Limitaciones del entorno de agentes (cloud): la red bloquea `api.cloudflare.com` y los dominios
`*.livesyncpro.com`; el despliegue a Cloudflare se hace por GitHub Actions o por el conector.
El contenedor se reinicia sin aviso: **commit + push después de cada paso**.
