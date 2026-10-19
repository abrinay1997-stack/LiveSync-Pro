# Ronda 4B (2026-10-18): correcciones de la auditoría independiente de la ronda 4

Base: auditoría independiente de la ronda 4 (`RONDA4_LINEA_SUELO_COHERENCIA.md`, correcciones 24–28),
con los scripts del auditor que reproducen cada hallazgo. Rama de partida `a79a11f`. Cada corrección va en
su propio commit, con la referencia en el código, un test numérico y, si cambia el proyecto de referencia
(`tests/fixtures/referenceProject.ts`: 12 × K2 estéreo a 6 m, splays 1,1,2,2,3,3,4,4,5,5,6, 12 × KS28 omni,
2 torres de 8 × Kara II a 60 m, objetivo 105 dB(A) LEQ a 30 m), la actualización del snapshot de regresión.

| # | Hallazgo | Antes → después | Test |
|---|---|---|---|
| MED-1 | "Cobertura −6 dB" del panel medida a plena potencia (capacidad) | Cobertura 100 % → **93.6 %** en operación a 105 dB(A); mín./máx./prom. 109.7/125.2/116.2 → **97.7/113.2/104.2 dB(A)** en operación; capacidad aparte (117.0 dB(A), headroom +12.0 dB) | `panelMetricsCoherence.test.ts` (3 actualizados), `dashboardSystemSum.test.ts` (2 actualizados) |
| MED-3 | Nivel de las torres comparado con el objetivo en otra base (pico de catálogo, 2 kHz, sin ponderar) | Torre de referencia 127.6 dB → **111.51 dB(A) LAeq** en su zona; aviso con objetivo 115/120 dB(A) (antes ninguno); front fill 132.5 → 118.10 dB(A) | `towerLaeq.test.ts` (4, nuevo), `fabricatedOutputs`, `speakerModels`; snapshot `splAtTarget` 127.6 → 111.5 |
| MED-2a | Mapa 3D con PA y torres en energía a 2 kHz sin ponderar (subs/fills en A) | Todas las agrupaciones por bandas en A y en operación; cobertura con 120 dB(A) 34.1 → **53.0 %** (panel 50.2 %); 105 dB(A): **95.5 %** (panel 93.6 %); textura 417 → **~370 ms** | `systemLevelMap.test.ts` (11; 4 actualizados, 4 nuevos) |
| MED-2b | Objetivo por banda del mapa por bandas en ponderación plana (objetivo del proyecto en dB(A)) | Objetivo por banda 91.02 → **93.12 dB** (105 dB(A) − 10·log10 Σ10^(A_b/10)); cobertura 8 kHz 93.1 → **82.0 %**, 16 kHz 31.1 → **24.6 %**; 1 kHz con 120 dB(A) 91.0 → **67.5 %** | `bandHeatmap.test.ts` (+1 nuevo, 4 actualizados); snapshot de cobertura por banda |
| MED-2c | El PDF solo daba el mapa de 1 kHz por banda (con 120 dB(A): 91.3 % frente al 50.2 % del panel) | Tabla nueva "COBERTURA DEL SISTEMA (LAeq)" con las métricas del panel (93.6 % / 50.2 %, capacidad, headroom, trim) y mapa de 1 kHz rotulado "por banda, capacidad" | `pdfSystemMetrics.test.ts` (3, nuevo) |
| MED-4 | Avisos HF de campo lejano contra 20·log N ("EFICIENCIA HF BAJA" en todo arreglo; falso "grating lobes" con splays 0…8,8,8,8) | Avisos retirados (la cobertura HF la vigila el mapa por bandas); eficiencia frente a N_ef,D = Σ D_i: referencia 16.4 → **40.5 %** | `hfWarnings.test.ts` (5, nuevo) |
| LOW-2 | φ de Molloy sumaba el ángulo de sitio `splays[0]` | Sala de referencia: φ 46° → **45°**, Q 13.90 → **14.20**, Dc 14.49 → **14.64 m**, STI 0.476 → 0.476 (sin cambio a 3 decimales) | `molloyQ.test.ts` (1 actualizado, 1 nuevo) |
| LOW-3 | Tarjeta "Efecto Suelo" con la fuente en la caja superior | Fuente en el centro acústico (caja que apunta al oyente): 6.00 → **4.95 m**; primer nulo 218 Hz −11.3 dB → **250 Hz −10.1 dB**; error RMS frente al arreglo real 2.70 → **1.07 dB** | `groundSourceHeight.test.ts` (3, nuevo) |
| LOW-6 | Ayuda RES_GROUND "−10 a −15 dB a menos de 10 m"; `reflectionCoeff` = 1 sin nulo; imports sin uso en `alignment.ts` | Ayuda con los valores del modelo (hormigón −11/−15/−17 dB, hierba −10/−13/−14 dB a 5/8/10 m); `reflectionCoeff` **null** sin nulo; imports retirados | `groundHelpAndNulls.test.ts` (2, nuevo) |
| LOW-1 | La referencia "exacta" de la suma de línea usaba las mismas 5 subfrecuencias | Frase reformulada en RONDA4 e INFORME; test frente a la integral densa (mediatriz ≤ 0.06 dB, −3.1 dB por banda cerca y fuera de ella, LAeq ≤ 0.02 dB); modo `subFrequencies: 'adaptive'` en splEngine y bandHeatmap (opcional) | `splBandDiscretization.test.ts` (5, nuevo) |
| LOW-4/5 | Público como suelo de clase A en toda la banda; hierba única (clase D); convenciones temporales mezcladas sin documentar | Público: suelo de debajo por debajo de ~250 Hz (6 m, 30 m, hierba: primer nulo −5.4 dB a 553 Hz → **−9.3 dB a 200 Hz**); nuevo "Césped compactado (festival)" clase E (−11.3 → −15.5 dB a 30 m); conj(Q) documentado y probado | `groundSoftLayers.test.ts` (7, nuevo), `groundEffect.test.ts` (1 actualizado) |

---

## MED-1 — Cobertura del panel en operación, no a plena potencia

**Hallazgo.** `resultIntegrator.ts` contaba como cubiertos los puntos cuyo LAeq A PLENA POTENCIA
alcanzaba objetivo − 6 dB. Eso mide capacidad (si el sistema puede llegar), no la uniformidad con la
que el público lo oye cuando se opera al objetivo: en el proyecto de referencia daba 100 % para cualquier
objetivo ≤ 115.7 dB(A). `panelMetricsCoherence.test.ts` fijaba ese 100 % como si fuera físico.

**Corrección (nuevo `utils/physics/systemLevelMetrics.ts`, fuente única del panel y del PDF).**

    L_cap(p) = LAeq a plena potencia (splEngine, 'program', 'A', − 12 dB de cresta)
    L_obj    = L_cap(0, targetDistance, 1.7 m)
    drive    = min(0, objetivo − L_obj)          (trim global; 0 si el sistema no llega)
    L_op(p)  = L_cap(p) + drive
    cobertura = % de puntos con L_op ≥ objetivo − 6 dB;  headroom = L_obj − objetivo

Convención de operación de un sistema de refuerzo: el nivel se fija en la posición de referencia y la
cobertura se juzga por la variación respecto a ella (McCarthy, *Sound Systems: Design and Optimization*,
3.ª ed., 2016). Mín./máx./prom. del panel pasan a la misma base (en operación); la capacidad se entrega
aparte (`levelBasis.operation`: drive, capacidad en el punto objetivo y headroom, que coincide con
`acousticAnalysis.systemHeadroom`; `levelBasis.fullPower`: estadísticas a plena potencia). El panel
añade la tarjeta "Headroom" y explica el trim aplicado.

**Antes → después (proyecto de referencia, malla 25 × 25 del área del mapa).**

| Objetivo | Cobertura antes (plena potencia) | Cobertura después (operación) | Mín. / máx. / prom. en operación | Drive |
|---|---|---|---|---|
| 95 dB(A) | 100 % | **93.6 %** | 87.7 / 103.2 / 94.2 dB(A) | −22.0 dB |
| 105 dB(A) | 100 % | **93.6 %** | 97.7 / 113.2 / 104.2 dB(A) | −12.0 dB |
| 115 dB(A) | 100 % | **93.6 %** | 107.7 / 123.2 / 114.2 dB(A) | −2.0 dB |
| 120 dB(A) | 50.2 % | 50.2 % (sin headroom: plena potencia) | 109.7 / 125.2 / 116.2 dB(A) | 0 |

Capacidad en el punto objetivo: 117.02 dB(A) LAeq (headroom +12.02 dB = `systemHeadroom`). Variación
15.5 dB (no cambia con el trim). El 93.6 % coincide con el script del auditor (`map_vs_panel.ts`,
"operando al objetivo 93.6 %").

Malla: 13 × 13 da 92.9 % y 41 × 41 da 94.5 % (mín./máx./prom. dentro de 0.25 dB); se mantiene 25 × 25
(~250 ms) porque la reducción a 13 × 13 cambia la cobertura en ±1–2 puntos y el análisis pasa a un Web
Worker (trabajo paralelo de rendimiento).

**Tests.** `panelMetricsCoherence.test.ts`: recálculo exacto en operación (drive incluido); proyecto de
referencia 97.73 / 113.23 / 104.18 dB(A) y 93.6 % (antes fijaba 109.7 / 125.2 / 116.2 y 100 %, con la
razón escrita en el test); cobertura independiente del objetivo con headroom (95/105/115 → 93.6 %) y
50.24 % a plena potencia con 120 dB(A). `dashboardSystemSum.test.ts`: el criterio "quitar los subs baja el
nivel" se comprueba en la capacidad (el nivel en operación se renormaliza al objetivo).

**Límites.** El drive es un trim global único (todas las agrupaciones juntas): no modela el reparto de
ganancias entre PA, torres y fills ni limitadores por agrupación. El punto objetivo está en el eje
(x = 0); en estéreo es el centro entre hangs.

---

## MED-3 — Nivel de las torres en la base del objetivo (LAeq ponderado A)

**Hallazgo.** `systemEngine.ts` (`splAtTarget`, `headroomWarning`) y el aviso `LOW_HEADROOM` de
`resultIntegrator.ts` comparaban con el objetivo (LEQ en dB(A)) el nivel de la torre que usa el trim:
pico de catálogo, energía a 2 kHz, sin ponderar. Con objetivo 120 dB(A) la torre de referencia daba
127.6 dB y no avisaba.

**Corrección.** Nivel de la torre = suma de energía de todas sus posiciones con
`splEngine.sourceLevelAtPoint(torre, ref, env, 'program', 'A')` − 12 dB de cresta, a plena potencia y sin
trim, en el punto de referencia del delay y del trim (`calculateTowerDelayMs`: torre + 30 % del tramo
hasta el fondo; x de la posición más centrada). Es la misma base que el panel (MED-1) y que el objetivo.
`headroomWarning` = LAeq < objetivo. El trim conserva su nivel relativo a 2 kHz (`gainTrimReference`),
que solo se usa para igualar torre y main. La fila del front fill pasa a la misma base (LAeq de las cajas
del front fill a 3 m); antes era el pico de UNA caja − 20·log10 3. El PDF rotula la columna
"LAeq PRED. (A)" y marca "[!]" las fuentes sin headroom; el mensaje del panel dice "LAeq predicho en su
zona a plena potencia … dB(A)".

**Antes → después.**

| Caso | Antes (`splAtTarget`) | Después | Aviso |
|---|---|---|---|
| Torre de referencia (2 × 8 Kara II, punto (−8, 66, 1.7) m) | 127.6 dB (pico 2 kHz) | **111.51 dB(A)** | 105: no · 115: **sí** · 120: **sí** (antes nunca) |
| Torre de 2 × 2 Kara II | 119.5 dB | **107.32 dB(A)** | 105: no · 108: **sí** |
| Front fill 6 × Kara II a 3 m | 132.5 dB (una caja, pico) | **118.10 dB(A)** | (sin aviso, como antes) |

El LAeq queda 16 dB por debajo del nivel de 2 kHz y no 12 (la cresta): el punto de referencia está 6 m
delante de la columna y 4.3 m por debajo de su caja superior (≈ 35° fuera del eje vertical), donde las
bandas de 4–16 kHz, que la ponderación A conserva, caen más que la de 2 kHz.

**Tests.** `towerLaeq.test.ts` (4, nuevo): 111.51 dB(A) igual (6 decimales) a una reimplementación
independiente de la suma por bandas dentro del test (columna recta, directividad del elemento, ISO 9613-1,
público, ponderación A); aviso a 115/120 dB(A); torre de 2 cajas 107.32 dB(A); front fill 118.10 dB(A).
`fabricatedOutputs.test.ts` y `speakerModels.test.ts`: el 127.6 pasa a `gainTrimReference.towerLevelDb`
y `splAtTarget` a 111.51 dB(A). Snapshot: `splAtTarget` de "Delay 1" 127.6 → 111.5.

**Pendiente (otro agente).** `components/ResultsVisualizer.tsx` (no tocado por acuerdo) rotula la columna
"SPL Predicho" y el valor "… dB": debería decir "LAeq predicho" y "dB(A)".

---

## MED-2 (a) — Mapa del visor 3D en la base del panel

**Hallazgo.** `systemLevelMap.ts` sumaba PA y torres en energía a 2 kHz sin ponderar, y solo los subs y
fills por bandas en A. Con objetivo 120 dB(A) la cobertura salía 50.2 % en el panel, 34.1 % en el mapa 3D
y 91.3 % en el PDF.

**Corrección.** Todas las agrupaciones con `splEngine.systemLevelAtPoint(…, 'program', 'A')` − 12 dB
(`createSystemLevelEvaluator` es exactamente esa función). La suma por bandas cuesta ~0.4 ms por punto
(6–7 s para 16 384 celdas), así que la textura se calcula **exacta en 25 × 25 nodos** (que caen sobre
celdas de la malla fina) y se interpola como **corrección** sobre una forma fina barata de cada
agrupación (energía caja a caja a 2 kHz con 1/r², directividad y público):
`L_g(p) = S_g(p) + bilineal(L_g,bandas − S_g)`. La forma conserva la divergencia y los lóbulos (cambios
rápidos cerca de las fuentes); la corrección, que varía despacio, aporta espectro, ponderación A y
coherencia. Además el mapa se pinta **en operación** (mismo trim global que el panel, MED-1;
`operating: false` da la capacidad) y devuelve `operatingOffsetDb` y `capacityAtTargetDbA`.

**Error de la interpolación** (proyecto de referencia, las 16 384 celdas frente a la suma exacta):
p50 0.006 dB, p95 0.26 dB, máx. 1.85 dB (42 celdas > 1 dB, todas bajo los hangs a ≥ objetivo + 11 dB,
mismo color); en las celdas graduadas (objetivo − 24 ≤ L < objetivo + 6) p95 0.24 dB y máx. 0.99 dB;
color distinto en el 0.75 % de las celdas (bordes de umbral). Con 17 × 17 nodos el p95 sube a 0.50 dB y
con 33 × 33 baja a 0.15 dB (prototipo a 64 × 64), a costa de ~+50 % de tiempo.

**Tiempo** (textura 128 × 128, mediana de 5, Node 22): 417 ms antes (mezcla de bases) → **~370 ms**.

**Antes → después.**

| Magnitud | Antes | Después |
|---|---|---|
| Sistema en (0, 30) m a plena potencia | 115.66 dB (PA 115.6 a 2 kHz, torres 91.5, subs 98.63 dB(A)) | **117.02 dB(A)** (PA 116.94, torres 91.45, subs 98.63) = capacidad del panel |
| Mismo punto en el mapa (operación, 105 dB(A)) | 115.7 dB | **105.0 dB(A)** (trim −12.02 dB) |
| Cobertura en el área del panel, 105 dB(A) | 100 % (plena potencia) | **95.5 %** (panel 93.6 %; con 41 × 41 puntos el panel da 94.5 %: muestreo) |
| Cobertura en el área del panel, 120 dB(A) | 34.1 % | **53.0 %** (panel 50.2 %) |
| Duplicar cajas de un array recto a 300 m | +3.01 dB (energía) | **+6.03 dB** (coherente en campo lejano) |
| Caída detrás del escenario (PA mono, ±30 m) | 20.1 dB (lóbulo a 180°) | **24.46 dB** (lóbulo + pérdida de coherencia de la J por detrás) |

**Tests.** `systemLevelMap.test.ts`: evaluador = `systemLevelAtPoint('A')` (9 decimales); una caja en eje
contra un cálculo independiente por bandas con ponderación A e ISO 9613-1; +6.03 dB coherente (antes fijaba
+3.01 dB de la suma de energía, con la razón en el test); PA/torres/subs/sistema a 30 m; caída detrás;
malla en operación (punto objetivo = 105.0 dB(A)) y a plena potencia (117.02); nodos exactos; error entre
nodos p95 < 0.4 dB y máx. < 2 dB en 324 celdas; cobertura 95.5 % / 53.0 %.

**Pendiente (otro agente).** `utils/heatmapEngine.ts` (no tocado) no necesita cambios de código; su
comentario debería decir "LEQ en operación, base del panel". El visor podría rotular que el mapa está
en operación con el trim `operatingOffsetDb`.

---

## MED-2 (b) — Objetivo del mapa por bandas en ponderación A

**Hallazgo.** `bandHeatmap.ts` comparaba cada banda con target − 10·log10 25 (espectro rosa PLANO),
cuando el objetivo del proyecto es un LAeq en dB(A): el mapa de 1 kHz quedaba 2.10 dB más optimista que el
panel.

**Corrección.** Objetivo por banda = nivel de banda (sin ponderar) de un programa rosa cuyo LAeq de banda
ancha es el objetivo: con N_b bandas iguales a L_b, L_obj = 10·log10 Σ_b 10^((L_b + A_b)/10), luego

    L_b = L_obj − 10·log10 Σ_b 10^(A_b/10) = L_obj − 10·log10 N_b − Ā,   Ā = 10·log10((1/N_b)·Σ_b 10^(A_b/10))

con A_b de IEC 61672-1:2013 (Anexo E) en los 25 centros exactos de 62.5 Hz–16 kHz: Σ = 11.88 dB,
Ā = −2.10 dB. Nuevo `bandTargetFromBroadbandA`; `targetWeighting: 'Z'` conserva el objetivo plano.
`HeatmapData.bandTargetWeighting` lo declara; el rótulo del visor de beamforming, el aviso "COBERTURA
BAJA" y la fila del PDF explican la fórmula.

**Qué mide cada mapa (queda explicado).** Los mapas por banda muestran la CAPACIDAD por banda (plena
potencia): "¿llega el sistema al nivel de banda del objetivo en esta banda?". El panel y el mapa 3D
muestran el LAeq de banda ancha en operación (MED-1/MED-2a). Por eso, con 105 dB(A), el mapa de 1 kHz da
100 % y el panel 93.6 %; con 120 dB(A) (sin headroom, todo a plena potencia) 67.5 % frente a 50.2 %: una
banda frente a la suma ponderada A de 25 bandas (las de 2–16 kHz caen más con la distancia).

**Antes → después (proyecto de referencia).**

| Banda | Objetivo por banda | Cobertura antes | Cobertura después |
|---|---|---|---|
| 1 kHz | 91.02 → 93.12 dB | 100 % | 100 % |
| 2 kHz | ″ | 99.7 % | 99.6 % |
| 4 kHz | ″ | 99.9 % | 99.8 % |
| 8 kHz | ″ | 93.1 % | **82.0 %** |
| 16 kHz | ″ | 31.1 % | **24.6 %** |
| 1 kHz con 120 dB(A) | 106.02 → 108.12 dB | 91.0 % | **67.5 %** |

**Tests.** `bandHeatmap.test.ts`: identidad que define el objetivo (un rosa a 93.12 dB por banda da
exactamente 105 dB(A)), Σ 10^(A_b/10) = 11.88 dB y Ā = −2.10 dB; objetivo 93.12 dB; margen frente al
mapa antiguo 11.9 → 14.0 dB (12 de cresta + 2.10 del objetivo en A); coberturas 82.0 / 24.6 % y 67.5 % con
120 dB(A); el objetivo plano ('Z') sigue dando 106.02 dB y 91.0 %. Snapshot: cobertura por banda 99.7 →
99.6, 99.9 → 99.8, 93.1 → 82.0, 31.1 → 24.6 (niveles sin cambios).

---

## MED-2 (c) — Informe PDF con las métricas LAeq del panel

**Hallazgo.** `pdfGenerator.ts:144-167` solo mostraba el mapa de 1 kHz por banda (nivel de banda a plena
potencia contra el objetivo por banda), rotulado "SPL Mínimo/Máximo/Cobertura": con objetivo 120 dB(A),
91.3 % de cobertura en el PDF frente al 50.2 % del panel.

**Corrección.** Nueva tabla "COBERTURA DEL SISTEMA (LAeq dB(A), objetivo …)" generada con
`systemLevelMetrics.computeSystemLevelMetrics` (la función del panel): LAeq mín./máx./prom. y cobertura
en operación, variación, capacidad en el punto objetivo, headroom, trim de operación y la base del
cálculo (`systemLevelReportRows`, exportada y probada). El mapa de 1 kHz queda debajo como "MAPA POR
BANDA 1/3 OCT @ 1 kHz (CAPACIDAD, PLENA POTENCIA)" con filas "Nivel de banda …" y "Cobertura −6 dB de la
banda (capacidad)". Si el cálculo falla, el PDF se genera sin la tabla (try/catch con registro).

**Antes → después (proyecto de referencia).**

| Objetivo | PDF antes (mapa 1 kHz) | PDF después: tabla LAeq (= panel) | Mapa 1 kHz (rotulado capacidad por banda) |
|---|---|---|---|
| 105 dB(A) | 100 % | 93.6 %, 97.7/113.2/104.2 dB(A), capacidad 117.0, headroom +12.0, trim −12.0 dB | 100 % |
| 120 dB(A) | 91.3 % | 50.2 %, headroom −3.0 dB ("[!] No alcanza el objetivo"), plena potencia | 66.3 % (objetivo por banda en A, MED-2b) |

**Tests.** `pdfSystemMetrics.test.ts` (3, nuevo): las filas repiten exactamente el panel (mín./máx./prom./
cobertura) y los valores de referencia; con 120 dB(A) 50.2 % y aviso de headroom; el informe completo
(jsPDF real con `save` capturado) contiene la tabla LAeq, el 93.6 % y el rótulo de capacidad por banda.

---

## MED-4 — Avisos de HF contra el techo de un array recto

**Hallazgo.** `index.ts:475-490` comparaba la ganancia de campo lejano a 8 kHz hacia el oyente objetivo
con 20·log10 N ("EFICIENCIA HF BAJA" si < 50 %; `coupling.ts:388-410`) y avisaba de "grating lobes" si
lf − hf > 10/15 dB. 20·log10 N solo es el techo de un array RECTO en su eje: en un J-array a 8 kHz cada
caja cubre su sector y hacia un oyente solo suman las 2–4 que lo apuntan (Urban, Heil & Bauman, JAES
51(10), 2003). El aviso saltaba en todo arreglo realista y con splays 0,1,…,8,8,8,8 aparecía "ADVERTENCIA
HF… Posibles grating lobes" (lf − hf = 13.9 dB), que es la curvatura de la J.

**Análisis de la alternativa N_ef (la que proponía el auditor).** Con N_ef = cajas cuyo eje cae a menos
de V_el/2 del oyente, la eficiencia a 8 kHz de seis arreglos típicos (script
`hf_neff.ts` del scratchpad) sale 49 % (referencia), 49 % (J 0…8), 86 % (constante 5°), 31 % (casi recto
1°), 53 % (progresivo) y "86 %" para un array recto con el oyente fuera del haz (N_ef = 0): el umbral del
50 % seguiría saltando en la mitad de los casos y N_ef entero no pondera cuánto apunta cada caja. Además
a 30 m un array de 4.2 m está en su campo CERCANO a 8 kHz (L²f/2c ≈ 205 m): una ganancia de campo lejano
hacia un ángulo no describe lo que oye ese oyente.

**Corrección.**
- Se retiran los avisos "ALERTA HF CRÍTICA", "ADVERTENCIA HF … Posibles grating lobes" y "EFICIENCIA HF
  BAJA". La cobertura HF real en la audiencia ya la vigila el mapa por bandas con las distancias reales
  ("COBERTURA BAJA @ 8000Hz", "VARIACIÓN EXCESIVA"), que es lo que el auditor proponía como alternativa.
- `hfCouplingEfficiency`/`lfCouplingEfficiency` quedan como dato informativo frente al techo coherente
  de las cajas que apuntan al oyente: N_ef,D = Σ_i D_i(−θ + θ_i, f) (versión continua de N_ef, nuevo
  `effectiveElementCount`, que también devuelve el N_ef entero y V_el(f)). Para N cajas en eje vale N.

**Antes → después.**

| Caso (θ = 8.16°, 8 kHz) | Antes | Después |
|---|---|---|
| Referencia: eficiencia | 16.4 % (frente a 20·log10 12 = 21.6 dB) | **40.5 %** (frente a 20·log10 N_ef,D = 13.72 dB; N_ef = 4) |
| Referencia: avisos HF | "EFICIENCIA HF BAJA: … 16 %" | ninguno |
| J 0,1,…,8,8,8,8 | "ADVERTENCIA HF: … Posibles grating lobes" + "EFICIENCIA HF BAJA" | ninguno |
| Objetivo 120 dB(A) | (avisos de HF anteriores) | "COBERTURA BAJA @ 8000Hz" del mapa por bandas (1.9 %) |
| Array recto en su eje | 100 % | 100 % (N_ef,D = 12) |

**Tests.** `hfWarnings.test.ts` (5, nuevo): array recto en eje N_ef,D = 12 y 100 %; referencia N_ef = 4,
Σ D_i recalculado con la directividad y la cadena (20·log10 = 13.72 dB), eficiencia 40.5 % (16.4 % con el
criterio anterior); sin avisos de HF en la referencia ni en la J 0…8 (aunque lf − hf > 10 dB); el mapa por
bandas sigue avisando con 120 dB(A).

**Pendiente.** `analyzeGratingLobes` sigue marcando "CRÍTICO: Grating lobes aparecen a 983 Hz" en todo
arreglo de K2 (f = c/h, el espaciado entre centros, sin tener en cuenta que la guía de onda de cada caja
produce un frente continuo: factor de llenado de WST ≥ 80 %). No estaba en esta auditoría; conviene
reformularlo con el criterio de llenado de Urban, Heil & Bauman (2003).

---

## LOW-2 — Molloy sin el ángulo de sitio

**Hallazgo.** `acoustics.ts:783-796` tomaba φ = V_el + Σ splays, incluido `splays[0]`, que en el modelo de
datos es el ángulo de sitio (bumper → caja 1; `arrayGeometry`, `calculateAngles`): gira todo el arreglo y
no lo abre. Un sitio de −3° cerraba la cobertura 3°.

**Corrección.** φ = V_el + Σ_{i=1}^{N−1} s_i (ángulo entre los ejes de la caja superior y la inferior más
la guía de una caja), con φ ≥ V_el; solo cuentan los N − 1 ángulos entre cajas del arreglo. Molloy
(JASA 20(4), 1948) sin cambios.

**Antes → después (sala de referencia 30 × 20 × 10 m, 100 % de ocupación, 12 × K2 70° × 10°).**

| Magnitud | Ronda 4 | Ronda 4B |
|---|---|---|
| φ | 10 + 36 = 46° | **10 + 35 = 45°** |
| Q | 13.90 | **14.20** (14.1961) |
| Dc = 0.057·√(Q·V/T) | 14.49 m | **14.64 m** |
| STI de la sala (motor completo) | 0.476 | 0.476 (0.48 redondeado; sensibilidad baja a Q en ese rango) |
| Sitio −3° / +5° | Q 15.17 / 12.83 | 14.20 / 14.20 |

El proyecto de referencia es exterior (STI de campo libre): el snapshot no cambia.

**Tests.** `molloyQ.test.ts`: Q = 14.20 (fórmula de Molloy con 70° × 45° recalculada en el test) y
Dc = 14.64 m; el sitio (−3°, 1°, 5°) no cambia Q; splays entre cajas negativos → φ = V_el.

---

## LOW-3 — Efecto suelo desde el centro acústico de la cadena

**Hallazgo.** `index.ts:456-460` calculaba la tarjeta "Efecto Suelo" con una fuente puntual a la altura
de la caja superior (`paHeight`).

**Corrección.** Nueva `acoustics.lineArrayGroundSourceHeight`: altura de la caja cuyo eje apunta más cerca
del oyente (|θ_i − atan((z_i − h_r)/(d − y_i))| mínimo, cadena de `computeLineArrayChain`), el punto de
fase estacionaria del frente curvo (Urban, Heil & Bauman 2003). El resultado lleva `sourceHeightM`.

**Elección de la altura (comprobación frente al arreglo real).** Exceso por suelo por bandas de 1/3 oct
(63 Hz–2 kHz, 21 subfrecuencias) del arreglo completo con fuentes imagen caja a caja
(`calculateComplexPressureAtPoint(…, true, σ = 200)`) frente a la fuente puntual (script
`ground_centre.ts` del scratchpad), error RMS en dB:

| Geometría | Caja superior | Punto medio | Centroide por directividad 1 kHz | **Caja que apunta** | Mejor altura posible |
|---|---|---|---|---|---|
| Referencia, 30 m | 2.70 | 2.11 | 1.66 | **1.07** | 0.99 |
| Referencia, 15 m | 4.62 | 0.73 | 1.21 | **2.13** | 0.59 |
| Referencia, 60 m | 1.39 | 2.34 | 1.98 | **0.30** | 0.29 |
| PA a 10 m, 30 m | 2.61 | 0.37 | 0.51 | **0.59** | 0.31 |
| Casi recto (1°), 30 m | 3.10 | 1.14 | 1.15 | **1.26** | 0.85 |
| 6 cajas, 20 m | 2.78 | 0.51 | 0.52 | **0.63** | 0.48 |

Ninguna altura única es la mejor siempre (una fuente puntual no representa el arreglo dentro de su zona de
Fresnel); la caja que apunta da la media más baja (1.0 dB) y es la mejor a las distancias de diseño;
todas las alternativas mejoran mucho la caja superior (media 2.9 dB). No se pasó a la suma caja a caja
completa porque el texto de la tarjeta en `ResultsVisualizer.tsx` (no tocado) dice "fuente
omnidireccional"; queda como mejora (ver pendientes).

**Antes → después (referencia, hierba, 30 m).** Altura 6.00 → 4.95 m; primer nulo 218 Hz / −11.3 dB →
250 Hz / −10.1 dB (el arreglo real tiene su nulo en la banda de 250 Hz, −11.8 dB); siguientes extremos
+3.7 dB a 520 Hz, −5.1 dB a 809 Hz.

**Tests.** `groundSourceHeight.test.ts` (3, nuevo): altura recalculada desde la cadena (4.95 m); RMS
frente al arreglo real 1.07 dB (caja superior 2.70 dB); la tarjeta del motor usa esa altura y su primer
nulo pasa de 218 Hz / −11.3 dB a 250 Hz / −10.1 dB.

---

## LOW-6 — Ayuda del efecto suelo, |Q| sin nulo e imports

- **Ayuda `RES_GROUND`** (`components/HelpSystem.tsx`): decía "−10 a −15 dB a menos de 10 m", pero el
  modelo da −17.2 dB a 10 m sobre hormigón. Ahora cita las profundidades del primer nulo del modelo con
  la fuente a 6 m: hormigón −11 / −15 / −17 dB y hierba −10 / −13 / −14 dB a 5 / 8 / 10 m, que se
  acercan a la cancelación total al alejarse, y que la fuente se coloca en el centro acústico (LOW-3).
- **`reflectionCoeff`** (`calculateGroundEffect`): devolvía 1 ("suelo rígido") cuando no había nulo en
  20 Hz–20 kHz; ahora `null` (tipo `number | null` en `types.ts` y `roomEQ.ts`, que no lo usa para
  calcular). Con la guarda Δr > 1 cm del modelo, un suelo real siempre tiene un primer nulo por debajo
  de 20 kHz; el caso se prueba con un barrido plano simulado.
- **`alignment.ts:10`**: fuera `buildSystemSources` y `systemLevelAtPoint`, importados y sin uso
  (queda `import type { SplEnv }`).

**Tests.** `groundHelpAndNulls.test.ts` (2, nuevo): el texto de la ayuda contiene las profundidades que
devuelve el modelo (redondeadas) y no el rango antiguo; |Q| = 0.9995 en el primer nulo sobre hormigón a
10 m y `null` sin extremos.

---

## LOW-1 — Discretización de banda de la suma de línea

**Hallazgo.** La ronda 4 declaró la suma por bandas de `splEngine` "idéntica a la suma exacta a < 0.005 dB",
pero la referencia Python usaba las mismas 5 subfrecuencias: verificaba el código, no la discretización de
la banda.

**Corrección.**
- Frase reformulada en `RONDA4_LINEA_SUELO_COHERENCIA.md` (tabla resumen, tabla de la corrección 2 y
  tests) y en `INFORME.md` (fila 25): "< 0.005 dB frente a una reimplementación con las mismas 5
  subfrecuencias", con el error real de discretización.
- Test frente a una integral de banda densa (2001 subfrecuencias, reimplementada en el test, con aire).
- Modo adaptativo opcional: `subFrequencies: 'adaptive'` en `splEngine.sourceBandPowerAtPoint` /
  `sourceLevelAtPoint` / `systemLevelAtPoint` y en `calculateBandHeatmaps`. La interferencia entre dos
  caminos oscila en frecuencia con periodo c/Δr (o 1/Δτ con delays); una banda de ancho B·f_c
  (B = 2^(1/6) − 2^(−1/6) = 0.2316) contiene B·f_c·Δr/c periodos, y se toman ≥ 4 muestras por periodo
  (mínimo 5, impar, tope 81; `adaptiveSubFrequencyCount`). Por defecto se mantienen 5.

**Error de discretización medido (5 subfrecuencias frente a la integral densa).**

| Caso | Error |
|---|---|
| Línea de 12 cajas omni, mediatriz, 250 Hz–8 kHz, 5–80 m | ≤ 0.06 dB |
| Misma línea, centro 4 m sobre el oído, 8 kHz a 3 m | **−3.1 dB** por banda (−3.18 sin aire, script `linesum_check.py`); adaptativo (53 subfrecuencias) < 0.1 dB |
| LAeq de banda ancha del sistema de referencia (área del panel), 5 frente a 41 | ≤ 0.02 dB (auditor: +0.017 / −0.005 dB) |
| 12 subs a 1.5 m, bandas 31.5–100 Hz, 30 m | ≤ 0.03 dB |
| **Mapa por bandas del motor** (L/R + torres coherentes, 2500 celdas) frente a 241/121 subfrecuencias | celda a celda: p95 1.5 (1 kHz) – 3.0 dB (16 kHz), máx. 6.8–11.9 dB; estadísticas: cobertura ±3 puntos, mínimo hasta 3.5 dB, promedio ≤ 0.06 dB |
| Mapa por bandas en modo adaptativo | p95 0.03–0.56 dB, máx. 0.14–1.9 dB |

**Valoración del modo adaptativo.** Lo que usan el panel, el mapa 3D, las torres y el headroom es el LAeq
de banda ancha: 5 subfrecuencias bastan (≤ 0.02 dB) y no se cambia. En el mapa por bandas (niveles POR
BANDA con dos hangs y torres sumados en coherencia, diferencias de llegada de varios metros) el error
celda a celda es grande: el modo adaptativo lo baja a décimas de dB, pero multiplica el tiempo de los 5
mapas por ~8 (245 ms → ~2.0 s en Node para la malla del motor). Queda como opción (`subFrequencies:
'adaptive'`) y se recomienda activarlo en el mapa por bandas cuando el cálculo corra en el Web Worker
(decisión de rendimiento que corresponde al trabajo paralelo); el snapshot no cambia.

**Tests.** `splBandDiscretization.test.ts` (5, nuevo): mediatriz ≤ 0.06 dB; fuera de la mediatriz −3.1 dB
con 5 y < 0.1 dB en adaptativo (número de subfrecuencias comprobado con la fórmula); el adaptativo no
cambia nada lejos o en LF; LAeq del sistema 5 frente a 41 ≤ 0.02 dB; mapa por bandas a 8 kHz con celdas
a > 5 dB de la integral densa con 5 subfrecuencias y p95 < 0.5 dB en adaptativo.

---

## LOW-4 y LOW-5 — Público sobre su suelo, césped de festival y convención temporal

**LOW-4 (público).** El tipo de suelo "Público" usaba la clase A de Nord2000 (12.5 kPa·s/m²) en toda la
banda. Por debajo de unos cientos de Hz la longitud de onda (≥ 1.4 m a 250 Hz) supera el tamaño de las
personas: el sonido se difracta alrededor del público y refleja en el suelo de debajo (atenuación por
público y "seat dip": Sessler & West, JASA 36(9), 1964; Schultz & Watters, JASA 36(5), 1964).
`crowdEffectiveFlowResistivity(f, σ_suelo)`: σ del suelo hasta 177 Hz, clase A desde 354 Hz e
interpolación lineal de log σ en medio (±½ octava alrededor de 250 Hz, para que Q sea continuo; la
transición exacta depende de la densidad y del tipo de público: ESTIMACIÓN declarada en la fuente que
muestra la tarjeta). `calculateGroundEffect` acepta `underlyingGroundType`; el motor pasa el material del
suelo de la sala en interior (hormigón/baldosa → hormigón, madera, moqueta) y césped en exterior
(estimación). `calculateComplexPressureAtPoint` (reflexión desactivada por defecto) sigue con σ fijo.

| Caso (público) | Ronda 4 (clase A) | Ronda 4B |
|---|---|---|
| h_s 6 m, 30 m, sobre hierba | nulo más profundo −5.4 dB a 553 Hz | **primer nulo −9.3 dB a 200 Hz**; −5.35 dB a 552 Hz (igual, ya en clase A) |
| h_s 6 m, 30 m, sobre hormigón | — | primer nulo **−21.3 dB a 248 Hz** |
| h_s 10 m, 30 m, sobre hierba | primer nulo −5.14 dB a 98 Hz | **−15.0 dB a 148 Hz**; −3.25 dB a 370 Hz (igual) |

**LOW-5 (hierba).** La clase D (200 kPa·s/m², "pradera, suelo normal no compactado") coincide con las
medidas de Embleton, Piercy & Daigle (1983) para hierba (150–300) y se mantiene para "Césped". Un recinto
de festival pisado por público y vehículos es "campo compactado, césped de parque": clase E (500;
Plovsing, Nord2000, 2006). Se añade el tipo `grass-compacted` ("Césped compactado (festival)" en el
selector de `EnvironmentalControls.tsx`). Diferencia con la clase D, fuente a 6 m:

| Distancia | Clase D: primer nulo | Clase E: primer nulo |
|---|---|---|
| 5 m | 65 Hz, −10.26 dB | 66 Hz, −10.61 dB |
| 10 m | 95 Hz, −14.29 dB | 97 Hz, −15.56 dB |
| 30 m | 218 Hz, −11.34 dB | **236 Hz, −15.49 dB** |

**LOW-5 (convención temporal).** `groundReflection.ts` define Q en e^{−iωt}; `coupling.calculateComplex
PressureAtPoint` usa fase +ω·τ (e^{+ikr}) y aplica Q tal cual (correcto); `splEngine` suma e^{−jkr}
(e^{+jωt}). Documentado en la cabecera de `groundReflection.ts`, con
`reflectionCoefficientForConvention(q, 'e^{+jωt}') = conj(Q)` para cuando se añada el suelo a splEngine.

**Tests.** `groundSoftLayers.test.ts` (7, nuevo): σ(f) del público (suelo, clase A, media geométrica a
250 Hz, suelo rígido); nulos sobre hierba (200 Hz, −9.3 dB) y sobre hormigón (248 Hz, −21.3 dB); el motor
pasa el suelo de la sala; clase E (500, −15.49 dB a 236 Hz frente a −11.34 dB); con e^{+jωt}, conj(Q)
reproduce |p/p_directo| a 1e-12 y Q sin conjugar no. `groundEffect.test.ts`: el caso del público pasa de
fijar −5.14 dB a 98 Hz (clase A en toda la banda) a −15.0 dB a 148 Hz, con la razón en el test.

**Pendiente.** El manual (repo `Manual-LiveSync-PRO`) debería mencionar la nueva opción de suelo y el
modelo del público.

---

## Resumen de la ronda 4B

Suite: 443 → **476 tests** (60 archivos) en verde; `npx tsc --noEmit`, `npx vitest run` y `npm run build`
limpios antes de cada commit. Tiempos (Node 22, proyecto de referencia): `runSystemSimulation` 265 ms,
análisis unificado (enrich) 343 ms, textura 3D 128 × 128 ~370 ms.

Snapshot de regresión: `splAtTarget` de "Delay 1" 127.6 → 111.5 (MED-3); cobertura por banda 99.7 → 99.6,
99.9 → 99.8, 93.1 → 82.0 y 31.1 → 24.6 % (MED-2b). El resto no cambia (headroom 12.0, STI 0.72, delays,
trim −4.0 dB, lf/hf coupling, niveles por banda).

Archivos no tocados por acuerdo (trabajo paralelo de rendimiento) y cambios que les corresponden:
- `components/ResultsVisualizer.tsx`: columna "SPL Predicho … dB" → "LAeq predicho … dB(A)" (MED-3); texto
  de la tarjeta de suelo "Fuente omnidireccional" → "fuente omnidireccional en el centro acústico del
  arreglo (z = sourceHeightM)" (LOW-3); si se quiere, mostrar `ground.source` del público (LOW-4).
- `utils/heatmapEngine.ts` / visor 3D: sin cambios de código necesarios (misma API de
  `computeSystemLeqGrid`); conviene rotular que el mapa está "en operación" (trim `operatingOffsetDb`).
- Web Worker: valorar `subFrequencies: 'adaptive'` en `calculateBandHeatmaps` (LOW-1, ×8 de tiempo).

Pendientes y dudas:
- `analyzeGratingLobes` sigue avisando "CRÍTICO" en todo arreglo de K2 (no estaba en esta auditoría).
- Error celda a celda del mapa por bandas con 5 subfrecuencias (LOW-1).
- Altura equivalente del efecto suelo: ninguna fuente puntual reproduce el arreglo en su zona de Fresnel
  (RMS 2.1 dB a 15 m); la suma caja a caja completa queda como mejora si se cambia el texto de la tarjeta.
- Transición del público a 250 Hz y suelo exterior bajo el público (césped) son estimaciones declaradas.
- El drive de operación es un trim global; no reparte ganancia entre PA, torres y fills.

