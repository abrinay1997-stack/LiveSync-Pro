# Ronda 4 (2026-10-18): suma de línea, reflexión de suelo y coherencia del análisis unificado

Base: `INFORME.md` de esta carpeta, apartado "Siguen abiertos". Cada corrección va en su propio
commit con referencia en el código, un test numérico y, si cambia el proyecto de referencia
(`tests/fixtures/referenceProject.ts`: 12 × K2 estéreo a 6 m, splays 1,1,2,2,3,3,4,4,5,5,6,
12 × KS28 omni, 2 torres de 8 × Kara II a 60 m, objetivo 105 dB LEQ a 30 m), la actualización del
snapshot de regresión. Scripts reproducibles en `scripts/ronda4_*` (`npx tsx …` o `python3 -I …`).

| # | Hallazgo | Antes → después | Test |
|---|---|---|---|
| 1 | Signo de θ en `calculateFrequencyDependentCoupling` (ronda 3C) | No estaba invertido en módulo (dos inversiones compensadas, Δ < 1e-13 dB). Unificado con `computeLineArrayChain` + `elementDirectivity`: lf 14.36 → **14.60 dB**, hf 12.01 → **5.86 dB** | `frequencyCoupling.test.ts` (+3, 2 actualizados) |
| 2 | MED suma de línea de `splEngine` (fuentes omni, esférica desde 1 m, ±10·log/20·log N) | Suma compleja caja a caja por bandas: error frente a la suma de 12 cajas de +9–10 dB / −10.8 dB → **< 0.005 dB frente a una reimplementación con las mismas 5 subfrecuencias** (verifica el código, no la discretización de banda; frente a la integral de banda densa: ≤ 0.06 dB en la mediatriz, hasta −3.2 dB por banda cerca y fuera de ella, ≤ 0.02 dB en el LAeq de banda ancha; ronda 4B, LOW-1); 12 subs a 30 m 126.24 → **136.02 dB**; torre detrás/delante 0 → **12.3 dB** | `splLineSum.test.ts` (6), 2 actualizados |
| 3 | MED reflexión de suelo (nulo = 20·log10(1 − R), +π, `y` como altura) | Q de onda esférica (Chien–Soroka + Delany–Bazley, clases Nord2000): hormigón a 5/8/10 m −26.0 → **−11.0 / −14.8 / −17.2 dB**; hierba −3.1 → **−10.3 / −13.0 / −14.3 dB**; sin inversión de fase; z como altura | `groundReflection.test.ts` (18), `groundEffect.test.ts` (5 actualizados) |
| 4 | Coherencia de las "Métricas SPL del sistema integrado" (pico plano + cobertura del mapa de 1 kHz, áreas distintas) | Una sola base: LAeq estimado (suma por bandas ponderada A − 12 dB) sobre el área del mapa. Referencia: 131.4 / 147.0 / 138.3 dB → **109.7 / 125.2 / 116.2 dB(A)**, cobertura 100 % (responde al objetivo: 50.2 % con 120 dB(A)); `systemHeadroom` 15.6 → **12.0 dB** (LAeq) | `panelMetricsCoherence.test.ts` (6), 3 actualizados |
| 5 | LOW Q = 36000/(H·V) con H = 90° fijo (STI, Dc) | Molloy con la cobertura horizontal publicada: 90° × 50° 8.0 → **10.35**; sala de referencia Q 8.70 → **13.90**, Dc 11.46 → **14.49 m**, STI 0.46 → **0.48** | `molloyQ.test.ts` (4) |

---

## 1. Signo de θ en `calculateFrequencyDependentCoupling` y unificación con la cadena y la directividad

**Pregunta (ronda 3C).** La fase usaba k·(z·sin θ + y·cos θ), es decir, la dirección
û = (y: cos θ, z: +sin θ), que apunta hacia ARRIBA para θ > 0, mientras `index.ts` pasa
θ = atan((paHeight − 1.7)/d) > 0 para un oyente POR DEBAJO del array.

**Demostración numérica (`scripts/ronda4_theta_sign.ts`).** La cadena antigua además curvaba la J
hacia el público (y += h·sin a), cuando el pivote frontal la hace retroceder (arrayGeometry:
u(θ) = (−sin θ, −cos θ)). Con cajas omnidireccionales solo importa |Σ e^{jφ_i}| y

  φ_antiguo,i = k·(−y_i·cos θ + z_i·sin θ) = −k·(y_i·cos θ − z_i·sin θ) = −φ_real,i,

con y_i ≤ 0 en la cadena real y û_real = (cos θ, −sin θ) hacia abajo. Como |Σe^{−jφ}| = |Σe^{jφ}|,
las dos inversiones se compensan exactamente:

| f (θ = 8.16°, proyecto de referencia) | Fórmula antigua | Cadena real, oyente abajo | Cadena real, oyente arriba (corrigiendo solo una inversión) |
|---|---|---|---|
| 1 kHz | 14.3600 dB | 14.3600 dB (Δ 4e-15) | 2.90 dB |
| 4 kHz | 7.9152 dB | 7.9152 dB (Δ 2e-14) | 6.40 dB |
| 8 kHz | 12.0119 dB | 12.0119 dB (Δ 4e-15) | 9.32 dB |

**Conclusión:** el signo NO estaba invertido en el resultado. Pero el modelo tenía otros cuatro
defectos, y se sustituye:

1. Usaba las bisagras y no los centros de cara (la diferencia (h/2)·[u(θ_i) − u(θ_0)] llega a 0.1 m
   en profundidad entre la caja superior y la inferior; a 8 kHz, λ = 4.3 cm).
2. Cajas omnidireccionales: a 8 kHz sumaban con el mismo peso cajas que apuntan 30° lejos del oyente.
3. Promediaba |AF| (amplitud) en 3 frecuencias, no |AF|² (potencia).
4. Con λ > 4h devolvía 20·log10 N sin calcular (heurística).

**Después (`coupling.ts`).**

  G(θ, f_c) = 10·log10( (1/5)·Σ_j |Σ_i D_i(−θ + θ_i, f_c)·e^{j·k_j·(û·C_i)}|² ),  û = (cos θ, −sin θ)

- C_i: centros de cara de `computeLineArrayChain` (Ureda, JAES 52(5), 2004).
- D_i: directividad vertical del elemento (`elementDirectivityDb`, línea de altura h con transición
  a la guía de onda; Olson 1957; Urban, Heil & Bauman, JAES 51(10), 2003), con la cobertura vertical
  del modelo (`options.nominalVerticalDeg`, que `index.ts` toma de `paModelData.verticalDispersion`).
- 5 subfrecuencias de la banda de 1/3 de octava (IEC 61260-1), definidas una sola vez en el nuevo
  `thirdOctave.ts` (lo reutilizan `bandHeatmap.ts` y, desde la corrección 2, `splEngine.ts`).
- θ > 0 = oyente por debajo, documentado en la firma.

**Antes → después.**

| Caso | Antes | Después |
|---|---|---|
| Proyecto de referencia, 1 kHz (`lfCouplingGain`) | 14.36 dB | **14.60 dB** |
| Proyecto de referencia, 8 kHz (`hfCouplingGain`) | 12.01 dB | **5.86 dB** (≈ 2 cajas eficaces: a 8 kHz cada K2 cubre 10° y las vecinas del oyente están a 1–4° de su eje con fases distintas) |
| `maxTheoreticalSPL` / `powerAlleySPL` | 161.4 / 164.4 dB | 161.6 / 164.6 dB |
| J de 12 cajas, splay constante 5°, 8 kHz: 20° abajo / 20° arriba | (simetría casi nula sin directividad) | 2.21 / −13.44 dB |
| Array recto, 63 Hz, 8° | 21.58 dB (atajo 20·log10 N) | 21.42 dB (factor de array discreto exacto) |

Comprobación independiente: `scripts/ronda4_coupling_ref.py` (Python, cadena por la forma del
ángulo medio, directividad reescrita): 14.6007 / 5.8632 dB, idéntico al código.

**Tests.** `frequencyCoupling.test.ts`: el caso de 63 Hz pasa de exigir 20·log10 N (heurística) a
la forma cerrada |sin(N·x)/sin x| promediada en banda (21.42 dB); el de eje de un array recto pasa
a exigir 20·log10 N con 6 decimales; nuevos: signo (J que radia hacia abajo, 2.207 / −13.437 dB),
demostración de la compensación (Δ < 1e-9 dB) y proyecto de referencia (14.6007 / 5.8632 dB).
Snapshot de regresión: `lfCouplingGain` 14.4 → 14.6, `hfCouplingGain` 12.0 → 5.9,
`maxTheoreticalSPL` 161.4 → 161.6, `powerAlleySPL` 164.4 → 164.6.

**Límites y pendientes.**
- Es una ganancia de CAMPO LEJANO del array (r ≫ L²f/2c, > 200 m para 4.2 m a 8 kHz): describe el
  patrón, no el nivel a 30 m. El nivel en puntos concretos lo dan la suma por bandas (corrección 2)
  y el mapa (`bandHeatmap.ts`).
- El aviso "EFICIENCIA HF BAJA" compara con 20·log10 N, que solo es el techo de un array recto en
  eje; en un J-array a 8 kHz es normal que pocas cajas sumen hacia cada oyente. Ya saltaba antes
  (33 %, ahora 16 %); conviene reformularlo contra el patrón de diseño, no contra N.
- Plano vertical del eje, cajas idénticas sin respuesta en frecuencia propia ni filtros, sin site
  angle distinto de `splays[0]`.

---

## 2. Suma de línea de `splEngine` por bandas con directividad (MED, `splEngine.ts:194-209`)

**Antes.** Cada agrupación (hang del PA, subs, posición de torre, fills) era UNA fuente puntual
omnidireccional con divergencia esférica desde 1 m: 'peak' = L_1m + 20·log10 N y 'program' =
L_1m + 10·log10 N (también para los subs), con el aire a 2 kHz para todo el espectro. La fila MED del
informe midió, frente a la suma exacta de 12 cajas: 'peak' +9–10 dB dentro de L²f/2c, 'program'
−10.8 dB en campo lejano de LF, y torres que contaban igual delante que detrás de sí mismas.

**Después (`splEngine.ts`).** Cada agrupación lleva sus cajas (`SystemSource.elements`: posición,
inclinación y directividad) y las bandas entre las que reparte su energía (`bandCentresHz`):

  |p_b|² = (1/5)·Σ_j |Σ_i D_i(f_b)·e^{−j·k_j·r_i}·e^{−a_j·r_i}/r_i|²,  L = L_1m + G + 10·log10((1/N_b)·Σ_b |p_b|²)

- PA y torres: cadena de `computeLineArrayChain` (la misma de `arrayElements`; torres en columna
  recta) y directividad de `elementDirectivity.ts` con la cobertura horizontal publicada del modelo.
- Subs: N cajas omnidireccionales en línea a 1.5 m (la separación del motor de subgraves), apoyadas
  en el suelo con su dato de semiespacio; +6.02 dB si el catálogo declara campo libre
  (`resolveSplReferenceSpace`, ronda 3C).
- Fills: front fill en línea con su `spacing`; outfills en columna.
- Bandas: 25 de 63 Hz a 16 kHz en cajas de rango completo (igual que `bandHeatmap`) y 6 de 31.5 a
  100 Hz en subs (**supuesto declarado**: la hoja de datos no está en el catálogo). 5 subfrecuencias
  por banda (`thirdOctave.ts`) y aire ISO 9613-1 en cada una.
- El término de público de las torres es el mismo de `calculateElementContribution`/`bandHeatmap`.
- 'peak' pasa a ser el techo coherente con la misma geometría (amplitudes en fase), una cota superior.
- Entre agrupaciones la suma sigue siendo de energía.
- `arrayGainCoherent`/`arrayGainProgram` se conservan como límites de forma cerrada.

Referencias: Ureda, "Analysis of Loudspeaker Line Arrays", JAES 52(5), 2004 (frente cilíndrico en la
zona de Fresnel y transición a campo lejano en L²f/2c); Urban, Heil & Bauman, JAES 51(10), 2003;
IEC 61260-1:2014 (bandas); ISO 9613-1:1993 (aire).

**Antes → después.**

| Caso | Antes | Después |
|---|---|---|
| Línea de 12 omni (h 0.35 m), mediatriz, 4 kHz a 10 m / 8 kHz a 20 m (dB re 1 caja a 1 m) | 'peak' +1.58 / −4.44 (error +10.5 / +10.5 dB) | −9.169 / −16.949, igual a < 0.005 dB a la reimplementación Python con las mismas 5 subfrecuencias (frente a la integral densa de 2001: ≤ 0.06 dB en la mediatriz; ver RONDA4B, LOW-1) |
| Misma línea, 250 Hz a 80 m | 'program' −27.27 (error −10.8 dB) | −16.590 (exacta) |
| 12 KS28 a (0, 30, 1.7) m | 126.24 dB | **136.02 dB** (coherente en LF) |
| Torre de 8 Kara II: 10 m detrás (su zona) − 10 m delante | 0 dB | **12.3 dB** (lóbulo horizontal de la caja) |
| Un hang de 12 K2 en (0, 30, 1.7) m | 127.7 dB | 132.7 dB (J coherente en las bandas graves) |
| Sistema en el punto objetivo (pico de programa, plano) | 132.6 dB | 138.9 dB |
| `systemHeadroom` (LEQ plano − objetivo) | 15.6 dB | 21.9 dB (dominan los subs coherentes en ponderación Z; ver corrección 4) |
| Panel "Métricas SPL del sistema integrado" (mín./máx./prom.) | 131.4 / 147.0 / 138.3 dB | 133.9 / 149.9 / 141.8 dB (siguen en pico plano; corrección 4) |
| Mapa 3D, sistema en (0, 30) m (LEQ) | 117.8 dB | 124.6 dB (subs 124.0 + PA 115.6 + torres 91.5) |

Scripts: `scripts/ronda4_line_sum.ts` (motor) y `scripts/ronda4_line_sum_ref.py` (suma exacta
independiente con ISO 9613-1 propia; reproduce también las cifras del informe con 11 puntos a
≤ 0.2 dB).

**Tests.** `splLineSum.test.ts` (6, nuevo): coincidencia con la suma exacta en 20 casos (250 Hz–8 kHz,
5–80 m, ±0.005 dB frente a la misma discretización de 5 subfrecuencias; la discretización se mide en `splBandDiscretization.test.ts`, ronda 4B); el error del modelo anterior (8.5–10.5 dB); 12 subs a 30 m = 136.02 dB (+9.78 dB
sobre el modelo anterior); una caja en eje = L_1m − 20·log10 r − aire; torre detrás/delante 12.3 dB;
'peak' ≥ 'program'. Actualizados: `systemLevelMap.test.ts` (sistema a 30 m 117.8 → 124.6 dB, con el
desglose), `dashboardSystemSum.test.ts` (cota de 140 → 150 dB: el promedio de pico plano sube a
141.8 dB por los subs coherentes). Snapshot: `systemHeadroom` 15.6 → 21.9.

**Rendimiento.** `runSystemSimulation` del proyecto de referencia: 309 ms (mediana de 7, domina el
mapa por bandas). Textura del visor 3D (128 × 128): ~150 → 407 ms, por la suma coherente de los
12 subs en 6 bandas × 5 subfrecuencias en 16 384 puntos.

**Límites y pendientes.**
- Suma de energía entre agrupaciones: no hay interferencia L/R ni sub/main (el cruce no se modela).
- Espectro rosa ideal y rangos de banda supuestos (subs 31.5–100 Hz); sin respuesta propia de la
  caja ni filtros; los hangs multizona miran todos a +y y los fills no tienen ángulo.
- Subs en línea recta a 1.5 m y omnidireccionales: el modo cardioide/end-fire del motor de subgraves
  todavía no se refleja aquí.
- El mapa 3D sigue sumando PA y torres en energía a 2 kHz (`systemLevelMap.ts`); el trim de torres
  también. Pasarlos a la suma por bandas los haría coherentes con este motor (pendiente, coste ×10).

---

## 3. Reflexión de suelo con coeficiente de onda esférica (MED, `acoustics.ts:311-343`; `coupling.ts:112-116, 652-663`)

**Antes.**
- `calculateGroundEffect`: nulo = 20·log10(1 − R) y pico = 20·log10(1 + R), con un R real por tipo de
  suelo (`GROUND_REFLECTIVITY`: hormigón 0.95, hierba 0.30, público 0.20), sin el cociente de
  distancias r1/r2 ni la fase de la reflexión. Hormigón: −26.0 dB a cualquier distancia.
- `coupling.calculateGroundReflection`: R = (1 − absorción)·0.9 y una inversión de fase de +π "para
  superficies duras", que no existe (un suelo rígido refleja con Q = +1): el peine quedaba desplazado
  media longitud de onda (nulos donde hay refuerzos).
- `calculateComplexPressureAtPoint` usaba `position.y` como altura y sacaba la distancia horizontal de
  (x, z): restos de la convención de ejes anterior (el bug latente del eje). Una caja en y = 0 (el PA
  en la línea de escenario) nunca reflejaba.

**Después.** Nuevo módulo `groundReflection.ts` (convención e^{−iωt}):

  p/p_directo = 1 + Q·(R1/R2)·e^{i·k·(R2 − R1)},  Q = R_p + (1 − R_p)·F(w)
  R_p = (cos θ − β)/(cos θ + β), cos θ = (h_s + h_r)/R2, β = 1/Z
  F(w) = 1 + i·√π·w·W(w), w = ½(1 + i)·√(k·R2)·(cos θ + β)
  Z = 1 + 9.08·(f/σ)^−0.75 + i·11.9·(f/σ)^−0.73  (σ en kPa·s/m²)

- Referencias: Chien & Soroka, JSV 43(1):9–20 (1975); Delany & Bazley, Appl. Acoust. 3:105–116 (1970);
  Attenborough, Li & Horoshenkov, *Predicting Outdoor Sound* (2007), cap. 2 y 5.
- Función de Faddeeva W(z) = e^{−z²}·erfc(−iz) con el algoritmo W4 de Humlíček (JQSRT 27(4), 1982) y
  W(z) = 2e^{−z²} − W(−z) en el semiplano inferior; error relativo máximo 3.9e-5 frente a
  `scipy.special.wofz` en una malla de 20 022 puntos (−30 ≤ x ≤ 30, −6 ≤ y ≤ 30, con |y| ≤ |x| si y < 0, la región que usa el modelo).
- Suelos (`GROUND_FLOW_RESISTIVITY`, clases de impedancia de Nord2000: A 12.5 … H 200 000 kPa·s/m²):
  hierba = D (200; Embleton, Piercy & Daigle 1983: 150–300), hormigón = H (200 000). **Estimaciones
  declaradas** (`estimated: true`, aviso en la UI): arena = D (Kozeny–Carman para grano de 0.3 mm,
  ≈ 204), madera = G (superficie dura no porosa), moqueta = G (soporte rígido, sin modelo de capa) y
  público = A (no es un suelo poroso; clase más blanda para representar el bloqueo de la reflexión).
- `calculateGroundEffect`: los nulos y picos son los extremos locales de |p/p_directo| en 20 Hz–20 kHz
  (barrido de 1/48 de octava y sección áurea), así que incluyen el desplazamiento de arg Q en suelos
  blandos. Devuelve también el suelo usado (`ground`: σ, clase, estimación, fuente) y `reflectionCoeff`
  = |Q| en el primer nulo. El contrato con `roomEQ.ts` (null/peak, signo de `depthDb`) se mantiene.
- `calculateGroundReflection`: |Q|·r1/r2 y fase k·Δr + arg Q (parámetro σ, `null` = rígido).
- `calculateComplexPressureAtPoint`: con `includeGroundReflection`, cada caja se refleja por la fuente
  imagen: su contribución evaluada en el receptor imagen (x, y, −z) —distancia R2, directividad del rayo
  que baja al punto de reflexión, aire sobre R2— por Q. z es la altura. Sigue desactivado por defecto
  (el mapa por bandas no cambia).
- UI: la tarjeta "Efecto Suelo" indica el modelo, la clase de suelo y, si procede, "ESTIMACIÓN"; la
  ayuda `RES_GROUND` explica r1/r2 y Q. `GROUND_REFLECTIVITY` queda marcado como obsoleto.

**Antes → después (h_s = 6 m, h_r = 1.7 m, c = 343 m/s).**

| Caso | Antes | Después |
|---|---|---|
| Hormigón, primer nulo a 5 / 8 / 10 m | −26.0 dB (siempre) | **−11.00 / −14.78 / −17.21 dB** (66.3 / 84.8 / 98.8 Hz) |
| Hierba, primer nulo a 5 / 8 / 10 m | −3.1 dB | **−10.26 / −13.00 / −14.29 dB** (65.1 / 82.6 / 95.5 Hz, desplazado por arg Q) |
| Hierba a 30 m: nulos 1.º / 2.º / 3.º | −3.1 dB cada uno | −11.34 / −5.89 / −4.55 dB (Q cae con la frecuencia) |
| Hormigón a 30 m (h_s 10 m): 1.er pico | +5.80 dB (1 + R) | +5.87 dB (1 + |Q|·r1/r2) |
| Público (estimación, h_s 10 m, 30 m): 1.er nulo | −1.9 dB | −5.14 dB |
| Suelo rígido a f = c/Δr (kΔr = 2π) en el motor complejo | cancelación (+π) | refuerzo 20·log10(1 + r1/r2) |
| Caja a 6 m en y = 0 con `includeGroundReflection` | sin reflexión (`position.y > 0.5` como altura) | peine de la fuente imagen, igual a la fórmula analítica (±0.05 dB a 63 Hz) |

Scripts: `scripts/ronda4_ground_ref.py` (Python con `scipy.special.wofz`, referencia independiente) y
`scripts/ronda4_ground.ts` (tabla del motor para los seis tipos de suelo).

**Tests.** `groundReflection.test.ts` (18, nuevo): Faddeeva frente a scipy (4 puntos, error < 1e-4); Q
frente a la referencia en 6 casos (5 decimales); Q = +1 exacto en suelo rígido; Delany–Bazley; tabla de
suelos y estimaciones; primeros nulos de hormigón y hierba a 5/8/10 m; exceso de atenuación a 63 /
250 / 1000 Hz sobre hierba a 30 m; refuerzo (no cancelación) a kΔr = 2π; motor complejo con z como
altura. `groundEffect.test.ts`: los casos que fijaban R = 0.95 / 0.20 pasan a los valores del modelo
(hormigón −29.26 dB a 30 m bajo 10 m; público −5.14 dB y < 6 dB; |Q| 0.999 / 0.851; pico
20·log10(1 + r1/r2)). Snapshot sin cambios (el efecto suelo no está congelado).

**Límites y pendientes.**
- Fuente omnidireccional en `calculateGroundEffect` (el motor complejo sí usa la directividad del rayo
  reflejado); suelo plano, homogéneo y de reacción local; sin rugosidad ni turbulencia, que rellenan
  los nulos a distancia (Attenborough 2007, cap. 6), ni refracción.
- Delany–Bazley fuera de su rango formal (0.01 < ρ₀f/σ < 1) en suelos duros; con σ efectivo es la
  práctica habitual en exteriores. Moqueta sin modelo de capa rígida; público sin modelo propio.
- El mapa por bandas (`bandHeatmap.ts`) y `splEngine` siguen sin reflexión de suelo para las cajas
  elevadas: activarla requiere decidir qué σ usar bajo el público (estimación) y cuesta ×2.
- Clases de Nord2000 tomadas de la documentación del modelo (Plovsing 2006) sin acceso al texto desde
  el entorno: verificar los valores y descripciones de clase con el informe DELTA.

---

## 4. Coherencia del panel "Análisis del Sistema PA" (métricas SPL del sistema integrado)

**De dónde salían (antes).** `unifiedAnalysis/resultIntegrator.ts` (`enrichMetrics`), que alimenta
`components/analysis/SystemAnalysisDashboard.tsx`:
- SPL mín./máx./prom. = `splEngine.systemStats(..., 'program')`: nivel de **pico de programa plano (Z)**
  referido al SPL máximo de catálogo, sin restar el factor de cresta, sobre `buildAudienceGrid`
  (malla de 3 m de 3 m a la distancia objetivo, ±max(1.5·escenario, 15) m).
- Cobertura −6 dB = `beamforming.heatmaps[0].coverage6dB`: el mapa de **1 kHz por banda** (LEQ de banda
  con cresta contra el objetivo por banda, target − 10·log10 25), sobre **otra área** (5 m → 1.5·max(objetivo,
  FOH), ±20 m).
- Variación = máx. − mín. del pico plano.

Cinco números de tres dominios distintos frente a un objetivo que la UI declara como "SPL Objetivo
(dB A-Weighted) … LEQ". Proyecto de referencia (fixture de los tests): 131.4 / 147.0 / 138.3 dB y 100 %
(el caso real citado, 132.9 / 147.1 / 139.9 dB, es el mismo patrón con otro estado del proyecto).
Tras la corrección 2 (subs coherentes) el pico plano subió a 133.9 / 149.9 / 141.8 dB.

**Después.** Las cinco métricas salen del mismo cálculo:
- Nivel = **LAeq estimado**: `systemLevelAtPoint(..., 'program', 'A') − 12 dB`. Suma por bandas de 1/3 oct
  de `splEngine` (corrección 2: caja a caja, directividad, aire) con **ponderación A** de IEC 61672-1:2013
  (Anexo E, ec. E.6; nuevo `thirdOctave.aWeightingDb`) aplicada banda a banda y el factor de cresta del
  motor (`DEFAULT_CREST_FACTOR_DB`, el mismo del mapa).
- Área = la del mapa por bandas: nueva `splEngine.coverageAreaExtents` (fuente única; `index.ts` la usa
  para la rejilla del mapa), malla de 25 × 25 = 625 puntos a 1.7 m (`buildCoverageAreaGrid`).
- Cobertura = % de puntos con LAeq ≥ objetivo − 6 dB; la uniformidad y la variación, de los mismos niveles.
- `UnifiedMetrics.levelBasis` describe la base (magnitud, ponderación, cresta, área, puntos). El panel
  rotula "LAeq Mínimo/Máximo/Promedio" en dB(A), indica "Estimación · LAeq (ponderación A, −12 dB de
  cresta) … sobre el área del mapa" y la cobertura "LAeq ≥ objetivo − 6 dB(A)".

Por la misma razón de dominio:
- `systemHeadroom` y el LEQ entregado en el punto objetivo (`index.ts`, que también fija la voz del STI en
  dB(A)) pasan a ponderación A. El PDF y el aviso "ALERTA HEADROOM" dicen "dB(A) LEQ".
- El mapa del visor 3D (`systemLevelMap.ts`) pondera A los subs y fills, que compara con el objetivo en
  dB(A); sin ponderar, los subs coherentes pintaban todo el mapa por encima del objetivo.

**Antes → después (proyecto de referencia).**

| Magnitud | Antes (cc99275) | Tras la corrección 2 | Después |
|---|---|---|---|
| Panel: mín. / máx. / prom. | 131.4 / 147.0 / 138.3 dB (pico plano, 3–30 m) | 133.9 / 149.9 / 141.8 dB | **109.7 / 125.2 / 116.2 dB(A)** LAeq (5–60 m × 40 m) |
| Panel: cobertura −6 dB (objetivo 105) | 100 % (mapa de 1 kHz) | 100 % | **100 %** (mínimo 109.7 ≥ 99 dB(A)) |
| Panel: cobertura con objetivo 115 / 120 dB(A) | 99.7 / 91.3 % (mapa de 1 kHz) | — | 100 / **50.2 %** |
| Panel: variación | 15.6 dB | 16.0 dB | 15.5 dB |
| `systemHeadroom` (snapshot) | 15.6 dB | 21.9 dB (plano, dominan los subs) | **12.0 dB** (LAeq) |
| Mapa 3D, sistema en (0, 30) m | 117.8 dB | 124.6 dB | 115.7 dB (subs 98.6 dB(A) LAeq) |
| STI (snapshot) | 0.72 | 0.72 | 0.72 (la voz sigue limitada por el objetivo, 105 dB(A)) |

El margen medio del panel sobre el objetivo (116.2 − 105 = 11.2 dB) es coherente con el del mapa de
1 kHz (105.5 − 91.0 = 14.5 dB) más la ponderación A de un espectro rosa en 63 Hz–16 kHz
(10·log10 de la media de 10^(A_b/10) = −2.10 dB) y la caída de las bandas altas.

**Tests.** `panelMetricsCoherence.test.ts` (6, nuevo): ponderación A en los valores de control de la
Tabla 3 de IEC 61672-1 (63 Hz −26.2, 1 kHz 0.0, 10 kHz −2.5 dB); las cinco métricas se recalculan exactamente
desde `splEngine` con la misma malla; cifras del proyecto de referencia (109.7 / 125.2 / 116.2 dB(A),
100 %); la cobertura responde al objetivo (120 dB(A) → 50.2 %) sin cambiar los niveles; el área coincide
con la rejilla del mapa (5–60 m, ±20 m); subs a 30 m 110.63 dB(A) frente a 136.02 dB planos (referencia
Python con ponderación A propia, `scripts/ronda4_line_sum_ref.py`). Actualizados: `dashboardSystemSum`
(el promedio pasa a LAeq: 100–130 dB(A) y `levelBasis`), `systemLevelMap` (sistema a 30 m 124.6 →
115.7 dB y la comprobación del evaluador con 'A'). Snapshot: `systemHeadroom` 21.9 → 12.0.

**Rendimiento.** `enrichAnalysisWithExistingData` del proyecto de referencia: ~350 ms (625 puntos con
la suma por bandas + el motor de subgraves); antes ~145 ms con 130 puntos.

**Límites y pendientes.**
- El mapa por bandas sigue usando el objetivo por banda target − 10·log10 25 (espectro rosa PLANO); con
  el objetivo en dB(A), lo coherente sería target − 10·log10 Σ_b 10^(A_b/10) (≈ +2.1 dB por banda). Por
  eso, al subir el objetivo, la cobertura del mapa de 1 kHz (91.3 % a 120 dB(A)) y la del panel (50.2 %)
  dejan de coincidir: miden cosas distintas (una banda frente a la banda ancha ponderada), ahora
  rotuladas.
- La suma entre agrupaciones es de energía (sin interferencia L/R ni sub/main en el cruce).
- Sin ponderación C (útil para subgraves) ni límites de exposición; el factor de cresta es fijo.
- El mapa 3D suma PA y torres en energía a 2 kHz (no por bandas): su LEQ es comparable pero no idéntico.

---

## 5. Factor de directividad Q por Molloy (LOW, `acoustics.ts:297`)

**Antes.** `calculateRoomAcoustics`: Q = 36000/(H·V), el área de la esfera en grados² (≈ 41 253 deg²
redondeada a 36 000) dividida por un rectángulo de cobertura, con H = 90° fijo para cualquier modelo y
V = 10° + Σ splays. Para 90° × 50° da 8.0 (el informe: 10.35 con Molloy). Q entra en la distancia crítica
Dc = 0.057·√(Q·V/T) y en el término de campo directo del STI (q = Q·A/(16πr²), ronda 3C).

**Después.** `molloyDirectivityFactor(θ, φ) = 180°/arcsin(sin(θ/2)·sin(φ/2))` (C. T. Molloy, JASA
20(4):387–405, 1948; Davis & Patronis, *Sound System Engineering*, 3.ª ed., 2006), con θ = cobertura
horizontal PUBLICADA del modelo del PA (`resolveHorizontalDirectivity`; 90° de respaldo, la mediana de la
tabla) y φ = guía vertical de la caja (catálogo) + Σ splays. Validez: radiación uniforme dentro de las
coberturas −6 dB y nula fuera (bocina idealizada); ángulos recortados a (0°, 180°], con 180° × 180° → Q = 2.

**Antes → después.**

| Caso | 36000/(H·V) | Molloy |
|---|---|---|
| 90° × 50° (control del informe) | 8.000 | **10.352** |
| 90° × 40° | 10.000 | 12.861 |
| 120° × 60° | 5.000 | 7.015 |
| 180° × 180° (semiespacio) | 1.111 | 2.000 (exacto) |
| Sala de referencia (30×20×10 m, 100 % de ocupación, K2 70° × 46°) | Q 8.70 (con H = 90°), Dc 11.46 m | **Q 13.90, Dc 14.49 m** |
| STI de esa sala (motor completo) | 0.465 (0.46 en la ronda 3C) | **0.476** (0.48 redondeado) |

El proyecto de referencia es exterior (el STI usa campo libre, sin Q): el snapshot no cambia.
Script: `scripts/ronda4_molloy.ts`.

**Tests.** `molloyQ.test.ts` (4, nuevo): 90° × 50° = 10.35 frente a 8.0; semiespacio Q = 2 exacto y
recorte de ángulos; simetría y monotonía; sala de referencia Q = 13.90 y Dc = 14.49 m (Kuttruff, ec. 5.40).

**Límites y pendientes.** Fuente única equivalente: el PA real es un arreglo curvo cuyo Q depende de la
frecuencia (la cobertura vertical no es Σ splays + guía en LF); lo correcto es el índice de directividad
por bandas integrado desde la directividad de la cadena. Sin splays se conserva la estimación heredada de
1.5° por caja (sin fuente). Torres y fills no entran en el STI.

---

## Resumen de la ronda 4 y pendientes

Suite: 406 → **443 tests** en verde; `tsc` y `npm run build` limpios en cada commit. Snapshot de
regresión: `lfCouplingGain` 14.4 → 14.6, `hfCouplingGain` 12.0 → 5.9, `maxTheoreticalSPL` 161.4 → 161.6,
`powerAlleySPL` 164.4 → 164.6 (corrección 1); `systemHeadroom` 15.6 → 21.9 (corrección 2) → 12.0 dB
(corrección 4). El resto (STI 0.72, delays, trim −4.0 dB, mapas por bandas) no cambia.

Pendientes que deja esta ronda:
- Mapa por bandas: objetivo por banda en dB(A) (target − 10·log10 Σ 10^(A_b/10)) para que su cobertura
  coincida con la del panel; reflexión de suelo opcional con σ bajo el público (estimación).
- Mapa 3D y trim de torres con la suma por bandas de `splEngine` (hoy, energía a 2 kHz); coste ×10.
- Subgraves en `splEngine` con la disposición y el modo reales (cardioide, end-fire) del motor de
  subgraves; interferencia sub/main y L/R en el cruce.
- Rangos de banda del ensayo y factor de cresta por modelo (hoja de datos); `splReferenceSpace` por modelo.
- Aviso "EFICIENCIA HF BAJA" reformulado contra el patrón de diseño del J-array (no contra 20·log10 N).
- Verificar las clases de impedancia de Nord2000 con el informe DELTA (sin acceso desde el entorno) y
  añadir modelo de capa rígida para moqueta; σ de arena y público siguen siendo estimaciones.
- Q por bandas desde la directividad integrada de la cadena (índice de directividad) en lugar de Molloy
  con coberturas nominales.
