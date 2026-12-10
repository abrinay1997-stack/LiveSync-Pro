# Seguridad — hallazgos del sistema legado (Supabase) y su corrección

Auditoría: 2026-10-16. Estado de cada hallazgo en la columna "Corrección".
Severidad: CRÍTICO = explotable hoy con impacto económico o de datos; ALTO; MEDIO; BAJO.

| # | Sev | Hallazgo | Evidencia | Impacto | Corrección |
|---|---|---|---|---|---|
| S1 | CRÍTICO | Cualquier usuario autenticado puede **autoasignarse licencia activa**: la política RLS `Users can update own profile` permite actualizar *todas* las columnas de su fila (incl. `subscription_status`, `subscription_tier`, `subscription_end_date`, `role`). Además `System can insert profiles WITH CHECK (true)` permite insertar perfiles arbitrarios. | `supabase-restore-point-STABLE.sql` §1.1 | Uso gratis de planes de pago (corporativo incluido) | Worker: el cliente nunca escribe esos campos; solo webhook Stripe / canje / equipos en servidor |
| S2 | CRÍTICO | **IDOR en `stripe-portal`**: recibe `userId` del body y abre el portal de facturación de ese usuario. Cualquier usuario autenticado que conozca un UUID puede ver facturas, cambiar tarjeta o cancelar la suscripción de otro. | `supabase/functions/stripe-portal/index.ts` | Fraude/sabotaje de clientes | Worker: el usuario sale de la sesión, no del body |
| S3 | ALTO | `stripe-checkout` también confía en `userId`/`email` del body: se puede crear un cliente Stripe y una suscripción ligada a otra cuenta. | `supabase/functions/stripe-checkout/index.ts` | Confusión de cuentas, soporte | Worker: idem S2 |
| S4 | ALTO | **Bypass del paywall por `localStorage`**: si existe la clave `livesync_auth_token` (cualquier valor) la app entra en modo `app` sin sesión. | `hooks/useProjectManager.ts:243-249` | Acceso a la app sin pagar | Eliminado en el nuevo cliente |
| S5 | ALTO | **Códigos de equipo adivinables**: `TEAM-` + 4 dígitos (9 000 combinaciones), sin rate limit. Unirse a un equipo otorga licencia activa. | RPC `join_team_secure`, `create_corporate_team_action`, `redeem_license_key` | Licencias gratis por fuerza bruta | `join_code` de 8 caracteres base-32 (~40 bits) + rate limit 10/h por usuario |
| S6 | ALTO | **`profiles` legible por todos** (`users_can_read_profiles USING (true)`): emails, IDs de Stripe y estado de pago de todos los usuarios. | restore point §1.1 | Fuga de PII | Worker: solo el dueño ve miembros de su equipo (email, rol) |
| S7 | MEDIO | 9 funciones `SECURITY DEFINER` ejecutables por `anon` y sin `search_path` fijo (Supabase advisor). | Advisor 0011/0028 | Superficie de ataque | Desaparece con la migración |
| S8 | MEDIO | CORS `*` en Edge Functions; errores internos (`error.message`) devueltos al cliente. | `_shared/cors.ts` | Filtración de detalles | Worker: mismo origen, errores genéricos |
| S9 | MEDIO | `vite.config.ts` inyecta `GEMINI_API_KEY` en el bundle si existe en el entorno de build. | `vite.config.ts:14-15` | Fuga de API key | Eliminado; IA solo vía Worker |
| S10 | BAJO | `leaveTeam` hace `UPDATE` directo del perfil desde el cliente. | `useProjectManager.ts:568` | Depende de S1 | Endpoint `/api/teams/leave` |
| S11 | BAJO | Logs de depuración con datos de perfil en consola del navegador. | `useProjectManager.ts` | Ruido / PII en consola | Eliminados |

## Estado en producción (Supabase legado) — 2026-12-10

Una auditoría independiente del 10-dic comprobó (solo leyendo `pg_policies`, sin explotar nada) que **la mitigación de abajo nunca se había
aplicado**: S1, S6 y S7 estaban abiertos en la base real, con la receta de explotación ya pública (el repositorio es público desde el 29-nov).
**Se aplicó ese mismo día** como migración `security_profiles_lockdown_2026_12_10` (SQL y marcha atrás en
`docs/seguridad/2026-12-10_supabase_profiles_lockdown.sql`), probada antes en una transacción que se deshizo sola (12 comprobaciones):
- S1: un disparador solo deja que el cliente haga cambios que QUITAN privilegios (nombre, salir del equipo, caducar la propia licencia);
  plan, nivel, fechas, campos de Stripe, rol y equipo quedan de solo lectura para el navegador. Las RPC `SECURITY DEFINER` y el webhook no se limitan.
  Se conservó «salir del equipo» (la app actual lo hace con un UPDATE directo), que la REVOKE del texto de abajo habría roto.
- S6: `profiles` solo se lee a uno mismo o al mismo equipo (función auxiliar `my_team_id()` para evitar la recursión de RLS).
- La política `System can insert profiles WITH CHECK (true)` se eliminó; insertar el propio perfil solo se admite como `trial`/`member`.
- S7: `anon` ya no ejecuta ninguna función del esquema `public`.
- Verificación posterior: 11 perfiles intactos, 7 con plan activo (igual que antes), sin perfiles «activos» sin Stripe, licencia ni equipo (no hay señales de abuso previo).
- **Residuo (bajo, desaparece con el corte):** las Edge Functions `stripe-portal` y `stripe-checkout` siguen tomando `userId` del cuerpo
  (S2/S3); exigen sesión, pero un usuario conectado que conozca el UUID de otro podría abrir su portal de facturación. Tras cerrar S6 los UUID
  ya no se pueden listar (solo los ven los compañeros de equipo) y hoy hay un único perfil con Stripe. Si el corte se demora, derivar `userId` de `auth.getUser(token)`.

## Auditoría independiente del código nuevo (10-dic-2026)

Sin críticos explotables en el código del Worker. Corregido: el borrado de cuenta (M2) ya no se esquiva con un canje `partner` mientras Stripe
sigue cobrando; elimina también el cliente de Stripe (aborta si falla) y los contadores `rate_limits` del usuario; exige una sesión de ≤ 15 min
(B1, ASVS 3.7.1); `venueType` pasa a `confirm` para la IA (M4: pasar a «interior» anulaba la carga de viento del rigging); la importación del
clima rechaza unidades del prototipo y acota 0–40 m/s (B6); los scripts de Stripe validan los ids que escriben a `$GITHUB_ENV` y no reutilizan un
cupón o código ajeno (B7); `.gitignore` cubre `.env.*`, `.dev.vars.*` y los exportes; `SECURITY.md` con canal de aviso privado y `CODEOWNERS`.
**Pendiente del dueño (configuración de GitHub, no verificable desde el repo):** mover `CLOUDFLARE_API_TOKEN`, `SUPABASE_DB_URL` y la clave real de Stripe
a *environments* con ramas permitidas y revisores (hoy cualquier credencial con permiso de escritura puede lanzar un flujo con los secretos del
repositorio); activar *Private vulnerability reporting* y la regla *Require review from Code Owners*; sustituir `support@livesync.pro` (el dominio no existe).

## Mitigación inmediata mientras Supabase siga en producción (APLICADA el 10-dic: ver arriba)

Si el corte a Cloudflare se demora, aplicar en Supabase (SQL Editor):

```sql
-- S1: impedir que el cliente modifique campos de licencia
REVOKE UPDATE ON public.profiles FROM authenticated, anon;
GRANT UPDATE (full_name, avatar_url) ON public.profiles TO authenticated;
DROP POLICY IF EXISTS "System can insert profiles" ON public.profiles;
-- S6: lectura solo propia o del mismo equipo
DROP POLICY IF EXISTS "users_can_read_profiles" ON public.profiles;
CREATE POLICY "read_self_or_team" ON public.profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR (team_id IS NOT NULL AND team_id = (SELECT p.team_id FROM public.profiles p WHERE p.id = auth.uid())));
-- S7: funciones fuera del alcance de anon
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA public FROM anon;
```

(Nota: la política de S6 usa una subconsulta sobre la misma tabla; validar que no provoque
recursión en el entorno real antes de aplicarla. La solución definitiva es la migración.)

## Modelo de seguridad del backend Cloudflare

- Sesión: token aleatorio de 256 bits en cookie `__Host-lsp_session` (HttpOnly, Secure,
  SameSite=Lax); en D1 solo se guarda `sha256(token)`. Expira a 30 días; revocable.
- CSRF: cookie SameSite=Lax + verificación de `Origin` en toda mutación.
- OAuth Google: Authorization Code + PKCE (S256) + `state` + `nonce` en cookie firmada (HMAC);
  `id_token` validado (`iss`, `aud`, `exp`, `nonce`, `email_verified`).
- Autorización en cada handler (propiedad del proyecto, rol de equipo); nada se delega al cliente.
- Rate limit en D1 para login, canje de licencias, unirse a equipos e IA.
- `audit_log` para acciones sensibles (login, canje, equipos, cambios de suscripción).
- Errores al cliente con código estable y mensaje genérico; detalle solo en logs del Worker.
- Cabeceras de seguridad en todas las respuestas de la API (`X-Content-Type-Options`,
  `Referrer-Policy`, `X-Frame-Options`, `Cache-Control: no-store`).

## Dependencias (2026-10-16)

- `worker/`: `npm audit` → 0 vulnerabilidades (vitest actualizado a 4.x).
- Frontend (producción), 2026-10-17: jsPDF actualizado a 4.2.1 (jspdf ≤4.2.0 acumulaba avisos
  críticos y altos: inyección en AcroForm/addJS, HTML en ventanas nuevas, DoS) y dompurify 3.4.17;
  `npm audit --omit=dev` = 0 vulnerabilidades. Antes: solo quedaba `dompurify` (moderada) dentro de `jspdf@2`. Únicamente es
  alcanzable vía `jsPDF.html()`, que la app no usa (los PDF se generan con texto/autotable).
  Pendiente: migrar a `jspdf@3` + `jspdf-autotable@5` verificando `utils/pdfGenerator.ts`.

## Auditoría independiente del backend nuevo (2026-10-16)

Realizada por el agente `auditor-seguridad` sobre `worker/`, `lib/api.ts`, scripts y CI. Cada
hallazgo quedó demostrado con un test de explotación (`worker/test/security-*.test.ts`) que hoy
pasa con el comportamiento seguro.

| # | Sev | Hallazgo | Corrección |
|---|---|---|---|
| A1 | ALTO | Carrera en `POST /api/teams`: N equipos por licencia corporativa (N×10 asientos), equipos huérfanos que sobrevivían a "disolver" | `UNIQUE(teams.owner_id)` (migración 0002), creación idempotente, herencia solo si el dueño sigue en su equipo |
| A2 | ALTO | Un plan estándar (Core) o un código estándar sostenían los asientos de un equipo corporativo | Herencia y unión exigen plan **corporativo** vigente del dueño; código estándar no extiende corporativo |
| M3 | MEDIO | Carrera en `teams/join` superaba `max_members` | Cupo comprobado y ocupado en una sola sentencia `UPDATE` |
| M4 | MEDIO | Presupuesto de IA saltable con peticiones concurrentes; cortes de stream sin registrar | Reserva atómica del costo máximo (migración 0003), máx. 2 en curso por usuario, conciliación del uso parcial |
| M5 | MEDIO | Open redirect tras login (`next=/\t/evil.example`) | `safeNext` rechaza controles y `\`, valida origen con `URL` |
| M6 | MEDIO | Precio de Stripe desconocido otorgaba estado `active` | Solo precios de LiveSync Pro con pago confirmado activan; `invoice.paid` valida precio |
| M7 | MEDIO | La migración importaba licencias autoasignadas (falla S1) | Advertencia `REVISAR` por usuario sin Stripe ni canje o con vencimiento >3 años |
| M8 | MEDIO | Agotamiento de D1 vía `PUT /api/projects` | Máx. 256 KB por proyecto, 500 proyectos por usuario, 300 escrituras/10 min |
| M9 | MEDIO | Token de Cloudflare visible en todo el job de CI; producción desplegable desde cualquier rama | Token solo en pasos de despliegue, `permissions: contents: read`, producción solo desde `main` |
| B1 | BAJO | Inyección de prompt cerrando `</project_context>` | `<` escapado como `\u003c` |
| B2 | BAJO | Cookie OAuth sin `__Host-` | `__Host-lsp_oauth` (Path=/) |
| B3 | BAJO | Sin HSTS ni `frame-ancestors` en la SPA | `public/_headers` (HSTS, CSP `frame-ancestors 'none'`, `object-src`, `base-uri`, `form-action`) + HSTS en la API |

Pendiente (fuera del código): en GitHub → Settings → Environments → `production`, exigir
revisores y limitar a `main`; usar claves de Stripe **de prueba** en staging.

## CSP estricta y terceros en runtime (2026-10-17)

- Eliminado de `index.html` un `importmap` heredado de AI Studio que apuntaba a CDNs (aistudiocdn,
  unpkg, esm.sh; incluía `@supabase/supabase-js` y `@google/genai`). Con Vite era inerte, pero
  cualquier import "desnudo" en runtime habría cargado código de terceros.
- Fuente Inter alojada en el sitio (`@fontsource/inter`) en lugar de Google Fonts (tercero en runtime
  y envío de la IP de cada visitante). JetBrains Mono no se usaba: eliminada.
- Manual y base científica sin CDNs (Tailwind compilado, KaTeX empaquetado) y servidos desde el mismo
  origen (`/manual/`, `/ciencia/`).
- `public/_headers` añade `Content-Security-Policy-Report-Only` estricta (`script-src 'self'` +
  PayPal, `connect-src 'self'` + Open-Meteo + PayPal, `frame-src` PayPal, `img-src https:` por los
  logos de marcas de la landing). Los informes llegan a `POST /api/csp-report`
  (`worker/src/routes/cspReport.ts`): sin sesión ni BD, máx. 16 KB, solo se registra origen + ruta
  (nunca la query: puede llevar ids de sesión de Stripe), visible con `wrangler tail`.
  Verificado en workerd + Chromium: landing, app con sesión y proyecto abierto, `/manual/` y
  `/ciencia/` sin violaciones.
- **Pasar a obligatoria**: tras unos días en staging/producción sin violaciones legítimas (revisar
  sobre todo el flujo de PayPal del Directorio, que no se pudo probar desde el entorno de agentes),
  renombrar la cabecera a `Content-Security-Policy`, fusionarla con la actual y añadir
  `upgrade-insecure-requests`.
- Pendiente de negocio (👤): el Directorio cobra suscripciones con **botones de PayPal** cuyo
  `onApprove` solo muestra un `alert`; ningún registro llega al servidor ni otorga acceso
  automáticamente. Decidir si se mantiene PayPal (y conectarlo con un webhook verificado, como
  Stripe) o si el Directorio pasa a Stripe.

## Auditoría independiente de los cambios del 2026-10-17 (plataforma, CSP, bundle, jsPDF)

Sin hallazgos CRÍTICOS ni ALTOS. Todos los demás, corregidos el mismo día:

| # | Nivel | Hallazgo | Corrección |
|---|---|---|---|
| M1 | MEDIO | `/api/csp-report` (sin autenticación), `readJson` y el webhook de Stripe leían cuerpos troceados sin `Content-Length` enteros en memoria antes de medirlos (DoS del isolate) | `readTextLimited` (`worker/src/lib/http.ts`) corta el stream al superar el tope; webhook a 512 KB; tests con un stream de 8 MiB |
| M2 | MEDIO | El código de los repos satélite (`npm ci`, vite) corría en el mismo job de despliegue que después veía todos los secretos | `deploy-cloudflare.yml` en dos jobs: `build` sin secretos (sube `dist/`) y `deploy` con checkout limpio y `npm ci --ignore-scripts`; `build-platform.mjs` con `--ignore-scripts` y entorno mínimo |
| B1 | BAJO | Inundación/falsificación de logs en `/api/csp-report` | Solo tipos de informe CSP (415 si no), máx. 5 por petición, deduplicación por isolate (10 min) y ≤ 60 líneas/min. Los informes no son fiables: nunca justifican por sí solos ampliar la lista de dominios |
| B2 | BAJO | `source_url` del corpus como `href` sin validar el esquema | `sync-knowledge.mjs` falla si no es `https:`; `safeHref` en `AssistantPanel`; corpus con una entrada por línea (diffs revisables) |
| B3 | BAJO | CSP Report-Only amplia (comodines de PayPal, `img-src https:`) | PayPal eliminado (el Directorio cobra con Stripe): `script-src 'self'`, `frame-src 'none'`. `img-src https:` sigue por los logos de marcas de la landing enlazados desde terceros (pendiente: alojarlos) |
| B4 | BAJO | `--strict` no comprobaba el commit sin `.git`; valores de `platform.json` sin validar | `--strict` falla sin repo git; `route`/`repo`/`commit` validados por regex |

Además: `ChunkErrorBoundary` evita la pantalla en blanco si un chunk diferido falla tras un despliegue.

## Auditoría independiente del freemium (2026-10-18)

Sin hallazgos CRÍTICOS ni ALTOS (escalada de plan, modelos caros, coste sin reserva, promo y cliente:
sin hallazgos). Todo lo demás, corregido el mismo día con tests en `worker/test/freemium.test.ts`:

| # | Nivel | Hallazgo | Corrección |
|---|---|---|---|
| M1 | MEDIO | La reserva de la IA gratuita se estimaba por caracteres/3 con los límites del plan de pago: unas pocas cuentas (texto CJK o conversaciones largas) agotaban el cupo diario de todos y, en paralelo, podían rebasar `AI_FREE_DAILY_USD` | Límites propios del plan Gratis (8 mensajes, 12.000 caracteres, contexto 15.000, conocimiento 1.000 por fragmento); reserva con **cota superior** (bytes UTF-8 + margen de formato, al precio de entrada más caro: `maxCostMicroUsd`); tope de 0.10 USD por pregunta (`AI_QUESTION_TOO_LONG`); 10 preguntas gratuitas por IP y día; sin fallback de modelo en Gratis |
| B1 | BAJO | Una pregunta podía no contarse si el isolate moría antes de conciliar, o si OpenAI no enviaba `usage` | Al primer texto entregado se marca `output_tokens ≥ 1`; la conciliación usa el máximo entre lo informado y lo entregado; OpenAI aproxima el uso si falta |
| B2 | BAJO | `AI_FREE_DAILY_USD="0"` no apagaba la IA gratuita (caía a 5 USD) | "0" la apaga; un valor inválido cierra en 0 y se registra |
| B3 | BAJO | Cuentas gratuitas podían ocupar 768 KB cada una en D1 | 64 KB por proyecto en Gratis (los proyectos anteriores más grandes se pueden seguir guardando hasta su tamaño) |

Además: creación simultánea del mismo id → 409 `CONCURRENT_CREATE` (antes 500), y la sincronización
manual ya no "recupera como copia" un proyecto bloqueado por plan (`PLAN_REQUIRED`), que duplicaba
proyectos del equipo y gastaba el cupo Gratis.

## Auditoría independiente del asistente de IA y la IA centralizada (2026-10-21)

Alcance: gateway, proveedor único (Muse Spark), parser del configurador, validación de propuestas, registro de
ejecuciones (`/api/config-runs`), cliente (asistente guiado, deshacer, panel de hallazgos) y que `worker/scripts/e2e-server.ts`
no se despliega. **Sin hallazgos CRÍTICOS ni ALTOS.** Revisado y correcto (con pruebas del auditor): un solo proveedor sin
fugas de proveedor/modelo/clave, escape de etiquetas en `request`/`config`/`answers`/`results`/`issues`, reserva atómica de
presupuesto (10 peticiones simultáneas → 2 pasan), cuerpos y JSON hostiles (400/200, nunca 500, sin contaminación de
prototipo), el servidor nunca escribe en `projects`, CSRF/cabeceras, IDOR de `config-runs` (404 idéntico), SQL solo con `.bind`,
sin `innerHTML`/`dangerouslySetInnerHTML`, sin secretos en el árbol ni en `dist/`, `npm audit --omit=dev` = 0.
Todo lo demás, **corregido el mismo día** con pruebas de explotación en `worker/test/security-ai-privacy.test.ts` y
`tests/unit/schema/aiSecurity.test.ts`:

| # | Nivel | Hallazgo | Corrección |
|---|---|---|---|
| M1 | MEDIO | El nombre del cliente (`_meta_client`), `fohConfig.notes` y el texto libre `fohInfrastructure` salían hacia el proveedor (que en «contributor» puede entrenar con ello) y se guardaban en `config_runs`; además eran vía de inyección indirecta desde un proyecto compartido | `shared/schema/privacy.ts` (`stripPrivate`) en el chat, el asistente, el registro y el borrador; el nombre del proyecto tampoco sale. **El servidor no se fía del cliente:** `worker/src/ai/configSanitize.ts` reduce `config` y el contexto del chat a las rutas del inventario (cadenas ≤ 60 caracteres sin control, claves peligrosas fuera) antes del prompt y del registro |
| M2 | MEDIO | `windSpeed`, `ampDutyProfile`, `amplifierBrand/Model` (que mejoran un margen de seguridad si baja el viento o el consumo) se proponían sin confirmación aparte y preseleccionados | Pasan a `aiAccess: 'confirm'`. La revisión avisa también cuando el **uso del rigging baja** (una mejora por un supuesto más favorable) |
| M3 | MEDIO | `config_runs` esquivaba los límites del plan Gratis (≈ 24 MB por cuenta, D1 compartida) | Gratis: 10 registros de ≤ 80 kB (413 si se excede); de pago: tope de 12 MB por usuario (se borran los más antiguos, nunca el último) |
| B1 | BAJO | Redacción incompleta (`josé@…`, `whsec_`, `AIza`, `ghp_`, `xox`, `AKIA`, `clave=valor`) y regex de correo cuadrática | Correo con `\p{L}` y cuantificadores acotados; patrones nuevos |
| B2 | BAJO | Parser del configurador cuadrático con llaves sin cerrar (60.000 `{` ≈ 5,6 s de CPU) | Presupuesto de pasos y de texto (200.000 caracteres): lo patológico se corta, lo ya entregado se conserva |
| B3 | BAJO | La casilla de seguridad de la revisión se saltaba al fijar por primera vez un grupo ausente (`bridleConfig`) | `confirmChanges` detecta también por ruta ancestro |
| B4 | BAJO | «Deshacer» aplicaba `before` del historial (viaja en el proyecto) sin validar; `towers.distance` convertía la lista en objeto | `undoChangeSet(…, inv)` valida cada valor contra el inventario y `setByPath` rechaza tratar una lista como objeto |
| B5 | BAJO | `<knowledge>` y `<app_inventory>` sin escapar etiquetas (el corpus sale de repos públicos) | `escapeTags` (respeta «x < 5») |
| B6 | BAJO | `console.error` con 500 caracteres del cuerpo de error del proveedor (puede repetir el prompt) con observabilidad activa | Solo tipo, código y mensaje de `error` (≤ 200 caracteres, redactado) |
| B7 | BAJO | El borrador del asistente (sessionStorage) sobrevivía al cierre de sesión y guardaba metadatos | Se limpia al cerrar sesión y no guarda metadatos del proyecto |
| B8 | BAJO | El servidor E2E escuchaba en todas las interfaces | `127.0.0.1` (además, no se despliega) |

Borrado de cuenta (29-nov): `DELETE /api/auth/account` (derecho de supresión), con el correo escrito como confirmación, sin cancelar
antes una suscripción de pago vigente (409 `SUBSCRIPTION_ACTIVE`) ni con un equipo propio con miembros (409 `TEAM_HAS_MEMBERS`); borra por
cascada y deja facturación y bitácora **sin datos personales**. Tests: `worker/test/account-delete.test.ts`. El identificador de ejecución
del cliente usa `Math.random`; el servidor lo sustituye ante colisión y no es un secreto.
