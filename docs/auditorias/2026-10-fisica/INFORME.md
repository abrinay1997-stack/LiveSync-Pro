## LiveSync Pro physics audit: findings, verified numerically

**Method.** I read all of `utils/physics/**`, `systemEngine.ts` and `heatmapEngine.ts`, then checked the doubtful formulas with independent scripts run through `npx tsx`. No repo files were modified. The scripts are in `/tmp/claude-0/-home-user/8a971fbe-4f12-5cd9-af15-5a2142d7b486/scratchpad/physics-audit/` (`atmo.ts`, `linearray.ts`, `splay.ts`, `misc.ts`, `sti.ts`, `defaults.ts`, `olson.ts`). Items already fixed in CORRECCIONES_APLICADAS are not repeated unless they are still broken.

**Verified correct (no action needed):**
- **ISO 9613-1:** matches my independent implementation of the exact formula to 0.001 dB/km (63 Hz 0.122, 1 kHz 4.665, 4 kHz 29.67, 8 kHz 105.3 dB/km). The only difference from the ISO table is that the code uses nominal rather than exact band-centre frequencies (8 kHz: 105.3 vs 103.9), under 1.5 %.
- **Room formulas:** Sabine and Eyring expressions, Dc = 0.057·√(QV/T), and the Rayleigh mode formula.
- **Delays:** tower delay method in `delays.ts`; end-fire and gradient delay = d/c.
- **Crossovers:** LR/BW relative-phase table.
- **Electrical:** 3-phase neutral vector sum, damping factor, 125 % breaker rule.

### Prioritized findings

| Sev | file:line | What the code does | Correct physics / reference | Numeric impact | Fix |
|---|---|---|---|---|---|
| CRITICAL | coupling.ts:457 | `elevation = elevationRaw − splayAngle`, with splay positive = downward | Element on-axis lies at −splay elevation, so it must be `elevationRaw + splay` | A box aimed 10° down gives −13.4 dB to a listener on its own axis and 0 dB to one 10° above. In the reference J-array the front rows read 11–17 dB low at 1–4 kHz. | Flip the sign. Add a site (bumper) angle so box 0 is not tilted by `splays[0]`. |
| CRITICAL | electrical.ts:111-145, 256, 268, 98-105 | Cables sized by voltage drop only. Earth (PE) conductor sized by voltage drop. Breaker silently capped at 250 A. | IEC 60364-5-52 ampacity (with derating) **and** ΔU; PE per IEC 60364-5-54 Tab. 54.2 | 125 A over 5 m → 6 mm² (rated ~40–50 A). 200 A → 16 mm². A 641 A/phase load gets a 250 A breaker and 70 mm² cable. Fire risk. | Pick the smallest size that meets both the ampacity table and ΔU. Raise an error when the required size exceeds the largest standard size. |
| HIGH | index.ts:1050; electrical.ts:161 | Mains draw = rated **output** × 1.15, treated as continuous | Use the manufacturer's 1/8-power current (pink noise, IEC 60065 practice), or I = P·duty/(η·V·pf) | 16× PLM 20000Q → 368 kW, 641 A/phase, 460 kVA. Realistic is ≈45–55 kW (~8× lower). | duty = 1/8 (music) or 1/3 (heavy), η ≈ 0.8, plus idle draw; kVA = kW/pf. |
| HIGH | systemEngine.ts:44-47; alignment.ts:174 | Sub delay = subDistance/c. Flown height and listener position ignored. | Δt = (\|P_main−L\| − \|P_sub−L\|)/c at a reference listener | PA at 12 m, listener at 20 m: true Δt = 7.2 ms (207° at 80 Hz, **−6.7 dB**). Code reports 0 ms and +6 dB. | Compute at a reference point (FOH or ⅔ depth) using acoustic centres. |
| HIGH | alignment.ts:249-260; systemEngine.ts:126 | Tower trim compares the main's level *at the tower* with the tower's **1 m** level | Compare both systems' levels at the same listener point | Reference project: trim −24 dB, so 20 m behind the tower it sits 20.5 dB below the main. Correct trim ≈ −0.5 dB. `gainShading.test.ts` locks in the bug. | trim = L_main(ref) + Δ − L_tower(ref), using the reference point from `calculateTowerDelayMs`. |
| HIGH | coupling.ts:149-198, 536 | Element vertical dispersion (5–10°, an HF waveguide value) applied at every frequency with 1/√f scaling. Horizontal is a fixed 80° that narrows to 40° at 8 kHz. | Element is a piston of height h (wide below c/h). Constant-directivity horn stays ~70–110° (Olson; manufacturer data) | 0.35 m box at 1 kHz: model gives 14°, real is ≥60°. HF horizontal coverage is halved. | Use per-model balloons. Minimum fix: D(θ) = sinc(k·h/2·sinθ) below c/h, waveguide value above, horizontal angle taken from model data. |
| HIGH | coupling.ts:547, 810; index.ts:423 | Heatmap = coherent sum of datasheet **peak broadband** SPL at a single frequency, compared with the LEQ target | Band level ≈ L_peak − crest (12 dB) − 10·log(number of bands); spatial maps use band averages | Reference project at 1 kHz: max 130 dB, coverage 99 % against a 105 dB target. Optimistic by about 20 dB. Single-frequency nulls swing 30 dB between grid cells. | 1/3-octave complex sum over ≥5 sub-frequencies, power-averaged, with crest and band corrections. |
| HIGH | useProjectManager.ts:7; App.tsx:186; index.ts:935-961 | Default and newly added model names ('L-Acoustics K2', 'Kara') never match `includes("K2 (SPL 147)")`. Logistics uses `===`, which never matches. | — | Falls back to generic 140/138/130 dB. Towers are dropped from beamforming (40 → 24 elements). Max SPL 161.4 → 155.6. | Stable model IDs; fail loudly when a model is not found. |
| HIGH | roomEQ.ts:145, 167, 184, 201 | `Math.min(-6, x)` is used as a cap, so the cut is always at least 6 dB and has no lower bound | Should be `Math.max(-6, x)` | Indoor reference room: low shelf **−67 dB**, bell −35 dB, high shelf −34 dB, notches at 6/9/11 Hz | Use `Math.max`. Only notch modes inside the PA passband and below Schroeder. |
| HIGH | acoustics.ts:246-281; roomEQ.ts:22 | RT60 has no audience absorption and no air term. Sabine/Eyring switch at ᾱ = 0.3 jumps 16 %. | A = ΣSα + S_aud·α_aud(occupancy) + 4mV (Kuttruff); always Eyring | Reference indoor room: 12.4 s, against ≈1.6 s with a standing audience. This drives STI to 0.13 and causes the absurd EQ. | Add audience absorption and air absorption m(f) from ISO 9613-1. |
| HIGH | coherenceCalculator.ts:214-222; subwoofer/crossoverAnalysis.ts:115 | Summation gain = 20·log(1+cosφ). The prior audit marked this correct. | \|1+e^{jφ}\| → 10·log(2+2cosφ) | Error: 3 dB at 90°, 6 dB at 120°, 11.7 dB at 150° | Replace the formula. |
| HIGH | index.ts:1025; rigging.ts:239-261 | Wind area 0.15 m²/box. Wind added to leg tension by root-sum-square. | K2 front face 0.47 m², K1 0.59 m². In-plane bridle statics: T = W/(2cosθ) + H/(2sinθ) | 12× K2 at 15 m/s: wind 35 kg vs 111 kg. Leg tension 580 vs 688 kg (unconservative). | Use per-model face area. Correct statics. Use the unused `safetyFactor`. Solve centre-of-gravity / pull-back point loads. |
| MED | splEngine.ts:194-209 | Omni sources, spherical spreading from 1 m. Coherent "peak" sum or energy "program" sum (+10logN, also used for subs). | Line source is cylindrical inside the Fresnel zone (Ureda/Heil) | Exact 12-box sum vs model: peak overestimates **+9–10 dB** inside L²f/2c. Program underestimates **−10.8 dB** at low frequency (subs, far field). Towers count fully *in front of* themselves. | Banded complex sum with directivity. |
| MED | subwooferPhysics.ts:192-242, 66-124 | Extra "mutual coupling" up to +3.5 dB. Wall closer than λ/4 counted as +6 dB. +6 dB ground gain added to a datasheet value that is often already half-space. | Superposition already contains mutual coupling. A source at λ/4 from a wall produces an SBIR **null** (Allison). | Up to +3.5 dB double count. A rear wall at 1.07 m reads +10 dB at 80 Hz where physics gives a deep null. | Remove the factor. Model boundaries as image sources. Record each datasheet's reference space. |
| MED | index.ts:229-275 | Box position z = top − i·h·cos(cum). No depth offset. | Cumulative chain geometry | Bottom box 0.54 m too high and 0.95 m depth offset missing, so HF phase is meaningless | Accumulate h·(cos, sin) of the mid-angle per box. |
| MED | acoustics.ts:311-343; coupling.ts:112-116, 652-663 | Null depth = 20·log(1−R). Single real R per ground type. `calculateGroundReflection` adds +π and still uses y as height (old axis convention). | p = 1 + Q·(r1/r2)·e^{jkΔr}, with Q from Delany–Bazley/Attenborough. Rigid ground has no phase inversion. | Code gives −26 dB; including r1/r2 gives −10 to −15 dB within 10 m | Proper spherical-wave Q; fix the latent axis bug. |
| MED | index.ts:845-853 | Olson straight-line sinc at 8 kHz applied to a J-array | Not valid for a curved array | Reference project: false "41 dB HF loss" warning at every target from 15 to 35 m | Remove, or use the curved array factor. |
| MED | acoustics.ts:214-243 | STI is a real MTF calculation but diffuse-field only. β redundancy omitted. No masking or threshold terms. SNR hard-coded to 20 dB (index.ts:715). | IEC 60268-16 ed.4: m = \|q + 1/(1+jx)\|/(1+q)·(1+10^(−SNR/10))⁻¹, with q = (Dc/r)² | Underestimates by 0.10–0.24 at r ≤ Dc (T = 2 s: 0.43 vs 0.59) | Add the direct-field term and per-band SNR. |
| MED | acoustics.ts:17-26 | Mode indices p, q, r ≤ 4. No Schroeder frequency anywhere. | f_S = 2000·√(T/V) | 30×20×10 m room: 124 of 5566 modes ≤200 Hz listed, highest 80 Hz. The crossover/mode warning is meaningless above f_S. | Loop to 2·L·f_max/c; skip modal analysis above f_S. |
| MED | helpers.ts:116-118; EnvironmentalControls.tsx:65 | c += w·cos(dir) applied to every path, even indoors. Weather API's meteorological "from-north" bearing written into a stage-relative field. Humidity term too small. | c_eff = c + w·(û_wind·û_path); Cramer (1993) | 35 °C / 80 % RH: −2.1 m/s vs Cramer (1.7 ms per 100 m). 5 m/s wind with arbitrary sign: ±4.4 ms on a 300 ms tower. | Cramer formula; stage azimuth; per-path wind; no wind indoors. |
| MED | electrical.ts:62-92, 268; index.ts:1106 | Voice-coil compression = 10·log(R_hot/R_cold), independent of drive level. Neutral ignores triplen harmonics. Generator kVA ignores pf. | SPL ∝ 1/R → 20·log; IEC 60364-5-52 Annex E for neutrals | 1.8 dB reported vs 3.6 dB | Fix as described. |
| MED | heatmapEngine.ts:28-99 | Arbitrary source weights (PA 70+20logN, subs 115+18logN, towers 126+20logN). Ignores feet. | — | The PA sits ~40 dB below the towers, so the "relative" map shows only subs and towers | Feed it `systemLevelAtPoint`. |
| MED | zoneAnalysis.ts:366; advancedAnalysis.ts:330; arrayModes.ts:96-336; index.ts:697-706; systemEngine.ts:84-118; roomEQ.ts:363 | Fabricated outputs: `Math.random()` "problem frequencies"; fixed "+5 % coverage"; hard-coded rejection (12+2n, 15/12 dB); fixed outfill values; tower SPL evaluated at the stage-to-tower distance; "EQ adds SNR" assumption. | — | Non-deterministic or invented numbers | Compute from the engines, or remove. |
| MED | index.ts:298; heatmapEngine.ts:84; index.ts:994 | `tower.distanceUnit === 'ft'` ignored | — | 200 ft treated as 200 m | Convert once at ingest. |
| LOW | acoustics.ts:297 | Q = 36000/(H·V) | Molloy: Q = 180/asin(sin(θ/2)·sin(φ/2)) | 90°×50°: 8.0 vs 10.35 | — |
| LOW | acoustics.ts:161-196 | Refraction radius from day-vs-night ΔT | R = c/(dc/dz), dc/dT ≈ 0.6 m/s/K, needs a vertical gradient | Off by ~17× | — |
| LOW | acoustics.ts:78 | Fixed 3 dB loss per bounce | −10·log(1−α) | — | — |
| LOW | flexibleZones/index.ts:213; aggregator.ts:59; zoneAnalysis.ts:355; frequencySweep.ts:102 | Arithmetic averages of dB values; arithmetic mean of phase | Energy average; circular mean via atan2(Σsin, Σcos) | — | — |
| LOW | advancedAnalysis.ts:173 | log10(0) when pressures are equal | — | Returns −Infinity | — |
| LOW | alignment.ts:142 | Drift module computes its own "originalDelay" | Should use `delays.ts` | 190.5 vs 186.1 ms | — |
| LOW | precedenceAnalysis.ts:43-64, 145 | Precedence classified by time only. Hard-coded 10 ms ignores `state.precedenceMs`. | Haas curve: level vs delay | — | — |
| LOW | acoustics.ts:148 | WST compliance uses a fixed 10° splay limit | Per-model maximum splay | — | — |
| LOW | arrayModes.ts:297 | 10 % "microDelay" in gradient arrays | No physical basis | — | — |
| LOW | electrical.ts:277 | Single-phase main breaker labelled "3P" | Should be 2P | — | — |
| LOW | rigging.ts | Hoist safety factor labelled "BGV-C1" | BGV-C1 / D8+ requires double brake or a 2:1 derating | — | — |

### What it would take to match or beat ArrayCalc, Soundvision, MAPP 3D and EASE Focus 3

1. **Measured source data.** Use complex balloons per element (GLL/CLF or equivalent: magnitude and phase vs frequency, 1/24 octave, 5° or finer), with each element's acoustic centre and the real rigging geometry (inter-box angles, site angle, bumper). The current model has no element phase response and treats directivity as a heuristic.
2. **Phase-accurate multi-source sum.** One complex-pressure engine for all sources (PA L/R, subs, towers, fills), including the DSP filters (FIR/IIR transfer functions, delays, polarity) and the drivers' natural responses. Present results as 1/3-octave or octave power-averaged maps, plus broadband A/C-weighted maps scaled to a calibrated LEQ (crest factor and per-band level).
3. **Boundaries and audience.** Image sources for ground and walls, with impedance-based reflection (Delany–Bazley); excess attenuation over the audience plane (ISO 9613-2 / grazing-incidence models); 3D venue geometry with audience planes (EASE-style) and ray tracing for reverberant energy.
4. **Room acoustics.** Per-band RT from materials, audience and air (Eyring); per-receiver direct/early/late split; IEC 60268-16 STI (and STIPA) with direct field, masking and noise. Statistical model above Schroeder, modal model below.
5. **Mechanics.** Safety factor per link (inter-box link loads along the hang), front/rear motor loads with centre of gravity, wind on real areas per EN 13814 / EN 1991-1-4.
6. **Optimization and validation.** Automatic splay/site/gain-shading optimizers on band-limited uniformity targets, like Soundvision Autosplay or ArrayCalc's array processing. Cross-validate against vendor tools and measurements (the Phase 5 step the prior audits list as still pending).

Several existing tests lock in buggy behaviour and will need updating with the fixes. `gainShading.test.ts` is the clearest case; the regression snapshot will also change.
---

## Correcciones aplicadas (2026-10-16)

Cada corrección va en su propio commit, con referencia normativa en el código y un test numérico.
El snapshot de regresión (`tests/regression/__snapshots__/systemSimulation.test.ts.snap`) solo cambió
con la corrección 1. El proyecto de referencia es outdoor y usa amplificador genérico, así que las
correcciones 2 a 6 no alteran sus números congelados. Suite: 152 → 189 tests, todos en verde; `tsc` limpio.
Segunda tanda (2026-10-17, correcciones 7–9): el snapshot cambió con la 7 (delay de sub y fase en fc) y la 8
(trim de torre); la 9 no lo altera. Suite: 192 → 214 tests en verde; `tsc` y `npm run build` limpios.

| # | Sev | Corrección | file:line (tras el fix) | Antes → después | Test |
|---|---|---|---|---|---|
| 1 | CRITICAL | Signo del splay: θ_off = elevación + splay (Ureda, JAES 2004) | `coupling.ts:~457` (commit `edc8a7e`) | Caja 10° abajo, 4 kHz: −13.4 dB en su propio eje → 0 dB en eje y −9.2 dB a 10°. Heatmap avg 8k 107.7 → 117.9 dB | `splaySign.test.ts` |
| 2 | CRITICAL | Conductor: menor sección Cu 1.5…240 mm² que cumple **a la vez** la ampacidad IEC 60364-5-52 Tab. B.52.4/B.52.5 (método C, corrección por temperatura Tab. B.52.14, I_z ≥ I_n según IEC 60364-4-43 §433.1) y la ΔU del Anexo G (ec. G.1). PE según IEC 60364-5-54 Tab. 54.2. Breaker: calibres normalizados hasta 1600 A; si no hay calibre, `null` + error (antes recorte silencioso a 250 A). El BOM ya no cae a 250 kVA. Los errores se muestran en ResultsVisualizer y en el PDF | `electrical.ts:221` (breaker), `:249` (tabla), `:284` (PE), `:343` (cable); `index.ts:1557` (BOM) | 125 A / 5 m: 6 mm² (I_z 41 A) → 50 mm² (144 A), o 70 mm² con I_n 160 A. 641 A/fase: breaker 250 A + 70 mm² → breaker 1000 A + **error** de feeder (>240 mm², usar conductores en paralelo). PE: antes por ΔU con I/2 → Tab. 54.2 | `conductorSizing.test.ts` (12) |
| 3 | HIGH | Consumo de red: P_in = P_out,nom·d/η + P_idle, con d = 1/8 por defecto (IEC 60065 §4.2.4 / IEC 62368-1 Anexo E) o 1/3 (nuevo `AppState.ampDutyProfile` y selector en Configuración). η = 0.8 en Class-D; en Class-AB, η = (π/4)·√d. Reposo genérico 200 W. kVA = kW/cos φ; generador = S×1.25 (carga ≤ 80 %, ISO 8528-1). La corriente por zona sale del consumo real (antes 875 W fijos) | `electrical.ts:172`, `:455`; `index.ts:1058`, `:1120`, `:1557` | 16 × PLM 20000Q: 368 kW / 641 A/fase / "460 kVA" → **53.2 kW / 93 A / 54.3 kVA** (generador 68 kVA). Breaker principal 1000 A → 125 A; feeder 50 mm² sin errores | `mainsDraw.test.ts` (5) |
| 4 | HIGH | Room EQ: `Math.min(-cap, x)` → `Math.max(-cap, x)`. Notches de modos solo entre el borde inferior de la octava más baja del sistema (IEC 61260-1: 22.3 Hz con subs, 44.5 Hz sin) y f_S = 2000·√(T125/V) (Schroeder–Kuttruff) | `roomEQ.ts:26`, `:37`, `:137`, `:159`, `:169`, `:186`, `:203` | Sala de referencia indoor: low shelf −67.4 → −6.0 dB; bell 800 Hz −35.4 → −4.0 dB; high shelf −33.5 → −3.0 dB; notches 5.7/8.6/11.4 Hz (−6 dB) → 22.9/25.7/34.3 Hz (−4 dB); respuesta a 63 Hz −67.5 → −6.4 dB | `roomEQCaps.test.ts` (6) |
| 5 | HIGH | Suma coherente de dos fuentes iguales: G = 10·log10(2+2cos φ), con suelo documentado de −40 dB, como fuente única (`helpers.coherentSummationGainDb`). Corregido también `flexibleZones/zoneAnalysis.ts`, que repetía la fórmula errónea | `helpers.ts:26`; `coherenceCalculator.ts:217`; `subwoofer/crossoverAnalysis.ts:117`; `flexibleZones/zoneAnalysis.ts:454` | 0/90/120/150/180°: +6.02/0/−6.02/−17.5/−40 → **+6.02/+3.01/0/−5.72/−40 (suelo)** dB. `crossoverFilters.test.ts` aceptaba ~0 dB a 90° y ahora exige +3.01 dB | `summationGain.test.ts` (7) |
| 6 | HIGH | RT60 por banda: T = 0.161V/(−S·ln(1−ᾱ) + 4mV), siempre Eyring, con aire de ISO 9613-1 (T/HR corregidas por ocupación, presión por altitud). Público de pie a 2 p/m² × A_persona(f) = 0.15…0.55 m², proporcional a la ocupación, que sustituye la absorción del suelo. Banda ancha = T_mid (ISO 3382-1). Una sola fuente (`calculateRT60ByBand`) para `acoustics.ts` y `roomEQ.ts` | `acoustics.ts:272`, `:292`, `:320`, `:352`; `roomEQ.ts:103` | Sala de referencia indoor: 12.4 s (con o sin público) → 11.3 s vacía / **1.29 s con público de pie** (bandas 125 Hz 4.5 s, 1 kHz 1.19 s); STI 0.13 → 0.52; Dc 3.7 → 11.5 m. Salto Sabine→Eyring en ᾱ = 0.3: 19 % → 0. `golden.test.ts` fijaba Sabine sin aire (14.64 s) y ahora exige 13.32 s | `rt60Audience.test.ts` (7), `golden.test.ts` |
| 7 | HIGH | Delay sub↔main con geometría: Δt = (\|P_main−L\| − \|P_sub−L\|)/c en el oyente de referencia (FOH sobre el eje; si falta, 2/3 de `targetDistance`), main a `paHeight` (centro del array) en x = ±W/2 en estéreo, subs en el suelo (centro acústico 0.5 m) en y = `subDistance`, oído a 1.7 m (Kinsler cap. 5). Se informa la fase en fc y la suma 10·log10(2+2cos φ) sin delay y el residuo tras delay + polaridad (nuevo `CalculationResult.subMainAlignment`, UI y PDF). `phaseAlignment` usa la misma diferencia de camino. Si el main llega antes se indica retrasar el main (antes salía un delay negativo). La polaridad del sub es la que acompaña al delay. Se rompió la importación circular `alignment.ts` → índice | `alignment.ts:~170` (`calculateSubMainArrivalAlignment`, `calculateSubMainAlignment`); `systemEngine.ts:~49`; `index.ts:~836` | Ejemplo de la auditoría (PA 12 m, oyente 20 m, 80 Hz): 0 ms / +6 dB → **7.17 ms**, 206.6°, **−6.75 dB** sin delay; +6.02 dB con delay. Proyecto de referencia (estéreo, PA 6 m, FOH 40 m): `subAlignmentDelay` 0 → **1.91 ms**; `phaseAlignment` 0° / +6 dB → 55.1° / +5.0 dB | `subMainGeometry.test.ts` (6), snapshot de regresión |
| 8 | HIGH | Trim de torres: trim = L_main(ref) + Δ − L_torre(ref) con los dos niveles en el **mismo** punto: la profundidad de `calculateTowerDelayMs` (torre + 30 % del tramo hasta el fondo, mínimo 3 m), a 1.7 m, en línea con la posición de torre más cercana al eje. Niveles con la suma del sistema (`splEngine`, modo programa 10·log N, 20·log r, aire ISO 9613-1 a 2 kHz): todos los hangs del main contra todas las posiciones de esa torre con trim 0. Δ = +3 dB si la precedencia está en la ventana de fusión de Haas, 5–30 ms (JAES 20(2), 1972); 0 dB fuera. Nuevo `towers[].gainTrimReference` (punto y niveles) con tooltip de estimación en la UI. `calculateGainShading` pasa a recibir un objeto para que las llamadas antiguas con 3 números no compilen. El script histórico `scripts/misc.ts` conserva la firma vieja | `alignment.ts:~297` (`calculateGainShading`, `towerLevelOffsetDb`, `calculateTowerGainTrim`); `systemEngine.ts:~140` | Proyecto de referencia: **−24.1 → −7.65 dB** en el punto del delay (66 m): main 123.6 dB, torre sin trim 134.3 dB, Δ +3. El ejemplo de la auditoría (oyente a 80 m, distancias rectas) se reproduce: −0.52 dB. La diferencia entre los dos resultados viene de dónde se iguala el nivel: a 6 m detrás de la torre esta pesa más que a 20 m | `gainShading.test.ts` (9; los 5 casos que fijaban el error se actualizaron), snapshot de regresión |
| 9 | HIGH | Modelos de altavoz con ids estables: 119 entradas de `SPEAKER_MODELS`/`MONITOR_MODELS` con `id` (`marca.modelo`). Un único resolvedor, `findSpeakerModel`, prueba en orden id exacto, nombre exacto sin mayúsculas, nombre normalizado (sin "(SPL nnn)", dentro de la marca) y alias documentado (`SPEAKER_MODEL_ALIASES`: 'L-Acoustics Kara' → Kara II). Lo usan systemEngine, splEngine, beamforming, logística, el adaptador unificado y resultIntegrator. `DEFAULT_SPEAKER_MODELS` sale del catálogo por id (DEFAULT_STATE y nuevas torres en App.tsx), y los `<select>` muestran el modelo resuelto. Un modelo no encontrado o resuelto por alias genera un aviso en `structuralWarnings` y en `modelWarnings` (UI y PDF). El bumper grande se decide por el `type` del modelo: antes 'leo' ⊂ 'Leopard' daba bumper grande | `constants.ts:~212` (resolvedor); `systemEngine.ts:~26`; `index.ts:~285`, `:~935-965`, `:~1010`; `splEngine.ts:~73` | DEFAULT_STATE antiguo ('L-Acoustics K2/KS28/Kara II'): genérico → real. maxSubSPL **156.6 → 166.6 dB**; elementos del beamforming **24 → 40** (las torres ya no se descartan); SPL de torre 122.0 → 134.0 dB; peso total 3186 → 3498 kg; sin avisos. Front fill 6 × Kara II: 120 → **156 kg**; 8 cuñas X15 HiQ: 200 → **168 kg**. PA Leopard: carga por punto 319 → 285 kg. El snapshot de regresión no cambia (el fixture ya usaba nombres exactos) | `speakerModels.test.ts` (12) |

### Pendientes derivados

- **Eléctrico:** ampacidad para otros métodos de instalación (enterrado o bandeja) y para agrupamiento (Tab. B.52.17). Sección del neutro con armónicos triplen (IEC 60364-5-52 Anexo E). Conductores en paralelo como solución automática. El "3P" en monofásico debería ser 2P (LOW).
- **Consumo:** corriente a 1/8 y consumo en reposo **por modelo** desde las hojas de datos (añadir campos en `AMPLIFIER_MODELS`). El amplificador genérico sigue usando 3500 W de consumo por equipo, un valor heredado sin fuente. Hay que revisar `M-Force 200` (200 kW, es un motor de transductor y no un amplificador).
- **Room EQ:** límite inferior de la banda de paso por modelo de sub/caja, en lugar de la octava nominal. La lista de modos sigue truncada en p, q, r ≤ 4 (MED). La "mejora de STI por EQ" sigue siendo una suposición (MED).
- **RT60:** contrastar `STANDING_PERSON_ABSORPTION_M2` con la fuente primaria y añadir público sentado (Beranek). Para T_mid se usan ahora las tablas por banda (`MATERIAL_ABSORPTION_BY_FREQ`); la tabla de valor único `MATERIAL_ABSORPTION` queda solo como respaldo. Falta absorción de butacas, puertas y ventilación (en salas de hormigón vacías da T de 30 s o más a 125 Hz). El STI de `index.ts:715` sigue con SNR fijo.
- **Delay sub↔main (7):** la alineación es exacta solo en el punto de referencia. Falta mostrar el residuo en otras posiciones (primeras filas y fondo) y modelar subs repartidos L/R bajo los hangs (hoy van en x = 0, como en `splEngine`).
- **Trim de torres (8):** el punto del delay está a solo 3–6 m detrás de la torre y, sin directividad vertical (HIGH abierto), la torre se trata como puntual aunque el oyente quede por debajo de su eje. Por eso el trim es conservador. En el proyecto de referencia, la torre menos el main da +3.0 dB a 66 m, +0.6 dB a 70 m y −2.8 dB a 80 m. Cuando haya directividad hay que revisarlo, y valorar el trim por bandas. La etiqueta de la UI "Alt. Rel." de la torre dice "altura relativa al PA", pero el motor la trata como altura absoluta. Cifras de Haas pendientes de verificar en el texto original.
- **Modelos (9):** los genéricos de respaldo siguen siendo distintos según el módulo (140/138/130 dB, 20–60 kg). Ahora se avisan, pero conviene unificarlos o bloquear el cálculo. Los tests antiguos (`subwooferEngine`, `towerDelay`, `stereoBeamforming`, `elementHeight`) aún buscan con `includes` en su preparación: funciona, pero conviene migrarlos a `findSpeakerModel`.
- **Quedan abiertos del informe:** ver la tercera tanda abajo.

## Correcciones aplicadas — tercera tanda (2026-10-17, rondas 3A y 3B)

Dos agentes en paralelo; el detalle de cada corrección (antes/después, referencia, test, límites y
pendientes) está en `RONDA3A_MECANICA_ELECTRICA.md` y `RONDA3B_DIRECTIVIDAD_HEATMAP.md`. Suite tras
fusionar ambas: 217 → **310 tests** en verde; `tsc` y `npm run build` limpios.

| # | Sev | Corrección | Antes → después (proyecto o caso de referencia) | Test |
|---|---|---|---|---|
| 10 | HIGH | Viento por modelo (EN 1991-1-4: F = c_f·½ρv²·A, c_f 1.80) con `dimensionsMm` de 11 modelos y aviso "ÁREA DE VIENTO ESTIMADA"; estática plana de la brida T = W/(2cosθ) + H/(2sinθ) con aviso de pata floja; `safetyFactor` aplicado (MBS ≥ T·SF) | 12 × K2 a 15 m/s: viento 35 → **146.7 kg**; pata 580 → **724 kg** | `windRigging.test.ts` (16) |
| 11 | MED | Compresión térmica de bobina = 20·log10(R_hot/R_cold) (Small 1972; Button 1992) | 2 h: 1.8 → **3.6 dB** | `electrical.test.ts` |
| 12 | MED | Neutro con armónicos triplen (IEC 60364-5-52 Anexo E, Tab. E.52.1), h3 medido o cota √(1−PF²) (IEEE 1459) | Neutro 17 → **86 A** (cota sin medida); feeder 125 A: 70 → 95 mm² | `harmonicNeutral.test.ts` (13) |
| 13 | MED | Salidas fabricadas: fuera el `Math.random()` de zonas; rechazos de subs por factor de array (Kinsler §7, Olson §1.8); `autoOptimize` recalcula el heatmap; fila de outfills inventada eliminada; "mejora de STI por EQ" eliminada | CSA 2+1: 14 → 9.54 dB; end-fire 4 cajas λ/6: 12.04 dB | `fabricatedOutputs.test.ts` (16) |
| 14 | MED | Pies → metros una sola vez a la entrada (`units.ts`, NIST SP 811) | Torre de 196.85 ft = torre de 60 m (antes colocada a 196.85 m) | `unitsNormalization.test.ts` (7) |
| 15 | MED | Geometría de la cadena con pivote frontal y retroceso en profundidad (Ureda 2004) | Caja inferior: 0.539 m más baja y 0.952 m atrás (cifras del informe) | `arrayGeometry.test.ts` (5) |
| 16 | HIGH | Directividad por elemento: línea de altura h en vertical con transición continua a la guía de onda; horizontal publicada de 24 modelos con ensanche de Keele bajo la frecuencia de control; aviso "DIRECTIVIDAD ESTIMADA". El trim de torres suma caja a caja con directividad | Caja 0.35 m a 1 kHz: 26.5° → **77.2°**; K2 horizontal 8 kHz 40° → 70°; trim −7.65 → **−3.97 dB**; nivel de torre en su punto 134.3 → **127.6 dB** | `elementDirectivity.test.ts` (15), `gainShading.test.ts` |
| 17 | HIGH | Mapa por bandas de 1/3 de octava: suma compleja en 5 subfrecuencias, promedio en potencia, nivel de banda = pico − 12 dB de cresta − 10·log10(25) y objetivo por banda | 1 kHz: máx. 141.1 → **114.9 dB**; 16 kHz: cobertura 85.6 → 31.4 %. Salto entre celdas p95 13.5 → 3.8 dB. Cobertura a 1 kHz sigue ~100 % porque el sistema tiene ~15 dB de margen LEQ (coincide con `systemHeadroom`) | `bandHeatmap.test.ts` (10) |
| 18 | MED | Mapa del visor 3D con el nivel real del sistema (sin pesos 70/115/126 dB inventados) y color = LEQ estimado − objetivo | A 30 m: PA 42 dB por debajo de las torres → PA 115.6 dB, torres 91.5 dB | `systemLevelMap.test.ts` (8) |

### Ronda 3C (2026-10-18) — detalle en `RONDA3C_SALA_ATMOSFERA_SUBS.md`

| # | Sev | Corrección | Antes → después | Test |
|---|---|---|---|---|
| 19 | MED | STI según IEC 60268-16 ed. 4: campo directo q = Q·(0.161V/T)/(16πr²), SNR por banda con ruido de fondo explícito (`backgroundNoiseDbA`, 35/45 dB(A) por defecto, supuesto editable), enmascaramiento, umbral y redundancia β; interpretación ISO 9921 | T 2 s en r = Dc: 0.43 → **0.592**; proyecto de referencia (exterior) 1.00 → **0.72** | `sti.test.ts` (+12) |
| 20 | MED | Modos de sala sin truncar (índices hasta 2·L·f/c) y análisis modal solo bajo f_S = 2000·√(T/V) | 30×20×10 m: 124 → **5566** modos ≤ 200 Hz (Weyl–Bolt 5587.5) | `roomModes.test.ts` (6) |
| 21 | MED | Velocidad del sonido de Cramer (1993) y viento por trayecto c + v·û con azimut del escenario (`stageAzimuthDeg`, `windFromBearingDeg`); sin viento en interior | 35 °C / 80 % HR: 352.38 → 354.48 m/s; delay de torre 186.05 → 185.82 ms | `soundSpeedWind.test.ts` (16) |
| 22 | MED | Subgraves con contornos como fuentes imagen (SBIR, Allison 1974), sin "acoplamiento mutuo" ni +6 dB de suelo duplicados (`splReferenceSpace`) | Pared trasera a 1.07 m, 80 Hz: +10.0 → **−39.2 dB** (nulo) | `subwooferBoundaries.test.ts` (13) |
| 23 | MED | Cobertura HF del arreglo curvo (caja mejor apuntada) en lugar del sinc de línea recta | Falso aviso "41 dB de pérdida HF" → **0.1 dB, sin aviso** | `curvedArrayHf.test.ts` (7) |

Al fusionar: los delays de torre del beamforming (`arrayElements.ts`) reciben el mismo viento por trayecto
que la tabla de delays. Suite: **364 tests** en verde.

**Siguen abiertos:** suma de línea del `splEngine` (MED), reflexión de suelo con Q esférico (MED), Q del
STI por Molloy (LOW), verificar el signo de θ en `calculateFrequencyDependentCoupling` (lf/hfCouplingGain,
señalado por la ronda 3C), cotejar las tablas del STI con el texto oficial de la IEC 60268-16, rellenar
`splReferenceSpace` por modelo y permitir indicar paredes cerca de los subs en la UI. Datos medidos
(GLL/CLF) por modelo para sustituir las coberturas nominales; factor de cresta por modelo; trim de torres
con inclinación; bridle sin UI. Revisar también las "Métricas SPL del sistema integrado" del panel de
análisis unificado (SPL mín./máx./cobertura): parecen seguir en nivel de pico y no en LEQ por banda como el
mapa, así que pueden no coincidir con él.

### Ronda 4 (2026-10-18) — detalle en `RONDA4_LINEA_SUELO_COHERENCIA.md`

Scripts reproducibles en `scripts/ronda4_*` (TS y referencias independientes en Python/scipy). Suite:
406 → **443 tests** en verde; `tsc` y `npm run build` limpios.

| # | Sev | Corrección | Antes → después (proyecto o caso de referencia) | Test |
|---|---|---|---|---|
| 24 | MED | `calculateFrequencyDependentCoupling`: el signo de θ **no** alteraba el resultado (dos inversiones compensadas, diferencia < 1e-13 dB), pero el modelo usaba bisagras en vez de centros de cara, cajas omni, promedio de \|AF\| en vez de \|AF\|² y el atajo 20·log N con λ > 4h. Ahora: cadena real (`computeLineArrayChain`), directividad por elemento y 5 subfrecuencias en potencia (`thirdOctave.ts`) | lfCouplingGain 14.36 → **14.60 dB**; hfCouplingGain 12.01 → **5.86 dB** (Python: 14.6007 / 5.8632) | `frequencyCoupling.test.ts` (+3) |
| 25 | MED | `splEngine`: suma compleja caja a caja por bandas de 1/3 oct (25 bandas en rango completo, 6 en subs) con directividad y aire ISO 9613-1 por subfrecuencia; energía entre agrupaciones (fuera las fuentes omni con 10/20·log N) | Error frente a la suma de 12 cajas: +9–10 / −10.8 dB → **< 0.005 dB frente a una reimplementación con las mismas 5 subfrecuencias** (20 casos, 250 Hz–8 kHz, 5–80 m; verifica el código, no la discretización: frente a la integral de banda densa, ≤ 0.06 dB en la mediatriz, hasta −3.2 dB por banda cerca del arreglo y fuera de ella, ≤ 0.02 dB en el LAeq; ronda 4B, LOW-1); 12 subs a 30 m 126.24 → **136.02 dB**; una torre suena 12.3 dB más hacia su zona que hacia el escenario (antes 0) | `splLineSum.test.ts` (6) |
| 26 | MED | Reflexión de suelo con fuente imagen y Q de onda esférica (Chien–Soroka), impedancia Delany–Bazley por clase Nord2000, Faddeeva por Humlíček (error rel. máx. 3.9e-5 frente a `scipy.special.wofz`); suelo rígido en fase; z = altura. Desactivada por defecto (el mapa no cambia) | Primer nulo en hormigón a 5/8/10 m: −26.0 → **−11.00 / −14.78 / −17.21 dB**; hierba −3.1 → **−10.26 / −13.00 / −14.29 dB** | `groundReflection.test.ts` (18), `groundEffect.test.ts` |
| 27 | MED | Panel "Análisis del Sistema PA": las cinco métricas (mín./máx./prom./cobertura/headroom) en una sola base — LAeq estimado por bandas, ponderación A (IEC 61672-1), −12 dB de cresta, sobre el área del mapa (25×25); `levelBasis` lo declara. Subs y fills ponderados A en el mapa 3D | mín./máx./prom. 131.4/147.0/138.3 dB → **109.7/125.2/116.2 dB(A)**; cobertura responde al objetivo (50.2 % con 120 dB(A)); systemHeadroom 15.6 → **12.0 dB** (LAeq) | `panelMetricsCoherence.test.ts` (6), `dashboardSystemSum.test.ts` |
| 28 | LOW | Q por Molloy (Q = 180°/asin(sin(θ/2)·sin(φ/2))) con la cobertura horizontal publicada del modelo | 90°×50°: 8.0 → **10.35**; sala de referencia: Q 8.70 → 13.90, Dc 11.46 → 14.49 m, STI 0.465 → 0.476 | `molloyQ.test.ts` (4) |

Snapshot del proyecto de referencia: lfCouplingGain 14.4 → 14.6, hfCouplingGain 12.0 → 5.9,
maxTheoreticalSPL 161.4 → 161.6, powerAlleySPL 164.4 → 164.6, systemHeadroom 15.6 → 12.0. Sin cambios:
STI 0.72, delays, trim −4.0 dB y mapas por bandas.

**Siguen abiertos tras la ronda 4:**
- Cotejar las resistividades de las clases Nord2000 (A 12.5 … H 200 000 kPa·s/m²) con el informe original
  (confirmados por Embleton et al. 1983: hierba 150–300, asfalto maduro 30 000). Arena, madera, moqueta y
  público son estimaciones declaradas; rango de banda de los subs (31.5–100 Hz) supuesto.
- El mapa por bandas usa el objetivo por banda en ponderación plana: con 120 dB(A) su cobertura a 1 kHz
  (91.3 %) no coincide con la del panel (50.2 %); está rotulado, falta ponderar A también el objetivo del mapa.
- Mapa 3D y trim de torres siguen sumando en energía a 2 kHz (no por bandas); subs del `splEngine` como línea
  omni (sin cardioide/end-fire); sin interferencia L/R ni sub/main en el cruce.
- Reformular el aviso "EFICIENCIA HF BAJA" (compara con 20·log N; en un J-array a 8 kHz es normal).
- Rendimiento: textura 3D ~150 → ~440 ms y análisis unificado ~145 → ~350 ms; valorar un Web Worker.
- Del listado anterior: tablas del STI contra el texto de la IEC 60268-16, `splReferenceSpace` por modelo,
  paredes cerca de los subs en la UI, datos medidos GLL/CLF, factor de cresta por modelo, trim de torres con
  inclinación y bridle sin UI.

### Ronda 4B (2026-10-19) — correcciones de la auditoría independiente de la ronda 4; detalle en `RONDA4B_CORRECCIONES_AUDITORIA.md`

Suite: 443 → **476 tests** en verde; `tsc` y `npm run build` limpios en cada commit.

| # | Sev | Corrección | Antes → después (proyecto o caso de referencia) | Test |
|---|---|---|---|---|
| 29 | MED-1 | Cobertura −6 dB del panel EN OPERACIÓN (drive = min(0, objetivo − L_obj)); capacidad y headroom aparte (`systemLevelMetrics.ts`, fuente única del panel y del PDF) | Cobertura 100 → **93.6 %** con 105 dB(A); mín./máx./prom. 109.7/125.2/116.2 → **97.7/113.2/104.2 dB(A)**; capacidad 117.02 dB(A), headroom +12.02 dB | `panelMetricsCoherence.test.ts`, `dashboardSystemSum.test.ts` |
| 30 | MED-3 | Torres y front fill en LAeq ponderado A (splEngine por bandas − cresta) frente al objetivo | Torre 127.6 dB (pico, 2 kHz) → **111.51 dB(A)**; aviso con 115/120 dB(A) (antes ninguno); front fill 132.5 → 118.10 dB(A) | `towerLaeq.test.ts` (4) |
| 31 | MED-2a | Mapa 3D: todas las agrupaciones por bandas en A, exacto en 25 × 25 nodos + corrección interpolada, en operación | Cobertura con 120 dB(A) 34.1 → **53.0 %** (panel 50.2 %); error p95 0.26 dB, máx. 1.85 dB; textura 417 → ~370 ms | `systemLevelMap.test.ts` (11) |
| 32 | MED-2b | Objetivo por banda en ponderación A: target − 10·log10 Σ 10^(A_b/10) | 91.02 → **93.12 dB**; cobertura 8 kHz 93.1 → 82.0 %, 16 kHz 31.1 → 24.6 % | `bandHeatmap.test.ts` |
| 33 | MED-2c | PDF con la tabla LAeq del panel; mapa de 1 kHz rotulado "por banda, capacidad" | Con 120 dB(A): 91.3 % (mapa) → **50.2 %** (= panel) | `pdfSystemMetrics.test.ts` (3) |
| 34 | MED-4 | Avisos HF de campo lejano contra 20·log N retirados (la cobertura HF la vigila el mapa por bandas); eficiencia frente a N_ef,D = Σ D_i | Referencia: "EFICIENCIA HF BAJA 16 %" → sin aviso (40.5 %); J 0…8 sin el falso "grating lobes" | `hfWarnings.test.ts` (5) |
| 35 | LOW-2 | Molloy sin el ángulo de sitio: φ = V_el + Σ_{i≥1} s_i | Q 13.90 → **14.20**, Dc 14.49 → 14.64 m | `molloyQ.test.ts` |
| 36 | LOW-3 | Efecto suelo desde el centro acústico (caja que apunta al oyente) | 6.00 → 4.95 m; primer nulo 218 Hz −11.3 dB → 250 Hz −10.1 dB; RMS frente al arreglo real 2.70 → 1.07 dB | `groundSourceHeight.test.ts` (3) |
| 37 | LOW-6 | Ayuda RES_GROUND con los valores del modelo; `reflectionCoeff` null sin nulo; imports sin uso | "−10 a −15 dB a < 10 m" → −11/−15/−17 dB (hormigón) | `groundHelpAndNulls.test.ts` (2) |
| 38 | LOW-1 | "< 0.005 dB" reformulado (misma discretización); test frente a integral densa; modo adaptativo opcional | Mediatriz ≤ 0.06 dB; −3.1 dB por banda cerca y fuera; LAeq ≤ 0.02 dB; mapa por bandas celda a celda p95 1.5–3.0 dB (adaptativo 0.03–0.56) | `splBandDiscretization.test.ts` (5) |
| 39 | LOW-4/5 | Público: suelo de debajo por debajo de ~250 Hz; "Césped compactado (festival)" clase E; conj(Q) documentado | Público sobre hierba (6 m, 30 m): −5.4 dB a 553 Hz → −9.3 dB a 200 Hz; clase E −15.5 dB a 30 m | `groundSoftLayers.test.ts` (7) |

Snapshot del proyecto de referencia: `splAtTarget` de "Delay 1" 127.6 → 111.5 (MED-3); cobertura de los
mapas por banda 99.7 → 99.6, 99.9 → 99.8, 93.1 → 82.0, 31.1 → 24.6 % (MED-2b). Sin cambios: headroom 12.0,
STI 0.72, delays, trim −4.0 dB, coupling y niveles de los mapas por banda.

**Siguen abiertos tras la ronda 4B:**
- `analyzeGratingLobes` marca "CRÍTICO: grating lobes a 983 Hz" en todo arreglo de K2 (f = c/h sin el factor
  de llenado de la guía de onda); reformular con el criterio de llenado de WST.
- Mapa por bandas con 5 subfrecuencias: error celda a celda p95 1.5–3.0 dB (máx. ~12 dB) por la interferencia
  L/R y torres; el modo adaptativo lo corrige con ×8 de tiempo (activarlo en el Web Worker es decisión de
  rendimiento). Los mapas por banda muestran capacidad; el panel y el mapa 3D, operación.
- UI fuera del alcance de esta ronda (archivos del trabajo paralelo): rotular "LAeq predicho … dB(A)" en la
  tabla de torres de `ResultsVisualizer.tsx`, indicar en el visor 3D que el mapa está en operación, y el texto
  "fuente omnidireccional" de la tarjeta de suelo (ahora en el centro acústico).
- El drive de operación es un trim global único (sin reparto por agrupación ni limitadores).
- Del listado anterior: resistividades Nord2000 por cotejar con el informe DELTA, trim de torres por bandas,
  subs del splEngine sin cardioide, tablas del STI, `splReferenceSpace` por modelo, datos GLL/CLF.


### Ronda 5A (2026-10-20) — detalle en `RONDA5A_SUBS_TORRES_LOBULOS.md`

Suite: 478 → **496 tests** en verde; `tsc` y `npm run build` limpios en cada commit.

| # | Sev | Corrección | Antes → después (proyecto o caso de referencia) | Test |
|---|---|---|---|---|
| 40 | MED | Subs del `splEngine` con la geometría, retardos y polaridades del arreglo configurado (fuente única `subwoofer/subArrayLayout.ts`, la del motor de subgraves); suma compleja por bandas con e^{−j(kr + ωτ)} y polaridad | CSA 8 + 4 a 30 m: 110.63 dB(A) delante y detrás → **109.73 / 102.22**; end-fire 12 → **110.51 / 101.81**; campo lejano CSA 2+1 a λ/4 **9.54 dB**, end-fire 4 a λ/6 **12.04 dB** (= ronda 3A); omni sin cambios | `subArraySplEngine.test.ts` (10) |
| 41 | MED | Trim de torres = LAeq_main + Δ − LAeq_torre por bandas de 1/3 oct en A (base del panel), mismo punto del delay y mismo Δ de Haas | Trim **−3.97 → +1.37 dB** (main 120.62 dB → 109.88 dB(A), torre 127.59 dB → 111.51 dB(A)) | `gainShading.test.ts` (7 reescrito, 10 nuevo), `towerLaeq`, `fabricatedOutputs`, `speakerModels` |
| 42 | MED | Lóbulos de rejilla por vía con el factor de llenado de WST (L_GL = 20·log10\|sinc(m·ARF)\|; sin lóbulos si s ≤ λ/2 o ARF ≥ 0.8), declaración WST por modelo con fuente y supuestos rotulados | K2: "CRÍTICO 983 Hz" → **sin aviso**; columna de fuentes puntuales → CRÍTICO (estimación); HF paso 0.5 m, ARF 0.5 → CRÍTICO (−3.92 dB) | `gratingLobesWst.test.ts` (7) |

Snapshot del proyecto de referencia: `gainTrim` de "Delay 1" −4.0 → **+1.4 dB**. Sin cambios: niveles, delays,
headroom 12.0, STI 0.72, mapas.

**Siguen abiertos tras la ronda 5A:** ~~latencia del end-fire ((N−1)·d/c ≈ 48 ms con 12 cajas) en la alineación
sub↔main~~ (corrección 43, abajo); `subArrayStats` (`index.ts`), `appStateAdapter`, `dxfGenerator` y `SubPolarPlot` con disposiciones de subs
distintas de la configurada; torres sin inclinación ni curvatura (el trim por bandas penaliza la columna recta);
cruces y geometría por vía de cada modelo y criterio de curvatura de WST por modelo; ~~texto del trim en
`ResultsVisualizer.tsx`~~ (hecho en 37924b2). Del listado anterior: resistividades Nord2000, tablas del STI, `splReferenceSpace` por
modelo, datos GLL/CLF.

### Ronda 5B (2026-10-20) — STI, suelo Nord2000 y rigging; detalle en `RONDA5B_STI_SUELO_RIGGING.md`

| # | Sev | Corrección | Antes → después (proyecto o caso de referencia) | Test |
|---|---|---|---|---|
| 5B-1 | LOW | STI cotejado con la implementación publicada pyrato 1.1.0 (IEC 60268-16:2020): α/β, F, TI, umbral, amdB; procedencia del espectro corregida (es el de la ed. 4; la ed. 5 rebajó 125/250 Hz) | Sin cambio numérico (STI 0.72); campo difuso T = 0.5/1/2/4 s: 0.736/0.588/0.437/0.303 = pyrato a 1e-6 | `stiReference.test.ts` (24) |
| 5B-2 | LOW | Resistividades de Nord2000 confirmadas (CNOSSOS-EU Tabla 2.5.a, Embleton 1983) y tabla única de clases | Sin cambio numérico; sensibilidad a 30 m: H/G −32.4/−29.6 dB, D/C −11.3/−8.0 dB | `nord2000Classes.test.ts` (6) |
| 5B-3 | MED | Rigging: CdG con la cadena real, pickpoint, reparto delantero/trasero y carga por eslabón (sólido rígido 2D) | 12 × K2, puntos en 0 y 1.2 m: motores 484/484 → 575.8/392.2 kg; eslabón superior: trasero 1112.5 kg con 840 kg debajo | `arrayMechanics.test.ts` (13) |

**Siguen abiertos tras la ronda 5B:** texto oficial de IEC 60268-16 (espectro en 250/500 Hz, numeración de
tablas) y espectro de la ed. 5; descripción textual de las clases C/D de Nord2000; factores de seguridad de
EN 17206 / DGUV V17-V18 para eslabones; WLL de eslabón y CdG medidos por modelo. (La UI de los puntos del
bumper y del resultado `arrayMechanics`, en resultados y PDF, quedó integrada en 765c0a7.)

### Integración de la ronda 5 (2026-10-20)

| # | Sev | Corrección | Antes → después | Test |
|---|---|---|---|---|
| 43 | HIGH | Delay sub↔main de un end-fire medido desde su centro acústico equivalente: la caja frontal lleva (N−1)·d/c y todas llegan hacia el público con la más trasera sin retardo (t_i = (L − y_frontal + (N−1)·d)/c para todo i). `alignment.endFireDepthM` | 12 cajas a 1.5 m: el sub llegaba ≈ 48 ms antes de lo calculado → delay sub↔main ≈ 48 ms corto; 4 cajas: 13.1 ms. CSA y omni sin cambio | `subMainGeometry.test.ts` (2) |

UI integrada (765c0a7, 37924b2): mecánica del array en resultados y PDF (CdG, pickpoint, motores, eslabón superior y
más cargado, supuestos), campos de los puntos del bumper (solo con 2 motores; un par incompleto no inventa el
reparto), STI rotulado "IEC 60268-16:2011 (ed. 4)" y tooltip del trim de torres en dB(A). Suite: 543 tests.

**Auditoría independiente de la ronda 5** (`AUDITORIA_RONDA5.md`): física correcta dentro de sus supuestos
(reimplementación independiente: subs ≤ 0.007 dB, trim +1.373 dB, sinc de WST, STI a 1e-6, rigging exacto,
centro equivalente del end-fire exacto en el eje). Hallazgos y estado:

| # | Sev | Hallazgo | Estado |
|---|---|---|---|
| 44 (A1) | HIGH | Con el main retrasado (subs detrás o end-fire: 46.04 ms en la referencia con end-fire de 12) el retardo no llegaba a torres, front fill ni preset: la torre llegaba 31 ms ANTES que el main | **Corregido**: fila del Main PA, torres, front fill y preset suman `mainDelayMs` (Delay 1 = 231.86 ms). `subMainGeometry.test.ts` (3) |
| M1 | MED | CSA con monopolos a 0 dB y filas 8+4 sin equilibrar: rechazo 10.2 dB a 30 m; con la fila trasera equilibrada (+6.02 dB) serían 21.1 dB | Abierto (conservador): falta la ganancia/EQ del preset de la caja trasera de cada fabricante; no se inventa |
| B1 | LOW | Respuesta al impulso sin la profundidad del end-fire (sub a 87.3 ms en vez de ≈ 135.2 ms) | **Corregido** (`index.ts`, `endFireDepthM`) |
| B2 | LOW | CSA alineado con su fila frontal; la suma del arreglo va −22° a 80 Hz (−0.33 dB en el cruce) | Abierto (documentado) |
| B3 | LOW | Rechazo del end-fire medido desde la caja frontal (18.25 dB); desde el centro del arreglo, 24.30 dB | Abierto (convención de referencia, documentada) |
| B4 | LOW | Columnas (MAUI 44 G2, WRX-843, Vertus, L1) heredan ARF 0.8 → "sin lóbulos (ESTIMACIÓN)" | Abierto: falta la geometría de sus vías |
| B5 | LOW | Pasador frontal en compresión sin indicar (12 × K2: eslabones 0–8) | **Corregido**: resultados y PDF marcan "(compresión)" |
| B6 | LOW | CNOSSOS-EU Tabla 2.5.a podría asignar "grass, turf" a la clase C (el código usa D, como los casos de prueba de Nord2000) | Por verificar contra el texto de la tabla |
| B7 | LOW | Alto del K2: 0.354 m en rigging y 0.35 m en acústica (dos fuentes) | Abierto (efecto despreciable) |

Suite tras la auditoría: **546 tests**.
