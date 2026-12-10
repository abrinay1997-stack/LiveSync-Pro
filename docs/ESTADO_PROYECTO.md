# Estado del proyecto y hoja de ruta — primera entrega

Actualizado: 2026-11-29 (rama `claude/affectionate-faraday-gr7n50`). Para el dueño: dónde estamos, qué falta y en qué orden.

> ⚠️ **GitHub Actions no está ejecutando nada desde hoy (29-nov).** Los tres últimos runs (CI de las dos confirmaciones de
> hoy y el despliegue a staging) fallan en 1–3 segundos, sin pasos ni registros, **también el de una confirmación que solo
> tocaba documentación**; hasta el 21-oct todo corría en verde. No es el código: lo verifiqué en local (1076 pruebas en la
> aplicación y 363 en el servidor, tipos e inventario en verde, y el recorrido en navegador 53/53). El patrón es el de una cuenta de GitHub con el uso de
> Actions bloqueado (facturación, límite de gasto o minutos agotados), pero **no puedo confirmar la causa desde aquí**.
> Consecuencia: **staging sigue con el código del 21-oct** y los cambios de hoy no se han desplegado. Qué hacer: paso 0 de §2.

**Primera entrega** = LiveSync Pro funcionando en **livesyncpro.com sobre Cloudflare**, con los usuarios,
proyectos y licencias de siempre, pagos con Stripe, IA, manual y ciencia en el mismo sitio, y Supabase/Netlify
apagados tras un periodo de seguridad.

> **Producción no ha cambiado:** livesyncpro.com sigue sirviendo la versión anterior (Supabase + Netlify). Todo lo nuevo
> vive en la versión de prueba (staging) y en la rama de migración. No se fusiona a `main` hasta el corte.

## Resumen

| Bloque | Avance | Comentario |
|---|---|---|
| Programación (lo que hago yo) | **≈ 92 %** | Todo construido y probado en local. Las 4 decisiones del motor ya están resueltas (29-nov), el borrado de cuenta existe y Stripe se prepara con un clic. Lo único que frena es que **el modelo de IA real todavía no responde** (§2, paso 2) y que Actions no despliega (§2, paso 0). |
| Operación (lo que depende de cuentas tuyas) | **≈ 35 %** | Cloudflare, Google y Meta listos. Faltan Stripe (ahora casi automático), copia de datos, DNS, producción y el corte (con manual paso a paso en `docs/RUNBOOK_CORTE.md`). |
| **Total hasta la primera entrega** | **≈ 75–80 %** | El resto es sobre todo configuración y un corte planificado de 1–2 horas. |

Los porcentajes son una estimación mía, no una medición. El avance de programación es de calidad y de dejarte los
pasos de operación lo más masticados posible; los de operación siguen esperando acciones tuyas.

## 1. Ya cumplido

**Plataforma en Cloudflare (versión de prueba en línea)**
- `https://livesync-pro-staging.abrinay1997.workers.dev`: app, `/manual/`, `/ciencia/`, `/privacidad/`, `/terminos/`.
- Servidor propio (Worker) con base de datos D1, sesiones seguras, login con Google y API completa:
  proyectos, equipos, licencias, pagos, webhook de Stripe y asistente de IA.
- Publicación automática desde GitHub con pruebas antes de cada despliegue. Comprueba sola qué servicios
  están configurados (`/api/health`). Última comprobación (21-oct): base de datos, login con Google e IA configurados;
  **pagos de Stripe, webhook y correo sin configurar**.

**Motor físico (la "verdad física")**
- 46 correcciones auditadas y verificadas numéricamente: splay, eléctrica por norma IEC, RT60, STI según
  IEC 60268-16, viento y rigging, directividad por caja, mapas por bandas, suma de línea, efecto suelo, etc.
- Cada fórmula con su norma o paper. Cálculo en segundo plano: la app no se congela.

**Decisiones del motor (resueltas el 29-nov con la autoridad que me delegaste; cada una con referencia y pruebas)**
- **Altura de la torre de delay = la de la caja superior sobre el suelo** (absoluta); por defecto 6 m. Antes el aviso de
  «torre bajo el suelo» saltaba con la altura por defecto.
- **Umbrales de rigging 60 % (aviso) / 80 % (crítico)**, una sola fuente (`shared/schema/limits.ts`) para el motor, las
  reglas y el manual. Elegí el criterio **más prudente** (el del manual) como margen de operación habitual: **no es un
  valor que fijen las normas** (DGUV V17/V18, ANSI E1.6) y la estimación no sustituye la verificación de un rigger.
- **Amplificador «Genérico»: factor de potencia 0,70** (estimación **conservadora**). Efecto visible: las corrientes suben
  (101 → 137 A) y el neutro estimado también (86 → 211 A en el caso de regresión; con el tope físico del 3.er armónico, 1/√3,
  que la auditoría independiente añadió: sin él habría salido 261 A). Es una cota superior hasta que elijas la marca real del
  amplificador, y la interfaz lo dice.
- **Viento en dos campos**: *velocidad media* (corrige retardos y refracción) y *ráfaga de diseño* (carga del rigging y límites
  de 10/15 m/s; 0 = sin dato, se usa la media). «Detectar Clima» rellena las dos. Una primera versión usaba solo la ráfaga y la
  auditoría independiente detectó que desplazaba ≈ 3,5 ms el retardo de una torre a 60 m: por eso son dos.
- **Auditoría independiente de las cuatro decisiones (hecha):** 10 hallazgos, todos corregidos o documentados. Los más
  importantes: la vista 3D y el DXF dibujaban las torres 5 m más altas que el motor (corregido); los umbrales 60/80 % no se
  aplicaban al punto de rigging más cargado (corregido); los porcentajes 60/80 son un **criterio de LiveSync, no una norma**
  (la referencia a contrastar es la DGUV 215-313, que además pide un 50 % del WLL en eslingas/cadenas/grilletes sobre personas:
  queda como mejora). Detalle en `docs/auditorias/2026-10-configurador/INFORME.md` §5.1.

**Privacidad y cuentas**
- **Eliminar mi cuenta** (Planes → «Eliminar mi cuenta», `DELETE /api/auth/account`): hay que escribir tu correo; se
  niega con una suscripción de pago vigente (te explica cómo cancelar) o con un equipo con miembros; borra proyectos,
  sesiones, registro de IA y licencias en cascada y deja la facturación y la bitácora **sin datos personales**.
  Con límite de frecuencia y pruebas de explotación (`worker/test/account-delete.test.ts`). La política de privacidad lo dice.

**Operación acelerada**
- **Stripe con un clic**: Actions → **Preparar Stripe** crea (o reutiliza) los 3 productos y los **6 precios**
  (mensual y anual) y, si quieres, la oferta Fundadores; es repetible, nunca modifica ni borra, primero se puede
  «simular», y staging solo acepta claves de prueba y producción solo reales. El despliegue encuentra los precios solo.
- **`docs/RUNBOOK_CORTE.md`**: lista de pruebas de staging para ti (~30 min), el corte paso a paso con comprobaciones,
  criterios para abortar y vuelta atrás.

**IA (rediseñada el 21-oct)**
- **Un solo proveedor** (Meta Muse Spark, modalidad `contributor`), detrás de una capa interna: sin selector de
  modelo ni nombres de proveedor en la pantalla. Claude, OpenAI y Llama siguen en el código pero desactivados.
- **Principio tuyo, ya implementado: el motor calcula, la IA lee y recomienda.** La IA no recalcula: recibe un resumen
  del motor (cifras y hallazgos priorizados) y sugiere qué parámetros cambiar. Si no hay resultados, calcula el motor.
- Botón **«Analizar mi diseño y proponer cambios»**: el motor calcula, la IA propone cambios en tus parámetros, tú eliges,
  el motor vuelve a calcular (antes → después) y se aplica con historial para deshacer.
- **Inventario técnico** generado del código (106 parámetros, 60 reglas, 22 módulos): la IA solo puede proponer sobre lo
  que existe, con rangos y tipos validados por el servidor; lo que afecta a seguridad exige confirmación aparte.
- Asistente de configuración paso a paso (una pregunta por pantalla), panel de hallazgos y pruebas, registro de cada
  sesión y deshacer.
- Respuesta vacía del modelo: ya no se queda «pensando»; muestra un error claro y **no descuenta tu pregunta gratis**.

**Seguridad**
- Auditoría del sistema antiguo: 2 fallos críticos y 4 altos, todos resueltos en el nuevo.
- Auditoría independiente del servidor nuevo (16-oct): 2 altos y 7 medios corregidos, con pruebas que intentan explotarlos.
- **Auditoría independiente de la IA (21-oct): 0 críticos, 0 altos.** 3 medios y 8 bajos, todos corregidos. Entre otros:
  el nombre del cliente, el del proyecto, las notas y los textos libres **ya no salen hacia el proveedor de IA**; el
  servidor no se fía del navegador; el registro de sesiones tiene cuota por plan. Detalle en `docs/SEGURIDAD.md`.

**Pruebas (última ejecución: 29-nov, en local)**
- 1076 pruebas en la aplicación y 363 en el servidor, todas en verde; tipos e inventario al día.
- Recorrido completo en un navegador real con IA **simulada**: 53/53 pasos y 0 errores de consola (repetido el 29-nov tras los cambios).
- Auditoría técnica del configurador: 124 superadas, 0 falladas, 4 no concluyentes (sin referencia fiable: no se dan por buenas).

**Producto y negocio**
- Plan Gratis (motor completo, 3 proyectos, mapa a 1 kHz, PDF con pie, 3 preguntas de IA) y Pro, con paywalls en el
  momento de intención y oferta "Fundadores" preparada. Los tres planes en mensual y anual.
- Manual y base científica dentro del mismo dominio; el manual ya describe el asistente paso a paso (3.5), el panel de
  hallazgos (12.5) y el Ingeniero IA (12.6). Logo propio; landing sin recursos de terceros; privacidad y términos al día.
- Guías para ti: variables de despliegue, DNS, estrategia de crecimiento.

## 2. Lo que falta, en orden

| # | Paso | Quién | Esfuerzo |
|---|---|---|---|
| 0 | ~~**Reactivar GitHub Actions**~~ **Hecho (29-nov): el repositorio es público y Actions funciona; CI y despliegue a staging en verde.** *(texto anterior:)* **Reactivar GitHub Actions** (hoy los jobs fallan en 1 s sin ejecutar nada). Abre una ejecución en rojo (pestaña *Actions*) y lee el aviso de arriba; revisa también GitHub → tu foto → *Settings* → **Billing and plans** (método de pago, límite de gasto y minutos de Actions). Cuando se corrija, pulsa «Re-run all jobs» en el último run de **Deploy Cloudflare** (el del 29-nov): despliega a staging todo lo de hoy. Sin esto nada llega a staging. | 👤 Tú | 5–10 min |
| 1 | **Repetir en staging la pregunta «Revisa mi diseño y dime los 3 mayores riesgos» y mandarme captura del mensaje.** El modelo real devolvió una respuesta vacía; dejé un diagnóstico en pantalla (solo estructura, nunca contenido) para saber qué manda Meta. Sin esto no puedo cerrar la IA. | 👤 Tú → yo corrijo | 5 min |
| 2 | Cuando responda: probar con el modelo real **«Analizar mi diseño»**, latencia, errores de Meta y qué tan buenas son las propuestas (lista en `docs/auditorias/2026-10-configurador/INFORME.md` §7) | 👤 Tú → yo ajusto | 30 min |
| 3 | **Stripe en modo prueba** *(8-dic: intentado; falta solo el secreto `STRIPE_SECRET_KEY` del entorno `staging`, el flujo ya está listo y falla limpio sin él)* (fase 2 de la guía, ahora casi automática): pones la clave `sk_test_` en el entorno `staging`, pulsas *Actions → Preparar Stripe* (primero «simular») y creas el webhook de prueba con su `whsec_…`. Ya no se copian los 6 `price_…` a mano | 👤 Tú | 10 min |
| 4 | **Copia de datos a staging**: el proceso en GitHub ya está construido (`import-data.yml`) y lanzado el 8-dic (se detuvo sin tocar nada); falta el secreto `SUPABASE_DB_URL`. **Supabase se había pausado de nuevo y lo restauré el 8-dic**: se vuelve a pausar a los 7 días sin uso | 👤 tú pones 1 secreto · yo lo lanzo | 10 min |
| 5 | Revisar las licencias marcadas `REVISAR` por la herramienta de migración | Yo + 👤 tú decides | 15 min |
| 6 | Recorrer la **lista de pruebas de staging** (`docs/RUNBOOK_CORTE.md` §1) y mandarme lo que falle con captura | 👤 Tú | 30 min |
| 7 | Borrar de GitHub/Cloudflare `ANTHROPIC_API_KEY` y `OPENAI_API_KEY` si no se van a usar (el despliegue las sigue subiendo si existen) | 👤 Tú | 5 min |
| 8 | **Mover el DNS de livesyncpro.com a Cloudflare** sin cambiar destinos (guía `docs/DNS_CLOUDFLARE.md`; ojo con el correo MX/TXT y DNSSEC) | 👤 Tú | 20 min + espera |
| 9 | Producción: plan Workers Paid (5 USD/mes), Stripe real y su webhook, **`META_API_KEY` también en el entorno de producción**, correo (Resend, opcional) | 👤 Tú | 30 min |
| 10 | **Corte**: mergear a `main` → desplegar producción → copiar datos reales → dominio al Worker → publicar la app de Google → prueba completa | Yo dirijo · 👤 tú apruebas | 1–2 h |
| 11 | Vigilar 48 h; Supabase y Netlify intactos 30 días como vuelta atrás; luego apagarlos | Ambos | — |
| 12 | Después del corte: CSP obligatoria, redirecciones de `manual.` y `data-livesync`, fijar el manual y la ciencia desde su `main` | Yo | 1 sesión |

## 3. Decisiones pendientes tuyas

1. ~~Defectos del inventario (altura de la torre, umbrales de rigging, amplificador genérico, clima)~~ — **resueltos por mí
   el 29-nov** (ver §1). Si no estás de acuerdo con alguna, dímelo y se cambia en un único sitio con su prueba.
2. ~~Borrado de cuenta~~ — **construido** (ver §1).
3. **Correo de soporte**: la app usa `support@livesync.pro` (otro dominio). ¿Es tuyo? Si no, ¿cuál?
4. **Titular legal y país** para Privacidad y Términos (antes ponía "Live Sync Audio"). Conviene que un abogado los revise.
5. **Cupón Fundadores** (30 %, 100 canjes, 60 días): lo crea «Preparar Stripe» y te imprime los valores `LAUNCH_PROMO_*` para pegar en GitHub; solo falta que confirmes si lo quieres. Precios ya decididos e
   implementados: Pro 20/199, Partner 25/249, Corporativo 99/990 USD. El tope mensual de IA ya no hace falta con el
   modelo barato (el tope diario de 0,50 USD por usuario es inalcanzable en la práctica; verificar precios reales).
6. **Redes sociales**: enlaces de Facebook, YouTube y X, si existen.

Decidido: Muse Spark en modalidad `contributor` (muy barato; Meta puede usar las preguntas para mejorar sus modelos, y la
app lo avisa junto al asistente y en `/privacidad/`). Si prefieres privacidad total, hay que pasar a la modalidad normal.

## 4. Cabos sueltos técnicos (no bloquean la entrega)

- **IA**: causa exacta de la respuesta vacía por confirmar (paso 1). Precios de Meta por confirmar en su página oficial y
  la facturación de la cuenta de Meta. La documentación de Meta no se pudo leer desde mi entorno.
- **Capacidades que el proyecto aún no puede expresar** (la IA lo dice en vez de inventar): zonas de público con objetivo
  propio, pendiente de gradas, obstrucciones, sistemas izquierdo y derecho distintos, mezcla de modelos, datos medidos del
  fabricante (GLL/CLF), importación de mediciones y de planos CAD.
- **Física**: quedan mapa por bandas con 5 subfrecuencias (modo preciso 8× más lento), texto oficial del STI, torres
  inclinadas y datos medidos (GLL/CLF) por modelo. Lista completa en `docs/auditorias/2026-10-fisica/INFORME.md`.
- **Rendimiento**: el mapa por bandas es el cuello de botella (la configuración máxima tarda ≈ 1,7 s en calcular).
- **Manual**: verificar que documenta la opción de suelo "Césped compactado" y el modelo de público.
- **Base científica**: 6 fuentes por verificar (lista en su CLAUDE.md).
- **GitHub Actions**: aviso de Node 20 obsoleto en las acciones (actualizar versiones; sin impacto hoy). El bloqueo de hoy es otro asunto (paso 0).
- **Tu cuenta de prueba**: las preguntas que fallan por respuesta vacía ya no se descuentan. Para seguir probando la IA
  sin gastar las 3 de bienvenida: otra cuenta de Google como usuario de prueba, o Pro con el pago de prueba de Stripe (paso 3).
- **Estimaciones conservadoras que verás en pantalla**: el amplificador «Genérico» (PF 0,70) da un neutro y unos amperios
  mayores que uno de marca; elegir la marca real los afina.

## 5. Cómo se ve el corte (para cuando llegue)

1. Todo verificado en staging (login, proyectos con datos reales copiados, pagos de prueba, IA, manual, ciencia).
2. DNS ya en Cloudflare (paso 8) con todo apuntando aún a Netlify: nadie nota nada.
3. En una ventana tranquila: despliegue a producción, copia final de datos, `livesyncpro.com` pasa al Worker.
4. Webhook real de Stripe y app de Google publicada con `livesyncpro.com/privacidad/` y `/terminos/`.
5. Prueba de punta a punta. Si algo falla, se vuelve a Netlify en minutos (los registros antiguos se conservan).

Detalle operativo, con comprobaciones y vuelta atrás: **`docs/RUNBOOK_CORTE.md`**.
