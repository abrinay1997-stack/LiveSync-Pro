# Plan de corrección de cálculos y ruteo SPL — LiveSync Pro

**Base:** `INFORME_AUDITORIA_CALCULOS.md` (auditoría 2026-07-05, secciones 2-4 y adenda 7).
**Objetivo:** que cada número que muestra la app sea (a) físicamente correcto, (b) trazable a una sola implementación, y (c) etiquetado con lo que realmente significa (pico vs promedio, teórico vs estimado, qué fuentes incluye). Ningún número inventado.

**Principios de ingeniería que gobiernan todo el plan:**

1. **Una fórmula, un archivo.** Cada magnitud física (fase de filtro, ganancia de array, delay de torre, absorción de aire) vive en UN módulo y todos los demás la importan. Hoy hay 3 tablas de fase, 3 convenciones de inrush, 3 ganancias de array y 2 delays de torre.
2. **Tests golden antes de tocar.** Cada fix se acompaña de un test con valores de referencia externos (ISO, casos de libro de texto) que falla antes y pasa después. Prohibido "corregir" sin referencia numérica independiente.
3. **Convención de ejes única y documentada:** `{x: ancho, y: profundidad (0 = línea de escenario, + hacia público), z: altura}` — la que ya usan timeAlignment/unifiedAnalysis. El motor de beamforming se migra a ella.
4. **Semántica explícita pico/promedio:** todo SPL lleva sufijo en el código (`splPeak`, `splLeq`, `splAvgSpatial`) y etiqueta en la UI. La conversión pasa por un único `crestFactor` configurable.
5. **Si no se calcula, no se muestra.** Los paneles cuyos motores no estén conectados muestran "análisis no disponible", nunca placeholders numéricos.

---

## Decisiones de producto previas (bloquean fases 2-4)

| # | Decisión | Recomendación del plan |
|---|---|---|
| D1 | ¿`targetSPL` del usuario es LEQ (promedio de programa) o pico? | **LEQ.** Es como piensan los límites legales y los riders. El headroom se calcula como `(SPL_pico_capacidad − crestFactor) − targetLEQ`, con `crestFactor` default **12 dB** (programa musical comprimido; expuesto en ajustes, rango 9-18). |
| D2 | Filosofía de frontfill: ¿sincronizado al main o adelantado (Haas invertido)? | **Sincronizado con precedencia al main** (el fill llega 1-2 ms después del PA en su zona): es la práctica de alineación estándar y lo que ya hace `systemEngine`. Se elimina la recomendación de −8 ms de `precedenceAnalysis`. |
| D3 | ¿Mantener el Web Worker de beamforming? | **Eliminarlo** hasta que pueda compartir el código real (hoy calcula otra física y nadie lo usa). Reintroducir después como worker empaquetado por Vite que importe las mismas funciones. |
| D4 | Heatmap 3D del visualizador (`heatmapEngine`): ¿motor real o decorativo? | Conectarlo al motor real con grid grueso (32×32, suma energética, sin fase) y escala **relativa** (dB respecto al máximo). Si el coste no compensa, etiquetarlo "cualitativo" y quitar los dB absolutos de la leyenda. |
| D5 | "SPL Máximo" mostrado: ¿cota coherente (+6 dB/dupl.) o estimación de programa (+3 dB/dupl.)? | Mostrar **ambas etiquetadas**: "Máx. teórico (coherente)" y "Estimado programa". Internamente: pico coherente solo como cota; todas las sumas espaciales de promedio en energía. |
| D6 | Valores nuevos de datos (reflectividad de suelos, `elementHeight` por modelo, WLL de rigging) | Aprobar las tablas propuestas en F1.3, F3.4 y F3.5 contra datasheets antes del merge. |

---

## Fase 0 — Red de seguridad (antes de tocar física) — tamaño M

**F0.1 Proyecto de referencia congelado.** Crear `tests/fixtures/referenceProject.ts`: un `AppState` realista (12× K2 estéreo, 8× KS28, 2 torres a 60 m, frontfills, outdoor 20 °C/50 %). Snapshot de `runSystemSimulation` actual en `tests/regression/` para detectar cambios no intencionados en cada fix (los intencionados se actualizan explícitamente en el mismo commit del fix, nunca después).

**F0.2 Suite golden de física.** Nuevo `tests/unit/physics/golden.test.ts` con verdades externas:
- Dos fuentes iguales en fase → +6.02 dB; en contrafase → < −40 dB; a 90° → +3.01 dB.
- Ley de inversa: +6 dB al pasar de 2 m a 1 m.
- Sabine: sala 30×20×10, α=0.1 → RT60 = 0.161·6000/(2200·0.1) = 4.39 s.
- CSA λ/4: rechazo trasero > 15 dB en el eje trasero, suma frontal > +4 dB (verificado con `calculateTotalSubwooferPressure`).
- End-fire 4 elementos λ/4: ganancia frontal ≈ +12 dB vs 1 caja.
- Directividad: monotónicamente decreciente con el ángulo, **nunca positiva** (property test, 1000 ángulos × 10 frecuencias aleatorias).

**F0.3 CI.** Activar `npm run test:run` como gate del branch (los tests existentes pasan hoy; el golden de directividad fallará hasta F1.2 — se marca `.todo` y se activa con el fix).

---

## Fase 1 — Física core (los 6 críticos del informe) — tamaño L

### F1.1 Absorción atmosférica ISO 9613-1 (informe §2.1)
**Archivo:** `utils/physics/atmospheric.ts:11-15`.
**Cambio:** `const T01 = 273.16` en el exponente de p_sat; `h` en **porcentaje**: `const h = humidity * (psat / pressure);` (con `humidity` en %, sin dividir entre 100). Documentar unidades en JSDoc.
**Aceptación (fórmula exacta del estándar, 20 °C/50 % HR, tolerancia ±2 %):** α = 4.66 dB/km @1 kHz; 9.89 @2 kHz; 29.7 @4 kHz; 105.3 @8 kHz; 0.44 @125 Hz.
**Tests:** reescribir `atmospheric.test.ts` con esos valores (el assert actual `loss[16000] < 20 dB @100 m` se elimina: el valor correcto es ~35 dB). Añadir: α crece con frecuencia, decrece con humedad en HF, escala lineal con distancia.
**Impacto a validar en regresión:** las curvas HF caerán mucho más rápido — revisar que las advertencias de "FOH demasiado lejos" y las torres sugeridas sigan siendo coherentes.

### F1.2 Signo de directividad fuera del lóbulo (informe §2.2)
**Archivos:** `utils/physics/coupling.ts` — `calculateElementDirectivity` (L461-485) y `calculateFrequencyDependentDirectivity` (L149-197).
**Cambio:** modelo continuo y monótono:
```
norm ≤ 1:  loss = -3 · norm²                        // 0 → −3 dB en el borde
norm > 1:  loss = -3 - 20·log10(norm) · rolloffFactor // continuo en norm=1
clamp:     Math.max(-30, loss)
```
(mismo patrón para horizontal con −6 en el borde; la variante FDD conserva el escalado de dispersión con frecuencia pero con esta forma).
**Aceptación:** property test de F0.2 en verde; discontinuidad en el borde del lóbulo = 0 dB; a 2× el semiángulo ≈ −9 dB; a 90° fuera de una caja de 10° → clamp −30 dB.
**Regresión esperada:** `coverage6dB` bajará (hoy está inflada por el bug) — actualizar snapshot y revisar umbrales de warnings (60 %).

### F1.3 Reflexión de suelo + Room EQ (informe §2.5)
**Archivos:** `constants.ts:328-335`, `acoustics.ts:284-319`, `index.ts:30-64` (duplicado), `roomEQ.ts:213-252`.
**Cambios:**
1. Renombrar `GROUND_ABSORPTION` → `GROUND_REFLECTIVITY` con valores propuestos (aprobar en D6): concrete 0.95, wood 0.80, carpet 0.40, sand 0.35, grass 0.30, crowd 0.20. Uso: `R = GROUND_REFLECTIVITY[tipo]` (sin `1 −`).
2. Eliminar el duplicado de `calculateGroundEffect` en `index.ts` (queda solo el de `acoustics.ts`, re-exportado).
3. Cambiar el contrato del resultado: `notches: { freq, depthDb, kind: 'null' | 'peak' }[]` — sin convención de signos. Calcular también los picos (múltiplos pares: profundidad `+20·log10(1+R)`).
4. `roomEQ.ts`: cortar solo `kind === 'peak'`; para `kind === 'null'` solo recomendación informativa (mover el array físicamente / crossover fuera del notch).
**Aceptación:** concreto a 100 m, alturas 10/1.7 m → primer null con profundidad > 20 dB; multitud → < 3 dB. Test de roomEQ: con ground effect activo ningún filtro cae en frecuencia de null.

### F1.4 Tabla única de fase de filtros + métrica de coherencia (informe §2.6, §3.2)
**Nuevo archivo:** `utils/physics/crossoverFilters.ts` — única fuente de verdad:
```
// Fase relativa LP−HP en fc (convención: 0 = suman en fase)
LR12: 180, LR24: 0, LR48: 0, BW12: 180, BW18: 270, BW24: 0, BW48: 0, FIR: 0
// + groupDelayAtFc(type, fc) para display
```
**Cambios:** `alignment.ts`, `crossoverAnalysis.ts:24-30`, `coherenceCalculator.ts:35-45`, `index.ts:791-795` importan de aquí. En `crossoverAnalysis.ts:116-126` reemplazar la métrica rota por `coherence = cos(φ)` (idéntica a `coherenceCalculator`); `findOptimalCrossoverAlignment` hereda el fix.
**Aceptación:** φ=0 → coherencia 1/"optimal"; φ=180 → −1/"critical" (hoy da "optimal"); BW12 sin corrección → recomendación de inversión de polaridad; los tres módulos devuelven la misma fase para el mismo caso (test cruzado).

### F1.5 Delay de torres unificado (informe §2.4)
**Nuevo archivo:** `utils/physics/delays.ts` con una sola función:
```
towerDelay = t_PA(ref) + precedenceMs − t_torre(ref)
ref = punto de cobertura de la torre: torre + 30% hacia el fondo, z = 1.7 m
```
(es la lógica ya correcta de `arrivalTimeCalculator.ts:193-272`; se extrae y se reutiliza).
**Cambios:** `buildArrayElements` (`index.ts:374-410`) y `autoOptimize` (`advancedAnalysis.ts:317-353`) dejan de usar el "focus point 2/3" y llaman a esta función; `systemEngine.ts:101-103` también (mismo resultado que hoy + margen unificado). Eliminar los `console.log`.
**Aceptación:** torre a 100 m (PA 10 m, torre 6 m, margen 10 ms) → delay = 291.8 + 10 ≈ **301.8 ms** en los TRES consumidores (test de igualdad entre módulos). En el heatmap con torre, la franja de suma constructiva aparece DETRÁS de la torre, no delante.

### F1.6 Recomendación de delay de sub (informe §3.1)
**Archivo:** `alignment.ts:150`.
**Cambio:** `recommendedSubDelay = timeFlight` + corrección de fase de filtro **solo si la tabla F1.4 lo indica** (LR24/BW24 → 0; BW12/LR12 → inversión de polaridad, no delay). Eliminar la suma incondicional de `groupDelayMs` (queda solo como dato informativo `filterGroupDelay`).
**Aceptación:** sub a 10 m con LR24 @80 Hz → delay recomendado = 29.15 ms y `summationDB` recalculado con ese delay = +6 dB (test que aplica la recomendación y verifica el resultado — hoy daría cancelación).

### F1.7 Conectar el motor real de subwoofers (informe §2.3, §3.3, §3.4)
**Orden interno obligatorio:** (a) → (b) → (c).
**(a) Coordenadas:** migrar `ArrayElement`/beamforming a `{x, y: profundidad, z: altura}` (`buildArrayElements`, `coupling.ts`, `advancedAnalysis.ts`, `beamformingCache`, visualizadores que lean posiciones). Es un cambio mecánico pero transversal: hacerlo en un commit aislado con la regresión F0.1 como guardia.
**(b) Rear rejection real:** en `lfHeatmapCalculator`, extender el grid: `yMin = −0.25 · venueDepth` (detrás del escenario) y definir zona trasera = `y < −2 m`, zona frontal = `y ∈ [5 m, 0.35·venueDepth]`. La primera fila deja de contar como "rear".
**(c) Cablear:** `orchestrator.runSubwooferAnalysis` llama a `calculateSubwooferAnalysis` real (los `paElements` ya en la convención correcta tras (a)); **eliminar todos los valores hardcodeados** (110/98/12/85/70). Si el motor falla o no hay datos → `result: null` y la UI muestra "no disponible".
**Aceptación:** con 6 subs cardioide λ/4 el dashboard reporta rechazo 12-20 dB **calculado** (cambia si cambio el spacing — test con dos spacings distintos que exige resultados distintos); con subs omni reporta ~0 dB; ningún valor del panel proviene de constantes.

---

## Fase 2 — Motor de suma SPL unificado y ruteo completo — tamaño L

> **Añadidos de la auditoría de rectificación (`AUDITORIA_RECTIFICACION.md`, C1–C4):**
> - **C1 (F2.1):** realimentar la corrección por ocupación (`correctedTemperature`/`correctedHumidity`) a `calculatePhysics` y `attenuationCoefficient` **antes** de calcular la física. Hoy se computa y se descarta.
> - **C2 (F2.5):** el cálculo de capacidad (`index.ts:700`) debe llamar a `attenuationCoefficient` real, no al `0.5 dB/100m` hardcodeado (quedó a ½ del valor real tras F1.1).
> - **C3 (F2.1):** la capacidad no debe usar `maxTheoreticalSPL` (pico coherente de 1 array) como SPL entregado; usar `systemSPLAtPoint` energético.
> - **C4 (F2.1):** promediar SPL en energía en heatmap y lfHeatmap (hoy media aritmética de dB → −3.8 a −12 dB de sesgo); `frequencyResponse` etiquetar como "curva de aire", no "respuesta del sistema".

### F2.1 `utils/physics/splEngine.ts` — la única suma del sistema
Nueva API, consumida por dashboard, PDF y tarjetas:
```
buildSystemSources(state): SystemSource[]     // PA L/R, subs caja a caja, torres, front/outfills
                                              // reutiliza appStateAdapter + delays.ts (F1.5)
systemSPLAtPoint(sources, point, { mode })    // 'energy' (promedio/LEQ) | 'coherent' (por frecuencia)
systemSPLStats(sources, grid)                 // min/max/avg espacial en ENERGÍA + percentiles
peakCapabilityAtPoint(sources, point)         // cota coherente etiquetada como tal
```
Reglas: promedios espaciales siempre en potencia lineal (se elimina el promedio aritmético de dB de `coupling.ts:794,806`); directividad y aire (F1.1/F1.2) aplicados también en modo energía; `arrayGain` único (ver F2.2).
**Aceptación:** un test que configura PA+subs+torres+fills y verifica que apagar cada grupo baja el SPL total del punto correspondiente (hoy apagar los subs no cambia ningún número principal).

### F2.2 Un solo `arrayGain` (informe §7.2)
En `splEngine`: `arrayGainCoherent(N) = 20·log10(N)` (solo para `peakCapability`) y `arrayGainProgram(N) = 10·log10(N)` (sumas de energía). Se eliminan `calculateArrayGain` (+3 dB/dupl.) de `appStateAdapter.ts:442` y las sumas ad-hoc de `systemEngine.ts:48` e `index.ts:592-595`, que pasan a importar. En beamforming los arrays se modelan caja a caja (la ganancia emerge de la suma vectorial — no se aplica ninguna constante).
**Aceptación:** 12 cajas → el dashboard y las tarjetas clásicas muestran el mismo "Máx. teórico" (168.6 dB para K2) y el mismo "Estimado programa" (157.8 dB), etiquetados (D5). Diferencia entre paneles = 0.

### F2.3 Estéreo real en beamforming (informe §7.4)
`buildArrayElements`: con `mainPASetup === 'stereo'`, generar dos hangs en `x = ±stageWidth/2` (cada uno con `paBoxCount` cajas). El power alley central emerge solo de la suma coherente.
**Aceptación:** heatmap estéreo a 1 kHz muestra franja central con +4 a +6 dB vs el eje de un hang (test sobre `splMatrix`); en mono no existe. La heurística `powerAlleySPL` (`index.ts:626-631`) pasa a leerse del heatmap donde exista, y la tarjeta "Power Alley" de subs se alimenta del `powerAlley` del heatmap LF (F1.7), que es el fenómeno físico real.

### F2.4 `resultIntegrator` sin proxy inventado (informe §7.3)
Eliminar el bloque `subContributionSPL = 130 + …` y el factor 0.3 (`resultIntegrator.ts:144-170`). El SPL del sistema en el dashboard = `systemSPLStats` de F2.1 (que ya incluye subs reales); la métrica "aporte LF" = SPL medio del heatmap LF del motor de subs en la banda del crossover. Corregir también la suposición `heatmaps[0] === 1 kHz`: buscar por frecuencia, no por índice.
**Aceptación:** cambiar `subModel` de SB28 a un sub 10 dB menor cambia las métricas del dashboard (hoy no cambia nada).

### F2.5 Pico vs LEQ con factor de cresta (informe §7.5, decisión D1)
- `state.crestFactor` (default 12, ajustable). 
- `systemHeadroom = (peakCapability@target − crestFactor) − targetSPL` (`index.ts:637`), y el PDF (`pdfGenerator.ts:55`) lo etiqueta "Headroom LEQ".
- `coverage6dB` se calcula contra `targetSPL` con capacidad LEQ, no pico.
- El `crestFactor` muerto deja de serlo o se elimina del tipo.
**Aceptación:** sistema que hoy reporta headroom +14 dB pasa a ~+2 dB con crest 12 — test golden con el proyecto de referencia y actualización explícita del snapshot.

### F2.6 Sentido único de `subDistance` (informe §7.6.1)
Definirlo como "metros del sub por DELANTE de la línea de PA" (positivo hacia el público), documentarlo en `types.ts`, y corregir el impulso (`index.ts:804`: `targetDistance − subDistance`). Verificar que `alignment`, `heatmapEngine` y `appStateAdapter` ya cumplen (sí) y añadir test cruzado.

---

## Fase 3 — Consistencia, datos y limpieza — tamaño M

| # | Fix | Archivos | Aceptación |
|---|---|---|---|
| F3.1 | Breaker principal trifásico por corriente de fase (informe §3.7): `totalCurrent/3` cuando `powerPhase==='three'`; reconciliar resistencias de cable con `constants.ts` × 1.3 (75 °C) | `electrical.ts:105-153` | 10 amps × 4 kW, 230 V 3φ → breaker 80 A (hoy 250 A); un solo juego de resistencias |
| F3.2 | Inrush único desde datasheet (informe §3.6): usar `selectedAmp.inrushMultiplier`; corregir `constants.ts` (AB: 10×, D: 4×, D+PFC: 1.2×); eliminar el switch de `index.ts:1131` y el 4× fijo de `electrical.ts:70` | `constants.ts`, `index.ts`, `electrical.ts` | Una sola respuesta para el mismo ampli en los 3 puntos (test) |
| F3.3 | BOM: `tower.model` en vez de `state.paModel`; multiplicador de torres = el de layout (igual que patch) | `index.ts:1432-1443` | BOM coincide con patch list (test de conteo) |
| F3.4 | `elementHeight` real por modelo (informe §3.9): poblar `SPEAKER_MODELS` desde datasheets (K1≈0.43, K2≈0.35, Kara≈0.25, Kiva II≈0.14, GSL8≈0.37, Panther≈0.29 m — **validar cada uno, D6**); eliminar el 0.35 hardcodeado de `index.ts:640` y pasar el valor real a `analyzeWSTCriteria` | `constants.ts`, `index.ts:640,915` | Grating lobe de Kiva II (c/0.14 ≈ 2.45 kHz) ≠ K1 (c/0.43 ≈ 798 Hz); hoy ambos dan 1143 Hz |
| F3.5 | Rigging DB: tonelaje = WLL para eslingas/grilletes (MBS = WLL×SF) (informe §4.8) | `rigging.ts:18-188` | "Sling 1T" → WLL 1000 kg; selector recomienda hardware de catálogo real |
| F3.6 | Eliminar Web Worker (D3) y `besselJ1`/`calculatePistonDirectivity` muertos; deduplicar `analyzeArrayCoupling`; quitar `console.log` de producción | `beamformingWorker.ts`, `helpers.ts:13-66`, `index.ts` | `grep console.log utils/physics` = 0; bundle sin worker |
| F3.7 | Heatmap 3D según D4 | `heatmapEngine.ts` | Escala relativa o motor real; sin dB absolutos ficticios |
| F3.8 | Impulso con todas las torres (informe §7.1) y frontfill según D2 (eliminar el −8 ms de `precedenceAnalysis.ts:151-164`, margen +1.5 ms post-main) | `index.ts:806-811`, `precedenceAnalysis.ts` | N torres → N gaussianas; una sola política de frontfill en toda la app |

---

## Fase 4 — Modelos mejorados (después de que lo anterior esté verde) — tamaño M

**F4.1 STI real IEC 60268-16.** Reemplazar los dos pseudo-STI (informe §4.2) por el método MTF completo: 7 bandas de octava × 14 frecuencias de modulación (0.63-12.5 Hz, tercios), `m(F) = 1/√(1+(2πF·RT60/13.8)²) · SNR_factor`, SNR aparente `10·log10(m/(1−m))` recortado a ±15, TI=(SNR+15)/30, ponderación masculina (los pesos ya están declarados en `advancedAnalysis.ts:24-27`, hoy muertos). ~40 líneas.
**Aceptación:** RT60=1 s, SNR alto → STI ≈ 0.55-0.62 (hoy 0.22); RT60=0.3 s → >0.75; RT60=3 s → <0.40.

**F4.2 Crossover óptimo sin sesgo** (informe §4.6): la búsqueda pondera coherencia espacial × capacidad de las cajas en banda (respuesta del sub por encima, del top por debajo), restringida a 60-120 Hz por defecto.

**F4.3 Unificar atenuación por público** (informe §4.7): un solo modelo (el de `coupling.ts`, dB/m, gated por geometría rasante); `calculateOccupancyCorrection` lo consume en vez de sus dB/100 m propios.

**F4.4 `calculateFrequencyDependentCoupling` honesto** (informe §4.1): usar el splay real (curvar la línea: sumar N fuentes con sus ángulos acumulados en vez del sinc de línea recta — el parámetro hoy muerto), y promediar en 1/3 de octava para eliminar los nulos numéricos del sinc puro. El "Máx. teórico" deja de saltar decenas de dB con 0.5° de cambio.

---

## Fase 5 — Validación final y documentación — tamaño S/M

1. **Regresión completa** del proyecto de referencia F0.1: revisar número a número el antes/después con la tabla del informe (cada delta debe explicarse por un fix concreto).
2. **Contraste externo cualitativo:** mismo sistema en MAPP/ArrayCalc/Soundvision (a mano, 3-4 puntos de medición): SPL a 50 m ±3 dB, delay de torre ±1 ms, rechazo cardioide ±3 dB. Documentar el resultado en `docs/VALIDACION.md`.
3. **Actualizar `logica_calculos_completa.md`** para que describa la implementación corregida (hoy documenta las fórmulas con los bugs).
4. Checklist de etiquetas UI: cada tarjeta SPL dice qué fuentes incluye y si es pico/LEQ/promedio espacial.

---

## Orden de ejecución y dependencias

```
F0 ──► F1.1 ──► F1.2 ──► F1.3 ──► F1.4 ──► F1.5 ──► F1.6 ──► F1.7(a→b→c)
                                                        │
        D1..D5 (decisiones) ────────────────────────────┤
                                                        ▼
                              F2.1 ──► F2.2 ──► F2.3 ──► F2.4 ──► F2.5 ──► F2.6
                                                        │
                                                        ▼
                                        F3.1 … F3.8 (paralelizables)
                                                        ▼
                                        F4.1 … F4.4 ──► F5
```

- **Fase 1 es independiente de las decisiones D1-D5** — puede empezar ya.
- Cada fix = 1 commit con su test; PRs por fase para revisión acotada.
- Estimación total: Fase 0 ≈ ½ día · Fase 1 ≈ 2-3 días · Fase 2 ≈ 2-3 días · Fase 3 ≈ 1-1.5 días · Fase 4 ≈ 1-2 días · Fase 5 ≈ ½-1 día. **~7-11 días de trabajo efectivo.**

## Riesgos y mitigación

| Riesgo | Mitigación |
|---|---|
| Los fixes cambian números que el usuario ya "conoce" (HF cae más, headroom baja ~12 dB, cobertura baja) | Es el objetivo: los números actuales son incorrectos. Nota de versión con la tabla antes/después y por qué (basada en el informe) |
| La migración de coordenadas (F1.7a) rompe visualizadores | Commit aislado + snapshot F0.1 + revisión manual de Visualizer3D/BeamformingVisualizer |
| Conectar el motor real de subs expone sus propios bugs latentes | Por eso F1.7 va después de F1.3/F1.4 (sus dependencias) y con los golden de CSA/end-fire de F0.2 como guardia |
| Rendimiento del beamforming con estéreo (2× elementos) | El cache existente (`beamformingCache`) + grid `medium`; medir con `computeTimeMs` ya instrumentado |

## Criterio de "terminado" global

1. Todos los golden y property tests en verde; `test:run` como gate.
2. Cero valores hardcodeados presentados como resultados (grep de los literales 110/98/12/85/70 del orquestador = 0).
3. El mismo sistema produce el mismo SPL en todos los paneles (test cruzado dashboard ↔ tarjetas ↔ PDF).
4. Cada SPL de la UI etiquetado (fuentes incluidas + pico/LEQ/promedio).
5. Validación externa F5.2 dentro de tolerancias.
