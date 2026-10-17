## Ronda 3A: mecánica, electricidad y salidas fabricadas (2026-10-17)

Continúa las correcciones de `INFORME.md` (tabla "Prioritized findings"). Cada corrección va en
su propio commit, con la referencia normativa en el código y un test con valor numérico de
referencia calculado de forma independiente (a mano, en el comentario del test).

| # | Sev | Corrección | file (tras el fix) | Antes → después | Test |
|---|---|---|---|---|---|
| 1 | HIGH | Viento sobre el array y estática del bridle | `rigging.ts` (`calculateWindForce`, `speakerFrontAreaM2`, `calculateRiggingVectors`), `index.ts` (logística), `constants.ts` (`dimensionsMm`), `types.ts` | 12 × K2 a 15 m/s: viento **35 → 146.7 kg**; pata del bridle (1000 kg, θ = 30°) **580 → 724 kg** | `windRigging.test.ts` (16) |
| 2 | MED | Compresión térmica de la bobina: 20·log10(R_hot/R_cold) | `electrical.ts` (`voiceCoilThermalCompressionDb`, `calculateElectricalDynamics`) | 2 h a potencia máxima: **1.8 → 3.6 dB**; 1 h: 1.7 → 3.4 dB | `electrical.test.ts` (2 nuevos + 1 actualizado) |
| 3 | MED | Neutro con armónicos triplen y feeder según IEC 60364-5-52 Anexo E; kVA = kW/cos φ verificado | `electrical.ts` (`estimateThirdHarmonicFraction`, `harmonicCableSizing`, `neutralCurrentWithHarmonics`, `calculateCableSize`), `index.ts`, `types.ts` (`AppState.thirdHarmonicPct`) | Proyecto de referencia: neutro **17 → 86 A** (cota superior con PF 0.95); 125 A/fase: feeder **70 → 95 mm²** | `harmonicNeutral.test.ts` (13), `conductorSizing.test.ts` (1 nuevo + 1 aclarado), snapshot de regresión (`neutral`) |
| 4 | MED | Salidas fabricadas: `Math.random()`, rechazos y anchos de haz fijos, "+5 % de cobertura", fila de outfills inventada, SPL de torre a la distancia equivocada, "el EQ añade SNR" | `zoneAnalysis.ts`, `subwoofer/arrayModes.ts`, `index.ts` (`subArrayStats`), `advancedAnalysis.ts` (`autoOptimize`), `systemEngine.ts`, `roomEQ.ts`, `ResultsVisualizer.tsx` | CSA (12 subs) 15 dB fijos → **9.1 dB** calculados; end-fire 12 → **23.7 dB**; torre de referencia **124.5 → 134.3 dB** en su zona; STI "con EQ" eliminado | `fabricatedOutputs.test.ts` (16), `roomEQ.test.ts` (caso 10), `speakerModels.test.ts`, snapshot (`splAtTarget`) |
| 5 | MED | Pies → metros una sola vez al ingresar los datos | `utils/physics/units.ts` (nuevo), `systemEngine.ts`, `heatmapEngine.ts`, `useProjectManager.ts`, `App.tsx`; conversiones sueltas sustituidas por `toMeters` | Torre a 196.85 ft (= 60 m): beamforming 196.85 → **60 m**; cable de la torre 246 → **95 m** | `unitsNormalization.test.ts` (7) |

### 1. Viento por modelo (EN 1991-1-4) y estática plana del bridle (HIGH)

**Antes.**
- El área de viento era de 0.15 m² por caja, fija y sin fuente (`index.ts`).
- La presión se calculaba como q = 0.613·v², con c_f = 1.4 "conservador" sin referencia.
- El viento se sumaba a la tensión de la pata en cuadratura: T = √(T_g² + (F/2)²). Esa expresión
  no sale del equilibrio del nudo y queda del lado inseguro.
- El `safetyFactor` del bridle no se usaba.
- La carga por punto ignoraba el viento.
- Había viento también en interior.

**Después.**
- **Área de referencia:** A_ref = N × ancho × alto frontal de la hoja técnica. Hay un campo nuevo,
  `SpeakerModel.dimensionsMm`, con la fuente citada en cada entrada. Se rellenó solo donde había
  dato publicado del fabricante: L-Acoustics K1, K2 y K3; d&b GSL8, KSL8, J8, V8 e Y8; Meyer
  PANTHER y LEOPARD; JBL VTX A12.
- **Modelos sin dato:** se usa un respaldo conservador por tipo (`FALLBACK_FRONT_AREA_M2`). Para
  line array grande son 0.60 m², por encima de la mayor cara documentada (K1, 0.588 m²); para
  medio o compacto, 0.40 m² (por encima de K3, 0.339 m²). En ese caso se emite el aviso
  "ÁREA DE VIENTO ESTIMADA", que se ve en la UI y en el PDF.
- **Fuerza:** F = c_s c_d · c_f · q · A_ref (EN 1991-1-4:2005 ec. 5.3), con q = ½ρv² (ec. 4.10),
  ρ = 1.25 kg/m³ (§4.5, nota 2) y c_s c_d = 1 (§6.2(1)a). Se toma **c_f = 1.80** de §7.4.3,
  ec. 7.7: es el valor normativo para carteles separados del suelo más de h/4, es decir, un
  cuerpo plano elevado con la cara normal al viento.
- **Estática plana del nudo, con viento en el plano del bridle (caso más desfavorable):**
  - T₁ = W/(2cosθ) + H/(2sinθ)
  - T₂ = W/(2cosθ) − H/(2sinθ)
  - Si T₂ ≤ 0 se marca "PATA FLOJA" y el estado pasa a crítico; T₁ se toma como
    max(T₁, √(W² + H²)).
  - Si el viento es normal al plano del bridle, la tensión es √(W² + H²)/(2cosθ), siempre menor
    que T₁.
- **Factor de seguridad:** cada pata debe cumplir MBS ≥ T₁ × SF (5, 7 o 10), además de
  WLL ≥ T₁/0.8. El resultado informa el componente, la MBS exigida y el SF real.
- **Carga por punto:** |R| = √((W·1.25)² + F²)/n, porque la cadena se alinea con la resultante.
- **Interior:** viento 0.
- **Avisos:** los del bridle y el de la hipótesis de ráfaga pasan a `riggingAnalysis.warnings`
  (UI y PDF).
- **Referencia científica en la UI** (`ScientificReference.tsx`): "15 m/s ≈ 170 Pa" (erróneo)
  pasa a 141 Pa, con la fórmula y la norma.

**Números de referencia, calculados a mano en el test:**

| Caso | Antes | Después |
|---|---|---|
| q(15 m/s) | 137.9 Pa (ρ = 1.226) | **140.625 Pa** (ρ = 1.25) |
| Área frontal de 12 × K2 | 1.80 m² | **5.684 m²** (12 × 1.338 × 0.354) |
| Viento sobre 12 × K2 a 15 m/s | 35.4 kg | **146.7 kg** (c_f = 1.80). Con las hipótesis de la auditoría (c_f = 1.4, 0.47 m²/caja) se reproducen sus 111.0 kg |
| Pata del bridle: 1000 kg, θ = 30°, H de la auditoría (111 kg) | 580.0 kg | **688.4 kg** (valor de la auditoría) |
| Pata del bridle con c_f = 1.80 (H = 146.7 kg) | 582 kg | **724.1 kg**; sotavento 430.6 kg |
| Carga por punto, proyecto de referencia (12 × K2, 2 puntos) con 15 m/s | 484 kg | **490 kg** |
| SF 10:1 con T = 1500 kg | eslinga 2T (SF ignorado) | **eslinga 4T** (MBS ≥ 15000 kg) |

**Por qué 146.7 kg y no 111 kg.** La cifra de la auditoría usaba el c_f = 1.4 heredado, que no
tiene fuente. Con el c_f normativo de 1.80 la fuerza sube un 29 %, del lado seguro. El test
fija los dos valores, y también reproduce los 111 kg con las hipótesis de la auditoría.

**Límites:**
- La velocidad introducida se trata como la **ráfaga de diseño** a la altura del array. Si es la
  media de 10 min, la presión pico real es 1.7–2.4 veces mayor (EN 1991-1-4 ec. 4.8). Se avisa
  en la UI.
- No se incluyen el área del bumper ni la del cableado.
- Se ignora la reducción por la curvatura del array, lo que es conservador.
- No se resuelve el centro de gravedad del array ni las cargas de los motores delantero y
  trasero (pull-back).
- No se modela la oscilación dinámica.

**Pendientes:**
- Afinar c_f con EN 1991-1-4 §7.6, ec. 7.9: c_f = c_f,0·ψ_r·ψ_λ, con el d/b real de cada caja
  (0.3–0.6, Fig. 7.23) y la esbeltez del array (Fig. 7.36). No se pudo leer el original desde el
  entorno de agentes.
- Añadir dimensiones del resto del catálogo, empezando por Kara II, Kiva II, LEO-M, LYON y E15:
  no se encontró la hoja técnica primaria, o el orden de las cotas era ambiguo.
- Las cotas se tomaron de las páginas y especificaciones de los fabricantes a través de
  resultados de búsqueda; el acceso directo a los PDF estaba bloqueado. Hay que verificarlas
  contra el PDF de cada hoja técnica.
- Viento sobre torres de delay y outfills: hoy solo se calcula para el array principal.
- La UI de configuración del bridle no existe: `bridleConfig` solo llega por proyectos guardados
  o por la API.

### 2. Compresión térmica de la bobina (MED)

**Antes.** `compression = 10·log10(R_hot/R_cold)`. Eso es solo la caída de la potencia eléctrica
V²/R a tensión constante.

**Después.**
- La caída de SPL es ΔL = 20·log10(R_hot/R_cold), con R_hot/R_cold = 1 + α20·ΔT.
- α20 = 0.00393 K⁻¹ (IEC 60028, cobre recocido).
- **Por qué 20·log:** con amplificador de tensión, i = V/R_E. La fuerza Bl·i, y con ella la
  presión en la banda controlada por masa, es ∝ 1/R_E. Dicho de otra forma, la potencia acústica
  es η0·P_e con η0 ∝ (Bl)²/R_E (Small, JAES 20(5), 1972) y P_e ∝ 1/R_E, luego ∝ 1/R_E².
  Es la definición de Button (JAES 40(1/2), 1992).
- Nueva función `voiceCoilThermalCompressionDb(ΔT, α)`.
- La UI y el PDF declaran que la temperatura es una **estimación genérica**: ΔT_max = 130 K y
  τ = 20 min, sin dato del fabricante, en el peor caso de "2 h a potencia máxima".
- La referencia científica pasa de −10·log a −20·log. También se corrige "8 Ω → 10 Ω a 70 °C":
  son 9.6 Ω.

**Números de referencia:**

| Caso | Antes | Después |
|---|---|---|
| 2 h: ΔT = 129.68 K, R_hot/R_cold = 1.5096 | 1.8 dB | **3.6 dB** (3.578) |
| 1 h: ΔT = 123.5 K | 1.7 dB | **3.4 dB** |
| ΔT = 100 K | — | 2.879 dB (Cu); 2.941 dB (Al, α = 0.00403) |

**Test que fijaba el error:** `electrical.test.ts` caso 1 exigía < 3 dB a 1 h ("1–2.5 dB
típico"). Ahora exige 3.4 dB, con la derivación en el comentario.

**Límites:**
- Solo cuenta la resistencia de la bobina, sin la variación de Bl ni de la suspensión.
- La temperatura no depende del nivel de programa real: es el peor caso declarado.

**Pendiente:**
- Resistencia térmica y τ por modelo de altavoz, y ΔT = P_bobina·R_th con la potencia de
  programa (1/8 o 1/3).

### 3. Neutro con armónicos triplen (IEC 60364-5-52 Anexo E) y kVA del generador (MED)

**Antes.**
- El neutro era solo la suma vectorial de las fundamentales: ≈ 0 A con fases equilibradas, aunque
  las fuentes conmutadas y los rectificadores con condensador inyectan 3.er armónico.
- El feeder de 4 conductores se elegía sin reducción por armónicos.
- En monofásico, el neutro se calculaba con el reparto en tres fases.

**Después.**
- **Neutro:** I_N = √(I_N1² + I_N3²), donde:
  - I_N1 es la suma vectorial de las fundamentales, I_1,k = I_k·√(1 − h3²);
  - I_N3 = h3·ΣI_k, porque los triplen están en fase.
  - Con carga equilibrada, I_N = 3·h3·I.
  - En monofásico, I_N = I_fase.
- **Contenido de 3.er armónico:** el medido, en el campo nuevo `AppState.thirdHarmonicPct`
  ("3.er armónico medido" en Configuración). Sin medida se usa la **cota superior**
  h3 ≤ √(1 − PF²): con tensión senoidal, PF = (I_1/I)·cos φ_1 ≤ I_1/I (IEEE Std 1459-2010). Es
  conservadora para el neutro. La UI y el PDF indican si es "medido" o "estimado por PF, cota
  superior" y desglosan desequilibrio y 3.er armónico.
- **Feeder trifásico**, IEC 60364-5-52 Anexo E, Tabla E.52.1:

  | h3 | Sección por | Factor |
  |---|---|---|
  | 0–15 % | fase | 1.0 |
  | 15–33 % | fase | 0.86 |
  | 33–45 % | neutro (I_N = 3·h3·I_B) | 0.86 |
  | > 45 % | neutro | 1.0 |

  `calculateCableSize` exige I_z·k ≥ max(I_B, I_n, I_N). El neutro del cable multipolar tiene la
  misma sección que las fases y, por encima del 33 %, la fija él (`neutralSizeMm2`). El PE sale de
  la sección resultante (Tabla 54.2).
- **kVA del generador = kW/cos φ:** ya estaba corregido en la corrección 3 (2026-10-16). Aquí solo
  se verifica con un test.

**Números de referencia.** El ejemplo resuelto del Anexo E (I_B = 39 A, PVC método C) se
reproduce exactamente:

| h3 | Corriente de diseño | Sección |
|---|---|---|
| 10 % | 39 A | 6 mm² |
| 20 % | 45.3 A | 10 mm² |
| 40 % | 54.4 A (neutro 46.8 A) | 10 mm² |
| 50 % | 58.5 A (neutro) | 16 mm² |

| Caso | Antes | Después |
|---|---|---|
| Neutro equilibrado 100 A, h3 = 40 % | 0 A | 120 A |
| Neutro (100, 50, 50) A, h3 = 30 % | 50 A | 76.65 A |
| Cota por PF | — | PF 0.95 → 31.2 %; 0.99 → 14.1 %; 0.70 → 71.4 % |
| Proyecto de referencia (genérico, PF 0.95) | neutro 17 A | **86 A**; con h3 medido = 0 vuelven los 17 A |
| 125 A/fase, PF 0.95, sin medida | feeder 70 mm², PE 35 | **95 mm², PE 50** (banda 15–33 %: 160/0.86 = 186 A > 184 A de 70 mm²) |

**Tests.**
- `harmonicNeutral.test.ts`: 13 casos (bandas del Anexo E, cota por PF, neutro e integración).
- `conductorSizing.test.ts`: el caso de 125 A/fase pasa h3 = 0 explícito y conserva 70 mm²; un caso
  nuevo con la estimación exige 95 mm².
- Snapshot de regresión: solo cambia `neutral`, de 17 a 86 A.

**Límites:**
- Toda la distorsión se atribuye al 3.er armónico. Es la cota superior y sobrestima el neutro con
  amplificadores PFC reales.
- No se modelan el 9.º ni el 15.º por separado.
- La caída de tensión del feeder no incluye la corriente de neutro.
- El Anexo E no se aplica a los circuitos monofásicos de zona, donde no corresponde.

**Pendientes:**
- 3.er armónico por modelo de amplificador desde las hojas de datos.
- Conductores unipolares con neutro de sección distinta (Powerlock).
- En monofásico, `phaseLoad.l1..l3` sigue mostrando el reparto trifásico; solo se corrigió el
  neutro.

### 4. Salidas fabricadas (MED)

Regla del proyecto: nunca `Math.random()` en resultados ni constantes mágicas sin fuente. Cada
salida se sustituyó por un cálculo con un motor existente o se eliminó. Búsqueda de
`Math.random` en `utils/**`, `components/**`, `hooks/**`, `lib/**` y `App.tsx`: el único caso era
el de `zoneAnalysis.ts`.

| Salida | Antes | Después | Referencia |
|---|---|---|---|
| `zoneAnalysis.calculateZoneLFAnalysis`: frecuencias problemáticas | `frequencies.filter(() => Math.random() > 0.5)` si σ de la suma energética > 6 dB (no determinista) | Suma **compleja** de los subs por frecuencia en cada punto (`subComplexLevelAtPoint`, con delay y polaridad). Se marca la frecuencia si σ espacial > 6 dB, el mismo umbral de antes, ahora por frecuencia. Determinista | Superposición de monopolos (Kinsler cap. 7) |
| `arrayModes`: rechazo de end-fire | 15 + 2·(N − 4) dB (× 0.6 / 0.8 según spacing) | Factor de array en campo lejano (`axialRejectionDb`): 20·log10(\|AF(0°)\|/\|AF(180°)\|), con límite de 40 dB = −`SUMMATION_FLOOR_DB` | Kinsler §7.3–7.4; Olson §1.8 |
| `arrayModes`: rechazo de CSA | 12 + 2·min(N_f, N_r) dB (× 0.8 si hay desbalance); rear a −2 dB | El mismo factor de array. Ganancia del rear **0 dB**: es la que da el null trasero en campo lejano; −2 dB no tenía fuente y limita el null a −13.7 dB | Ídem |
| `arrayModes`: gradiente | Rechazo 15 × puntuación (0.5/0.7/0.9 + 0.1 por bins de spacing), "microDelay" del 10 % del tiempo de propagación, rear a −3 dB | Rechazo por factor de array con las posiciones reales, sin microDelay, rear a 0 dB. Puntuación = rechazo/20 dB, una escala de presentación declarada (`REJECTION_FULL_SCORE_DB`) | Ídem |
| `buildArrayConfiguration`: ancho de haz y banda | 90/120/110° fijos; banda f/8…2f; puntuación rechazo/20 o /15 según el modo | Ancho a −6 dB del factor de array (`beamwidth6dBDeg`); banda contigua con rechazo ≥ 10 dB, criterio declarado (`patternBandHz`); rechazo con posiciones y procesado reales | Ídem |
| `index.ts`: `subArrayStats.rearRejectionDB` (tarjeta "Rechazo Trasero", PDF) | CSA 15 dB, end-fire 12 dB fijos | Factor de array de la topología recomendada (λ/4 a 63 Hz, 2:1 en CSA), promediado en energía en la **octava de 63 Hz** (`bandAxialRejectionDb`, bordes IEC 61260-1). Subtítulo de la UI: "Octava 63 Hz · campo lejano" | Ídem |
| `advancedAnalysis.autoOptimize`: mejora | +5 % de cobertura si había cambios; −1.5 dB de variación por cada cambio de ganancia | Heatmap **recalculado** con los elementos optimizados (`calculateHeatmap`, misma frecuencia, grid y objetivo); nuevo parámetro `environment` | Motor de beamforming |
| `systemEngine`: fila "Outfills (L/R)" | delay 0.5 ms + precedencia, 10/12 m, SPL = máximo del main − 3 dB, trim −3 dB, todos fijos | **Eliminada**: el estado no guarda la posición ni el ángulo de los outfills, así que no hay modelo defendible. Siguen en la logística, el patch y el BOM | — |
| `systemEngine`: `splAtTarget` de torre | SPL a 1 m + 20·log N − 20·log10(distancia **escenario → torre**): la torre evaluada a 60 m de sí misma | Nivel de la torre sin trim en **su** punto de referencia, el mismo que el delay y el trim (`gainTrimReference.towerLevelDb`, splEngine). La pérdida atmosférica de la torre se calcula en el tramo torre → punto de referencia | Corrección 8 (2026-10-17) |
| `roomEQ`: "mejora de STI por EQ" | STI(RT, 15 dB + 0.5 dB por filtro, máx. 3 dB): suposición sin base | **Eliminada** de la salida, de la UI (tarjeta) y del cálculo. Se añade una recomendación que lo explica. El tipo queda como `@deprecated` para proyectos antiguos; la sección del PDF no se dibuja porque el campo ya no se rellena (pdfGenerator no se tocó) | IEC 60268-16: el EQ escala por igual el campo directo y el reverberante |

**Números de referencia (en el test).**

| Caso | Antes | Después |
|---|---|---|
| End-fire N = 3, d = λ/4 | 10 dB | 20·log10 3 = **9.54 dB** |
| End-fire N = 4, d = λ/6 | 10 dB | 20·log10 4 = **12.04 dB** (\|sin(4π/3)/sin(π/3)\| = 1) |
| End-fire N = 4, d = λ/4 | 15 dB | null teórico → **40 dB** (límite) |
| CSA 1 + 1, d = λ/4 | 14 dB | null → 40 dB, y +6.02 dB al frente |
| CSA 2 + 1, d = λ/4 | 14 dB | 20·log10(3/1) = **9.54 dB** |
| Dos fuentes en fase a λ/2 | — | ancho a −6 dB = 2·asin(2/3) → **84°** |
| `subArrayStats` CSA, 12 subs (8 + 4) | 15 dB | **9.1 dB** en la octava de 63 Hz; el test lo recalcula de forma independiente |
| `subArrayStats` end-fire, 12 subs | 12 dB | **23.7 dB** calculados (el test acota entre 12 y 40 dB) |
| Torre del proyecto de referencia | 124.5 dB | **134.3 dB** a 66 m; coincide con el nivel de la torre del trim (corrección 8) |

**Tests.**
- `fabricatedOutputs.test.ts`: 16 casos.
- `roomEQ.test.ts`, caso 10: exigía `stiImprovement` con after ≥ before; ahora exige que no exista
  y que la recomendación esté presente.
- `speakerModels.test.ts`: la torre pasa de 124.5 a 134.3 dB, con la explicación en el comentario.
- Snapshot de regresión: solo cambia `splAtTarget` de la torre, de 124.5 a 134.3.

**Límites:**
- El factor de array usa monopolos idénticos en campo lejano, sin directividad propia de la caja
  ni suelo. En un CSA real, el rear que mira al escenario y la directividad de las cajas
  frontales mejoran el rechazo. Por eso el 2:1 del CSA da 9.1 dB en monopolos: el null queda
  limitado por |N_f − N_r|.
- En campo cercano, la ganancia óptima del rear sería 20·log10(r/(r + d)).

**Pendientes:**
- `predictedCoherence` (index.ts): distancia crítica exterior de 25 m y factor de viento
  1 − v/20, ambos heurísticos sin fuente. Siguen en la salida y en el snapshot; hay que sustituirlos
  o declararlos como estimación en la UI.
- `zoneAnalysis`: `avgRearRejection` sigue en 0 ("requeriría análisis"), aunque ningún consumidor
  lo usa. La "uniformidad" 100 − 10·σ es una escala de presentación.
- `subwoofer/index.ts`: spacing de 1.5 m y reparto 60/40 en CSA siguen fijos en la construcción de
  elementos. La recomendación del CSA de `index.ts` es 2:1: hay que unificarlas.
- `autoOptimize`: la subida de ganancia de las torres (≤ 3 dB, según la distancia a las zonas
  bajas) sigue siendo heurística, aunque su efecto ya se mide con el heatmap.
- Frontfill: la geometría de referencia (oyente a 3 m, caja a 0.2 m y 1.5 m de altura) es fija.

### 5. Pies → metros una sola vez al ingresar los datos (MED)

**Antes.** `tower.distanceUnit === 'ft'` solo se respetaba en `systemEngine`, `alignment` y
`splEngine`. Estos módulos usaban `tower.distance` tal cual:
- el beamforming (`index.ts`, posición de los elementos de torre);
- la logística (tirada de cable) y el BOM;
- el heatmap 3D (`heatmapEngine.ts:84`);
- el DXF y el visor 3D.

Una torre a 200 ft quedaba a 60.96 m en el delay y a 200 m en el beamforming. Además, App.tsx
creaba las torres nuevas con `distanceUnit` heredado del proyecto, aunque la UI pide la distancia
en metros ("Dist. (m)").

**Después.** Nuevo módulo `utils/physics/units.ts`:
- `FT_TO_M = 0.3048`, exacto (International Yard and Pound Agreement, 1959; NIST SP 811,
  Apéndice B).
- `toMeters(valor, unidad)`.
- `normalizeTowerDistances` para la UI: torres en metros y `distanceUnit` en 'm'. La altitud se
  conserva porque su unidad es una preferencia de visualización.
- `normalizeStateUnits` para el motor: torres y altitud en metros. Es idempotente y no muta la
  entrada.

La conversión se hace **una vez a la entrada**:
- **UI:** al cargar un proyecto (`useProjectManager`: desde la API y desde la caché local). Las
  torres nuevas son siempre 'm' (App.tsx).
- **Motor:** al entrar en `runSystemSimulation` y en `generateHeatmapTexture`, para los estados
  que no pasan por la UI (tests, API, proyectos antiguos). `heatmapEngine.ts` solo cambia en esa
  línea de entrada.

Las seis conversiones sueltas (`=== 'ft' ? × 0.3048`) de systemEngine, alignment (×3), splEngine,
index, acoustics, roomEQ y ResultsVisualizer pasan a usar `toMeters`: una sola definición de la
conversión. Sobre un estado ya normalizado no hacen nada.

**Números de referencia (en el test):**

| Caso | Antes | Después |
|---|---|---|
| 200 ft | — | **60.96 m**; altitud 1000 ft → **304.8 m** |
| Torre del proyecto de referencia expresada como 196.85 ft | delay y trim iguales a la de 60 m, pero elementos del beamforming a 196.85 m y cable de 246 m | todo idéntico a la torre de 60 m: elementos a 60 m y cable de ⌈60·1.1 + 20 + 1.5·6⌉ = **95 m** |

**Límites:**
- `distanceUnit` solo declara la unidad de `distance`. La altura y el ancho de la torre se tratan
  en metros: es lo que muestra la UI y lo que el motor hizo siempre.
- El visor 3D y el DXF dependen de la normalización de la UI (al cargar), no tienen la suya.

**Pendiente:**
- Si en el futuro la UI permite introducir pies, convertir en el `onChange` o guardar la unidad
  por campo.
- `AppState.distanceUnit` global ya no tiene uso en el motor.

