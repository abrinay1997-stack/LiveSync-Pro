# Ronda 3C — acústica de sala, atmósfera y subgraves (hallazgos MED)

Fecha: 2026-10-17. Base: `INFORME.md` de esta carpeta (auditoría del 16-oct), filas MED de STI,
modos, atmósfera, subgraves y aviso de Olson. Cada corrección va en su propio commit con su test.
Scripts reproducibles en `scripts/ronda3c_*.ts` (`npx tsx docs/auditorias/2026-10-fisica/scripts/<archivo>`).

| # | Hallazgo (fila del informe) | Antes → después | Test |
|---|---|---|---|
| 1 | STI solo de campo difuso, sin β, SNR fijo 20 dB | T = 2 s en r = Dc: 0.43 → 0.592; referencia 1.00 → 0.72 (§1) | `sti.test.ts` (+12) |
| 2 | Índices de modos ≤ 4, sin frecuencia de Schroeder | 30×20×10 m: 124 → 5566 modos ≤ 200 Hz; análisis y aviso de cruce solo bajo f_S (§2) | `roomModes.test.ts` (6) |
| 3 | c += w·cos(dir) en todos los trayectos; humedad corta; rumbo de la API sin convertir | 35 °C/80 %: 352.38 → 354.48 m/s (Cramer); viento por trayecto, nulo en interior; azimut del escenario (§3) | `soundSpeedWind.test.ts` (16) |
| 4 | Acoplamiento mutuo extra (+3.5 dB), pared a < λ/4 = +6 dB, +6 dB de suelo sobre datos de semiespacio | pared trasera 1.07 m a 80 Hz: +10.0 → −39.2 dB (nulo SBIR); 12 subs omni: −6.57 dB (§4) | `subwooferBoundaries.test.ts` (13) |
| 5 | Sinc de Olson de línea recta aplicado a un J-array (falso "41 dB HF loss") | referencia 40.1 (41.4 antes de Cramer) → 0.1 dB, sin aviso de 15 a 35 m (§5) | `curvedArrayHf.test.ts` (7) |

---

## 1. STI con campo directo, SNR por banda, enmascaramiento y redundancia β

**Referencia.** IEC 60268-16:2011 (ed. 4), método indirecto, Anexo A; Houtgast, Steeneken & Plomp,
Acustica 46 (1980); Schroeder, JASA 69(3) (1981); Kuttruff, *Room Acoustics*, 5ª ed., ec. 5.40 (Dc).

```
m_k(F) = |q_k + 1/(1 + j·2πF·T_k/13.8)| / (1 + q_k) · [1 + 10^(−SNR_k/10)]⁻¹
q_k    = Q·A_k/(16π·r²) = (Dc_k/r)²,   A_k = 0.161·V/T_k   (Dc_k = 0.057·√(Q·V/T_k))
m'_k   = m_k · I_k / (I_k + I_am,k + I_rt,k)       (enmascaramiento de la banda k−1 y umbral)
TI     = (clip(10·log10(m'/(1−m')), ±15) + 15)/30,  MTI_k = media en las 14 F
STI    = Σ α_k·MTI_k − Σ β_k·√(MTI_k·MTI_k+1)       (voz masculina)
```

**Qué cambió.**
- `acoustics.ts`: `modulationTransferFactor` (campo directo + reverberante + ruido),
  `calculateSTIDetailed` (SNR por banda, enmascaramiento dependiente del nivel y umbral absoluto
  cuando hay niveles absolutos, redundancia β), `calculateSystemSTI` (oyente del sistema: espectro
  de voz normalizado escalado al nivel de operación, ruido de fondo explícito, q por banda con T de
  `calculateRT60ByBand`, campo libre en exterior). `calculateSTI(rt60, snr, rt60ByBand)` se conserva
  como caso de campo difuso (q = 0) para `roomEQ.ts` y `advancedAnalysis.ts`; con T uniforme da lo
  mismo que antes porque Σα − Σβ = 1.
- `calculateRoomAcoustics` devuelve también `directivityQ` y `volume`.
- `index.ts` (~716): el STI usa `calculateSystemSTI` con voz = min(LEQ objetivo, LEQ que el sistema
  entrega en el punto objetivo), distancia real hang→oyente (con la semiapertura estéreo) y ruido =
  `AppState.backgroundNoiseDbA` o `DEFAULT_BACKGROUND_NOISE_DBA` (35 dB(A) interior, 45 dB(A)
  exterior/carpa, **supuesto editable**). Nuevo `AcousticAnalysis.stiDetails` con los supuestos.
- UI: campo "Ruido de Fondo (dB(A)) · STI" en Recinto; la tarjeta del STI y el PDF indican
  "Estimación IEC 60268-16 · voz X dB(A) · ruido Y dB(A) (supuesto)". La interpretación del PDF
  usa la escala de ISO 9921 (antes STI > 0.6 se rotulaba "EXCELENTE"; es "BUENO").

**Antes → después (verificado con una implementación independiente en Python, misma norma,
código distinto).**

| Caso | Antes | Después |
|---|---|---|
| T = 2 s, SNR 20 dB, r = Dc (q = 1) | 0.43 (campo difuso) | **0.592** (r = Dc/2: 0.753) |
| T = 0.5 / 1 / 4 s, r = Dc | 0.73 / 0.58 / 0.30 | 0.785 / 0.681 / 0.537 |
| Campo libre, voz 70 dB(A), ruido 60 dB(A) | — (el motor no lo admitía) | **0.825** |
| Campo libre, voz 105 dB(A), ruido 45 dB(A) | 1.00 | **0.724** (enmascaramiento ascendente; MTI 1 kHz 0.633) |
| Sala V = 6000 m³, Q = 10, T(f) 2.0…0.9 s, voz 75 / ruido 45 dB(A), r = 5/10/20/40 m | — | 0.830 / 0.681 / 0.572 / 0.531 |
| Proyecto de referencia (exterior) | **1.00** (SNR fijo 20 dB, sin campo directo) | **0.72** |
| Proyecto de referencia en interior, 100 % de ocupación (T_mid 1.29 s, Dc 11.5 m, r = 30.9 m) | 0.52 | 0.46 (q₁ₖ = 0.147; enmascaramiento a 105 dB(A); T125 = 4.5 s) |

Snapshot de regresión: `sti` 1 → 0.72 (único cambio).

**Comprobación independiente (Python 3, sin dependencias, `scripts/ronda3c_sti_ref.py`):** misma ecuación implementada desde
cero con `complex` para |q + 1/(1+jx)|; resultados idénticos a 4 decimales en todos los casos de la
tabla (los valores esperados de los tests salen de ahí). Comprobaciones de consistencia de las
tablas (en los tests): Σα − Σβ = 1; amdB continuo en 63 dB (−33.5) y 67 dB (−26.3), salto de 0.2 dB
en 100 dB; el espectro de voz normalizado suma 0.05 dB(A) con la ponderación A de IEC 61672-1.

**Límites y pendientes.**
- Las tablas (α/β, espectro de voz, enmascaramiento, umbral) se transcribieron de IEC 60268-16:2011
  sin acceso al texto oficial desde el entorno (la descarga de la norma y de sus vistas previas está
  bloqueada por la red); sus comprobaciones internas cuadran, pero falta cotejar la numeración de
  tablas.
- Ruido de fondo con el espectro de la voz (ruido de conversación): SNR igual en todas las bandas.
  Un ruido de ventilación real tiene más graves. Falta un selector de espectro (NR/NC).
- El ruido por defecto es un supuesto (35/45 dB(A)); con público conversando debe indicarse (60–75
  dB(A)). A niveles de concierto domina el enmascaramiento y el valor apenas influye.
- Fuente única equivalente (Q global, la de `calculateRoomAcoustics`, todavía 36000/(H·V), fila LOW
  del informe), sin ecos discretos ni directividad por banda; las torres de delay no entran en el STI.
- La voz se evalúa al nivel de operación (LEQ objetivo). Con el enmascaramiento de la ed. 4, a
  105 dB(A) el STI en campo libre no pasa de ~0.72: es el comportamiento de la norma, no un defecto.

---

## 2. Modos de sala sin truncar y frecuencia de Schroeder

**Referencia.** Rayleigh, f = (c/2)·√((p/L)² + (q/W)² + (r/H)²) (Kuttruff, *Room Acoustics*, 5ª ed.,
ec. 3.13); conteo asintótico de Weyl–Bolt N(f) ≈ (4π/3)V(f/c)³ + (π/4)S(f/c)² + (L_t/8)(f/c)
(ec. 3.15–3.16); f_S = 2000·√(T/V) (Schroeder & Kuttruff, JASA 34, 1962; ec. 3.43); ancho de banda
de media potencia de un modo B = 6.91/(π·T) ≈ 2.2/T (§3.3).

**Qué cambió (`acoustics.ts`).**
- `calculateRoomModes(L, W, H, f_max, c)`: cada índice recorre 0…⌊2·L_i·f_max/c⌋ (antes 0…4).
- `countRoomModes` (conteo exacto sin almacenar, O(p·q)), `weylModeCount`, `modalBandwidthHz`.
- `analyzeRoomModes(state, f_c)`: f_S con T de la banda de 125 Hz (o la medida en campo, misma
  convención que `roomEQ.ts`); lista de modos solo hasta min(200 Hz, f_S); aviso de cruce solo si
  f_c ≤ f_S y un modo **axial** tiene su pico a menos de B/2 de f_c (responde a menos de 3 dB de su
  máximo). Antes: cualquier modo a ±5 Hz, también en el régimen estadístico; con la lista completa
  ese criterio saltaría siempre (densidad modal de 14 modos/Hz a 80 Hz en la sala de referencia).
- `index.ts` (~632, bloque de interior): usa `analyzeRoomModes`; nuevo
  `AcousticAnalysis.roomModeAnalysis` (f_S, límite, B, conteo exacto y de Weyl). La tabla de modos
  de la UI y el PDF muestran f_S y el conteo; el resaltado del cruce usa el mismo criterio.
- Pesos de energía 4 : 2 : 1 (axial/tangencial/oblicuo) documentados (Morse & Bolt 1944).

**Antes → después.**

| Caso | Antes | Después |
|---|---|---|
| 30×20×10 m, modos ≤ 200 Hz | 124 (máx. 80 Hz) | **5566** (68 axiales, 1099 tangenciales, 4399 oblicuos; máx. 199.84 Hz). Weyl–Bolt: 5587.5 (−0.4 %) |
| 10×8×4 m, modos ≤ 200 Hz | — | 353 (Weyl 353.3) |
| Sala de referencia llena (T125 = 4.5 s) | 124 modos listados, aviso si f_c a ±5 Hz | f_S = 54.9 Hz, 155 modos listados, sin aviso a 80 Hz (régimen estadístico) |
| Sala de referencia vacía (hormigón, T125 = 31.6 s) | aviso a ±5 Hz con índices ≤ 4 | f_S = 145 Hz, 2222 modos; aviso: 80 Hz cae en ±0.035 Hz del axial L(14) = 80.03 Hz; a 82 Hz no hay aviso |
| Notches del Room EQ (sala de referencia) | 22.9 / 25.7 / 34.3 Hz | 22.9 / 25.7 / **28.6** Hz (aparece el axial L(5), antes truncado) |

El snapshot de regresión no cambia (el proyecto de referencia es exterior).
Comprobación independiente: `scripts/ronda3c_modes_ref.py` (bucle triple en Python, mismo resultado:
5566 y 353).

**Límites y pendientes.**
- Paredes rígidas y sala rectangular (sin impedancia de contorno ni geometría real); c = 343 m/s fijo
  para el análisis modal (la desviación por temperatura es < 2 % en frecuencia).
- f_S usa T de 125 Hz; con T muy largo (sala de hormigón vacía, 31.6 s, un valor ya señalado como
  irreal en los pendientes de RT60) f_S sube hasta 145 Hz.
- El aviso de cruce solo mira modos axiales; los tangenciales (−3 dB) no se avisan.

---

## 3. Velocidad del sonido de Cramer y viento por trayecto

**Referencias.** O. Cramer, JASA 93(5):2510–2516 (1993), ec. (15) y Tabla III; fracción molar de
vapor con p_sv y factor de realce de Davis, *Metrologia* 29 (1992) (Giacomo 1982). Celeridad efectiva
c_eff = c + v·û: Ostashev & Wilson, *Acoustics in Moving Inhomogeneous Media*, 2ª ed. (2015);
Salomons, *Computational Atmospheric Acoustics* (2001).

**Qué cambió.**
- `atmospheric.ts`: `speedOfSoundCramer(t, HR, p, xCO2 = 400 ppm)`, `waterVapourMoleFraction`,
  `windVectorStage` / `stageWindVector` (vector de viento en ejes del escenario, nulo en interior),
  `effectiveSoundSpeed` y `travelTimeMs` (c + v·û por trayecto), `meteorologicalToStageWindDirection`
  (θ = rumbo_desde + 180° − azimut del escenario) y `DEFAULT_STAGE_AZIMUTH_DEG = 0` (supuesto: PA
  hacia el norte).
- `helpers.calculatePhysics(..., venueType)`: `speedOfSound` = Cramer en aire en reposo (con la
  presión por altitud) y `wind` = vector por trayecto. Ya no se suma w·cos(dir) a la c global.
- El viento se aplica por trayecto en: delays de torre (`delays.calculateTowerDelayMs`, parámetro
  `wind`; lo pasan `systemEngine` y `splEngine.buildSystemSources`), alineación sub↔main
  (`calculateSubMainArrivalAlignment`) y drift térmico (`calculateTemporalDrift`, mismo viento en
  prueba y show).
- `AppState.stageAzimuthDeg` (nuevo, opcional) y `AppState.windFromBearingDeg` (rumbo de la API).
  "Detectar Clima" guarda el rumbo meteorológico y escribe `windDirection` ya convertido; cambiar el
  azimut lo recalcula; editar la dirección a mano descarta el rumbo de la API. El selector de 4
  valores pasa a un campo numérico (la API da cualquier ángulo) con la convención explicada.
- Convención documentada: `windDirection` = dirección HACIA la que sopla, horario en planta desde
  el eje escenario→público (0° a favor, 90° hacia +x, 180° en contra). Es la que ya usaban la flecha
  del visor 3D y los avisos de viento de `index.ts`.

**Antes → después.**

| Caso | Antes | Después |
|---|---|---|
| c a 35 °C / 80 % HR | 352.38 m/s | **354.48 m/s** (−2.11 m/s → 1.69 ms cada 100 m) |
| c a 20 °C / 50 % HR (proyecto de referencia) | 343.51 m/s | 343.99 m/s |
| c a 0 °C, seco, 314 ppm (control) | 331.32 m/s | 331.45 m/s (a0 = 331.5024 más los términos de presión y CO2) |
| Trayecto perpendicular al viento (8 m/s) | ±8 m/s según `cos(dir)` | sin corrección |
| Torre a 60 m (PA 6 m, torre 8 m, ref. 72 m), 5 m/s en contra | se restaban 5 m/s a todo | +2.59 ms (PA→ref +3.11 ms, torre→ref +0.52 ms con û de cada trayecto) |
| Interior con 12 m/s de viento | delays cambiaban | delays idénticos a viento 0 |
| API: viento del norte, escenario mirando al norte | `windDirection` = 0° (a favor, signo opuesto) | 180° (en contra) |

Snapshot de regresión (solo por c = 343.99 m/s): delay de torre 186.05 → 185.82 ms; fase sub/main
55.1° → 55.0°; `hfCouplingGain` 12.1 → 12.0 dB; penalización de Olson 41.4 → 40.1 dB; estadísticas de
los heatmaps de una sola frecuencia (mín./máx. de nulos, ±0.5 % de cobertura), que son sensibles a
la longitud de onda (hallazgo HIGH del heatmap por bandas, ya tratado en otra ronda).
Comprobación independiente: `scripts/ronda3c_cramer_ref.py`.

**Límites y pendientes.**
- Cramer declara validez en 0–30 °C; a 35 °C se extrapola (el término dominante es el de vapor, bien
  condicionado; error esperado muy inferior a la diferencia corregida de 2.1 m/s).
- Viento uniforme: sin perfil vertical (la refracción por gradiente de viento o temperatura sigue en
  el módulo de refracción, fila LOW del informe).
- **Pendiente para los dueños de `coupling.ts` / `index.ts` ~307:** los delays de torre del
  beamforming (`buildArrayElements`) llaman a `calculateTowerDelayMs` sin `wind`, así que con viento
  usan aire en calma mientras la tabla de delays lo incluye. Basta pasar `wind: stageWindVector(state)`.
  `advancedAnalysis.ts:305` igual. Con viento 0 (proyecto de referencia) coinciden.
- El front fill de `systemEngine` (3 m) sigue sin viento (efecto < 0.05 ms).
- Semi-exterior (carpa) aplica el viento completo: sin datos de apantallamiento.

---

## 4. Subgraves: contornos como fuentes imagen, sin doble conteo

**Referencias.** Allison, "The influence of room boundaries on loudspeaker power output", JAES
22(5):314–320 (1974); Waterhouse, JASA 30(1):4–13 (1958); Allen & Berkley, "Image method for
efficiently simulating small-room acoustics", JASA 65(4):943–950 (1979); Beranek & Mellow,
*Acoustics: Sound Fields and Transducers* (2012), cap. 13 (impedancia de radiación mutua).

**Qué cambió (`subwoofer/subwooferPhysics.ts`, `subwoofer/index.ts`, `subwoofer/types.ts`, `types.ts`).**
- `calculateSubwooferPressureContribution`: p = A₁·Σ_i e^{−j2πf(r_i/c+τ)}/r_i sobre la fuente y sus
  imágenes (`boundaryImageSources`: suelo siempre, pared trasera y lateral si se indican; 2^n imágenes
  para n planos perpendiculares; reflexión rígida R = 1; un plano se ignora si el observador queda
  fuera del recinto). A₁ sale del nivel de **campo libre**: SPL_datasheet − 6.02 dB si el dato es de
  semiespacio. Ya no se suman `couplingGain` ni el factor mutuo.
- `calculateMutualCoupling` / `calculateArrayMutualCoupling` devuelven 1 (firma conservada): para
  fuentes de velocidad de volumen impuesta la superposición de presiones ya contiene la impedancia
  mutua; sumarla otra vez era un doble conteo.
- `calculateBoundaryCoupling`: `couplingGain` pasa a ser **informativo** (ganancia frontal en campo
  lejano con las imágenes, 20·log10|Σ e^{jk·û·r_i}|): suelo +6.02 dB; pared trasera a d →
  2·|cos(kd)| (nulo a λ/4, +6 dB a λ/2). El tipo (`half-space`…) solo describe la carga en LF.
- Espacio de referencia del dato: nuevo `SpeakerModel.splReferenceSpace` y
  `SubwooferElement.splReferenceSpace`; `resolveSplReferenceSpace` aplica el **supuesto** declarado
  si el catálogo no lo indica (subgraves en semiespacio, resto en campo libre). El aviso
  `GROUND_COUPLING` del motor lo dice explícitamente (antes: "+6dB incluido").

**Antes → después.**

| Caso | Antes | Después |
|---|---|---|
| Pared trasera a 1.07 m, 80 Hz (ganancia frontal, con suelo) | **+10.0 dB** | **−39.2 dB** (nulo SBIR); a 160 Hz (d = λ/2) +12.0 dB; a 40 Hz +9.0 dB |
| Misma pared, presión real a 30 m en el eje (z = 1.2 m), 80 Hz | +10 dB sobre el sub solo | −23.5 dB respecto al sub sin pared (geometría finita); −10.2 dB en (10, 20) m |
| 1 sub KS28 en el suelo (dato de semiespacio), 20 m | 124.96 dB (+6 de suelo) | **118.96 dB** = 145 − 20·log10(20.04) |
| 2 subs a 0.5 m, campo lejano | +6.02 + 0.76 dB | +6.02 dB exactos |
| 12 subs omni a 1.5 m (motor), (0, 30, 1.2) m, 40–80 Hz | 142.1–143.1 dB | 135.5–136.6 dB (−6.57 dB: −6.02 suelo, −0.55 mutuo) |
| 12 subs a 0.6 m | — | −8.11 dB (el mutuo llegaba a +2.1 dB) |

El snapshot de regresión no cambia (no congela el motor de subgraves). `golden.test.ts` (CSA y
end-fire) sigue verde: sus criterios son relativos (rechazo, suma frontal).
Script: `scripts/ronda3c_subs.ts` (reproduce el modelo λ/4 anterior para la columna "antes"); las
filas de 12 subs comparan con el código anterior (`subwooferPhysics.ts` del commit 9d06001) con la
misma disposición del motor.

**Límites y pendientes.**
- Reflexión rígida (R = 1) e infinita: válida en LF para suelo y paredes duras; sin impedancia de
  superficie (Delany–Bazley) ni difracción en los bordes.
- El espacio de referencia es un supuesto mientras el catálogo (`constants.ts`) no lo indique por
  modelo: hay que rellenar `splReferenceSpace` con la hoja de datos de cada fabricante (algunos dan
  campo libre: entonces el nivel real es 6 dB mayor que el calculado).
- El motor sigue creando los subs sin paredes (`wallDistance = null`): falta exponer en la UI la
  distancia a la pared trasera/lateral para que el nulo SBIR aparezca en proyectos reales.
- `unifiedAnalysis/orchestrator.toSubwooferElement` conserva constantes de `couplingGain` (6/0),
  sin efecto en la presión (ya no se usa ese campo) y sin llamadas en el motor.
- `index.ts` (maxSubSPL = SPL + 20·log N) no usa este módulo; su relación con el espacio de
  referencia queda fuera de esta corrección.

---

## 5. Aviso de cobertura HF: arreglo curvo en lugar de línea recta

**Referencias.** Directividad de una fuente lineal isofásica, R = sinc((π·h/λ)·sin Δ) (Olson,
*Acoustical Engineering*, 1957); cobertura de arreglos curvos por sectores de caja (Ureda, "Analysis
of loudspeaker line arrays", JAES 52(5), 2004); elemento isofásico de los criterios WST (Heil &
Urban, AES 92nd Conv., 1992).

**Qué cambió.**
- `helpers.curvedArrayHfPenalty`: cajas en la cadena acumulada (centro de la caja i en
  Σ_{j<i} h·(sin a_j, −cos a_j) + (h/2)·(sin a_i, −cos a_i), con a_i = Σ_{j<i} splay_j y la caja
  superior horizontal, la convención de `coupling.ts`), centro del arreglo a `paHeight`. Para cada
  caja, Δ = ángulo entre su eje y la dirección caja→oyente; pérdida = −10·log10 de la media de
  sinc²((π·h·f/c)·sin Δ) en 1/3 de octava (f·2^(±1/6)). Se informa la de la caja mejor apuntada
  (cota superior: las vecinas suman).
- `index.ts` (~852): `verticalCoveragePenalty` y el aviso "ALERTA DE COBERTURA" salen de esa
  función (antes `calculateLineSourceDirectivity(N·h, 8 kHz, ángulo respecto a la horizontal)`). El
  aviso nombra la caja mejor apuntada y su ángulo y pide revisar los splays. La UI, el PDF y la ayuda
  (`RES_OLSON`) describen el modelo como estimación.
- `calculateLineSourceDirectivity` se conserva (fórmula correcta para una línea recta).

**Antes → después.**

| Caso | Antes | Después |
|---|---|---|
| Proyecto de referencia (12 × K2, splays 1…6°, oyente a 30 m) | 41.4 dB (40.1 con la c de Cramer) + aviso | **0.1 dB**, sin aviso |
| Objetivos a 15 / 20 / 25 / 35 m | 55.4 / 36.4 / 34.6 / 44.4 dB, aviso en todos | 0.85 / 0.03 / 0.37 / 0.90 dB, sin aviso |
| Arreglo recto (splays 0) a 30 m | — | caja 12 a 4.53° de su eje → 6.98 dB, aviso |
| Una caja de 0.35 m con el oyente a 5° de su eje | — | > 6 dB (fuera del haz −6 dB de una caja a 8 kHz) |

Snapshot de regresión: `verticalCoveragePenalty` 40.1 → 0.1. Script: `scripts/ronda3c_olson.ts`.

**Límites y pendientes.**
- Sin site angle (no existe en `AppState`): la caja superior se supone horizontal, como en
  `coupling.ts`. Si se añade el ángulo de bumper, sumarlo a todas las a_i.
- Directividad de la caja modelada como línea isofásica ideal (Olson); cuando el motor de
  directividad por elemento (`elementDirectivity.ts`, otra ronda) esté integrado, conviene usar el
  mismo modelo aquí y, mejor aún, el nivel por bandas del mapa en el punto objetivo en lugar de una
  cota por caja.
- Análisis en el plano vertical del eje (sin el desplazamiento lateral del hang en estéreo).
