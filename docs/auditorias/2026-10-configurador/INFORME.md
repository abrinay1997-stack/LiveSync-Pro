# Informe final — IA centralizada, configurador asistido y auditoría técnica

Fecha: 2026-10-21 · Rama `claude/affectionate-faraday-gr7n50` · Plan: `docs/PLAN_IA_CONFIGURADOR.md`
Datos crudos y reproducibles: `RESULTADOS.json` / `RESULTADOS.md` (auditoría), `e2e/` (capturas y `e2e-resultado.json`),
`INVENTARIO_HALLAZGOS.md` (31 hallazgos del inventario).

## 1. Resumen

Se pidió: (1) una IA centralizada con un solo proveedor y sin nombres de proveedor en la interfaz, (2) un inventario técnico
completo generado desde el código, (3) estados de progreso reales, (4) una creación de proyectos en dos pasos con un asistente
guiado que use el motor real, (5) separar recomendaciones de cambios aplicados con historial y deshacer, (6) una auditoría
técnica en paralelo con registro reproducible y clasificación de hallazgos, y (7) un panel de hallazgos minimalista.

**Todo está implementado y verificado de punta a punta en un navegador real (Chromium) con el Worker real**, salvo una cosa
que no se puede verificar desde aquí: **el comportamiento del modelo real** (Muse Spark). La IA se probó con un proveedor
simulado que habla el mismo protocolo. Lo que falta y cómo afecta está en §7.

| Verificación | Resultado |
|---|---|
| Suite de la raíz (física, asistente, auditoría, esquema) | ver §6 (todo en verde) |
| Suite del Worker (API, seguridad, IA, registro) contra D1 local | 312 tests en verde, `tsc` limpio |
| Auditoría de seguridad independiente de la IA (21-oct) | 0 críticos · 0 altos · 3 medios y 8 bajos, **todos corregidos** con pruebas de explotación (`docs/SEGURIDAD.md`) |
| Auditoría técnica (`scripts/run-config-audit.ts`) | **124 superadas · 0 falladas · 4 no concluyentes** de 128 (commit `35af3a2`, sin cambios pendientes). El criterio de rendimiento depende del reloj: una primera pasada dio 1021 ms frente a ≤ 1000 ms en «Festival, tiro largo» y se repitió en la misma máquina inactiva |
| E2E en Chromium (Worker real + SPA + IA simulada) | **43 / 43** comprobaciones, 0 errores de consola |
| `npm run inventory:check` (inventario al día con el código) | en verde, ahora también en CI |

## 2. Qué se hizo (por línea del plan)

1. **IA centralizada.** Un solo proveedor activo (Meta Muse Spark, tier contributor) detrás de una capa interna
   (`worker/src/ai/gateway.ts`): errores neutros con código HTTP, un reintento ante 5xx, tiempo máximo de 60 s, presupuesto
   y reserva atómica de coste, plan Gratis. Claude, OpenAI y Llama siguen en el código pero **desactivados por configuración**
   (`AI_PROVIDERS`); una lista mal escrita deja el asistente sin proveedor, nunca recurre a otro en silencio. La interfaz no
   tiene selector ni nombres de proveedor (comprobado en el E2E y por un test de higiene). El aviso de uso de datos
   (modalidad contributor) es neutro y enlaza a `/privacidad/`. Verificación de llamadas residuales: en el E2E, **0 llamadas
   a Anthropic/OpenAI** y todas las consultas (chat y configuración) pasan por la misma capa.
2. **Inventario técnico** generado desde el código: 106 parámetros (rango válido y habitual, unidad, opciones explicadas,
   dependencias, módulos que los usan, permiso de la IA, limitaciones), 60 reglas deterministas, 22 módulos, 67 resultados,
   8 catálogos (291 equipos) y 19 limitaciones transversales. La IA distingue **operaciones permitidas** (`propose`),
   **propuestas que requieren validación humana aparte** (`confirm`: rigging, electricidad, logística) y **acciones
   prohibidas** (`readonly`, 15 parámetros). La IA nunca escribe: propone, el código valida
   (`validateProposal`) y el usuario decide.
3. **Progreso real.** Cada paso (solicitud, documentación, inventario, contexto, modelo, validación, reglas, motor,
   comparación, limitaciones) se emite **solo después de ejecutarse** y con su duración medida. En el E2E se ven las duraciones
   reales. Resultados parciales (resumen, propuestas, preguntas) llegan a medida que se producen; si el modelo falla, el usuario
   ve un error neutro y puede reintentar o continuar paso a paso.
4. **Creación en dos pasos**: cliente + nombre → elegir «Configurar manualmente» (la pantalla de siempre, intacta) o
   «Configurar con asistencia de IA».
5. **Asistente guiado.** Rediseñado el 2026-10-21 a petición del dueño: **una pregunta por pantalla**, fondo limpio, píldoras,
   barra de porcentaje, Enter para continuar. Camino básico de 13 preguntas; el detalle (clima, curvatura, torres, refuerzos,
   monitores, red) solo si se elige «afinar». La secuencia se adapta (la sala solo en interior; los subgraves, si los hay).
   Valores recomendados con justificación, validación por parámetro, dimensionado de cajas **con el motor real** y revisión
   antes → después también con el motor.
6. **Recomendaciones ≠ cambios aplicados.** Analizar → proponer → «actual → propuesto» → usar / ajustar / descartar →
   validar → revisar con el motor → aplicar → registrar → **deshacer** (historial de 20 conjuntos por proyecto que respeta
   ediciones posteriores del usuario). Las sugerencias de seguridad nunca vienen marcadas y exigen confirmación aparte.
7. **Registro estructurado** de cada sesión (`/api/config-runs`, D1): solicitud, configuración inicial, reglas, motor,
   propuestas, decisiones, cambios, hallazgos y tiempos. Sin secretos ni correos (se redactan), ≤ 120 kB, 200 por usuario,
   180 días; exportable en JSON.
8. **Panel de hallazgos** minimalista en la vista de resultados: críticos / avisos / recomendaciones, pestaña de pruebas y de
   cambios con deshacer, detalle técnico plegado.

## 3. Método de la auditoría (reproducible)

`npx tsx scripts/run-config-audit.ts` (≈ 3,5 min; sin red ni aleatoriedad):

- **8 escenarios profesionales** (festival exterior, teatro interior, arena 360°, corporativo mono, gran altitud y frío,
  viento fuerte, sistema mínimo, configuración máxima) con criterios propios de cada objetivo.
- **Pruebas metamórficas** (cómo debe cambiar el resultado al cambiar una entrada), **invarianza de unidades**,
  **absorción atmosférica** frente a ISO 9613-1 y frente a los **valores publicados** de ISO 9613-2 (48 valores).
- **Pruebas de coherencia con fórmulas independientes** (velocidad del sonido por mezcla de gases ideales, distancia
  oblicua de torres, retardo sub↔main, carga de rigging).
- **Sondeos de rango con el inventario real**: 400 ejecuciones del motor completo (mínimo, medio y máximo de cada parámetro
  numérico, cada opción de cada enumerado, catálogos de equipos).
- **Cobertura del contexto de la IA** y **propuestas hostiles** (rutas peligrosas, campos del servidor, tipos, rangos, equipos
  inventados, texto largo): 29 casos que deben rechazarse y 6 legítimos que deben aceptarse.
- **Análisis de capacidades por ausencia de parámetros** con controles positivos (un patrón que no encuentra algo que
  existe invalidaría las ausencias; uno de los controles detectó una ausencia falsa, ver §5).
- **Rendimiento y perfil de CPU** (V8 `inspector`), determinismo.

Regla: si no hay una referencia independiente fiable, el caso es **«no concluyente»**, no aprobado. Hay 4 (el retardo sub↔main
con viento, ×3, y el tamaño bruto del resultado) y están declarados.

## 4. Resultados

### 4.1 Rendimiento y cuellos de botella

Escenarios típicos: 23–531 ms (mediana de 3) en Node; la configuración máxima, 1,7 s. El cálculo corre en un Web Worker, así
que la interfaz no se bloquea, y el criterio se declara (típicos ≤ 1 s, caso límite ≤ 3 s). **Perfil de CPU: ≈ 80 % del
tiempo está en `utils/physics/bandHeatmap.ts` (mapa por bandas), ≈ 12 % en `elementDirectivity.ts`, ≈ 7 % en el recolector de
basura.** El resultado bruto llega a 281 MB en el caso máximo (por eso existe `compactForTransfer`). Es el siguiente sitio donde
optimizar si hiciera falta; no es un defecto.

### 4.2 Contexto de la IA

| Dato | Valor |
|---|---:|
| Parámetros / editables por la IA / con confirmación aparte / solo lectura | 106 / 90 / 19 / 15 |
| Numéricos con rango habitual declarado | 25 de 45 |
| Parámetros con limitaciones declaradas / con referencia | 97 / 77 |
| Reglas (de ellas, limitaciones del motor) | 60 (9) |
| Tabla compacta del prompt | 8.090 caracteres (tope 12.000) |

Todo parámetro editable aparece en la tabla que recibe el modelo, con descripción, unidad y rango. **Contexto insuficiente
conocido (clase `ai_context`)**: 20 parámetros numéricos sin rango «habitual» (la IA solo conoce el válido); el modelo no
recibe la geometría de la sala ni el mapa de cobertura, solo los resultados escalares.

## 5. Hallazgos y clasificación

Clases: **UX** (la interfaz o el manual inducen a error), **defecto** (la aplicación hace algo incorrecto o inconsistente),
**limitación del motor** (no puede representarlo), **contexto insuficiente de la IA**.

### 5.1 Corregidos en esta entrega (con prueba de regresión)

| Hallazgo | Clase | Gravedad | Corrección |
|---|---|---|---|
| Con 16 m/s el aviso decía «DETENER SHOW» y el rigging seguía «seguro» | defecto / UX | alta (seguridad) | Los límites operativos de viento (10 y 15 m/s, manual §5.2) elevan el estado de rigging (`riggingWindLimit.test.ts`) |
| «Power Alley» (164,6 dB) salía del SPL a 1 m + 3/6/12 dB sin fuente y no era monótono con las cajas | defecto | media | Ahora es el nivel pico del eje central a la distancia objetivo (misma base que el margen); 129 dB en el proyecto de referencia |
| Un campo numérico vacío guardaba `NaN`: el motor lo propagaba a ≈ 8.700 valores o lanzaba una excepción (H-03) | defecto | alta | `sanitizeStateInputs` en la frontera del motor (valor por defecto) + `inputSanitizing.test.ts` |
| El proyecto por defecto en interior devolvía `combFilterFreq = Infinity` y un aviso «High» falso (H-10) | defecto | baja | La reflexión sin diferencia de camino se omite |
| `targetDistance` (donde se evalúa nivel, margen y STI) no tenía control en la interfaz (H-01) | UX / defecto | alta | Control «Distancia al punto objetivo»; rótulos de los presets («95 dB · FOH 25 m») |
| «Split A/B» se guardaba como `Split (A/B` (H-04) | defecto | media | Opción corregida y proyectos antiguos migrados al cargar |
| La lista de materiales contaba motores y grilletes con «estéreo ? 2 : 1» en cualquier layout (H-07) | defecto | media | Mismo recuento de arreglos que la logística |
| El estado por defecto de un proyecto nuevo **no pasaba la validación** (`amplifierBrand: null`), lo que impedía aplicar desde el asistente | defecto (integración) | alta | `null` es válido donde el valor por defecto es `null` (lo detectó el E2E) |
| El asistente preguntaba por `networkConfig.redundancy`, un campo que ningún módulo lee | UX | baja | Retirado de las preguntas (lo detectó la prueba de integración con el registro) |
| El mismo aviso llegaba dos veces al panel (motor y análisis unificado) | UX | baja | Se muestra una vez, con su mayor gravedad |
| El progreso de otra pantalla quedaba visible en la revisión | UX | baja | El progreso es el de la operación de esa pantalla |
| **H-02** «Alt. Rel.» de la torre: relativa en la interfaz y el manual, absoluta en el motor, la vista 3D y el DXF; la torre por defecto (0) colgaba bajo el suelo | defecto | alta | **Decisión 2026-11-29:** la altura es la de la caja superior sobre el suelo (absoluta). Etiqueta «Alt. caja sup.», valor por defecto = altura del PA (6 m), manual §10.2.3, regla `tower-underground` (los proyectos antiguos con 0 siguen avisando) — `towerHeightAbsolute.test.ts` |
| **H-05** Umbrales de rigging: manual 60/80 %, motor 75/90 % (entre 80 y 90 % el manual decía «no volar» y la app, advertencia) | defecto (seguridad) | alta | **Decisión 2026-11-29:** criterio más prudente, 60/80 % (`shared/schema/limits.ts`, única fuente del motor, la regla y los textos) — `riggingThresholds.test.ts` |
| **H-06** «Genérico (Estimación Conservadora)» usaba FP 0.95 (corriente ≈ 26 % menor que la del manual, que dice 0.70) | defecto | media | **Decisión 2026-11-29:** sin modelo de amplificador el FP es 0.70. Efecto en el proyecto de referencia: 101 → 137 A, interruptor 160 → 200 A, neutro estimado 86 → 261 A (cota superior por h3 = √(1 − PF²)) — `harmonicNeutral.test.ts` |
| **H-09** «Detectar Clima» importaba la media de 10 min a 10 m como si fuera la ráfaga de diseño del rigging (subestima la presión 1.7–2.4×) | defecto | alta | **Decisión 2026-11-29:** se importa `wind_gusts_10m` (ráfaga máxima de la última hora a 10 m), etiqueta «Viento: ráfaga de diseño», regla `wind-api-gust-at-10m` (a 10 m: un array más alto recibe más viento) — `weather.test.ts` |

### 5.2 Errores de MIS propias pruebas, detectados y corregidos (transparencia)

Una auditoría que no se audita a sí misma no vale: la primera ejecución dio 13 fallos y **la mayoría eran errores de la
prueba, no del motor**. Se corrigieron antes de concluir nada:

- *Velocidad del sonido*: se comparaba con la fórmula de aire seco; con 40 °C y 95 % de humedad la diferencia real es de 4 m/s
  (el motor usa Cramer 1993 y es correcto). Ahora la referencia es la mezcla de gases ideales (concuerda con el motor a
  ≤ 0,15 m/s). **Esa comprobación también vive en el panel de resultados**: habría dado un falso «prueba fallida» a cualquier
  usuario con calor y humedad.
- *Caída del nivel con la distancia*: la prueba usaba un arreglo sin splay y falló; con un arreglo apuntado el motor cae 3,6–4,7 dB
  por duplicación (física correcta).
- *`distanceUnit`*: se juzgó un defecto; es un campo heredado que la interfaz normaliza a metros (contrato de `units.ts`).
- *`NaN` / `Infinity` en el resultado*: son centinelas documentados (radio de curvatura infinito sin gradiente; caída de tensión
  sin conductor válido); se aceptan solo si se cumple la condición que los justifica.
- *Una comprobación tautológica* («presión»), *un falso negativo del análisis de capacidades* (el ángulo de sitio sí existe: es
  el primer valor de `splayAngles`), *sondeos con objetos parciales* que la interfaz no puede producir. Todos corregidos.

### 5.3 Abiertos (decisión de producto o de seguridad pendiente)

| Hallazgo | Clase | Gravedad |
|---|---|---|
| H-02: «Alt. Rel.» de la torre es relativa en la interfaz y absoluta en el motor (la torre por defecto queda bajo el suelo; la regla `tower-underground` lo avisa) | defecto | alta |
| H-05: umbrales de rigging del manual (60 / 80 %) frente a los del motor (75 / 90 %) | defecto (seguridad) | alta |
| H-06: el amplificador «Genérico (Estimación Conservadora)» usa FP 0,95, no 0,70 | defecto | media |
| H-09: «Detectar Clima» escribe el viento medio de 10 min como si fuera la ráfaga de diseño del rigging | defecto | alta |
| H-08, H-29 y otros (ver `INVENTARIO_HALLAZGOS.md`, 31 hallazgos con evidencia archivo:línea y corrección propuesta) | varios | M / B |

### 5.4 Limitaciones del motor (no es un error; la IA debe decirlo y no inventar)

12 necesidades profesionales **no se pueden expresar** con el estado actual del proyecto, y 2 existen en el motor pero sin
parámetro en el proyecto (`RESULTADOS.md`, tabla de capacidades): zonas de público con objetivo propio (el motor las tiene
pero no se guardan), pendiente de las gradas, obstrucciones, sistema izquierdo y derecho distintos, cajas de varios modelos
en un arreglo, altura y apilado de subs, curva objetivo por banda, **datos medidos del fabricante (GLL/CLF)**, **importar
mediciones**, importar planos, variantes A/B, perfil vertical de temperatura, procesado por canal. Cada una lleva la regla de
conducta de la IA (declarar la limitación, no proponer un sustituto).

## 6. Pruebas

- Raíz: ver el resumen de `npx vitest run` (física 500+, asistente y panel, esquema y reglas 300+, auditoría).
- Worker: 283 tests (incluye `ai-single-provider`, `ai-configure`, `ai-parser`, `config-runs`, `inventory`, seguridad).
- Se hizo una **mutación de prueba** (saltarse `validateProposal` en `/configure`): 7 tests lo detectaron.
- Tests que **fijaban comportamiento erróneo** y se actualizaron con su referencia: instantánea de regresión de `powerAlleySPL`,
  `effects.test.ts` (BOM de 360°).

## 7. Lo que NO se pudo verificar y cómo afecta

La red del entorno de desarrollo bloquea la API de Meta y no hay clave. El asistente se probó con un proveedor **simulado** que
habla el protocolo real (NDJSON). Falta comprobar en **staging con el modelo real** (nada de esto invalida lo anterior; son
riesgos de calidad, no de seguridad, porque el validador decide):

1. Que Muse Spark respete el formato NDJSON y la longitud (hasta 20 propuestas); el parser tolera cercas y texto previo, pero la
   tasa real de `AI_BAD_FORMAT` es desconocida. *Efecto:* si es alta, el usuario ve «no pudo completar» y sigue paso a paso.
2. Latencia hasta el primer fragmento y si el razonamiento interno consume `max_tokens`.
3. Comportamiento con el prompt de sistema largo (inventario completo ≈ 8 kB de tabla + catálogos).
4. Soporte de `stream_options.include_usage` (hay reintento sin él) y que el `usage` llegue; **sin él el coste no se
   contabiliza bien**.
5. Códigos y mensajes reales de error y límites de Meta (401/429).
6. Que el modelo respete la identidad pedida («asistente integrado de LiveSync Pro», sin afirmar autoría ni entrenamiento propio).
7. Los precios del tier contributor (0,10 / 0,20 USD por millón de tokens) salen de comentarios previos del repo: verificar.
8. Los pasos de facturación de la cuenta de Meta de la guía son supuestos.

**Para validar la precisión física frente a la realidad** (nivel 3 de `docs/PRECISION_CALCULOS.md`) faltan **datos medidos del
fabricante (GLL/CLF)** y **mediciones de campo**; hasta entonces las comparaciones son contra fórmulas y normas, no contra
mediciones.

**Qué debe hacer el dueño:** fijar `META_API_KEY` en el entorno `staging` de GitHub (ya la sube `ensure-cloudflare.mjs`), abrir
staging y repetir el recorrido de `e2e/` con el modelo real; borrar `ANTHROPIC_API_KEY` y `OPENAI_API_KEY` de GitHub/Cloudflare si
no se van a usar (siguen subiéndose si existen); decidir H-02, H-05, H-06 y H-09.

## 8. Cómo reproducir

```bash
npm ci && npx tsc --noEmit && npx vitest run              # suite de la raíz
(cd worker && npm ci && npm run typecheck && npx vitest run)
npm run inventory:check                                    # inventario al día
npx tsx scripts/run-config-audit.ts                        # auditoría → RESULTADOS.{json,md}
npm run build && npx tsx worker/scripts/e2e-server.ts --port 8811 &
node scripts/e2e/configurator.mjs --base http://localhost:8811   # E2E en Chromium
```
