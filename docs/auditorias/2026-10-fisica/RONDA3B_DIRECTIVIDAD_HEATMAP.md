# Ronda 3B (2026-10-17): geometría del arreglo, directividad del elemento y mapa por bandas

Correcciones de los hallazgos de `INFORME.md` (auditoría física 2026-10) relativos al motor de
beamforming. Cada corrección va en su propio commit con referencia en el código, test numérico y
actualización del snapshot de regresión cuando cambia el proyecto de referencia
(`tests/fixtures/referenceProject.ts`: 12 × K2 estéreo a 6 m, splays 1,1,2,2,3,3,4,4,5,5,6,
12 × KS28, 2 torres de 8 × Kara II a 60 m, objetivo 105 dB LEQ).

## 1. Geometría de la cadena del line array (MED, `index.ts:229-275`)

**Antes.** `buildArrayElements` colocaba la caja i en `z = top − i·h·cos(θ_i)` e `y = 0`: cada caja
se proyectaba con el ángulo de su propia inclinación sobre toda la altura acumulada y no había
retroceso en profundidad. El espaciado vertical entre cajas consecutivas salía irregular (entre
la caja 9 y la 10 del arreglo de referencia, 0.10 m en lugar de ~0.30 m), lo que generaba
interferencias espurias.

**Después.** Nuevo módulo `utils/physics/arrayGeometry.ts` (`computeLineArrayChain`): cuerpo
rígido con pivote frontal (los herrajes frontales hacen de bisagra y el ángulo se fija detrás).

- θ_i = Σ_{k≤i} s_k (s_0 = ángulo bumper→caja 1, convención ya usada por `calculateAngles`).
- u(θ) = (−sin θ, −cos θ) en (y, z): una caja inclinada hacia abajo retrasa su borde inferior.
- Bisagra: H_{i+1} = H_i + h·u(θ_i). Centro acústico (centro de la cara frontal): C_i = H_i + (h/2)·u(θ_i).
- Equivale a acumular h·cos(Δθ/2)·u(ángulo medio de cada par de cajas).
- La caja superior conserva su centro en (y = 0, z = `paHeight`), como antes.

Referencias: Ureda, "Analysis of Loudspeaker Line Arrays", JAES 52(5), 2004 (arrays en arco y
en J); Urban, Heil & Bauman, "Wavefront Sculpture Technology", JAES 51(10), 2003.

**Números (arreglo de la auditoría, h = 0.35 m, θ_11 = 36°).** Modelo antiguo: caída de la caja
inferior 11·h·cos 36° = 3.115 m, retroceso 0.

| Punto de la caja inferior | Caída (m) | Retroceso (m) | Diferencia con el modelo antiguo |
|---|---|---|---|
| Bisagra superior (rigging): Σ_{i=0..10} h·(cos θ_i, sin θ_i) | 3.654 | 0.952 | 0.539 m más baja, 0.952 m más atrás (las cifras del informe) |
| Centro acústico (cara frontal) | 3.620 | 1.051 | 0.506 m más baja, 1.051 m más atrás |

El informe midió la diferencia en las bisagras. El motor usa los centros de la cara, que difieren
de las bisagras en (h/2)·[u(θ_11) − u(θ_0)]. Comprobación independiente: con splay constante δ,
las bisagras quedan sobre un círculo de radio h/(2·sin(δ/2)) (4.012 m para δ = 5°) y los centros
sobre el concéntrico de radio R·cos(δ/2).

**Efecto en el proyecto de referencia (snapshot del heatmap, todavía con pico de datasheet a una
sola frecuencia).**

| f | avg antes → después (dB) | max | min | cobertura −6 dB |
|---|---|---|---|---|
| 1 kHz | 126.0 → 131.6 | 132.1 → 139.7 | 62.8 → 94.1 | 99.4 → 99.8 % |
| 2 kHz | 117.1 → 127.9 | 132.1 → 138.3 | 76.0 → 87.6 | 95.2 → 99.9 % |
| 4 kHz | 119.7 → 123.7 | 137.4 → 137.4 | 76.5 → 93.5 | 93.5 → 99.1 % |
| 8 kHz | 117.9 → 117.6 | 131.9 → 130.6 | 78.5 → 81.9 | 83.4 → 98.2 % |
| 16 kHz | 111.2 → 111.6 | 131.1 → 130.7 | 67.7 → 68.3 | 64.2 → 68.2 % |

Con la geometría coherente desaparecen los nulos espurios entre cajas mal espaciadas (el mínimo a
1 kHz sube 31 dB). El nivel absoluto sigue siendo optimista: lo corrige el punto 3.

**Tests.** `tests/unit/physics/arrayGeometry.test.ts` (5): array recto, círculo con splay
constante, cifras de la auditoría (bisagras 0.539/0.952 m, centros 0.506/1.051 m), paso entre
centros h·cos(Δθ/2) en la dirección del ángulo medio, y la caja inferior del proyecto de referencia
en `buildArrayElements` (z = 2.380 m, y = −1.051 m; antes 2.885 m, 0 m). Snapshot de regresión
(heatmaps) actualizado.

**Límites y pendientes.** El centro acústico se supone en el centro de la cara frontal (los conos
de LF están más atrás; las bases GLL de los fabricantes dan el punto de referencia real). Las
torres siguen como columna recta sin splay. `calculateFrequencyDependentCoupling` (lf/hfCouplingGain)
conserva su propia cadena de bisagras con el signo de profundidad invertido y el oyente reflejado;
es equivalente en módulo, pero conviene que use `computeLineArrayChain`.

## 2. Directividad por elemento (HIGH, `coupling.ts:149-198, 536`)

**Antes.** `calculateFrequencyDependentDirectivity` aplicaba la dispersión vertical nominal de la
guía de HF (5–10°) a todas las frecuencias, escalada por 1/√f con referencia en 2 kHz, y la
horizontal era 80° fija para todos los modelos (`index.ts`: "Asumimos 80°"), escalada igual. Una
caja de 0.35 m a 1 kHz tenía un lóbulo de 14.1° (26.5° a −6 dB) y la cobertura horizontal caía a 40° a
8 kHz y a 28.4° a 16 kHz.

**Después.** Nuevo módulo `utils/physics/elementDirectivity.ts`; `coupling.ts` delega en él y se
elimina `calculateElementDirectivity` (código muerto, otro modelo heurístico sin uso).

- Vertical: línea de altura h, D_v = P(x), x = (k·h_ef/2)·sin θ (Olson 1957; Ureda, JAES 52(5),
  2004). h_ef = min(h, 4/(k·sin(θ_nom/2))): la caja radia como pistón por debajo de c/h; por encima,
  la guía WST mantiene un frente plano sobre ≈ h (Urban, Heil & Bauman, JAES 51(10), 2003), así que
  el sinc de h sigue valiendo hasta que se estrecha al valor de la guía (θ_nom del catálogo); desde
  ahí, directividad constante. La transición es continua (la lectura literal "sinc por debajo de
  c/h, valor de guía por encima" daría un salto de 74° a 10° en c/h para el K2).
- Horizontal: cobertura publicada por el fabricante (−6 dB), constante por encima de la frecuencia
  de control de patrón f_pc y ensanchada ∝ 1/f por debajo (Keele, AES preprint 1038, 1975:
  θ·W·f = 25.4·10³ m·°·Hz). f_pc: el valor publicado; si no, Keele con el ancho publicado; si no,
  la mediana de los publicados (250 Hz). Lóbulo x = 4·|az|/θ_ef.
- Lóbulo común P(x) = sinc(x) para |x| ≤ π/2 y envolvente 1/|x| fuera: continua y derivable en π/2,
  monótona, P(2) = 0.5 (−6.02 dB). Representa el patrón promediado en banda (sin los nulos del
  sinc de una sola frecuencia). Producto separable D_v·D_h con techo de −30 dB (el que ya existía).
- Datos: `HORIZONTAL_DIRECTIVITY_DATA` por id estable con 24 modelos verificados en hojas de datos
  o páginas del fabricante (L-Acoustics K1, K2, K3, Kara II, Kiva II; Meyer Panther, Leopard, LINA;
  d&b GSL8, KSL8, J8, V8, Y8; JBL VTX A12, A8, V25 (datos del V25-II-CS); Adamson E15, S10, CS10;
  RCF HDL 50-A, 30-A, 6-A; EV X1/X2-212/90). Panflex de L-Acoustics: 70°, el preset con el que el
  catálogo da el SPL máximo. Los modelos sin dato usan 90° y 250 Hz (medianas de la tabla) y
  generan el aviso "DIRECTIVIDAD ESTIMADA" en los resultados (structuralWarnings → UI y PDF). La
  tabla está en un módulo aparte, indexada por id, para no tocar las filas del catálogo.
- `buildArrayElements` sale de `index.ts` a `utils/physics/arrayElements.ts` (lo comparten el mapa
  y el trim de torres sin dependencia circular). Cada elemento lleva `elementHeight`,
  `horizontalControlHz` y `group` ('pa-L', 'pa-R', 'pa-C', 'tower-i-j'). De paso: la distancia de
  la torre se convierte de pies a metros como en splEngine/systemEngine (MED `index.ts:298`) y la
  separación entre posiciones de una torre usa 16 m por defecto, como splEngine.

**Números.**

| Caso | Antes | Después |
|---|---|---|
| Caja 0.35 m, 1 kHz, cobertura vertical −6 dB | 26.5° (lóbulo nominal 14.1°) | **77.2°** = 2·asin(4/(k·h)) |
| K2 (h 0.35 m, θ_nom 10°), cobertura vertical −6 dB a 4 / 8 kHz | 11.7° / 7.5° | 17.95° / 10° (constante desde 7.16 kHz) |
| K2 horizontal −6 dB a 1 / 8 / 16 kHz | 113.6° / 40.1° / 28.4° (con 80° fijos) | 70° / 70° / 70° |
| K2 horizontal a 125 Hz | 160.7° | 168° (Keele, f_pc 300 Hz publicado) |
| K2 a 180° en 8 kHz | −20.9 dB | −20.2 dB |
| Keele vs f_pc publicado (K2, J8, Y8, VTX A12, V25-II) | — | 271/300, 289/250, 504/500, 252/250, 231/200 Hz (≤ 20 %) |

**Trim de torres (`calculateTowerGainTrim`).** Ahora suma caja a caja (energía) con los mismos
elementos del mapa y su directividad, a 2 kHz (nueva `coupling.elementsEnergyLevelAtPoint`; antes
cada agrupación era un punto con 10·log10 N, sin directividad). Proyecto de referencia, punto
(−8, 66, 1.7) m: main 123.6 → **120.62 dB** (las cajas bajas, a 36°, apenas llegan a 66 m), torre
sin trim 134.3 → **127.59 dB** (el punto está ~30° bajo el eje de la columna de Kara II: −6…−8 dB).
Trim **−7.65 → −3.97 dB**. Torre (con trim) menos main en línea con la torre: 62 m +2.5, 66 m +3.0,
70 m +3.2, 80 m +1.2, 90 m −0.3 dB (antes +3.0 / +0.6 / −2.8 dB a 66 / 70 / 80 m): la zona de la
torre queda mucho más pareja. Script: `scripts/ronda3b_trim.ts`.

**Heatmap del proyecto de referencia (snapshot, aún pico de datasheet a una frecuencia).** La HF
deja de estrecharse en horizontal: avg 8 kHz 117.6 → 120.4 dB, 16 kHz 111.6 → 116.6 dB (cobertura
68.2 → 85.6 %); 1 kHz 131.6 → 131.4 dB.

**Tests.** `elementDirectivity.test.ts` (15, nuevo): continuidad y derivada de P(x) en π/2, P(2) =
−6.02 dB; caja de 0.35 m a 1 kHz ≥ 60° (77.2°) con −6.02 dB en el borde; sinc exacto a 125 Hz
(−0.23 dB a 90°); K2 17.95° a 4 kHz y 10° desde 7.16 kHz; continuidad en dB con la frecuencia;
K2 −6.02 dB en ±35° de 1 a 16 kHz; ensanchamiento de Keele (168° a 125 Hz); rechazo trasero
−20.2 dB y monotonía; Keele frente a los f_pc publicados; respaldo = medianas de la tabla; ids de la
tabla en el catálogo; aviso para LEO-M; sin aviso en el proyecto de referencia.
`splaySign.test.ts`: el signo se sigue comprobando por simetría; los niveles fijados con el modelo
1/√f (−13.4 y −9.2 dB a 4 kHz; < −3 dB a 1 kHz) pasan al valor analítico de la línea de 0.3 m
(−11.50, −5.61 dB; −0.33 dB a 1 kHz). `gainShading.test.ts` caso 7: −7.65 → −3.97 dB con un
cálculo caja a caja independiente escrito en el propio test. `directivity.test.ts` (propiedades)
pasa sin cambios. Snapshot de regresión: trim de torre −7.6 → −4.0 dB y heatmaps.

**Límites y pendientes.** Aproximación separable a partir de coberturas nominales; lo correcto es
usar balloons medidos (GLL/CLF) por modelo. Rechazo trasero y LF cardioide no modelados más allá
del lóbulo horizontal y el techo de −30 dB. Faltan datos verificados para el resto del catálogo
(Meyer LEO-M y LYON-M, d&b sin V/Y-SUB, Adamson E12, JBL SRX/VRX, puntos fuente). Las torres siguen
sin inclinación (no hay campo de sitio): si en la práctica se inclinan hacia su zona, el trim
recomendado es menor. El trim sigue siendo de banda ancha evaluado a 2 kHz.

## 3. Mapa de cobertura por bandas de 1/3 de octava (HIGH, `coupling.ts:547, 810`; `index.ts:423`)

**Antes.** `calculateHeatmap` sumaba de forma coherente, a UNA frecuencia pura, el SPL de PICO de
banda ancha de cada caja y `calculateBeamformingAnalysis` comparaba ese mapa con el objetivo LEQ.
Dos errores: de dominio (pico de banda ancha contra LEQ, sin factor de cresta, y todo el nivel de
banda ancha asignado a una sola banda) y de método (una frecuencia pura crea nulos y picos que
oscilan hasta 30 dB entre celdas vecinas y que no existen en una banda de programa).

**Después.** Nuevo módulo `utils/physics/bandHeatmap.ts` (`calculateBandHeatmaps`), que ahora
usa el análisis:

1. Para cada banda de 1/3 de octava centrada en f_c (IEC 61260-1), suma compleja de todos los
   elementos (PA y torres, con directividad, delay, ganancia, 1/r, aire ISO 9613-1 y el término de
   público existente) en 5 subfrecuencias f_j = f_c·2^((j + ½)/15 − 1/6), los puntos medios de 5
   tramos logarítmicos iguales de la banda (la central es f_c).
2. Promedio en potencia: |p|²_banda = (1/5)·Σ_j |p(f_j)|² (espaciado logarítmico = ruido rosa).
3. L_banda = 10·log10(|p|²_banda) − C − 10·log10(N_b), con C = 12 dB y N_b = 25.
   - C es el factor de cresta 4 (12 dB) del ruido rosa con que L-Acoustics da su SPL máximo de pico,
     y es también `DEFAULT_CREST_FACTOR_DB` del motor (D1). AES2 usa ruido rosa de 6 dB de cresta
     para potencia y AES75 (M-Noise) una cresta que crece con la frecuencia. Con esos datos, C
     cambia y debería ajustarse por modelo.
   - N_b son las 25 bandas de 63 Hz a 16 kHz entre las que el ruido rosa reparte su energía a partes
     iguales.
4. Objetivo por banda = objetivo LEQ − 10·log10(N_b) (105 dB → 91.0 dB). La cobertura −6 dB se
   cuenta contra ese objetivo. `HeatmapData` gana `levelType: 'band_leq'`, `bandTargetSPL`,
   `crestFactorDb`, `spectrumBands` y `subFrequencies`.

`calculateHeatmap` queda como diagnóstico a frecuencia pura (documentado como pico, no comparable
con LEQ).

Interfaz: el mapa, el corte vertical, la leyenda y la exportación usan el objetivo por banda, y
bajo el título se indica "Estimación · LEQ por banda de 1/3 oct · objetivo por banda …", con un
tooltip que explica el método. En el PDF, la tabla de cobertura compara con el objetivo por banda
y añade una fila con la estimación. `resultIntegrator` usa la cobertura del mapa también cuando
vale 0 % o 100 %; antes, en esos casos caía a una estimación geométrica acotada entre 50 % y 95 %.

**Proyecto de referencia (rejilla 50 × 50, 40 elementos).**

| Banda | Antes: pico a una frecuencia (máx / media / mín / cobertura) | Después: LEQ por banda (máx / media / mín / cobertura vs 91.0 dB) |
|---|---|---|
| 1 kHz | 141.1 / 131.4 / 96.3 dB / 99.9 % | **114.9 / 105.5 / 92.1 dB / 100 %** |
| 2 kHz | 139.9 / 128.7 / 85.8 / 99.9 % | 112.8 / 102.7 / 84.1 / 99.6 % |
| 4 kHz | 138.4 / 125.1 / 87.6 / 99.2 % | 110.6 / 99.1 / 85.2 / 100 % |
| 8 kHz | 134.1 / 120.4 / 80.0 / 98.4 % | 108.6 / 94.7 / 79.7 / 92.9 % |
| 16 kHz | 132.7 / 116.6 / 69.3 / 85.6 % | 106.8 / 90.7 / 67.5 / **31.4 %** |

- El máximo ya no es de 130–141 dB "contra 105 dB". El margen del punto medio sobre el objetivo
  pasa de 26.4 dB a 14.5 dB a 1 kHz: 12 dB de factor de cresta y el resto por el promedio en banda.
- Saltos entre celdas vecinas a 1 kHz: percentil 95, de 13.5 a 3.8 dB; máximo, de 31.5 a 9.7 dB.
  Desaparecen los nulos de frecuencia pura.
- **Por qué la cobertura a 1 kHz sigue en ~100 %.** No es un error: el sistema de referencia
  (24 K2 y 16 Kara II para 30 m) tiene unos 15 dB de margen LEQ. El `systemHeadroom` del motor,
  calculado de forma independiente con splEngine en el punto objetivo, vale 15.6 dB, coherente con
  los 14.5 dB del mapa. Comparar el nivel de banda con el objetivo de banda ancha sin restarle
  10·log10 N_b daría ~50 %, pero mezclaría dominios (14 dB de error en sentido contrario). La
  cobertura sí responde al objetivo: con 120 dB LEQ baja al 91.0 % a 1 kHz. A 16 kHz cae al 31 %
  por la absorción del aire.

**Rendimiento.** La geometría (distancia, ángulos, puerta de público) se calcula una vez por punto y
elemento para todas las bandas; la directividad, una vez por banda (el lóbulo P(x) ya es la
envolvente de banda); el aire α(f_j), una vez por subfrecuencia para toda la rejilla. Antes,
`calculateAtmosphericLossAtFrequency` se evaluaba por elemento, punto y frecuencia. Medido con
`scripts/ronda3b_bench.ts` en el mismo proceso, tras calentar el JIT (mediana de 9):

- Mapa antiguo, 5 frecuencias puras: **340 ms**.
- Mapa por bandas, 5 bandas × 5 subfrecuencias: **250 ms**. Es **0.73 veces** el coste anterior
  con 5 veces más frecuencias evaluadas.
- `calculateBeamformingAnalysis` completo: unos 265–290 ms.

**Tests.** `bandHeatmap.test.ts` (10, nuevo):

- Subfrecuencias de la banda de 1 kHz dentro de los bordes de IEC 61260-1; objetivo por banda 91.02 dB.
- Una fuente en eje frente a la fórmula analítica (aire promediado por subfrecuencia).
- Dos fuentes con nulo en f_c: −13.8 dB en banda frente a < −40 dB a frecuencia pura.
- Dos fuentes con Δ ≫ λ: tienden a la suma de potencias.
- Con 1 subfrecuencia, C = 0 y N_b = 1 coincide con `calculateComplexPressureAtPoint`.
- Proyecto de referencia: 1 kHz máx. 114.9 y media 105.5 dB (antes 141.1 dB); cobertura 100 / 93.0 /
  31.4 % a 1 / 8 / 16 kHz, con la justificación en el test; 91.0 % con objetivo de 120 dB; saltos
  p95 de 3.8 dB frente a 13.5 dB.

Snapshot de regresión (heatmaps) actualizado.

**Límites y pendientes.**

- Espectro rosa ideal, y C y N_b iguales para todos los modelos. Habría que tomar el ancho de banda
  y la cresta de medida de cada hoja de datos.
- No se modela la respuesta en frecuencia propia de cada caja ni los filtros de DSP.
- Sin reflexión de suelo, igual que antes.
- `PhaseCoherenceMap` sigue usando las fases de los contribuyentes en f_c, una métrica heurística.
- Falta un mapa de banda ancha ponderado A/C, la suma de las bandas, que es el que se compara
  directamente con un LEQ medido.

## 4. Mapa del visor 3D con el nivel del motor (MED, `heatmapEngine.ts:28-99`)

**Antes.** `generateHeatmapTexture` (textura de 128 × 128 sobre 120 × 120 m del visor 3D) usaba pesos
inventados: PA 70 + 20·log10 N, subs 115 + 18·log10 N, torres 126 + 20·log10 N, front fill 105 dB
fijos y outfill PA − 6. Las atenuaciones eran a ojo: −20 dB detrás del escenario, −12 en los laterales,
−15 detrás de subs cardioides y −10 detrás de las torres. La distancia de las torres en pies se leía
como metros. En el proyecto de referencia, a 30 m del escenario, el PA quedaba **42.2 dB por debajo**
de las torres (64.9 frente a 107.1 "dB"), así que el mapa "relativo al pico" solo mostraba subs y
torres.

**Después.** Nuevo módulo `utils/physics/systemLevelMap.ts`:

- `createSystemLevelEvaluator(state, env)`. PA y torres: suma de energía caja a caja con los elementos
  de `buildArrayElements` (geometría de cadena, inclinación, directividad del elemento, ganancia
  configurada), 1/r, aire ISO 9613-1 y el término de público de `calculateElementContribution`, a
  2 kHz (`SYSTEM_MAP_TOP_FREQUENCY_HZ` = la frecuencia del trim de torres). Es exactamente
  `coupling.elementsEnergyLevelAtPoint`, con α precalculado. Subs y fills: las fuentes de
  `splEngine.buildSystemSources` con `sourceLevelAtPoint('program')`.
- El entorno sale de `systemMapEnv`, igual que en systemEngine: c de `calculatePhysics` con la
  altitud convertida de pies, y T/HR corregidas por ocupación.
- `computeSystemLeqGrid`: LEQ = programa − 12 dB (`DEFAULT_CREST_FACTOR_DB`), la misma conversión
  que el LEQ entregado de `calculateAcousticAnalysis`.
- `leqCoverageColor`: color por diferencia con el objetivo LEQ del proyecto. Rojo ≥ +6, naranja
  +3…+6, amarillo 0…+3, verde −6…0 (dentro del criterio −6 dB), cian −12…−6, azul −24…−12, y
  transparente por debajo.
- `heatmapEngine.ts` queda como un adaptador de lienzo. La leyenda del visor pasa de "Relativo al
  pico" a "LEQ estimado vs objetivo", con un tooltip que declara la estimación y sus límites.

**Números (proyecto de referencia, LEQ estimado).**

| Punto (x, y) m | Sistema | PA | Torres | Subs |
|---|---|---|---|---|
| (0, 30) | 117.8 | 115.6 | 91.5 | 113.9 |
| (0, 40) FOH | 115.5 | 113.3 | 94.9 | 111.3 |
| (−8, 66) referencia de la torre | 116.8 | 108.6 | 115.6 | 106.7 |
| (0, −10) detrás del escenario | 123.6 | 105.4 | 83.3 | 123.6 |

- El PA domina delante (antes quedaba 42 dB por debajo de las torres) y la torre domina en su zona.
- Detrás del escenario (PA mono, ±30 m), el nivel cae 20.1 dB: es el lóbulo horizontal del K2 a
  180° (−20.2 dB), no los −20 dB fijos de antes.
- Los subs omnidireccionales dominan detrás del escenario: es lo que calcula splEngine (ver límites).

Rendimiento: 147–169 ms por textura de 128 × 128 (16 384 puntos × 40 cajas + subs). El cálculo
antiguo, con 5–8 fuentes puntuales, era casi instantáneo (no se midió). Script:
`scripts/ronda3b_map3d.ts`.

**Tests.** `systemLevelMap.test.ts` (8, nuevo):

- El evaluador coincide (1e-6 dB) con `elementsEnergyLevelAtPoint` + `sourceLevelAtPoint` en
  4 puntos.
- Una caja en eje frente a SPL − 20·log10 r − α·r.
- Duplicar las cajas de un array recto da +3.01 dB en campo lejano (antes +6.02 dB con 20·log10 N).
- Una torre a 196.85 ft da el mismo nivel que a 60 m.
- Proyecto de referencia: PA 115.6 dB y torres 91.5 dB a 30 m; sistema 117.8 dB.
- Caída trasera de 20.1 dB, igual al lóbulo horizontal (20.2 dB).
- Orientación de la malla y conversión a LEQ.
- Umbrales de color.

**Límites y pendientes.**

- Subs y fills son omnidireccionales: el cardioide y el end-fire no están en splEngine. El mapa ya no
  aplica los −15 dB inventados detrás de los subs cardioides. Para recuperarlo con física hay que
  integrar el motor de subwoofers (`subwoofer/`), una vez corregidos sus MED de acoplamiento mutuo y
  de contorno.
- La directividad de las cajas se evalúa a 2 kHz para un nivel de banda ancha.
- Los layouts multizona (arena, thrust, traverse) heredan la geometría simplificada del motor: un hang
  en x = 0 en `buildArrayElements` y fuentes alineadas en splEngine. No coinciden con los arrays
  orientados que dibuja el visor 3D, y hay que dar orientación a los hangs en el motor.
- splEngine modela el front fill como una sola fuente agrupada, sin su separación.
- Sin reflexión de suelo.
