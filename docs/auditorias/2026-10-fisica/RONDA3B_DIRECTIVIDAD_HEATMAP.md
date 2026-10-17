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
