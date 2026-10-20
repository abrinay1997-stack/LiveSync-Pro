# Ronda 5A (2026-10-20): subgraves cardioide/end-fire en la suma del sistema, trim de torres por bandas y lóbulos de rejilla

Rama de partida `18b9caf` (rama `claude/affectionate-faraday-gr7n50`). Tres pendientes de la ronda 4B, un
commit por punto, con la referencia en el código, test numérico y `npx tsc --noEmit && npx vitest run &&
npm run build` limpios antes de cada commit. Proyecto de referencia: `tests/fixtures/referenceProject.ts`
(12 × K2 estéreo a 6 m, splays 1,1,2,2,3,3,4,4,5,5,6, 12 × KS28 omni, 2 torres de 8 × Kara II a 60 m,
objetivo 105 dB(A) LEQ a 30 m; c = 343.99 m/s).

| # | Pendiente | Antes → después | Test |
|---|---|---|---|
| 1 | Subs del `splEngine` como línea omnidireccional en todos los modos | Geometría, retardos y polaridades del arreglo configurado (fuente única `subwoofer/subArrayLayout.ts`). Referencia en CSA: 110.63 dB(A) delante y detrás → **109.73 delante / 102.22 detrás** (30 m); end-fire 110.63/110.63 → **110.51 / 101.81** | `subArraySplEngine.test.ts` (10, nuevo) |
| 2 | Trim de torres en energía a 2 kHz sin ponderar | LAeq por bandas de 1/3 oct en A (base del panel), mismo punto y mismo Δ de Haas. Referencia: trim **−3.97 → +1.37 dB**; main 120.62 dB → **109.88 dB(A)**, torre 127.59 dB → **111.51 dB(A)** (= `splAtTarget`) | `gainShading.test.ts` (caso 7 reescrito, caso 10 nuevo), `towerLaeq`, `fabricatedOutputs`, `speakerModels`; snapshot `gainTrim` −4.0 → 1.4 |
| 3 | `analyzeGratingLobes`: "CRÍTICO: grating lobes a 983 Hz" en todo K2 (f = c/h, caja = fuente puntual) | Por vía, con el factor de llenado de WST (ARF) y la banda: K2 **severe → none** (sin aviso); columna de cajas de fuente puntual → **CRÍTICO (estimación)**; HF con paso 0.5 m y ARF 0.5 → **CRÍTICO** (−3.92 dB) | `gratingLobesWst.test.ts` (7, nuevo); `elementHeight.test.ts` sin cambios |

---

## 1. Subgraves cardioide y end-fire en `splEngine`

**Hallazgo.** `splEngine.buildSystemSources` sumaba los subgraves como una línea omnidireccional (paso
1.5 m en y = `subDistance`, sin retardos ni polaridades) aunque el proyecto fuera cardioide (CSA) o
end-fire. El motor de subgraves (`subwoofer/`) sí construía el arreglo, pero solo para sus mapas de LF:
el panel, el mapa 3D, el PDF, el headroom y el LAeq de las torres (todos sobre `splEngine`) no veían el
rechazo trasero ni la pérdida frontal del arreglo.

**Corrección.**
- Nuevo `utils/physics/subwoofer/subArrayLayout.ts`, **fuente única** de la geometría y el procesado:
  `buildSubwooferElements` (movido sin cambios desde `subwoofer/index.ts`, que ahora lo importa) y
  `buildConfiguredSubArray` = elementos + `arrayModes.buildArrayConfiguration` (retardos, polaridades y
  ganancias de su `delayMatrix`). No se duplica la física: CSA = `calculateCSAConfiguration` (fila
  trasera invertida con retardo d/c, 0 dB), end-fire = `calculateEndFireDelays` (retardo i·d/c, i = 0 la
  caja más trasera).
- `splEngine.buildSubwooferSource` traslada ese arreglo a y = `subDistance` (fila frontal) y cada
  `SystemSourceElement` lleva ahora `delayMs`, `polarity` (±1) y `gainDb` opcionales.
- Suma compleja por bandas con el procesado, en la convención de fase de `splEngine` (e^{+jωt}: la
  propagación es e^{−jkr} y un retardo τ multiplica por e^{−jωτ}):

      |p_b|² = (1/n)·Σ_j |Σ_i s_i·g_i·D_i·e^{−j(k_j·r_i + ω_j·τ_i)}·e^{−a_j·r_i}/r_i|²,   ω_j·τ_i = k_j·c·τ_i

  con s_i = ±1 la polaridad y g_i = 10^(G_i/20). El modo `'peak'` (techo coherente Σ|p_i|) usa |·| y no
  depende de la polaridad. El modo adaptativo de subfrecuencias cuenta el camino eléctrico c·τ_i en la
  dispersión de caminos.

Referencias: superposición de monopolos (Kinsler et al., *Fundamentals of Acoustics*, 4.ª ed.,
§7.3–7.4; Olson, *Acoustical Engineering*, §1.8), las mismas de `arrayModes.ts` (ronda 3A).

**Disposición** (la del motor de subgraves, ahora compartida): omni = línea en x con paso 1.5 m; CSA =
⌈0.6·N⌉ cajas frontales en y = `subDistance` y el resto 1.5 m detrás (hacia el escenario), cada fila
centrada en x; end-fire = columna en x = 0 con paso 1.5 m hacia el escenario.

**Antes → después** (proyecto de referencia cambiando solo `subArrayMode`; nivel de los subs en
programa, sin restar cresta; script `scripts/ronda5a_subs.ts`):

| Modo | Punto | Antes Z / A | Después Z / A |
|---|---|---|---|
| omni | (0, 30) y (0, −30) m | 136.02 / 110.63 | **136.02 / 110.63** (sin cambios) |
| CSA 8 + 4 | delante (0, 30) | 136.02 / 110.63 | **135.42 / 109.73** |
| CSA 8 + 4 | detrás (0, −30) | 136.02 / 110.63 | **126.84 / 102.22** |
| end-fire 12 | delante (0, 30) | 136.02 / 110.63 | **135.08 / 110.51** |
| end-fire 12 | detrás (0, −30) | 136.02 / 110.63 | **122.48 / 101.81** |

Rechazo por banda a 30 m (delante − detrás), CSA 8 + 4: 31.3 Hz 7.60 · 39.4 Hz 8.73 · 49.6 Hz 9.58 ·
62.5 Hz 9.82 · 78.7 Hz 8.89 · 99.2 Hz 5.48 dB. End-fire 12: 15.29 · 16.79 · 17.36 · 18.25 · 16.09 · 6.54 dB
(antes 0 dB en todas: la línea era simétrica).

Panel (`systemLevelMetrics`, LAeq en A sobre el área del mapa): los subs pesan poco en ponderación A
(98.6 dB(A) frente a 116.9 del PA a 30 m), así que cambia poco. CSA: capacidad 117.02 → 117.00 dB(A),
headroom 12.02 → 12.00 dB, cobertura en operación 93.6 → 93.6 %. End-fire: capacidad 117.01 dB(A),
cobertura 93.6 → 94.6 %. El proyecto de referencia es omni: **el snapshot no cambia**.

**Comparación con las cifras de la ronda 3A** (`fabricatedOutputs.test.ts`, factor de array en campo
lejano a una frecuencia). Con la suma del `splEngine` a una sola frecuencia (62.5 Hz) y a 20 km:

| Caso | Ronda 3A (factor de array) | `splEngine` (suma por cajas) |
|---|---|---|
| CSA 2 + 1 a λ/4 | rechazo 9.54 dB | **9.54 dB**; frontal +9.54 dB sobre una caja (la trasera suma en fase) |
| end-fire 4 a λ/4 | null (> 40 dB) | **> 40 dB**; frontal +12.04 dB (4 en fase) |
| end-fire 4 a λ/6 | 12.04 dB | **12.04 dB** |
| CSA 8 + 4 del proyecto | `axialRejectionDb` a 62.5 Hz | igual a ±0.005 dB |

A 2 km el residuo 1/r de campo cercano todavía es ~0.01 dB. A 30 m y por bandas el rechazo del CSA 8 + 4
es 9.82 dB en la banda de 63 Hz: el modelo es el mismo (monopolos, retardo d/c, polaridad), cambian la
distancia finita, el ancho de las filas (10.5 m), el promedio en la banda y el desbalance 8 frente a 4
(|AF(180°)| = |N_f − N_r| = 4).

**Tests** (`subArraySplEngine.test.ts`, 10 nuevos):
- geometría = la del motor de subgraves (`calculateSubwooferAnalysis(...).configuration`), posición a
  posición, con `subDistance` = 2 m; valores explícitos (CSA 8 + 4, traseras invertidas a 1.5/c =
  4.373 ms; end-fire i·1.5/c);
- omni sin cambios: misma línea y mismo nivel, bit a bit;
- campo lejano: CSA 2 + 1 a λ/4 (9.54 dB y frontal +9.54 dB), end-fire 4 a λ/4 (+12.04 dB delante, > 40 dB
  de rechazo), end-fire 4 a λ/6 (12.04 dB), y la misma convención de fase que `arrayModes.axialRejectionDb`;
- distancia finita: CSA 8 + 4 y end-fire 12 del proyecto iguales a 1e-9 dB a una reimplementación
  independiente (posiciones, retardos y polaridades escritos en el test, 5 subfrecuencias, aire ISO 9613-1,
  ponderación A); niveles 109.73 / 102.22 dB(A) y rechazo de 18.25 dB a 63 Hz del end-fire;
- `'peak'` no depende de la polaridad.

**Límites.**
- Cada caja es un **monopolo**: no se modela la directividad propia de la caja trasera del CSA (mira al
  escenario), así que el rechazo real puede ser algo mayor; tampoco el DSP del preset del fabricante.
- **Paso fijo de 1.5 m** (el del motor de subgraves; λ/4 a 57 Hz) y reparto 60/40 del CSA: el estado del
  proyecto no guarda la geometría real de los subs. Un end-fire de 12 cajas es una columna de 16.5 m
  detrás de la línea de PA (punto (0, −10) m: dentro de la columna).
- La forma fina del mapa 3D (`systemLevelMap.ts`) es energética para los subs; el patrón cardioide llega
  por la corrección interpolada en 25 × 25 nodos (~5 m), que varía despacio en LF.

**Pendientes detectados (no corregidos en este punto).**
- `utils/physics/index.ts` (`subArrayStats`) calcula el rechazo de una topología "recomendada" (λ/4 a
  63 Hz = 1.365 m, ⌊N/3⌋ traseras apiladas en x = 0), distinta de la configurada (1.5 m, ⌈0.6·N⌉
  frontales). Con 12 cajas el reparto coincide (8 + 4) y la diferencia es pequeña (CSA 9.1 frente a
  8.93 dB; end-fire 23.7 frente a 23.80 dB), pero con 8 cajas difiere (6 + 2 frente a 5 + 3). Conviene
  que `subArrayStats` use `buildConfiguredSubArray` (archivo compartido con el otro agente: no tocado).
- `unifiedAnalysis/appStateAdapter.ts` (`calculateSubPositions`) tiene una tercera disposición (CSA
  ½ + ½ con paso λ/4 del cruce; end-fire con retardo solo en la segunda mitad y c = 343 fijo) y
  `dxfGenerator.ts` dibuja pilas de 3; `components/SubPolarPlot.tsx` dibuja un 1 + 1 a λ/4 de 63 Hz.
  Deberían leer `buildConfiguredSubArray`.
- **Latencia del end-fire en la alineación sub↔main**: la caja frontal de un end-fire lleva (N−1)·d/c
  de retardo (12 cajas: 11·1.5/343.99 = **47.97 ms**), y hacia el público todo el arreglo llega como esa
  caja. `alignment.calculateSubMainAlignment` coloca el sub en y = `subDistance` sin ese retardo, así que
  el delay sub↔main de un end-fire queda ~48 ms corto (en CSA la fila frontal va a 0 ms: sin efecto).

---

## 2. Trim de torres por bandas (`alignment.calculateTowerGainTrim`)

**Hallazgo.** Desde la ronda 3B el trim igualaba torre y main con la suma de ENERGÍA caja a caja a UNA
frecuencia (2 kHz), en pico de catálogo y sin ponderar (`coupling.elementsEnergyLevelAtPoint`). El panel,
el objetivo y el `splAtTarget` de la torre (ronda 4B, MED-3) están en otra base: LAeq ponderado A por
bandas, con la suma COMPLEJA dentro de cada agrupación. En el proyecto de referencia el nivel de la torre
que usaba el trim (127.6 dB) quedaba 16 dB por encima de su LAeq en el mismo punto (111.5 dB(A)).

**Corrección.**

    trim = LAeq_main(ref) + Δ − LAeq_torre(ref)
    LAeq = 10·log10 Σ_g 10^(L_g/10) − 12 dB,   L_g = splEngine.sourceLevelAtPoint(g, ref, 'program', 'A')

- Mismo punto de referencia (`calculateTowerDelayMs`: torre + 30 % del tramo hasta el fondo, mínimo 3 m,
  a 1.7 m, en línea con la posición de torre más centrada) y mismo Δ de Haas (+3 dB dentro de 5–30 ms,
  0 fuera; Haas, JAES 20(2), 1972).
- Niveles en la base del panel (`systemLevelMetrics.ts`): 25 bandas de 1/3 oct (IEC 61260-1) de 63 Hz a
  16 kHz con 5 subfrecuencias, suma compleja caja a caja dentro de cada hang/posición con la directividad
  del elemento por banda, aire ISO 9613-1 por subfrecuencia, término de público de las torres, ponderación
  A (IEC 61672-1:2013) y energía entre agrupaciones. Main = hangs del PA; torre = sus posiciones con trim 0
  (el `level` del usuario se ignora). La cresta (12 dB) se cancela en la diferencia; los niveles se
  informan en LAeq dB(A).
- `groupLaeqAtPoint` pasa de `systemEngine.ts` a `alignment.ts` (exportado) y lo usan el trim, las
  torres y el front fill: una sola función para la base LAeq. `gainTrimReference.towerLevelDb` es ahora
  el `splAtTarget` de la torre (si no tiene `level`).
- `TOWER_TRIM_REFERENCE_FREQUENCY_HZ` (2 kHz) queda solo como frecuencia de la forma fina del mapa 3D.

**Antes → después** (script `scripts/ronda5a_trim.ts`; "antes" reproduce el trim de las rondas 3B–4B):

| Caso | Punto | Antes: trim (main / torre a 2 kHz, dB) | Después: trim (main / torre, dB(A) LAeq) |
|---|---|---|---|
| **Referencia** (torre a 60 m, 2 × 8 Kara II) | (−8, 66) | −3.98 (120.62 / 127.60) | **+1.37** (109.88 / 111.51) |
| Torre de 2 × Kara II | (−8, 66) | +4.07 (120.62 / 119.55) | **+5.55** (109.88 / 107.32) |
| Torre a 40 m | (−8, 46) | −0.97 (123.63 / 127.60) | **+4.68** (113.19 / 111.51) |
| Torre a 90 m (fondo 110 m) | (−8, 96) | −7.39 (117.21 / 127.60) | **−2.60** (105.91 / 111.51) |
| Torre alta (caja superior a 10 m) | (−8, 66) | +2.95 (120.62 / 120.67) | **+6.59** (109.88 / 106.29) |
| Precedencia 0 ms (Δ = 0) | (−8, 66) | −6.98 | **−1.63** |

El `splAtTarget` de "Delay 1" no cambia (111.5 dB(A), ronda 4B); el snapshot cambia solo en `gainTrim`:
**−4.0 → +1.4 dB**.

**Por qué sube el trim ~5 dB.** Dos efectos de la suma por bandas, ambos físicos dentro del modelo:
1. *Coherencia dentro de cada agrupación.* A 2 kHz la suma compleja da el main +3.7 dB por encima de la
   energía (las cajas del J que apuntan a 66 m suman en fase) y la torre −8.2 dB por debajo: el punto
   está 6 m delante y 2.6 m por debajo de la caja inferior de una columna RECTA de 2 m (35° bajo su eje,
   dentro de su zona de Fresnel L²f/2c ≈ 12 m), en los lóbulos secundarios de la columna, donde
   |Σ e^{jnΔφ}|² queda muy por debajo de N. La energía caja a caja ignora esa directividad de la línea.
2. *Espectro y ponderación A.* El main − torre por banda varía de −8.8 dB (63–200 Hz, la torre más cerca)
   a +5.8 dB (1.6 kHz) y −21 dB (16 kHz); en ponderación A el 78 % de la energía del main y el 53 % de la
   de la torre están entre 0.5 y 4 kHz (torre: 44 % por debajo de 500 Hz). Una sola banda (2 kHz: +4.9 dB
   con la suma compleja) no representa el LAeq.

**Tests.**
- `gainShading.test.ts`, caso 7 (reescrito; antes fijaba −3.97 dB con la energía a 2 kHz y lo explica en
  el test): trim +1.37 dB; main 109.88 y torre 111.51 dB(A) iguales a 1e-6 dB a una reimplementación
  independiente de la suma por bandas dentro del test (cadena de pivote frontal del K2, columna de Kara
  II, 25 bandas × 5 subfrecuencias, directividad del elemento, ISO 9613-1, público, ponderación A);
  `towerLevelDb` = `splAtTarget`; con el trim la torre queda Δ = +3 dB(A) sobre el main.
- Caso 10 (nuevo): el punto (−8, 66, 1.7) y Δ no cambian; sin precedencia el trim baja exactamente 3 dB
  (−1.63 dB).
- `towerLaeq`, `fabricatedOutputs`, `speakerModels`: `gainTrimReference.towerLevelDb` 127.6 → 111.51 dB(A)
  y 119.5 → 107.32 dB(A) (misma base que `splAtTarget`), con la razón en cada test.

**Límites.**
- La torre sigue siendo una columna recta sin inclinación (no hay campo de sitio ni curvatura para
  torres): el punto del delay queda 35° bajo su eje y la suma coherente lo penaliza. Una torre real
  inclinada o en J hacia su zona daría más nivel en ese punto y un trim menor. Es el límite que más pesa
  en este número: el trim es una estimación de partida a verificar con medición.
- Espectro rosa ideal en ambos sistemas (mismo programa), sin respuesta propia de cada caja ni filtros:
  el reparto espectral de la diferencia main − torre depende de ese supuesto.
- Un modelo de torre que no está en el catálogo usa el genérico de `splEngine` (138 dB, con aviso en
  `modelWarnings`); antes el trim devolvía null porque `arrayElements` lo descartaba.

**Cambio de UI necesario (no tocado: `ResultsVisualizer.tsx`).** El `title` de la celda del trim
(línea ~544) dice "Estimación (suma caja a caja a 2 kHz con directividad nominal del elemento; torre sin
inclinación): … el main da X dB y la torre sin trim Y dB". Propuesta: "Estimación (LAeq por bandas de
1/3 oct, ponderado A, suma compleja caja a caja con directividad nominal del elemento; torre recta sin
inclinación): a {depthM} m el main da {mainLevelDb} dB(A) y la torre sin trim {towerLevelDb} dB(A);
objetivo torre = main {±levelOffsetDb} dB (precedencia de Haas)."

---

## 3. Lóbulos de rejilla (`coupling.analyzeGratingLobes`) con el criterio de llenado de WST

**Hallazgo.** `analyzeGratingLobes` calculaba f = c/h con h la ALTURA de la caja y marcaba "CRÍTICO" si
f < 4 kHz: toda caja de más de 8.6 cm de alto daba CRÍTICO. En el proyecto de referencia (K2, h = 0.35 m)
el motor publicaba "GRATING LOBES: CRÍTICO: Grating lobes aparecen a 983 Hz" en todo cálculo. Trataba cada
caja como una fuente PUNTUAL a todas las frecuencias, sin la guía de onda de HF (que produce un frente plano
casi continuo) ni la banda de cada vía.

**Física** (`utils/physics/lineArraySampling.ts`):
- Teorema del producto (Kinsler et al., *Fundamentals of Acoustics*, 4.ª ed., §7.4; Olson, *Acoustical
  Engineering*, 1957): presión = factor de elemento × factor de array. La línea recta de paso s tiene
  lóbulos de rejilla en sin θ_m = m·λ/s: el primero entra en el espacio visible con s = λ (f = c/s); con
  apuntado o curvatura, antes; con s ≤ λ/2 (f ≤ c/2s) no hay lóbulos con ningún apuntado.
- Factor de elemento de un frente plano isofásico de altura ARF·s: en el lóbulo m vale sinc(m·ARF), así
  que **L_GL = 20·log10|sin(π·m·ARF)/(π·m·ARF)|** respecto al lóbulo principal (ARF = 1: nulos exactos,
  línea continua; ARF = 0: fuentes puntuales, 0 dB).
- Primer criterio WST (Urban, Heil & Bauman, "Wavefront Sculpture Technology", JAES 51(10), 2003): la
  línea discreta equivale a una continua si s ≤ λ/2 o si los frentes planos llenan ≥ 80 % de la superficie
  (ARF ≥ 0.8; Schultz, Straube & Spors, AES 2015, dan 0.82 para la línea recta uniforme). Con ARF = 0.8 el
  residuo es 20·log10|sinc(0.8)| = **−12.62 dB** (calculado con la fórmula).

**Criterio por vía** (banda [f_lo, f_hi], paso s, ARF):

| Condición | Severidad |
|---|---|
| f_hi ≤ c/(2s) (paso ≤ λ/2 en toda la banda) | none |
| L_GL ≤ −12.62 dB (ARF ≥ 0.8, WST) | none |
| f_hi ≤ c/s (paso entre λ/2 y λ: lóbulos solo con curvatura o apuntado) | minor |
| L_GL > −6.02 dB (el lóbulo cae dentro del propio criterio de cobertura) | severe ("CRÍTICO") |
| resto | moderate ("ADVERTENCIA") |

**Datos por modelo.** El catálogo no guarda las frecuencias de cruce ni la geometría de los radiadores de
cada vía (las hojas consultadas de K2 y J8 no publican los cruces). Se usa, por orden:
1. vías explícitas (`options.ways`: banda, paso entre radiadores, ARF y fuente), para datos del fabricante
   o medidos;
2. declaración WST del fabricante con guía de onda (`WST_DECLARED_MODELS`, con la fuente): K2 ("3-way
   full-range active WST enclosure", 2×12" LF, 4×6.5" MF, 2×3" HF en guías DOSC) y Kiva II ("WST modular
   line source", guía DOSC) → banda completa con ARF = 0.8;
3. otras cajas de line array del catálogo → el mismo supuesto, rotulado **ESTIMACIÓN**;
4. cajas de fuente puntual apiladas (`point_source_single`) → sin guía WST, ARF desconocido, se toma 0
   (cota conservadora) → **CRÍTICO (ESTIMACIÓN)** por encima de c/h;
5. sin modelo del catálogo → no evaluable (sin aviso), ESTIMACIÓN.

`firstGratingLobeFreq` conserva su definición geométrica c/h (primer lóbulo de una línea de fuentes
PUNTUALES con ese paso); si hay o no lóbulo real lo dicen `severity`/`hasGratingLobes`. El resultado añade
`ways` (detalle por vía), `dataBasis` y `estimated`. `utils/physics/index.ts` pasa el modelo del PA (un
argumento más en la llamada).

**Antes → después.**

| Caso | Antes | Después |
|---|---|---|
| Referencia, 2 × 12 K2 | severe, "GRATING LOBES: CRÍTICO: Grating lobes aparecen a 983 Hz" | **none**, sin aviso (declarado WST); `firstGratingLobeFreq` 983 Hz (geométrico) |
| 12 × Kara II / 12 × J8 | severe (1376 / 905 Hz) | **none**, ESTIMACIÓN (supuesto WST) |
| 4 × Yamaha DZR315 apiladas (paso 0.30 m) | severe | **severe**: "CRÍTICO (ESTIMACIÓN): lóbulos de rejilla desde 1147 Hz … lóbulo a 0.0 dB" |
| HF 1–20 kHz, paso 0.5 m, ARF 0.5 / 0.7 / 0.85 | (no modelable) | **severe** (−3.92 dB desde 1 kHz) / **moderate** (−8.69 dB) / **none** |
| MF 200–480 Hz, paso 0.35 m, ARF 0 | (no modelable) | **none** (paso ≤ λ/2 hasta el cruce) |
| MF 200–900 Hz / 200–1500 Hz, paso 0.35 m, ARF 0.4 | (no modelable) | **minor** desde 490 Hz / **severe** (−2.42 dB) desde 980 Hz |

El snapshot no cambia (no incluye los avisos estructurales).

**Tests** (`gratingLobesWst.test.ts`, 7 nuevos): L_GL = 20·log10|sinc(m·ARF)| frente a un cálculo
independiente (0.8 → −12.62, 0.7 → −8.69, 0.6 → −5.94, 0.5 → −3.92, 0 → 0 dB; m = 2 con 0.8 → −14.46 dB);
K2 sin lóbulos y sin aviso en el motor (antes CRÍTICO a 983 Hz); Kara II y J8 sin aviso con ESTIMACIÓN;
columna de fuentes puntuales CRÍTICO con el aviso del motor; vías explícitas mal espaciadas (severo,
moderado, sin lóbulos); la banda de la vía cuenta (MF continuo bajo el cruce, 'minor' entre λ/2 y λ,
severo por encima de λ); sin modelo y una sola caja. `elementHeight.test.ts` (c/h geométrico por modelo)
sigue igual.

**Límites.**
- Línea recta sin apuntar; en un J la curvatura adelanta la aparición (lo cubre 'minor' solo cuando hay
  datos por vía). No se evalúa el criterio de curvatura de WST (ángulo entre cajas frente al máximo del
  fabricante) ni el de planitud del frente (λ/4): antes había un ajuste "ángulos > 10° → moderado" sin
  fuente que se retira (el límite de splay por modelo es un pendiente de `acoustics.ts`, archivo del otro
  agente).
- Para los modelos sin declaración, el "sin lóbulos" es un supuesto (ESTIMACIÓN): faltan los cruces y la
  geometría de los radiadores por vía, que deberían venir de la hoja técnica o de los datos GLL/CLF.
- En cajas de fuente puntual el paso es la altura estimada de `getElementHeight` (0.30 m por defecto, el
  real suele ser mayor): la frecuencia de aparición es indicativa.

**Cambio de UI opcional.** `ResultsVisualizer.tsx` solo pasa `severity` al visor de beamforming; si se
quiere, mostrar `recommendation` (incluye "ESTIMACIÓN" cuando procede) junto a ese indicador.

---

## Resumen de la ronda 5A

Suite: 478 → **496 tests** (63 archivos) en verde; `npx tsc --noEmit`, `npx vitest run` y `npm run build`
limpios antes de cada commit. Snapshot de regresión: solo `gainTrim` de "Delay 1", −4.0 → **+1.4 dB**
(punto 2). El proyecto de referencia es omni (punto 1 sin cambios) y el snapshot no incluye los avisos
(punto 3).

Archivos no tocados por acuerdo y cambios que les corresponden:
- `components/ResultsVisualizer.tsx` (~l. 544): `title` del trim de torres con la nueva base (texto
  propuesto en el punto 2: "LAeq por bandas de 1/3 oct, ponderado A … dB(A)"). Opcional: mostrar
  `gratingLobeAnalysis.recommendation` junto al indicador de lóbulos.
- `utils/physics/index.ts`: solo se añadió el modelo del PA en la llamada a `analyzeGratingLobes`.
  Pendiente (ver punto 1): `subArrayStats` debería salir de `buildConfiguredSubArray`.
- `types.ts`: solo los comentarios de `gainTrimReference.mainLevelDb/towerLevelDb` (ahora dB(A) LAeq).

Pendientes y dudas:
- **Latencia del end-fire en la alineación sub↔main** (≈ 48 ms con 12 cajas a 1.5 m): el delay sub↔main
  no la incluye (punto 1). Es un cambio de `alignment.calculateSubMainAlignment` que conviene hacer en un
  commit propio.
- Geometría de subs del estado: el paso (1.5 m) y el reparto del CSA son supuestos del motor de subgraves;
  `appStateAdapter`, `dxfGenerator` y `SubPolarPlot` usan otras disposiciones.
- Torres rectas sin inclinación: el trim por bandas penaliza la columna recta en el punto del delay
  (35° bajo su eje); con torres inclinadas o en J el trim bajaría. Falta un campo de sitio/curvatura de
  torres.
- Lóbulos de rejilla: faltan los cruces y la geometría por vía de cada modelo (solo K2 y Kiva II tienen
  declaración WST con fuente); criterio de curvatura de WST por modelo (ángulo máximo entre cajas) en
  `acoustics.ts`.
