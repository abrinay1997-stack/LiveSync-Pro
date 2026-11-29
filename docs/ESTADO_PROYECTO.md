# Estado del proyecto y hoja de ruta — primera entrega

Actualizado: 2026-11-29. Último trabajo de desarrollo: 2026-10-21 (rama `claude/affectionate-faraday-gr7n50`, último commit
`c77639b`; pruebas y despliegue a staging en verde). Para el dueño: dónde estamos, qué falta y en qué orden.

**Primera entrega** = LiveSync Pro funcionando en **livesyncpro.com sobre Cloudflare**, con los usuarios,
proyectos y licencias de siempre, pagos con Stripe, IA, manual y ciencia en el mismo sitio, y Supabase/Netlify
apagados tras un periodo de seguridad.

> **Producción no ha cambiado:** livesyncpro.com sigue sirviendo la versión anterior (Supabase + Netlify). Todo lo nuevo
> vive en la versión de prueba (staging) y en la rama de migración. No se fusiona a `main` hasta el corte.

## Resumen

| Bloque | Avance | Comentario |
|---|---|---|
| Programación (lo que hago yo) | **≈ 90 %** | Todo construido, probado y publicado en staging. Lo único que frena es que **el modelo de IA real todavía no responde** (ver §2, paso 1) y las decisiones tuyas (§3). |
| Operación (lo que depende de cuentas tuyas) | **≈ 35 %** | Cloudflare, Google y Meta listos. Faltan Stripe, copia de datos, DNS, producción y el corte. |
| **Total hasta la primera entrega** | **≈ 75–80 %** | El resto es sobre todo configuración y un corte planificado de 1–2 horas. |

Los porcentajes son una estimación mía, no una medición. No cambian desde el 19-oct porque el avance reciente fue
de calidad (seguridad, IA, configurador) y los pasos de operación siguen esperando acciones tuyas.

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

**Pruebas (última ejecución, 21-oct)**
- 1019 pruebas en la aplicación y 328 en el servidor, todas en verde.
- Recorrido completo en un navegador real con IA **simulada**: 53/53 pasos, sin errores.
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
| 1 | **Repetir en staging la pregunta «Revisa mi diseño y dime los 3 mayores riesgos» y mandarme captura del mensaje.** El modelo real devolvió una respuesta vacía; dejé un diagnóstico en pantalla (solo estructura, nunca contenido) para saber qué manda Meta. Sin esto no puedo cerrar la IA. | 👤 Tú → yo corrijo | 5 min |
| 2 | Cuando responda: probar con el modelo real **«Analizar mi diseño»**, latencia, errores de Meta y qué tan buenas son las propuestas (lista en `docs/auditorias/2026-10-configurador/INFORME.md` §7) | 👤 Tú → yo ajusto | 30 min |
| 3 | **Stripe en modo prueba** (fase 2 de la guía): 3 productos con precio mensual y anual (6 precios), clave `sk_test_`, webhook y cupón Fundadores. Staging aún lleva los precios antiguos: hay que cargar los nuevos `_MONTHLY` y `_ANNUAL` | 👤 Tú | 25 min |
| 4 | **Copia de datos a staging**: el proceso en GitHub ya está construido (`import-data.yml`); falta el secreto `SUPABASE_DB_URL` | 👤 tú pones 1 secreto · yo lo lanzo | 10 min |
| 5 | Revisar las licencias marcadas `REVISAR` por la herramienta de migración | Yo + 👤 tú decides | 15 min |
| 6 | Decidir los 4 defectos de producto del inventario (ver §3) | 👤 Tú | 15 min |
| 7 | Borrar de GitHub/Cloudflare `ANTHROPIC_API_KEY` y `OPENAI_API_KEY` si no se van a usar (el despliegue las sigue subiendo si existen) | 👤 Tú | 5 min |
| 8 | **Mover el DNS de livesyncpro.com a Cloudflare** sin cambiar destinos (guía `docs/DNS_CLOUDFLARE.md`; ojo con el correo MX/TXT y DNSSEC) | 👤 Tú | 20 min + espera |
| 9 | Producción: plan Workers Paid (5 USD/mes), Stripe real y su webhook, **`META_API_KEY` también en el entorno de producción**, correo (Resend, opcional) | 👤 Tú | 30 min |
| 10 | **Corte**: mergear a `main` → desplegar producción → copiar datos reales → dominio al Worker → publicar la app de Google → prueba completa | Yo dirijo · 👤 tú apruebas | 1–2 h |
| 11 | Vigilar 48 h; Supabase y Netlify intactos 30 días como vuelta atrás; luego apagarlos | Ambos | — |
| 12 | Después del corte: CSP obligatoria, redirecciones de `manual.` y `data-livesync`, fijar el manual y la ciencia desde su `main` | Yo | 1 sesión |

## 3. Decisiones pendientes tuyas

1. **Defectos del inventario que dependen de producto o seguridad** (detalle en
   `docs/auditorias/2026-10-configurador/INVENTARIO_HALLAZGOS.md`):
   - Altura de la torre de delay: ¿relativa al suelo o absoluta?
   - Umbrales de rigging: el manual dice 60/80 %, el motor usa 75/90 %. ¿Cuál es el correcto?
   - Amplificador «Genérico»: factor de potencia 0,95 frente a 0,70.
   - Clima: ¿la detección automática debe llenar también la ráfaga de viento?
2. **Borrado de cuenta**: no existe el botón; la política dice que se borra a petición. ¿Lo construimos antes del corte?
3. **Correo de soporte**: la app usa `support@livesync.pro` (otro dominio). ¿Es tuyo? Si no, ¿cuál?
4. **Titular legal y país** para Privacidad y Términos (antes ponía "Live Sync Audio"). Conviene que un abogado los revise.
5. **Cupón Fundadores** (30 %, 100 canjes, 60 días) y fijar `LAUNCH_PROMO_*` en el Worker. Precios ya decididos e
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
- **GitHub Actions**: aviso de Node 20 obsoleto en las acciones (actualizar versiones; sin impacto hoy).
- **Tu cuenta de prueba**: las preguntas que fallan por respuesta vacía ya no se descuentan. Para seguir probando la IA
  sin gastar las 3 de bienvenida: otra cuenta de Google como usuario de prueba, o Pro con el pago de prueba de Stripe (paso 3).

## 5. Cómo se ve el corte (para cuando llegue)

1. Todo verificado en staging (login, proyectos con datos reales copiados, pagos de prueba, IA, manual, ciencia).
2. DNS ya en Cloudflare (paso 8) con todo apuntando aún a Netlify: nadie nota nada.
3. En una ventana tranquila: despliegue a producción, copia final de datos, `livesyncpro.com` pasa al Worker.
4. Webhook real de Stripe y app de Google publicada con `livesyncpro.com/privacidad/` y `/terminos/`.
5. Prueba de punta a punta. Si algo falla, se vuelve a Netlify en minutos (los registros antiguos se conservan).
