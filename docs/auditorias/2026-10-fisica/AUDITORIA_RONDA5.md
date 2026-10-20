# Auditoría independiente de la ronda 5 de física (2026-10-20)

Alcance: `git diff 18b9caf..HEAD -- utils/ tests/ types.ts` en la rama `claude/affectionate-faraday-gr7n50`
(merges de las ramas ronda5a y ronda5b, 765c0a7 y 37924b2). Informes de los autores:
`RONDA5A_SUBS_TORRES_LOBULOS.md`, `RONDA5B_STI_SUELO_RIGGING.md` y el resumen del `INFORME.md`
(correcciones 40–43 y 5B-1…5B-3).

Método: lectura del diff y reimplementación independiente (Python/numpy, sin importar el código del
producto) de cada fórmula; el motor solo se usó como instrumento de sonda en los puntos 2 y 7
(sensibilidad y coherencia entre módulos). Los scripts están en
`/tmp/claude-0/-home-user/8a971fbe-4f12-5cd9-af15-5a2142d7b486/scratchpad/ronda5-audit/` (fuera del repo).

Estado del repo: `npx vitest run` → **543/543 en verde** (66 archivos); `npx tsc --noEmit` → **0 errores**.

## Veredicto

La física nueva de la ronda 5 es **correcta dentro de sus supuestos declarados** y la verifiqué
numéricamente punto por punto: la convención de fase y la polaridad de los subs, los niveles delante y
detrás, el trim de torres, el criterio de lóbulos de rejilla, el STI, las clases de Nord2000 y la estática
del array coinciden con mi reimplementación a < 0.01 dB / 1e-6. **No encontré ningún error de signo ni
ninguna doble cuenta** en la suma del sistema.

Sí queda un **ALTO de coherencia entre módulos** que deja a medias la corrección 37924b2 (delay del end-fire).
El motor ahora recomienda «retrasar el main 46 ms» en el proyecto de referencia en modo end-fire, pero
ese retardo no se suma a los delays de las torres ni del front fill, y el preset del procesador lo
ignora. Hay además un **MEDIO de modelo** (CSA 8 + 4 de monopolos sin equilibrar la amplitud de las
filas) y siete **BAJOS**. Ninguno cambia el snapshot del proyecto de referencia, que usa subs en modo omni.

## Tabla de hallazgos

| # | Sev. | Archivo:línea | Actual | Correcto / propuesto | Evidencia numérica | Referencia |
|---|---|---|---|---|---|---|
| A1 | **ALTO** | `utils/systemEngine.ts:134-180` (torres), `:88-109` (front fill); `utils/physics/unifiedAnalysis/resultIntegrator.ts:534,559` (preset); `components/ResultsVisualizer.tsx:870` | En end-fire, `subMainAlignment.mainDelayMs` (= (N−1)·d/c menos la geometría) solo se muestra como texto. Los delays de torre y front fill siguen referidos al main **sin** ese retardo, y el preset pone main 0 ms y subs `subAlignmentDelay` = 0 | Todo delay referido al main debe sumar el retardo electrónico del main: `delay_torre = t_PA + τ_main + precedencia − t_torre`; front fill igual; preset `main-pa.delay = mainDelayMs` | Referencia con `subArrayMode: 'end-fire'`: Δt = −46.040 ms (mío −46.040) → «retrasar el main 46.04 ms». Torre «Delay 1» = 185.82 ms (no cambia). Si el usuario aplica las dos cifras, en el punto del delay (66 m) la torre llega **31.0 ms ANTES** que el main (+15 − 46.04): la precedencia se invierte y la localización salta a la torre. El preset deja los subs **46 ms tarde** en FOH, justo el error que 37924b2 quería corregir | Haas, JAES 20(2) 1972 (la 2.ª llegada debe ir 5–30 ms detrás); geometría de 37924b2 |
| M1 | **MEDIO** | `utils/physics/subwoofer/subArrayLayout.ts:43,111`; `utils/physics/subwoofer/arrayModes.ts:341` (ahora en `splEngine`) | CSA = ⌈0.6·N⌉ monopolos delante y el resto detrás, a 0 dB. El rechazo queda limitado por el desbalance \|N_f − N_r\| | Filas equilibradas en amplitud, N_f·g_f = N_r·g_r (p. ej. trasera +20·log10(N_f/N_r) = +6.02 dB con 8 + 4), que es lo que hace el preset de la caja trasera de un cardioide comercial, con el rechazo teórico acotado por una tolerancia declarada; o bien modelar la directividad de la caja trasera | 63 Hz, 8 + 4 a 0 dB: rechazo de 9.43 dB en campo lejano y 10.23 dB a 30 m del centro. Con la trasera a +6.02 dB: 57.3 dB / 21.1 dB. Con 6 + 6: 68.1 / 31.9 dB. LAeq de programa en (0, −30): **102.22 → 96.75 dB(A)** con filas equilibradas; delante 109.72 → 111.80 dB(A). El informe 5A dice «el rechazo real puede ser algo mayor», pero la diferencia es de 5 a 20 dB | Superposición de monopolos (Kinsler §7.3–7.4); AF(180°) = \|N_f g_f − N_r g_r\| |
| B1 | BAJO | `utils/physics/index.ts:674-685` | La respuesta al impulso usa `targetDistance − subDistance` y no resta `endFireDepthM` | `subHorizontal = targetDistance − (subDistance − endFireDepthM(state))` | En end-fire 12 el pico del sub se dibuja a 87.3 ms, cuando (sin delays) llega a ≈ 135.2 ms (46.5 m / c). El gráfico contradice la tarjeta de alineación | 37924b2 |
| B2 | BAJO | `utils/physics/alignment.ts:295-296` (comentario «CSA … sin cambio») | La alineación sub↔main del CSA toma la fila frontal como centro acústico | Usar la fase de H(f_c) = Σ s_i g_i e^{−j(k r_i + ω τ_i)} del arreglo, o declarar el residuo | CSA 8 + 4 (d = 1.5 m): fase frontal respecto de la fila frontal de **−22.2° a 80 Hz** (0.77 ms) y −28.9° a 100 Hz. Pérdida de suma en f_c: 10·log10((2 + 2·cos 22°)/4) = **−0.33 dB** | — |
| B3 | BAJO | `RONDA5A_*.md` §1 y `tests/unit/physics/subArraySplEngine.test.ts:198` («rechazo 18.3 dB … a 30 m») | El «rechazo a 30 m» se mide a ±30 m de la caja FRONTAL. En end-fire el punto trasero queda a 13.5 m de la caja trasera | Rotularlo como «diferencia de nivel delante/detrás a ±30 m de la línea de subs» o medir a igual distancia del centro del arreglo | Banda de 63 Hz: a ±30 m de y = 0: 18.25 dB (reproducido). A ±30 m del centro: **24.30 dB**. En campo lejano: **25.34 dB**. En el CSA: 9.82 / 10.23 / 9.43 dB | — |
| B4 | BAJO | `utils/physics/lineArraySampling.ts:120-135` | Todo `line_array_*` del catálogo hereda ARF = 0.8 («sin lóbulos, ESTIMACIÓN»), incluidas columnas y sistemas portátiles sin guía WST | Tipo o lista aparte para columnas (`ld-systems.maui-44-g2`, `gemini.wrx-843-column`, `fbt.vertus-cs-1000-system`, `bose.l1-pro32`) con `compliance: 'unknown'` o ARF 0 | Sonda: MAUI 44 G2 y WRX-843 (Column) → `none (assumed)` con h = 0.25 m por defecto. El aviso desaparece sin dato que lo respalde | Urban, Heil & Bauman, JAES 51(10) 2003 (el ARF es de la guía de onda, no del tipo de caja) |
| B5 | BAJO | `utils/physics/rigging.ts:707-709`; `utils/pdfGenerator.ts:47-48` | Solo se avisa del eslabón TRASERO en compresión. La compresión del pasador FRONTAL (`frontPinVerticalKg < 0`) no se rotula: el PDF y la UI dan solo el módulo | Rotular «pasador en compresión» cuando `frontPinVerticalKg < 0` y añadirlo a los avisos (el herraje frontal debe admitirla) | 12 × K2: pasador frontal en compresión en los eslabones **0 a 8** (11 en total). Bumper–caja 1: −272.3 kg verticales; el PDF imprime «pasador 137 kg/lado» sin el signo | Beer & Johnston, *Statics* cap. 4 |
| B6 | BAJO (por verificar) | `utils/physics/groundReflection.ts:152,158` | Césped = D (200) y «Concreto/Asfalto» = H (200 000) | Valores A–H correctos. A mi recuerdo, CNOSSOS-EU Tabla 2.5.a describe la clase C (80) como «turf, grass, loose soil» y la G (20 000) como «most normal asphalt, concrete», con H para «dense asphalt, concrete, water». Contrastar la redacción y valorar C para césped suelto y G para asfalto común | Sensibilidad del autor a 30 m: primer nulo D −11.34 dB frente a C −7.97 dB, y H −32.37 frente a G −29.57 dB | CNOSSOS-EU, Dir. (UE) 2015/996, Anexo II (no accesible desde el entorno) |
| B7 | BAJO | `utils/physics/index.ts:1035-1047` frente a `constants.ts:8` | El rigging usa `heightFront` = 0.354 m y la acústica `elementHeight` = 0.35 m para la misma cadena de K2 | Una sola altura por modelo (la de la hoja técnica) | Diferencia acumulada en la caja 12: 4.4 cm. Efecto < 0.5 % en el CdG y despreciable en los motores. Son dos fuentes de verdad | — |

### Corrección propuesta para A1 (boceto)

```ts
// systemEngine.ts — retardo electrónico del bus del main (0 si son los subs los que se retrasan)
const mainBusDelayMs = subMainAlignment.mainDelayMs;
// front fill (l. 109):  delayTime: delayMs + mainBusDelayMs + (currentState.precedenceMs || 0)
// torres (l. 180):      delayTime: delayTime + mainBusDelayMs
// resultIntegrator.ts (l. 534):  delay: calcResult.subMainAlignment?.mainDelayMs ?? 0
```

Test: en la referencia con `subArrayMode: 'end-fire'`, «Delay 1» = 185.82 + 46.04 = **231.86 ms**, preset del
main = 46.04 ms y del sub = 0 ms. Además, en el punto (0, 66, 1.7) la llegada de la torre menos la del main
debe ser +15 ms. Con omni o CSA en la referencia `mainDelayMs` = 0, así que el snapshot no cambia. El mismo
defecto existía antes en omni cuando `mainDelayMs > 0`; 37924b2 lo vuelve sistemático: (N−1)·d/c, 47.97 ms
con 12 cajas.

## Lo que verifiqué como correcto (con la diferencia medida)

**1. Subs cardioide y end-fire en `splEngine`** (`subs.py`, monopolos, ISO 9613-1, A de IEC 61672, 5 y 200
subfrecuencias).
- Convención e^{+jωt}: fase k·(r_i + c·τ_i) e^{−j·}, polaridad como signo de la amplitud y |·| en `'peak'`.
  Correcta. La fila trasera del CSA va invertida con d/c y el end-fire lleva i·d/c con i = 0 la caja más
  trasera. Hacia +y todas suman en fase: la fase relativa a la caja trasera sin retardo es 0 (5·10⁻¹⁵ rad).
- Niveles de programa (Z/A) a (0, ±30, 1.7):

  | Caso | Autor | Mío | Diferencia |
  |---|---|---|---|
  | omni | 136.02 / 110.63 | 136.02 / 110.63 | 0 |
  | CSA, delante | 109.73 dB(A) | 109.723 | 0.007 |
  | CSA, detrás | 102.22 dB(A) | 102.218 | 0.002 |
  | end-fire, delante | 110.51 dB(A) | 110.511 | 0.001 |
  | end-fire, detrás | 101.81 dB(A) | 101.804 | 0.006 |

  La diferencia viene de los polos de A redondeados en mi script.
- Rechazo por banda: idéntico a 0.01 dB en las 6 bandas (CSA 7.60…9.82…5.48; end-fire 15.29…18.25…6.54).
  Error de las 5 subfrecuencias frente a 200: ≤ 0.12 dB, salvo la banda de 99 Hz del end-fire (0.50 dB).

**2. Trim de torres** (`tower_column.py`, `tower_laeq.py`; sonda `tower_probe.ts`).
- Trim reproducido: **+1.373 dB** (main 109.88, torre 111.51 dB(A), Δ = +3).
- LAeq independiente de la posición de torre cercana: **111.301 dB(A) = motor 111.301** (diferencia
  < 0.001 dB). Con las dos posiciones el motor da 111.507.
- «8 dB por debajo de la energía»: coherente − energía a 2 kHz = **−8.26 dB** con 5 subfrecuencias y −8.16
  con 200 (el autor da −8.2). En LAeq de banda ancha, −3.7 dB.
- ¿Es físico? Sí. El punto (6 m delante, 2.6 m bajo la caja inferior) cae fuera de la proyección vertical
  de una columna de 2 m y dentro de su zona de Fresnel (11.6 m a 2 kHz). Ahí la línea coherente radia muy
  por debajo de N cajas incoherentes. El perfil lo confirma: con el trim, torre − main = **+2.6 a +4.2
  dB(A)** entre 63 y 100 m. El trim del punto representa toda la zona y no es un artefacto de un lóbulo
  secundario.
- Mismo punto y mismo Δ: profundidad de `calculateTowerDelayMs` (66 m; no depende del viento), x de la
  posición más centrada (−8 m) y `towerLevelOffsetDb(15) = 3` en el trim y en `splAtTarget`. El delay se
  calcula en x = 0 con el PA en x = 0 (modelo 2D), una diferencia de camino de < 0.1 ms.
- Límite (declarado, no hallazgo): el trim depende mucho de la inclinación de la torre, que no se modela.
  Sonda: 0° → +1.37 dB, 10° → −1.24 dB, 20° → −6.68 dB. Hace falta el campo de sitio de torres.

**3. Lóbulos de rejilla.**
- L_GL = 20·log10|sinc(m·ARF)|: −12.620 (0.8), −8.686 (0.7), −5.942 (0.6), −3.922 (0.5), −14.461 (m = 2,
  0.8) y −2.420 (0.4). c/(2s) = 491.4 Hz y c/s = 982.8 Hz con s = 0.35 m. Todo idéntico.
- El K2 pasa a `none` por la razón correcta: es un elemento WST declarado, con frente plano y ARF ≥ 0.8. El
  c/h de fuentes puntuales queda solo como dato geométrico y no se muestra en la UI. Las fuentes puntuales
  apiladas siguen en CRÍTICO (DZR315: 1147 Hz). El caso que se oculta es el de las columnas (B4).

**4. STI** (`sti.py`, escrito desde las fórmulas de IEC 60268-16 ed. 4 / Houtgast-Steeneken).
- Coinciden a 1e-6: difuso T = 0.5/1/2/4 s → 0.736085 / 0.588219 / 0.437127 / 0.303309; T = 2 s con SNR
  20 dB y q = 0/1/4 → 0.433661 / 0.592212 / 0.753231. Además Σα − Σβ = 1.000 y la suma A del espectro de
  voz da 0.054 dB.
- amdB con la banda k−1 y −10 dB constante desde 100 dB: **de acuerdo**. Es la banda enmascaradora (Strutt
  describe la pendiente de IEC 60268-16 como función del nivel «de la banda inferior») y el tramo es
  continuo (−9.8 dB a 99.99 dB). Impacto: voz 70 / ruido 60 → 0.825 (k−1) frente a 0.830 (k, pyrato); voz
  105 dB(A) → 0.724 (k−1, −10) frente a 0.698 (pyrato). Aplicar el `L − 10` de pyrato con k−1 daría 0.496,
  absurdo a nivel de concierto: no adoptarlo es correcto.

**5. Nord2000.** Los valores A–H (12.5, 31.5, 80, 200, 500, 2000, 20 000 y 200 000 kPa·s/m²) son
correctos. Kozeny–Carman para la arena da 203.6 kPa·s/m² (autor ≈ 204). Solo queda la redacción de las
clases (B6).

**6. Rigging** (`rigging.py`, polígonos con matrices de rotación y momentos 2D).
- Caso a mano: CdG (−0.265466, −0.376775), motores 46.907 / 53.093 kg, eslabón 0 trasero 53.093 y pasador
  46.907, eslabón 1 trasero 28.093 y pasador 22.860 (vertical 22.334). Exactos.
- 12 × K2: CdG (−0.48615, −1.74771) m, pickpoint 0.4862 m, **motores 575.78 / 392.22 kg**, eslabón
  bumper–caja 1 trasero **1112.49 kg** y pasador 273.01 kg (vertical −272.32), eslabón 11–12 trasero 46.52
  y pasador 42.37 kg. Exactos.
- Signo y física del pasador en compresión: correctos. Con momentos respecto del pasador,
  T = W_b·(H_y − Y_b)/d_r. Cuando el CdG del conjunto inferior queda detrás del eslabón trasero (0.53 m
  frente a d_r = 0.40 m), T > W_b y la componente vertical del pasador, W_b − T·cos θ, es negativa: el
  pasador empuja (efecto palanca). Lo que falta es rotularlo (B5).

**7. Delay sub↔main del end-fire (37924b2).**
- Δt end-fire en la referencia: −46.040 ms (mío −46.040); omni y CSA: +1.911 ms (mío +1.911). El centro
  equivalente (N−1)·d detrás de la caja frontal es exacto en el eje (todas las llegadas iguales) y coherente
  con los retardos i·d/c y las posiciones que `splEngine` aplica a cada caja (misma fuente,
  `buildConfiguredSubArray`, el mismo paso de 1.5 m y la misma c).
- Signo: el sub retrocede, crece su camino y Δt baja (menos delay de subs o más del main). Es el correcto.
- Doble cuenta: no hay. `subDelayMs` y `mainDelayMs` no entran en ninguna suma de nivel: `splEngine`,
  `systemLevelMap` y `systemLevelMetrics` suman en energía entre agrupaciones, y `heatmapEngine` no usa
  delays de subs. Los únicos consumidores son la tarjeta, el PDF y el preset. Ahí está la incoherencia A1;
  la del gráfico de impulso es B1.

## Fuera del alcance (anterior a la ronda 5, solo para el registro)

- `utils/physics/subwoofer/index.ts:150-235`: el motor de subgraves coloca la fila frontal en y = 0 sin
  `subDistance` (splEngine sí la desplaza). Su `crossoverAnalysis` usa esa posición.
- `utils/physics/index.ts:374`: `maxSubSPL = spl + 20·log10(N)` ignora el modo. Con un CSA 8 + 4 a 80 Hz la
  ganancia frontal es 20.0 dB y no 21.6.
- `subArrayStats`, `appStateAdapter`, DXF y `SubPolarPlot` con disposiciones distintas: ya señalado por
  el autor.

## Fuentes consultadas en línea

- [Strutt Help — Auditory Masking (Arup)](https://strutt.arup.com/help/Electroacoustics/AuditoryMasking.htm):
  extracto del buscador. La pendiente de enmascaramiento de IEC 60268-16 depende del nivel de la banda
  inferior. La página no se pudo abrir desde el entorno.
- No se pudieron leer IEC 60268-16, CNOSSOS-EU ni Nord2000 (la red del entorno las bloquea). B6 queda
  marcado «por verificar».
