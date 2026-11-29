# Manual del corte: de Netlify + Supabase a Cloudflare

Documento operativo para el día del corte. Estado y razones de cada paso: `docs/MIGRACION_CLOUDFLARE.md`; qué va
en cada caja fuerte: `docs/GUIA_VARIABLES_DESPLIEGUE.md`; DNS: `docs/DNS_CLOUDFLARE.md`.

**Regla de oro:** no se mergea la rama de migración a `main` hasta el final (§4). Netlify y Supabase siguen intactos
30 días: **volver atrás es cambiar el DNS** (§6).

Quién hace qué: 👤 = el dueño (necesita sus cuentas) · 🤖 = lo hace el agente o GitHub Actions.

---

## 0. Condiciones previas (todas en verde antes de empezar)

| # | Condición | Cómo se comprueba |
|---|---|---|
| 1 | GitHub Actions funciona (CI y despliegue a staging en verde en la última confirmación de la rama) | pestaña **Actions** |
| 2 | Staging probado por el dueño con la **lista del §1** (todo marcado) | este documento |
| 3 | La IA devuelve texto en staging (el caso de «respuesta vacía» resuelto o aceptado) | §1, bloque D |
| 4 | Stripe en **modo de prueba** verificado de punta a punta (pago, portal, cancelación, webhook) | §1, bloque E |
| 5 | Copia de datos probada en staging con los recuentos esperados (16 usuarios, 17 proyectos, 6 equipos, 15 licencias, a 16-oct) | workflow «Copiar datos de Supabase a D1» |
| 6 | Licencias marcadas `REVISAR` por `supabase-to-d1.ts` revisadas a mano | salida del script de importación |
| 7 | Zona `livesyncpro.com` activa en Cloudflare (nube gris) y correo (MX/TXT) intacto | `docs/DNS_CLOUDFLARE.md` |
| 8 | Plan **Workers Paid** (5 USD/mes) activo | Cloudflare → Workers & Pages → Plans |
| 9 | Entorno `production` en GitHub con: `STRIPE_SECRET_KEY` (`sk_live_`), `STRIPE_WEBHOOK_SECRET` (real), y Google OAuth con la URI `https://livesyncpro.com/api/auth/google/callback` | GitHub → Settings → Environments |
| 10 | Precios reales creados: Actions → **Preparar Stripe** → `production` (primero «Solo simular») | resumen de la ejecución |
| 11 | Se avisó a los usuarios (opcional, recomendado): 15 min de «solo lectura» durante la copia final | — |

Si alguna falla, **no se hace el corte**: se corrige y se vuelve a la tabla.

---

## 1. Lista de pruebas de staging (👤 ~30 min, en el navegador)

URL: `https://livesync-pro-staging.<tu-subdominio>.workers.dev`. Marca cada casilla; si algo falla, anota **qué
hiciste y qué viste** (captura de pantalla) y envíamelo.

**A. Acceso y datos**
- [ ] `…/api/health` muestra `"ok": true` y, en `configured`, `database`, `login_google`, `ai`, `payments_stripe` y
      `stripe_webhook` en `true`.
- [ ] «Entrar con Google» te trae de vuelta a la app con tu nombre.
- [ ] Si ya se copiaron los datos: ves **tus proyectos de siempre** y tu plan correcto.
- [ ] Cerrar sesión y volver a entrar funciona; el botón de salir no deja la pantalla en blanco.

**B. Cálculo (la física)**
- [ ] Abre un proyecto: el panel de resultados, el mapa 2D/3D y el análisis cargan sin errores.
- [ ] Torres de delay: la altura que ves («Alt. caja sup.») es la de la **caja superior**; el aviso de torre bajo el
      suelo solo sale si pones 0 m.
- [ ] Rigging: avisos a partir del **60 %** (aviso) y del **80 %** (crítico) de la capacidad.
- [ ] Amplificador «Genérico»: el panel eléctrico lo marca como **estimación** (factor de potencia 0,70).
- [ ] Clima por coordenadas: el viento importado es la **ráfaga** y la etiqueta lo dice.
- [ ] Exportar PDF (con pie en plan Gratis) y, en Pro, PDF sin marca y DXF.

**C. Asistente guiado y hallazgos**
- [ ] «Configurar con el asistente»: una pregunta por pantalla, Enter avanza, la barra de porcentaje avanza.
- [ ] El panel de hallazgos separa críticos / avisos / recomendaciones y «deshacer» devuelve el valor anterior.

**D. Asistente de IA** (el punto pendiente más importante)
- [ ] Chat: «Revisa mi diseño y dime los 3 mayores riesgos» → responde con texto y con fuentes `[1]`.
- [ ] Si falla: **captura de pantalla del mensaje completo**, incluido el bloque `[diagnóstico de staging: …]`.
- [ ] «Analizar mi diseño y proponer cambios»: el motor calcula, aparecen propuestas, ves el antes → después y
      puedes aplicar y deshacer.
- [ ] Plan Gratis: las 3 preguntas de bienvenida se descuentan y la cuarta invita a mejorar.

**E. Pagos de prueba (Stripe en modo prueba)**
- [ ] «Mejorar a Pro» mensual y anual: el importe de Stripe coincide con el de la web (20 / 199 USD).
- [ ] Tarjeta `4242 4242 4242 4242`: tu cuenta pasa a Pro en segundos (el webhook funciona).
- [ ] Portal del cliente: abre, y cancelar programa la baja «al final del periodo».
- [ ] Tarjeta de rechazo `4000 0000 0000 0341` (falla al renovar): la cuenta queda `past_due`, sin romperse.
- [ ] Código `FUNDADORES` (si creaste la oferta): descuenta 30 %.

**F. Equipos y licencias**
- [ ] Cuenta Corporativo: crear equipo, ver el código, unir a una segunda cuenta, quitarla.
- [ ] Canjear una licencia válida y otra ya usada (la segunda debe rechazarse con un mensaje claro).

**G. Privacidad**
- [ ] Planes → «Eliminar mi cuenta»: pide escribir tu correo; con suscripción de pago vigente **se niega** y te
      explica cómo cancelar; con la baja programada (o sin pago) borra la cuenta y cierra la sesión.
      *(Pruébalo con una cuenta de prueba, no con la tuya.)*

**H. Manual y ciencia**
- [ ] `…/manual/` y `…/ciencia/` abren, con buscador, y un enlace profundo (`/manual/#planes`) lleva a su sección.
- [ ] Las citas `[n]` del asistente abren la ficha correcta.

---

## 2. El día del corte (orden exacto)

Duración estimada: 1–2 h de trabajo + 48 h de vigilancia. Mejor en horario de poco uso (fin de semana, noche).

### Antes (T-1 día)
1. 🤖 `npm ci && npx tsc --noEmit && npx vitest run` (raíz) y `cd worker && npm run typecheck && npx vitest run`.
2. 🤖 `node scripts/build-platform.mjs --pin` si cambió el manual o la ciencia; `npm run inventory:check`.
3. 👤 Anota los registros DNS actuales de `livesyncpro.com` (captura de **todos** los MX y TXT).
4. 👤 En Netlify, **no borres nada**: los sitios quedan como plan de vuelta atrás.

### Hora cero
5. 👤 Supabase → comprueba que el proyecto **no está pausado** (*Restore* si lo está).
6. 🤖 **Desplegar producción sin tráfico real aún**: Actions → *Deploy Cloudflare* → `production` desde `main`
   (para ello, en este punto **se mergea la rama a `main`**; Netlify publicará un frontend que espera `/api/*`, y
   por eso el dominio todavía no apunta al Worker: ver paso 8).
   - Comprueba en el resumen que `ensure-cloudflare` creó la D1 de producción y subió los secretos.
7. 🤖 Copia final de datos: Actions → *Copiar datos de Supabase a D1* → `production` (solo desde `main`).
   - Se niega si la base de producción ya tiene usuarios (protección contra duplicar).
   - Compara los recuentos impresos con los de Supabase (usuarios, proyectos, equipos, licencias).
8. 👤🤖 **Cambio de dominio**: borra en Cloudflare DNS los registros `A`/`CNAME` del **apex y `www`** que
   apuntan a Netlify; el despliegue (`routes` con `custom_domain` en `worker/wrangler.jsonc`) crea los dominios
   del Worker. Deja `manual.`, `axiom.`, `spl.`, `support.`, `lab.` como están (siguen en Netlify).
9. 👤 Stripe (modo **real**) → Developers → Webhooks → *Add endpoint*:
   `https://livesyncpro.com/api/stripe/webhook`, eventos `checkout.session.completed`, `invoice.paid`,
   `invoice.payment_failed`, `customer.subscription.updated`, `customer.subscription.deleted`. Copia el
   *Signing secret* (`whsec_…`) a `STRIPE_WEBHOOK_SECRET` del entorno `production` y vuelve a desplegar.
   Los webhooks antiguos de Supabase pueden coexistir durante el corte (el nuevo es idempotente).
10. 🤖 Redirección del manual: Cloudflare → Rules → Redirect Rules: `manual.livesyncpro.com/*` →
    `https://livesyncpro.com/manual/` (301; el `#ancla` se conserva). Ese registro pasa a nube naranja.
    La de `data-livesync.netlify.app` → `https://livesyncpro.com/ciencia/` va en el `_redirects` de ese sitio.
11. 👤 Correo (opcional): verificar el dominio en Resend y guardar `RESEND_API_KEY`.

### Verificación inmediata (🤖, 10 min) — todo debe dar lo esperado
```bash
curl -s https://livesyncpro.com/api/health | jq          # ok:true y configured.* en true
curl -sI https://livesyncpro.com/ | head -5               # 200, cabeceras de seguridad (_headers)
curl -sI https://livesyncpro.com/manual/ | head -3        # 200
curl -sI https://livesyncpro.com/ciencia/ | head -3       # 200
curl -sI https://manual.livesyncpro.com/ | grep -i location   # → https://livesyncpro.com/manual/
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://livesyncpro.com/api/stripe/webhook   # 400 «missing signature» (503 si falta el secreto); nunca 200
curl -s https://livesyncpro.com/api/auth/me                # 401 sin sesión
```
Luego 👤: entrar con Google, abrir un proyecto real, hacer **una compra real mínima** (cancelar y reembolsar
desde Stripe) y pedir una respuesta a la IA.

### Después (48 h)
12. 👤🤖 Vigilar: `…/api/health` cada hora, Cloudflare → Workers → *Metrics* (errores, CPU) y Stripe → Webhooks
    (entregas con 200). Revisar `console.error` del Worker (*Logs*).
13. 🤖 Cuando pasen **30 días sin incidentes**: pausar Supabase, apagar sus Edge Functions de Stripe, quitar el
    secreto `SUPABASE_DB_URL`, borrar `ANTHROPIC_API_KEY`/`OPENAI_API_KEY` si no se usan, y retirar `supabase/`.

---

## 3. Criterios para **abortar** (volver atrás)

Se aborta si, en las primeras 2 horas, ocurre cualquiera de estas:
- `/api/health` con `ok:false` o `database:false` de forma sostenida.
- «Entrar con Google» falla para usuarios reales (revisar URI de redirección y secretos).
- Los recuentos de la copia no cuadran, o aparecen usuarios sin su plan correcto.
- El webhook de Stripe responde distinto de 2xx a eventos legítimos (pagos que no activan el plan).
- Errores 5xx > 2 % de las peticiones durante 10 minutos.

## 4. Cuándo se mergea a `main`

El merge a `main` ocurre en el paso 6 (el despliegue de producción solo corre desde `main`). Hasta ese momento,
la rama de migración despliega solo a **staging**. Si se aborta después del merge, `main` queda con el frontend
nuevo: **no pasa nada mientras el dominio siga apuntando a Netlify** si Netlify no vuelve a publicar `main`
(en Netlify → *Deploys* → **Stop auto publishing** antes del paso 6, para que no publique el frontend nuevo).

## 5. Datos y privacidad durante el corte

- Los datos de Supabase van directamente del servidor de la base a Cloudflare dentro de GitHub Actions; no se
  guardan en git, artefactos ni registros (solo recuentos).
- El archivo de importación contiene datos personales: **no se versiona** (`worker/scripts/out/` está ignorada).
- Tras el corte, el derecho de supresión lo cubre «Eliminar mi cuenta» (`DELETE /api/auth/account`).

## 6. Vuelta atrás (rollback)

1. Cloudflare DNS: borra los dominios personalizados del Worker (apex y `www`) y **restaura** los registros
   originales hacia Netlify (apex `A 75.2.60.5`, `www CNAME livesyncpro.netlify.app`; los valores exactos están en la
   captura del T-1).
2. Netlify → **Start auto publishing** y publica el último despliegue bueno anterior al corte (*Deploys* → ese despliegue → *Publish deploy*).
3. Stripe: deja activos **ambos** webhooks (el de Supabase y el nuevo); si el de Supabase sigue vigente, los pagos
   siguen activando el plan en el sistema antiguo.
4. Los usuarios que se hayan registrado o pagado **durante** la ventana existen solo en D1: antes de volver
   atrás, exporta D1 (`wrangler d1 export livesync-pro --remote`) y avísame para reconciliar a mano; no se pierde
   nada porque D1 no se borra.
5. Supabase sigue intacto: confirma que no está pausado.

El Worker y D1 pueden quedarse desplegados sin tráfico (coste ≈ 0) mientras se investiga.

## 7. Qué NO cambia en el corte

- Stripe no cambia de cuenta: solo el destino del webhook.
- `axiom.`, `spl.`, `support.` y `lab.` siguen en Netlify (se migran después con el mismo patrón).
- Los identificadores de usuarios y proyectos de Supabase se **conservan** en D1 (nadie pierde enlaces ni acceso).
