# Traslado del DNS de livesyncpro.com a Cloudflare

Objetivo: que Cloudflare administre la zona `livesyncpro.com` **sin cortar nada**. Primero se mueve el DNS
tal cual está (todo sigue apuntando a Netlify) y, más tarde, en el corte, el dominio principal pasa al
Worker. Son dos pasos separados: mover el DNS no cambia dónde se sirve la web.

## Inventario actual (Netlify, leído el 2026-10-17)

| Nombre | Sitio de Netlify | Destino hoy | En el corte |
|---|---|---|---|
| `livesyncpro.com` (apex) | `livesyncpro` | Netlify | **Worker `livesync-pro`** (dominio personalizado) |
| `www.livesyncpro.com` | `livesyncpro` | Netlify | **Worker** (dominio personalizado) |
| `manual.livesyncpro.com` | `manual-livesync-pro` | Netlify | Redirección 301 → `livesyncpro.com/manual/` |
| `axiom.livesyncpro.com` | `livesync-axiom` | Netlify | Sigue en Netlify (por ahora) |
| `spl.livesyncpro.com` | `spl-meter` | Netlify | Sigue en Netlify (por ahora) |
| `support.livesyncpro.com` | `suportsync` | Netlify | Sigue en Netlify (por ahora) |
| `lab.livesyncpro.com` | `livesyncxaudioconcep` | Netlify | Sigue en Netlify (por ahora) |
| Correo (MX, SPF/DKIM/DMARC en TXT) | — | **Desconocido: revisar** | Igual que hoy (+ registros de Resend) |

El conector de Netlify no expone los registros DNS: los de correo y cualquier otro TXT/CNAME (verificación de
Google, Stripe, etc.) hay que revisarlos en el panel actual del DNS.

## Pasos (👤 dueño, ~20 minutos + propagación)

1. **Averigua dónde está registrado el dominio** (quién cobra la renovación): Netlify Domains, GoDaddy,
   Namecheap, Google/Squarespace… Ahí es donde se cambian los *nameservers*.
2. **Anota los registros actuales**: Netlify → *Domains* → `livesyncpro.com` → *DNS settings* (si el DNS está en
   Netlify) o el panel DNS del registrador. Haz captura de **todos** los MX y TXT: si se pierden, el correo deja
   de funcionar.
3. **Si DNSSEC está activado en el registrador, desactívalo** antes de cambiar los nameservers (se reactiva
   después desde Cloudflare). Si no lo desactivas, el dominio puede dejar de resolver durante horas.
4. Cloudflare → *Add a domain* → `livesyncpro.com` → plan **Free**. Cloudflare escanea e importa los registros
   existentes. Compara la lista importada con el inventario de arriba y con tus capturas del paso 2: añade lo
   que falte, sobre todo **MX y TXT**.
5. Para los subdominios que siguen en Netlify (`manual`, `axiom`, `spl`, `support`, `lab`) y, de momento, para
   el apex y `www`: deja la **nube gris (DNS only)**. Netlify emite y renueva su propio certificado y necesita
   ver las peticiones directamente. Valores de referencia de Netlify: apex `A 75.2.60.5`, subdominios
   `CNAME <sitio>.netlify.app` (p. ej. `manual → manual-livesync-pro.netlify.app`). Conserva los que importe
   Cloudflare si difieren.
6. En el registrador, **cambia los nameservers** por los dos que te indica Cloudflare (p. ej.
   `xxx.ns.cloudflare.com`). Si el dominio se compró en Netlify, se hace en Netlify → *Domains* → *Name servers*.
7. Espera el correo "livesyncpro.com is now active on Cloudflare" (minutos a 24 h). Comprueba que la web, los
   subdominios y el correo siguen funcionando.
8. Cloudflare → *SSL/TLS* → modo **Full (strict)**. *DNS* → *Settings* → reactiva **DNSSEC** (y añade el
   registro DS en el registrador si te lo pide).

Con la zona activa, el token de API de Cloudflare (docs/MIGRACION_CLOUDFLARE.md, paso 3) puede incluir el permiso
*Zone → DNS → Edit* para `livesyncpro.com`, y el despliegue automático ya puede crear los dominios del Worker.

## En el corte (lo hago yo cuando haya credenciales; checklist en MIGRACION_CLOUDFLARE.md)

1. Staging verificado (login, proyectos, pagos en modo prueba, IA, `/manual/`, `/ciencia/`).
2. Borrar los registros del apex y `www` que apuntan a Netlify y desplegar a producción: `wrangler deploy` crea
   los dominios personalizados del Worker (`routes` con `custom_domain` en `worker/wrangler.jsonc`).
3. Regla de redirección: `manual.livesyncpro.com/*` → `https://livesyncpro.com/manual/` (301). Para eso ese
   registro pasa a nube naranja (proxied) y se crea la regla en *Rules → Redirect Rules*.
4. Webhook de Stripe a `https://livesyncpro.com/api/stripe/webhook`; dominio de envío de Resend
   (registros SPF/DKIM que indique Resend) para `noreply@livesyncpro.com`.
5. Vigilar 48 h; Netlify y Supabase siguen intactos como plan de vuelta atrás (revertir los registros del apex).
