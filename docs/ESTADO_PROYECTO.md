# Estado del proyecto y hoja de ruta — primera entrega

Fecha: 2026-10-19. Para el dueño: dónde estamos, qué falta y en qué orden.

**Primera entrega** = LiveSync Pro funcionando en **livesyncpro.com sobre Cloudflare**, con los usuarios,
proyectos y licencias de siempre, pagos con Stripe, IA, manual y ciencia en el mismo sitio, y Supabase/Netlify
apagados tras un periodo de seguridad.

## Resumen

| Bloque | Avance | Comentario |
|---|---|---|
| Programación (lo que hago yo) | **≈ 90 %** | Todo construido, probado y publicado en la versión de prueba. Faltan ajustes que salgan de tus pruebas y la herramienta de copia de datos por GitHub. |
| Operación (lo que depende de cuentas tuyas) | **≈ 35 %** | Cloudflare, Google, Anthropic y Meta listos. Faltan Stripe de prueba, DNS, claves reales y el corte. |
| **Total hasta la primera entrega** | **≈ 75–80 %** | El resto es sobre todo configuración y un corte planificado de 1–2 horas. |

## 1. Ya cumplido

**Plataforma en Cloudflare (versión de prueba en línea)**
- `https://livesync-pro-staging.abrinay1997.workers.dev`: app, `/manual/`, `/ciencia/`, `/privacidad/`, `/terminos/`.
- Servidor propio (Worker) con base de datos D1, sesiones seguras, login con Google y API completa:
  proyectos, equipos, licencias, pagos, webhook de Stripe y asistente de IA.
- Publicación automática desde GitHub con pruebas antes de cada despliegue. Comprueba sola qué servicios
  están configurados (`/api/health`) y nunca sube una clave al sitio equivocado (Stripe de prueba/real,
  clave que no es de OpenAI).
- Probado por ti: entras con Google y ves el Project Hub.

**Seguridad**
- Auditoría del sistema antiguo: 2 fallos críticos y 4 altos, todos resueltos en el nuevo (no se puede
  autoasignar una licencia, no hay suplantación de pagos, códigos de equipo no adivinables).
- Auditoría independiente del sistema nuevo: 2 altos y 7 medios corregidos, con pruebas que intentan explotarlos.
- Cabeceras de seguridad y CSP en modo informe; claves solo en Cloudflare/GitHub; sin datos personales en git.

**Motor físico (la "verdad física")**
- 46 correcciones auditadas y verificadas numéricamente: splay, eléctrica por norma IEC, RT60, STI según
  IEC 60268-16, viento y rigging, directividad por caja, mapas por bandas, suma de línea, efecto suelo, etc.
- 543 pruebas automáticas del motor; cada fórmula con su norma o paper.
- Cálculo en segundo plano: la app ya no se congela. El resultado pesa 2,8 MB en lugar de 55 MB.

**Producto y negocio**
- Plan Gratis (motor completo, 3 proyectos, mapa a 1 kHz, PDF con pie, 3 preguntas de IA) y Pro, con
  paywalls en el momento de intención y oferta "Fundadores" preparada.
- Ingeniero IA con Claude, Muse Spark y Llama, contexto del proyecto, fuentes citadas y presupuesto diario.
- Manual y base científica dentro del mismo dominio; logo propio en los 3 repos; landing sin recursos
  de terceros; páginas de privacidad y términos al día.
- Guías para ti: variables de despliegue, DNS, estrategia de crecimiento.

## 2. Lo que falta, en orden

| # | Paso | Quién | Esfuerzo |
|---|---|---|---|
| 1 | Probar la versión de prueba y mandarme capturas de lo raro | 👤 Tú → yo corrijo | Continuo |
| 2 | Verificar las dos correcciones de IA de hoy (Claude sin respuesta, Muse colgado) | 👤 Tú | 5 min |
| 3 | **Stripe en modo prueba** (fase 2 de la guía): 3 productos con precio mensual y anual (6 precios), clave `sk_test_`, webhook; pagar con 4242… | 👤 Tú | 25 min |
| 4 | **Copia de datos a la versión de prueba**: proceso en GitHub ya construido (`import-data.yml`); falta el secreto `SUPABASE_DB_URL` (guía, "Copia de tus datos reales") | 👤 tú pones 1 secreto · yo lo lanzo | 10 min |
| 5 | Revisar las licencias marcadas `REVISAR` por la herramienta de migración | Yo + 👤 tú decides | 15 min |
| 6 | **Mover el DNS de livesyncpro.com a Cloudflare** sin cambiar destinos (guía `docs/DNS_CLOUDFLARE.md`; ojo con el correo MX/TXT) | 👤 Tú | 20 min + espera |
| 7 | Producción: plan Workers Paid (5 USD/mes), Stripe real y su webhook, correo (Resend, opcional) | 👤 Tú | 30 min |
| 8 | **Corte**: mergear a `main` → desplegar producción → copiar datos reales → dominio al Worker → publicar la app de Google → prueba completa | Yo dirijo · 👤 tú apruebas | 1–2 h |
| 9 | Vigilar 48 h; Supabase y Netlify intactos 30 días como vuelta atrás; luego apagarlos | Ambos | — |
| 10 | Después del corte: CSP obligatoria, redirecciones de `manual.` y `data-livesync`, fijar el manual y la ciencia desde su `main` | Yo | 1 sesión |

## 3. Decisiones pendientes tuyas

1. **Correo de soporte**: la app usa `support@livesync.pro` (otro dominio). ¿Es tuyo? Si no, ¿cuál?
2. **Titular legal y país** para Privacidad y Términos (antes ponía "Live Sync Audio"). Conviene que un abogado los revise.
3. ~~Asientos del plan Corporativo~~: 10 personas en toda la app, como el servidor y el manual.
4. **Muse Spark**: modo `contributor` (muy barato; Meta puede entrenar con las preguntas) o normal (privado, algo más caro).
5. **Cupón Fundadores** (30 %, 100 canjes, 60 días). Precios ya decididos e implementados: los tres planes en
   mensual y anual (Pro 20/199, Partner 25/249, Corporativo 99/990 USD). Falta el **tope mensual de IA**
   (propuesta: 5 USD/mes por usuario de pago).
6. **Redes sociales**: enlaces de Facebook, YouTube y X, si existen.

## 4. Cabos sueltos técnicos (no bloquean la entrega)

- **IA**: precios de Meta y OpenAI por confirmar en sus páginas oficiales. La primera llamada real a Muse Spark está por verificar.
- **Física**: la ronda 5 (20-oct) cerró el falso "grating lobes CRÍTICO" del K2, los subs cardioide y end-fire
  en la suma del sistema, el trim de torres por bandas, el delay del end-fire, el STI cotejado, el suelo
  Nord2000 y el centro de gravedad y las cargas por eslabón del rigging. Quedan: mapa por bandas con
  5 subfrecuencias (modo preciso 8× más lento), texto oficial del STI, torres inclinadas y datos medidos
  (GLL/CLF) por modelo. Lista completa en `docs/auditorias/2026-10-fisica/INFORME.md`.
- **Manual**: documentar la opción nueva de suelo "Césped compactado" y el modelo de público.
- **Base científica**: 6 fuentes por verificar (lista en su CLAUDE.md).
- **GitHub Actions**: aviso de Node 20 obsoleto en las acciones (actualizar versiones; sin impacto hoy).
- **Tu cuenta de prueba**: dos de tus 3 preguntas gratis se gastaron en los fallos de hoy. Con las
  correcciones ya no pasa. Para seguir probando la IA: otra cuenta de Google añadida como usuario de
  prueba, o pasar a Pro con el pago de prueba de Stripe (paso 3).

## 5. Cómo se ve el corte (para cuando llegue)

1. Todo verificado en staging (login, proyectos con datos reales copiados, pagos de prueba, IA, manual, ciencia).
2. DNS ya en Cloudflare (paso 6) con todo apuntando aún a Netlify: nadie nota nada.
3. En una ventana tranquila: despliegue a producción, copia final de datos, `livesyncpro.com` pasa al Worker.
4. Webhook real de Stripe y app de Google publicada con `livesyncpro.com/privacidad/` y `/terminos/`.
5. Prueba de punta a punta. Si algo falla, se vuelve a Netlify en minutos (los registros antiguos se conservan).
