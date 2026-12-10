# Guía paso a paso: las claves para desplegar LiveSync Pro en Cloudflare

Para el dueño. No hace falta saber programar: solo copiar y pegar en los sitios correctos.
Última revisión: 2026-10-18.

---

## Antes de empezar: cómo funciona (en 1 minuto)

- **GitHub** es donde vive el código. Tiene una **caja fuerte** (*Secrets*) donde guardas las claves.
- Cada vez que se suben cambios, GitHub **construye la app y la publica en Cloudflare** usando esas
  claves, y le entrega al servidor el resto (Google, IA, Stripe). **No tienes que escribir nada en el
  panel de Cloudflare a mano**: solo crear allí una llave de acceso (paso 1).
- Primero publicamos una **versión de prueba (staging)** en una dirección propia del tipo
  `https://livesync-pro-staging.TU-SUBDOMINIO.workers.dev`. **livesyncpro.com no se toca**: sigue
  funcionando como hoy hasta el día del cambio (el "corte").
- La versión de prueba empieza **con la base de datos vacía**: entrarás como un usuario nuevo del plan
  Gratis. Tus usuarios y proyectos reales se copian más adelante, antes del corte.

### Reglas de oro

1. **Nunca me envíes una clave por el chat**, ni la pegues en documentos, capturas o correos.
   Solo en la caja fuerte de GitHub. (Los ID de precios de Stripe y el *Account ID* no son secretos.)
2. El **nombre** de cada secreto debe ser **exactamente** el de esta guía (mayúsculas y guiones bajos).
3. Al pegar el valor, sin espacios ni saltos de línea al principio o al final.
4. Si te equivocas, no pasa nada: en GitHub abre el secreto y pulsa *Update* para reemplazarlo.

### Dónde se pegan los secretos en GitHub (lo usarás varias veces)

1. Entra en <https://github.com/abrinay1997-stack/LiveSync-Pro>.
2. Pestaña **Settings** (icono de engranaje, arriba a la derecha de la página del repo).
3. Menú izquierdo: **Secrets and variables** → **Actions**.
4. Pestaña **Secrets** → botón verde **New repository secret**.
5. En **Name** escribe el nombre exacto; en **Secret** pega el valor; pulsa **Add secret**.

Lo llamaremos "**la caja fuerte**".

---

## FASE 1 — Primeras vistas (30–45 minutos)

Al terminar: la app completa en la dirección de prueba, con inicio de sesión con Google, proyectos en la
nube, manual (`/manual/`), base científica (`/ciencia/`) y el Ingeniero IA. **Sin pagos** (el botón de
pagar dirá que los pagos no están configurados; es lo esperado).

### Paso 1 — Cloudflare (10 min)

**1.1 Entra o crea la cuenta** en <https://dash.cloudflare.com> (plan **Free**).

**1.2 Copia tu *Account ID*** (identificador de la cuenta; no es secreto):
- Menú izquierdo → **Workers & Pages** (o *Compute* → *Workers & Pages*).
- En la columna de la derecha aparece **Account ID** con un botón para copiar.
  (También está en la dirección del navegador: `dash.cloudflare.com/ESTE-CODIGO-DE-32-CARACTERES/...`.)

**1.3 Activa tu subdominio gratuito `workers.dev`**:
- En esa misma página, a la derecha, busca **Subdomain** (`algo.workers.dev`).
- Si dice **Set up** o te pide elegir uno, escribe un nombre (por ejemplo `livesyncpro`) y confirma.
- **Anota ese nombre**: lo necesitas en el paso 3. Tu dirección de prueba será
  `https://livesync-pro-staging.ESE-NOMBRE.workers.dev`.

**1.4 Crea la llave de acceso (*API token*)** que usará GitHub para publicar:
1. Arriba a la derecha, icono de persona → **My Profile** → **API Tokens** → **Create Token**.
2. Busca la plantilla **Edit Cloudflare Workers** → **Use template**.
3. En **Permissions**, pulsa **+ Add more** y añade una fila: **Account** · **D1** · **Edit**
   (es la base de datos; la plantilla no la trae).
4. **Account Resources**: *Include* → tu cuenta.
   **Zone Resources**: *Include* → *All zones from an account* → tu cuenta.
5. Deja vacíos *Client IP Address Filtering* y *TTL*.
6. **Continue to summary** → **Create Token**.
7. **Copia el token ahora**: Cloudflare solo lo muestra una vez (si lo pierdes, crea otro).

### Paso 2 — Guarda las dos llaves en GitHub (3 min)

En la caja fuerte crea:

| Name (exacto) | Secret (valor) |
|---|---|
| `CLOUDFLARE_API_TOKEN` | el token del paso 1.4 |
| `CLOUDFLARE_ACCOUNT_ID` | el Account ID del paso 1.2 |

Con estas dos, el sistema ya se puede publicar. Si además quieres ver cómo va: pestaña **Actions** del
repo → **Deploy Cloudflare**.

### Paso 3 — Google: el botón "Entrar con Google" (10–15 min)

1. Entra en <https://console.cloud.google.com> con la cuenta de Google con la que creaste el login de la
   app. Arriba, en el selector de proyectos, elige el proyecto que ya usaba LiveSync Pro (si no lo
   encuentras, crea uno nuevo llamado "LiveSync Pro").
2. Menú ☰ → **APIs & Services** → **Credentials** (en la interfaz nueva: **Google Auth Platform** →
   **Clients**).
3. **Si ya existe** un *OAuth 2.0 Client ID* de tipo *Web application* (el que usaba la app actual; una de
   sus direcciones contiene `supabase.co`): ábrelo y **reutilízalo**.
   **Si no existe**: **+ Create credentials** → **OAuth client ID** → tipo **Web application** →
   nombre "LiveSync Pro". Si te pide configurar antes la *pantalla de consentimiento*: nombre de la app
   "LiveSync Pro", tu correo de soporte, público **External**, y publícala (**In production**); si queda
   en *Testing*, solo podrán entrar las cuentas que añadas como usuarios de prueba.
4. En **Authorized redirect URIs** pulsa **+ Add URI** y añade estas tres (cambia `TU-SUBDOMINIO` por el
   del paso 1.3):
   ```
   https://livesync-pro-staging.TU-SUBDOMINIO.workers.dev/api/auth/google/callback
   https://livesyncpro.com/api/auth/google/callback
   https://www.livesyncpro.com/api/auth/google/callback
   ```
   ⚠️ **No borres la dirección que contiene `supabase.co`**: la app actual la sigue usando hasta el corte.
5. **Save**. Copia el **Client ID** (termina en `.apps.googleusercontent.com`) y el **Client secret**
   (empieza por `GOCSPX-`). Si reutilizas un cliente y Google ya no muestra el secreto, pulsa
   **Add secret** para generar uno nuevo: el anterior sigue valiendo, así que la app actual no se cae.
6. En la caja fuerte crea:

| Name | Secret |
|---|---|
| `GOOGLE_CLIENT_ID` | el Client ID |
| `GOOGLE_CLIENT_SECRET` | el Client secret |

Los cambios en Google pueden tardar desde 5 minutos hasta unas horas en aplicarse.

### Paso 4 — Meta Model API: el asistente de IA (5 min)

Desde octubre de 2026 hay **un solo proveedor de IA activo: Meta Muse Spark** (la interfaz no muestra su nombre).

1. Entra en <https://dev.meta.ai> (Meta Model API) y crea la cuenta de la empresa.
2. **Facturación**: configura el método de pago y, si la consola de Meta lo ofrece, un **límite de gasto mensual**:
   es tu red de seguridad, además de los topes que ya tiene la app (0,50 USD/día por usuario Pro y 5 USD/día para todo
   el plan Gratis). (No he podido comprobar la consola de Meta desde el entorno de desarrollo: ajusta estos pasos a lo que veas.)
3. Crea una **API key** y cópiala.
4. En la caja fuerte: Name **`META_API_KEY`**, Secret: la clave. (No la pongas en `OPENAI_API_KEY`.)

Sin `META_API_KEY` el asistente responde «no disponible» (el resto de la aplicación funciona igual): **no** usa
ningún otro proveedor aunque haya otras claves.

El modelo se elige en `worker/wrangler.jsonc` (`META_MODEL`): `muse-spark-1.3-contributor` (por defecto) cuesta 0,10/0,20 USD
por millón de tokens pero **Meta puede usar las conversaciones para mejorar sus modelos** (la app y `/privacidad/` lo avisan);
`muse-spark-1.3` no tiene ese uso y cuesta más.

Opcional (**desactivados** por defecto; la variable `AI_PROVIDERS` de `worker/wrangler.jsonc` decide cuáles pueden usarse):
- **Anthropic (Claude)**: <https://console.anthropic.com> → secreto `ANTHROPIC_API_KEY` y `AI_PROVIDERS` = `anthropic,muse`.
- **OpenAI**: secreto `OPENAI_API_KEY` (empieza por `sk-`) y `openai` en `AI_PROVIDERS`.
- **Meta Llama** (Workers AI, sin clave) y `meta` en `AI_PROVIDERS`.
Solo se usa el primero de la lista que tenga credencial. Hay que cambiar `AI_PROVIDERS` en todos los entornos del archivo.

### Paso 5 — Publicar y abrir la app

1. Avísame con un "listo" y publico. O hazlo tú: pestaña **Actions** → **Deploy Cloudflare** → la última
   ejecución → **Re-run all jobs**. (Las ejecuciones anteriores a tus claves salen como "omitidas";
   es normal.)
2. Espera a que salga el ✅ verde (unos 5–8 minutos). En el resumen de la ejecución verás
   **Abrir: https://livesync-pro-staging.TU-SUBDOMINIO.workers.dev**.
3. Abre esa dirección y añade `/api/health` al final para ver el **estado de los servicios**:

```json
"configured": {
  "database": true,            ← la base de datos está lista
  "login_google": true,        ← el paso 3 funcionó
  "ai": true,                  ← el asistente de IA está disponible (hay clave META_API_KEY)
  "payments_stripe": false,    ← normal en la fase 1
  "stripe_webhook": false,
  "email": false               ← correo: opcional
}
```

Nunca muestra las claves, solo si están puestas (`true`) o no (`false`).

4. Entra con Google, crea un proyecto, calcula, abre el 3D, el PDF, el manual, la ciencia y pregúntale
   al Ingeniero IA (como usuario Gratis tienes 3 preguntas de bienvenida). Anota lo que veas raro y me lo
   cuentas.

**Si algo falla**: dime qué paso y qué mensaje ves (una captura de la pantalla de la app sirve; nunca de
una clave). En la pestaña **Actions**, una ejecución en rojo me dice exactamente qué falta.

---

## FASE 2 — Pagos de prueba con Stripe (20 min, cuando la fase 1 esté bien)

Sirve para probar el flujo completo **sin dinero real**: pagas con una tarjeta de prueba y tu cuenta de
staging pasa a Pro (así verás también las funciones de pago: DXF, PDF sin marca, todas las bandas, IA
completa y equipos).

Importante: las claves de **prueba** van solo a staging y las **reales** solo a producción. Para eso
GitHub tiene "environments" (entornos), cada uno con su propia caja fuerte. El sistema además **se niega**
a subir una clave real a staging o una de prueba a producción.

1. **Crea los entornos en GitHub**: Settings → **Environments** → **New environment** → `staging`
   (y otro `production`). En `staging` **no** pongas revisores obligatorios ni limites las ramas.
2. **Stripe en modo de prueba**: en <https://dashboard.stripe.com> activa **Test mode** (interruptor
   arriba a la derecha) o abre un **Sandbox**.
3. **Guarda la clave de prueba en GitHub** (Settings → Environments → **staging** → *Environment secrets* →
   *Add secret*): `STRIPE_SECRET_KEY` = la clave secreta de prueba (Stripe → *Developers* → *API keys* →
   *Secret key*, empieza por `sk_test_`).
4. **Que el sistema cree los productos y precios por ti** (camino recomendado, 2 minutos): GitHub → pestaña
   **Actions** → **Preparar Stripe** → *Run workflow* → entorno `staging` (si no ves el flujo en la lista es normal: vive en la rama
   de la migración y GitHub solo muestra los botones de la rama principal; **avísame «ya puse la clave» y lo lanzo yo** desde
   `worker/stripe-requests/staging.json`, primero simulando):
   1. Primero con **«Solo simular»** activado: no crea nada, solo muestra qué haría.
   2. Luego otra vez con «Solo simular» **desactivado**: crea (o reutiliza) los 3 productos, los **6 precios**
      (mensual y anual) y, si lo dejas marcado, la oferta **Fundadores** (cupón 30 % + código `FUNDADORES`,
      100 canjes, 60 días).
   Es **idempotente** (puedes repetirlo sin duplicar nada) y **nunca modifica ni borra** nada de Stripe: si un
   precio ya existe con otro importe, se detiene y te lo dice. Los precios quedan marcados con un nombre
   interno (`livesync_<plan>_<month|year>`), y **el despliegue los encuentra solo**: no copias ningún `price_…`.
   El resumen de la ejecución imprime, si quieres la oferta, las 3 variables `LAUNCH_PROMO_*` para pegarlas
   como *Environment variables* (opcional; sin ellas la web no muestra la oferta).

   Importes que se crean (los que ve el cliente salen de `lib/plan.ts`):

   | Producto | Mensual | Anual |
   |---|---|---|
   | LiveSync Pro | 20 USD/mes | 199 USD/año |
   | Partner | 25 USD/mes | 249 USD/año |
   | Corporativo PRO (hasta 10 personas) | 99 USD/mes | 990 USD/año |

   *Camino manual (solo si el automático no te sirve):* crea los 3 productos en *Product catalog* con sus dos
   precios recurrentes cada uno, copia los 6 `price_…` y guárdalos como *Environment variables* del entorno
   `staging` con los nombres `STRIPE_PRICE_{CORE,PARTNER,CORPORATE}_{MONTHLY,ANNUAL}` (si existen, tienen
   prioridad sobre los encontrados automáticamente).
5. **Webhook de prueba** (para que Stripe avise al servidor cuando alguien paga): Stripe (en modo de
   prueba) → *Developers* → **Webhooks** → *Add endpoint*:
   - URL: `https://livesync-pro-staging.TU-SUBDOMINIO.workers.dev/api/stripe/webhook`
   - Eventos: `checkout.session.completed`, `invoice.paid`, `invoice.payment_failed`,
     `customer.subscription.updated`, `customer.subscription.deleted`.
   - Guarda y copia el **Signing secret** (empieza por `whsec_`) → secreto del entorno **staging**
     llamado `STRIPE_WEBHOOK_SECRET`.
6. (Opcional) *Settings* → *Billing* → **Customer portal** → actívalo en modo de prueba (es la página
   donde el cliente gestiona o cancela su suscripción).
7. Vuelve a publicar (paso 5 de la fase 1). En la app, pulsa "Mejorar a Pro" y paga con la tarjeta de
   prueba `4242 4242 4242 4242`, cualquier fecha futura y cualquier CVC. Tu cuenta debe pasar a Pro.

---

## Copia de tus datos reales a la versión de prueba (10 min)

Para ver en la versión de prueba tus usuarios, proyectos y licencias de siempre. Los datos van **directamente de
Supabase a Cloudflare** dentro de GitHub: no se guardan en el código, ni en archivos descargables, ni en los
registros (solo se ven recuentos). **Ojo:** vacía antes la base de prueba, así que las cuentas y proyectos de
prueba que hayas creado allí se borran (tu cuenta reaparece con su licencia real al volver a entrar con Google).

1. Abre <https://supabase.com/dashboard> → proyecto **LivesSyncPro**. Si dice *Paused*, pulsa **Restore**.
2. Botón **Connect** (arriba) → pestaña **Connection string** → tipo **URI** → **Session pooler**.
   Copia la cadena: empieza por `postgresql://postgres.ggxghpvfdbvhikvszuuk:` y termina en `…pooler.supabase.com:5432/postgres`.
3. Sustituye `[YOUR-PASSWORD]` por la contraseña de la base de datos. Si no la recuerdas: **Project Settings →
   Database → Reset database password** (no afecta a la app actual, que no usa esa contraseña).
4. En GitHub crea el secreto **`SUPABASE_DB_URL`** con esa cadena completa, pero como **secreto del entorno `staging`**, no del repositorio:
   *Settings → Environments → staging → Environment secrets → Add secret*. (Como el repositorio es **público**, cualquier credencial con permiso
   de escritura puede lanzar un flujo con los secretos del repositorio; esta cadena abre toda tu base de usuarios, así que conviene que solo la
   vea el entorno que la necesita. En ese entorno, además, activa *Deployment branches → Selected branches* con la rama de la migración.)
5. Avísame: lanzo la copia y te paso los recuentos (usuarios, proyectos, equipos, licencias).

Cuando terminemos la migración (30 días después del corte), borra `SUPABASE_DB_URL` de GitHub **y cambia la contraseña de la base** (*Reset database password*): la cadena
vivió en GitHub y no debe seguir sirviendo.

## FASE 3 — Producción (el corte; lo hacemos juntos)

Solo cuando staging esté verificado. Resumen (detalle en `docs/MIGRACION_CLOUDFLARE.md` y
`docs/DNS_CLOUDFLARE.md`):

1. **DNS de livesyncpro.com a Cloudflare** sin cambiar destinos (guía en `docs/DNS_CLOUDFLARE.md`).
   Después, añade al token del paso 1.4 el permiso **Zone · DNS · Edit** para `livesyncpro.com`.
2. **Plan Workers Paid (5 USD/mes)** en Cloudflare → *Workers & Pages* → *Plans*. Recomendado para
   producción: el plan gratuito limita cada petición a 10 ms de CPU y el asistente o los picos de
   tráfico pueden superarlo; el de pago incluye 10 millones de peticiones al mes.
3. Entorno **production** en GitHub: secretos `STRIPE_SECRET_KEY` (clave **real**, `sk_live_`) y
   `STRIPE_WEBHOOK_SECRET` del webhook **real** apuntando a `https://livesyncpro.com/api/stripe/webhook`
   (mismos 5 eventos). **Precios reales**: Actions → **Preparar Stripe** → entorno `production` (solo desde
   `main`; primero «Solo simular»). Crea los mismos 6 precios en modo real y el despliegue los encuentra solo.
   Los 3 precios anuales antiguos (97/199/499 USD) **no se borran ni se archivan mientras alguien los pague**:
   el servidor los sigue reconociendo (`STRIPE_PRICE_CORE` / `_PARTNER` / `_CORPORATE` en
   `worker/wrangler.jsonc`), así esos clientes conservan su plan y su precio en cada renovación.
4. **Correo (opcional)**: <https://resend.com> → verificar el dominio `livesyncpro.com` (añade en
   Cloudflare DNS los registros que indique Resend) → *API Keys* → secreto `RESEND_API_KEY`.
5. **Oferta Fundadores (opcional)**: la crea el mismo flujo «Preparar Stripe» (casilla «oferta Fundadores»);
   pega las 3 variables `LAUNCH_PROMO_*` que imprime su resumen en el entorno `production` y publica
   (`docs/ESTRATEGIA_CRECIMIENTO.md` §6).
6. Copia de tus usuarios y proyectos reales a la base nueva, despliegue manual a producción
   (Actions → Deploy Cloudflare → *Run workflow* → `production`, solo desde `main`) y cambio del dominio.
   Netlify y Supabase quedan intactos 30 días como plan de vuelta atrás. **Paso a paso, con comprobaciones y
   vuelta atrás: `docs/RUNBOOK_CORTE.md`.**

---

## Resumen: todo lo que va en GitHub

| Nombre | Dónde se pone | Fase | ¿Obligatorio? | Para qué |
|---|---|---|---|---|
| `CLOUDFLARE_API_TOKEN` | Secreto del repositorio *(recomendado: tokens distintos para `staging` y `production`, cada uno como secreto de su entorno y con el mínimo permiso)* | 1 | Sí | Publicar en Cloudflare |
| `CLOUDFLARE_ACCOUNT_ID` | Secreto del repositorio | 1 | Sí | Saber en qué cuenta publicar |
| `GOOGLE_CLIENT_ID` | Secreto del repositorio | 1 | Sí (para entrar) | Entrar con Google |
| `GOOGLE_CLIENT_SECRET` | Secreto del repositorio | 1 | Sí (para entrar) | Entrar con Google |
| `ANTHROPIC_API_KEY` | Secreto del repositorio | 1 | No | Desactivado: solo se usa si `AI_PROVIDERS` en `worker/wrangler.jsonc` incluye `anthropic` |
| `OPENAI_API_KEY` | Secreto del repositorio | 1 | No | Desactivado: solo si `AI_PROVIDERS` incluye `openai`; solo claves `sk-…` |
| `META_API_KEY` | Secreto del repositorio | 1 | Sí (para la IA) | Asistente de IA (único proveedor activo: Meta Muse Spark). Sin ella el asistente responde «no disponible» |
| `STRIPE_PRICE_CORE_MONTHLY` / `_ANNUAL`, `STRIPE_PRICE_PARTNER_MONTHLY` / `_ANNUAL`, `STRIPE_PRICE_CORPORATE_MONTHLY` / `_ANNUAL` | **Variables** del entorno (`staging`: prueba; `production`: reales) | 2 / 3 | **No** (se encuentran solos) | Los 6 precios que se venden. Tras «Preparar Stripe» el despliegue los resuelve por su nombre interno; poner la variable solo sirve para forzar otro precio |
| `LAUNCH_PROMO_CODE` / `_PERCENT` / `_ENDS` | **Variables** del entorno | 2 / 3 | No | Oferta «Fundadores» en la web (los valores los imprime «Preparar Stripe») |
| `STRIPE_PRICE_CORE` / `_PARTNER` / `_CORPORATE` | Ya en `worker/wrangler.jsonc` | — | No | Precios anuales antiguos: solo se reconocen para quien ya los paga |
| `STRIPE_SECRET_KEY` | Secreto del entorno (`staging`: prueba; `production`: real) | 2 / 3 | Para pagos | Cobrar |
| `STRIPE_WEBHOOK_SECRET` | Secreto del entorno (igual que el anterior) | 2 / 3 | Para pagos | Activar Pro tras el pago |
| `RESEND_API_KEY` | Secreto del repositorio | 3 | No | Correos automáticos |
| `SUPABASE_DB_URL` | Secreto del **entorno** `staging` (y `production` el día del corte) | Copia de datos | Para copiar tus datos | Leer Supabase (borrar y cambiar la contraseña tras la migración) |

La firma de las sesiones (`SESSION_SECRET`) **se genera sola**: no tienes que crearla.

<details>
<summary>Para quien programe: qué hace el despliegue con todo esto</summary>

`.github/workflows/deploy-cloudflare.yml` (push a `main` o a la rama de la migración → staging; producción
solo manual desde `main`). Un job `check` comprueba los secretos de Cloudflare (sin ellos no compila
nada). `build` (sin secretos) prueba y compila la plataforma; `deploy` (environment `staging` o
`production`) ejecuta `worker/scripts/ensure-cloudflare.mjs`: crea la D1, genera `SESSION_SECRET`, sube
los secretos presentes (descarta Stripe del modo equivocado) y calcula la URL del entorno (subdominio
`workers.dev` de la cuenta vía API) → `wrangler deploy --var APP_ORIGIN:<url>` y, si existen, las
variables `STRIPE_PRICE_*` del environment como `--var`. Al final consulta `/api/health` (booleanos de
configuración, sin valores) y lo deja en el resumen de la ejecución. Los secretos de un environment
tienen prioridad sobre los del repositorio con el mismo nombre.
</details>
