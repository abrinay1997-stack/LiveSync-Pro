# Estrategia de crecimiento — "La física es gratis"

Fecha: 2026-10-17. Basada en tres investigaciones en paralelo (casos freemium/PLG, mercado de audio
en vivo y monetización de IA). Las cifras citadas son de fuentes públicas; donde no hay dato, se dice.

## 1. Diagnóstico

- **La predicción básica es gratis en todo el mercado**: L-Acoustics Soundvision (gratis desde 2015),
  Meyer MAPP 3D, AFMG EASE Focus 3 (0 €, financiado por fabricantes), JBL Venue Synthesis, NEXO NS-1 y
  d&b ArrayCalc (con cuenta). Los fabricantes regalan software porque venden cajas, y cada uno modela
  su marca (EASE Focus es la excepción multimarca vía GLL).
- **Donde se cobra** es en la medición (Smaart: 399 USD/año o 1.299 USD perpetua; demo de 30 días con
  límites) y la simulación de sala (EASE 5).
- **Hueco de LiveSync Pro**: herramienta independiente, multimarca, en español, en la nube, que une
  diseño, alineación, eléctrica, rigging y logística, con **fórmulas auditables** (cada una cita su
  norma) y un **Ingeniero IA que cita sus fuentes**. Nadie lo ofrece así.
- Conversión freemium de referencia: ~2 % (Dropbox, S-1) a 3–5 % ("buena" en encuestas de PLG); la
  conversión crece con la antigüedad de la cohorte (Evernote). Planificar con la banda baja.

## 2. Posicionamiento

"El software de sistemas para el ingeniero que mezcla marcas: diseña, alinea y documenta todo el show
en un solo sitio, con cada fórmula citada y un ingeniero IA a tu lado."

- Complementar, no combatir, las herramientas de fabricante. No afirmar "superamos a ArrayCalc" sin una
  validación publicada contra datos de fabricante.
- Tono: directo, técnico, sin humo; la promesa gratuita es real y sin tarjeta.

## 3. Planes

| | **Gratis** (para siempre, sin tarjeta) | **Pro** (20 USD/mes o 199 USD/año) |
|---|---|---|
| Motor físico completo (alineación, delays, subs, torres, acústica, atmósfera, eléctrica, rigging, 3D) | ✅ | ✅ |
| Proyectos en la nube | **3** | Ilimitados (tope técnico 500) |
| Mapa de cobertura por bandas | Banda de 1 kHz | Todas las bandas (63 Hz–16 kHz) |
| Informe PDF | Con pie "Calculado con LiveSync Pro" | Profesional, sin marca |
| Exportación CAD (DXF) | — | ✅ |
| Ingeniero IA (con contexto del proyecto y fuentes citadas) | **3 preguntas de bienvenida** (una vez) | Completo, con presupuesto diario |
| Manual y base científica | ✅ | ✅ |
| Equipos / Directorio | — | Partner (25 USD/mes o 249 USD/año) / Corporativo PRO, hasta 10 personas (99 USD/mes o 990 USD/año) |

Por qué así:
- **La física gratis** da tiempo-a-valor inmediato y compite con las herramientas gratuitas de
  fabricante (Figma y Slack: el valor central es gratis; lo de pago es trabajar en serio).
- **Se bloquea lo que cuesta dinero o se entrega a terceros**: IA (coste variable real), exportación
  profesional y nube ilimitada (Fusion 360 restringe exportaciones; Loom limita por sostenibilidad).
- **Nada que hoy sea de pago se vuelve peor para quien paga**, y a nadie se le quita lo que ya tenía: los
  usuarios gratuitos con más de 3 proyectos (licencias vencidas) los conservan y los pueden editar; solo
  no pueden crear más (lección de Evernote 2016).
- **IA de bienvenida "una vez", no cuota mensual** (preferencia del dueño; Notion: 20 respuestas únicas).
  Usa Sonnet 5.5 con salida corta: una mala primera respuesta costaría más que el token.

## 4. Momentos de upgrade (paywall en la intención, nunca al registrarse)

1. Crear el 4.º proyecto.
2. Exportar DXF o PDF sin marca.
3. Elegir una banda distinta de 1 kHz en el mapa de cobertura.
4. Hacer la 4.ª pregunta al Ingeniero IA.

Cada paywall dice exactamente qué desbloquea, muestra el precio (20 USD/mes, o 199 USD/año ≈ 16,58 USD/mes) con el selector Mensual/Anual y el
botón de pago directo (Stripe Checkout). Si hay oferta de lanzamiento activa, se muestra.

## 5. Viralidad incorporada

- **PDF gratuito con pie** "Calculado con LiveSync Pro · livesyncpro.com": el informe llega a
  promotores, recintos y riggers (Calendly, Hotmail, marca de agua de Canva). El PDF se genera en el
  navegador, así que la marca es eludible: es un empujón, no una protección (el servidor protege la nube
  y la IA).
- Equipos (Corporativo hasta 10) e invitaciones ya son crecimiento nativo.
- Referidos a dos bandas (Dropbox: +60 % de altas según su fundador): fase 2, con tope de coste de IA.

## 6. Oferta de lanzamiento "Fundadores"

- Cupón de Stripe **30 % de descuento con duración `forever`** (el precio queda congelado mientras la
  suscripción siga activa, no "de por vida"), código **FUNDADORES**, máximo **100 canjes**, caduca a los
  **60 días**. El checkout ya acepta códigos promocionales (`allow_promotion_codes`).
- La landing muestra el banner solo si el servidor tiene la oferta configurada
  (`LAUNCH_PROMO_CODE`, `LAUNCH_PROMO_PERCENT`, `LAUNCH_PROMO_ENDS`), para no anunciar un código que
  no existe. 👤 El dueño crea el cupón y el código en Stripe.

## 7. Canales (fase 1)

- **Contenido en español** como foso: tutoriales "alineación paso a paso" y las fichas de `/ciencia/`
  como SEO (no se encontraron canales hispanos consolidados de alineación y line array).
- Comunidades: r/livesound, ProSoundWeb, soundforums, grupos hispanos (mapear a mano). Ayudar, no hacer spam.
- **Educación**: licencias gratuitas o de laboratorio para escuelas y secciones estudiantiles de AES
  (precedente: programa educativo de Rational Acoustics); alianzas con Sonotribe (CDMX) y WE School (Madrid).
- Ferias: InfoComm Latin America (CDMX, 21–23 oct 2026) como visitante con demos; preparar 2027
  (sound:check Xpo, PROVENCO, ISE Barcelona, AES LAC).

## 8. Métricas

Activación (minutos hasta el primer cálculo, primer proyecto guardado), % que intenta exportar o usar
la IA, vistas de paywall → checkout por motivo, conversión por cohorte a 30/90/365 días, coste de IA por
usuario gratuito, visitas desde el pie del PDF, mezcla mensual/anual.

## 9. Economía de la IA (ajustes aplicados)

- Precios (platform.claude.com, 2026-10-17, por millón de tokens): Opus 5.5 4/20 USD, Sonnet 5.5
  2/10, Haiku 5.5 0.10/0.50.
- La reserva de 16.000 tokens de salida bloqueaba ~0.34 USD por consulta en Opus: con 0.50 USD/día un
  usuario Pro solo podía hacer 4–5 preguntas. Salida máxima del chat → 4.000 tokens (~0.10 USD de reserva).
- Plan gratuito: 3 preguntas en toda la vida de la cuenta (Sonnet 5.5, salida ≤ 2.000 tokens, ~0.03 USD
  cada una) y un **tope global diario** del plan gratuito (`AI_FREE_DAILY_USD`, 5 USD por defecto) para
  que el coste no escale con cuentas desechables (lección de Midjourney 2023).

## 10. Contrato técnico (servidor = fuente de verdad)

`GET /api/auth/me` devuelve, además del perfil:

```ts
plan: 'free' | 'core' | 'partner' | 'corporate';
features: {
  cloud_projects_limit: number | null; // 3 en Gratis; null = sin límite comercial
  own_projects: number;                // proyectos propios actuales
  export_cad: boolean;                 // DXF
  export_clean_pdf: boolean;           // PDF sin marca
  full_band_maps: boolean;             // todas las bandas del mapa de cobertura
  ai: 'full' | 'trial';
  ai_trial_remaining: number;          // 0..3 (Gratis)
  teams: boolean;
};
```

`has_access` sigue significando "plan de pago vigente". Errores nuevos: `403 FREE_PROJECT_LIMIT` (4.º
proyecto propio), `403 AI_TRIAL_USED` (sin preguntas de bienvenida), `429 AI_FREE_CAPACITY` (tope global
del plan gratuito agotado). `GET /api/public/promo` devuelve la oferta de lanzamiento activa o `null`.

## Precios mensual y anual (decisión del dueño, 2026-10-20)

Los tres planes se venden en **mensual y anual**; el anual sale por ≈ 2 meses gratis (17 %) y el plan más grande
cuesta menos por persona. Importes en una sola fuente, `lib/plan.ts` (`PLAN_PRICES`), y en Stripe con 6 precios
(`STRIPE_PRICE_<PLAN>_MONTHLY` / `_ANNUAL`):

| Plan | Mensual | Anual | Por persona y mes (anual) |
|---|---|---|---|
| Pro | 20 USD | 199 USD | 16,58 USD |
| Partner (Pro + ficha en el Directorio) | 25 USD | 249 USD | 20,75 USD |
| Corporativo PRO (hasta 10 personas) | 99 USD | 990 USD | 8,25 USD |

- **Clientes actuales**: conservan su precio anterior (anual de 97/199/499 USD) mientras renueven; el servidor
  sigue reconociendo esos precios (`STRIPE_PRICE_<PLAN>`).
- **Economía por usuario Pro mensual**: Stripe ≈ 1,0–1,5 USD por cobro (2,9 % + 0,30 + 0,7 % de Billing; más con
  tarjeta extranjera); Cloudflare, céntimos. La IA ya no es un riesgo de coste (actualización 2026-10-21): el
  proveedor único es Meta Muse Spark contributor (≈ 0,10 / 0,20 USD por millón de tokens de entrada / salida, a verificar
  en staging), de modo que el presupuesto diario de 0,50 USD por usuario es prácticamente inalcanzable y **no hace falta
  un tope mensual**. Contrapartida: el tier contributor permite a Meta usar las conversaciones para mejorar sus modelos
  (se avisa en la interfaz y en `/privacidad/`); si un cliente corporativo lo rechaza, basta cambiar `META_MODEL` a una versión sin ese uso.
- **Riesgo**: bajas en temporada baja con el mensual (lo compensa el anual) y sensibilidad al precio en
  Latinoamérica (más adelante: precios en moneda local con Stripe).
- **Fundadores** (30 %): Pro a 14 USD/mes o 139,30 USD/año.
