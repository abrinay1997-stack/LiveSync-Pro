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
