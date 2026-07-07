# Auditoría clínica de cálculos — LiveSync Pro

**Fecha:** 2026-07-05
**Alcance:** todos los módulos de cálculo (`utils/physics/**`, `utils/systemEngine.ts`, `utils/heatmapEngine.ts`, `constants.ts`) y los tests de física.
**Método:** lectura línea por línea de las fórmulas, contraste con las referencias que el propio código cita (ISO 9613-1, Olson, Heil/WST, Sabine/Eyring, IEC, NEC), y verificación numérica independiente de los casos dudosos (los números de este informe fueron recalculados, no estimados).

Cada hallazgo indica archivo:línea, la evidencia y el impacto real. Se separa explícitamente lo que **está bien** de lo que **está mal**, y los errores confirmados de las heurísticas discutibles.

---

## 1. Lo que está correcto (verificado)

Para ser justos con el código existente, estas fórmulas se revisaron y **son correctas**:

| Cálculo | Ubicación | Verificación |
|---|---|---|
| Velocidad del sonido `c = √(γRT)` + componente de viento | `helpers.ts:126-133` | Correcto (la corrección por humedad 0.0016 es algo baja, ~la mitad del valor real, pero es de segundo orden) |
| Fórmula barométrica de presión por altitud | `helpers.ts:130`, `atmospheric.ts:69` | Correcta (estándar internacional) |
| Ley del inverso del cuadrado (−6 dB por duplicación) | usada de forma consistente en todos los módulos | Correcta |
| Suma vectorial compleja de presiones (parte real/imaginaria, fase por tiempo de vuelo + delay) | `coupling.ts:502-690`, `subwooferPhysics.ts:284-391` | Estructura correcta y convención de fase consistente entre elementos |
| Sabine y Eyring (0.161·V/(S·α) y variante logarítmica), con umbral α>0.3 | `acoustics.ts:253-259`, `roomEQ.ts:32-38` | Correctas |
| Distancia crítica `Dc = 0.057·√(Q·V/RT60)` | `acoustics.ts:279` | Correcta |
| Modos de sala `f = (c/2)·√((p/L)²+(q/W)²+(r/H)²)` con clasificación axial/tangencial/oblicuo | `acoustics.ts:22-45` | Correcta (Rayleigh) |
| Fuente imagen de primer orden (techo, paredes, pared trasera) y notch `f = 1/(2Δt)` | `acoustics.ts:53-113` | Geometría de espejos correcta |
| Directividad de línea de Olson `sinc((πL/λ)·sinθ)` | `helpers.ts:23-39` | Correcta |
| Criterio de Heil: acople hasta `c/(2d)`, grating lobes desde `c/d`, límite campo cercano `L²f/(2c)` | `acoustics.ts:128-139`, `coupling.ts:310` | Correctos |
| Delays end-fire (sub trasero dispara primero, `i·d/c` hacia adelante) | `arrayModes.ts:55-121` | Física correcta |
| CSA cardioide: rear con delay `d/c` + polaridad invertida, spacing óptimo λ/4 | `arrayModes.ts:152-235` | Física correcta (es la configuración estándar de stack invertido) |
| Delay de torres mostrado al usuario: `slant/c + precedencia` | `systemEngine.ts:101-103` | Correcto |
| Alineación de torre en el módulo timeAlignment: `delay = t_PA(ref) + margen − t_prop(torre)` | `arrivalTimeCalculator.ts:193-272` | Correcto |
| Coherencia `cos(φ)` y suma `20·log10(1+cosφ)` | `coherenceCalculator.ts:217-234` | Correcto |
| Suma de dos fuentes con fase `√((A+B·cosφ)² + (B·sinφ)²)` | `coherenceCalculator.ts:302`, `crossoverAnalysis.ts:297` | Correcta |
| Corriente de neutro trifásica por suma vectorial a 120° | `index.ts:1157-1183` | Correcta, bien hecha |
| Regla 125% para breakers con tallas estándar | `electrical.ts:84-91` | Correcta (NEC/IEC) |
| Resistencias de cable por AWG en `constants.ts:377-384` | | Correctas (coinciden con tablas de cobre a 20 °C) |
| Damping factor efectivo con resistencia de cable ida+vuelta | `index.ts:1199-1205` | Correcto |
| Drift térmico de delays (`slant/c` en dos condiciones) | `alignment.ts:5-55` | Correcto |
| Bridle de 2 patas: `T = (W/2)/cosθ`, altura `√(L²−(s/2)²)`, carga de viento `0.613·v²·Cd·A` | `rigging.ts:205-313` | Correcto |
| Fases relativas LP-HP a fc en `alignment.ts` (LR24→0°, BW18→270°, BW12→180°) | `alignment.ts:84-106` | Correctas (esta es la tabla buena; ver hallazgo 3.6: los otros dos módulos la tienen mal) |
| Ancho de banda Dante: `fs·bits·canales/10⁶ × 1.2` overhead | `index.ts:1220-1229` | Correcto |
| Point-in-polygon (ray casting) y área por shoelace en zonas | `flexibleZones/geometry.ts` | Correctos |
| Absorciones por frecuencia de materiales (`MATERIAL_ABSORPTION_BY_FREQ`) | `constants.ts:352-363` | Valores plausibles y coherentes con tablas publicadas (drywall con resonancia LF, vidrio alto en graves, alfombra creciente en HF) |

---

## 2. Errores confirmados — CRÍTICOS

### 2.1 Absorción atmosférica ISO 9613-1: dos errores compuestos → HF subestimada ~9×

**Archivo:** `utils/physics/atmospheric.ts:11-15`

```ts
const C = -6.8346 * Math.pow(tr / tempK, 1.261) + 4.6151;   // tr = 293.15  ← ERROR 1
const psat = pr * Math.pow(10, C);
const h = (humidity / 100) * (psat / pressure);              // fracción     ← ERROR 2
```

1. **Temperatura de referencia equivocada en la presión de saturación.** ISO 9613-1 define `C = −6.8346·(T₀₁/T)^1.261 + 4.6151` con **T₀₁ = 273.16 K** (punto triple del agua). El código usa 293.15 K. Resultado: a 20 °C el código calcula p_sat = **0.611 kPa** (que es el valor de 0 °C) en vez de **2.337 kPa**. La humedad efectiva queda ~3.8× baja.
2. **Concentración molar en fracción en vez de porcentaje.** Las fórmulas de frecuencia de relajación (frO, frN) de ISO 9613-1 esperan `h` en **porcentaje** (`h = RH · p_sat/p_a`, ej. 1.15 a 20 °C/50 %). El código divide entre 100 → otro factor 100 de error.

**Verificación numérica (20 °C, 50 % HR, nivel del mar), α en dB/km:**

| Frecuencia | Código actual | ISO 9613-1 correcto | Error |
|---|---|---|---|
| 125 Hz | 1.66 | 0.44 | sobreestima 3.8× |
| 1 kHz | 1.92 | 4.66 | subestima 2.4× |
| 4 kHz | 4.32 | 29.7 | **subestima 6.9×** |
| 8 kHz | 12.0 | 105.3 | **subestima 8.8×** |
| 12.5 kHz | 26.7 | 237.6 | **subestima 8.9×** |

**Impacto:** este coeficiente alimenta *todo*: las curvas de respuesta en frecuencia (`calculateFrequencyResponse`), los heatmaps de beamforming (`calculateAtmosphericLossAtFrequency`), la pérdida atmosférica por torre (`systemEngine`), y el drift tonal (`alignment.ts:17-18`). En la práctica, la app predice que a 100 m se pierden ~1.2 dB a 8 kHz cuando la física real dice ~10.5 dB. Cualquier decisión de HF shading, cantidad de cajas o torres de delay basada en estas curvas es optimista en un orden de magnitud a larga distancia.

**Agravante:** el test `tests/unit/physics/atmospheric.test.ts:23` consagra el error: `expect(loss[16000]).toBeLessThan(20)` para 100 m. El valor físicamente correcto a 16 kHz/100 m es ~30-40 dB, así que el test **fallará cuando se corrija la fórmula** y hay que actualizarlo junto con el fix.

### 2.2 Signo invertido en la directividad fuera del lóbulo → el off-axis AMPLIFICA en vez de atenuar

**Archivo:** `utils/physics/coupling.ts` — en **dos** funciones: `calculateFrequencyDependentDirectivity` (líneas 176-196) y `calculateElementDirectivity` (líneas 461-485).

```ts
if (verticalAngleNorm > 1) {
    verticalLoss = -20 * Math.log10(Math.max(0.1, 1 / verticalAngleNorm)); // ← positivo!
} else {
    verticalLoss = -3 * (verticalAngleNorm * verticalAngleNorm);           // negativo (bien)
}
```

Para `norm > 1`, `1/norm < 1` → `log10 < 0` → el resultado es **positivo**. La función documenta "0 = on-axis, valores negativos = off-axis", y luego `directivityGain = 10^(loss/20)` lo aplica directamente. Verificación numérica (dispersión vertical 10°):

| Elevación fuera de eje | "Atenuación" devuelta |
|---|---|
| 5° (borde del lóbulo) | −3.0 dB ✓ |
| 6° | **+1.6 dB** (discontinuidad de +4.6 dB) |
| 10° | **+6.0 dB** |
| ≥50° | **+20 dB** (saturado por el clamp de 0.1) |

Un oyente a 90° del eje de la caja recibe, según el modelo, **20 dB MÁS** que uno en el eje. En la variante frecuencia-dependiente el techo es +12 a +17 dB. La corrección es trivial: fuera del lóbulo debe ser `-20 * Math.log10(norm)` (≈ −6 dB por duplicación de ángulo), no `log10(1/norm)`.

**Impacto:** corrompe todos los heatmaps de beamforming (SPL absurdamente alto en los bordes laterales y verticales del venue), infla `coverage6dB`, distorsiona min/max/avg SPL y las advertencias derivadas. El clamp final `Math.max(-25, ...)` ("límite de atenuación máxima") demuestra que la intención era que el resultado fuera negativo — es un bug de implementación, no de diseño.

### 2.3 El dashboard muestra métricas de subwoofer FABRICADAS (hardcodeadas)

**Archivo:** `utils/physics/unifiedAnalysis/orchestrator.ts:204-273` (`runSubwooferAnalysis`)

La cadena real de la UI es: `ResultsVisualizer` → `analyzePA` → `orchestrateAnalysis` → `runSubwooferAnalysis`. Y esa función **no calcula nada**:

```ts
metrics: options.subFrequencies.map(freq => ({
  frontSPL: 110,                                   // inventado
  rearSPL: subSources.length > 2 ? 98 : 110,       // inventado
  rejection: subSources.length > 2 ? 12 : 0,       // inventado
  coverage6dB: 85, powerAlleySPL: 115, ...         // inventados
})),
summary: { ... overallScore: 70, ... }             // inventado
```

Con más de 2 subs siempre reporta "12 dB de rechazo, 85 % de cobertura, score 70", sin importar spacing, modo, delays ni geometría. El motor real (`subwoofer/index.ts: calculateSubwooferAnalysis`, con boundary coupling, mutual coupling, heatmaps LF) **existe pero no está conectado a la UI** — el propio comentario del orquestador lo admite ("Esta implementación crea un resultado básico"). Esto es exactamente el tipo de "suma no realista" que hay que eliminar: números presentados como análisis que no salen de ningún cálculo.

### 2.4 Delay de torres en beamforming: el "focus point 2/3" pone la torre ~200 ms adelantada

**Archivo:** `utils/physics/index.ts:374-410` (`buildArrayElements`), replicado en `advancedAnalysis.ts:325-352` (`autoOptimize`)

El algoritmo alinea PA y torre en un punto a 0.67·d **entre el PA y la torre** — es decir, *delante* de la torre, en una zona que la torre ni siquiera cubre (las torres radian hacia el fondo). Verificación numérica (torre a 100 m, PA a 10 m de altura, torre 6 m):

- Delay calculado por el "focus point": **99.8 ms**
- Delay físicamente correcto (llegada del PA a la torre): **≈291.8 ms**

En toda la zona de cobertura real de la torre (detrás de ella), su señal llega ~190 ms ANTES que el PA: eco franco e inversión total de precedencia. El comentario lo llama "estándar de la industria (EASE Focus 5 style)" — no lo es; el punto de alineación de una torre de delay se toma en su zona de cobertura (en o más allá de la torre), como correctamente hace `arrivalTimeCalculator.ts:216` (`optimalDelay = paTime + margen − towerPropagation`) y `systemEngine.ts:102`.

**Impacto:** los heatmaps de beamforming con torres muestran interferencias que no corresponden a la configuración real que la app misma recomienda en la pestaña de delays (que sí está bien). Dos partes de la app usan dos delays distintos para la misma torre — el usuario ve resultados incoherentes entre sí. `autoOptimize` además "optimiza" hacia el valor erróneo.

### 2.5 Efecto suelo: coeficiente de reflexión invertido + el Room EQ corta los nulls

**Archivos:** `constants.ts:328-335` + `acoustics.ts:299` (duplicado en `index.ts:44`), consumido en `roomEQ.ts:220-252`

```ts
GROUND_ABSORPTION = { concrete: 0.95, wood: 0.85, ..., grass: 0.50, crowd: 0.40 }
const R = 1 - (GROUND_ABSORPTION[groundType] || 0.5);
```

Físicamente el concreto es la superficie **más reflectante** (R≈0.95) y la multitud la más absorbente. La tabla está ordenada como *reflectividad* pero etiquetada y usada como *absorción*: el resultado es que el modelo da R=0.05 para concreto (comb filtering de 0.45 dB — casi nulo) y R=0.60 para multitud (notch de ~8 dB). **Exactamente al revés de la realidad.** Basta usar `R = valor` (y renombrar la constante) o invertir los valores de la tabla.

**Error encadenado en Room EQ:** `roomEQ.ts:230-235` dice "si depth es positivo indica refuerzo (peak) → aplicar Notch; si es negativo indica cancelación → no tocar". Pero `calculateGroundEffect` devuelve las **cancelaciones** con `depth` **positivo** (`depth = −20·log10(|1−R|) > 0`, línea 313 con cap en +30). Consecuencia: el EQ automático aplica cortes precisamente en las frecuencias de cancelación, lo que el propio comentario del módulo describe como "contraproducente". El productor y el consumidor de este dato usan convenciones de signo opuestas.

### 2.6 Métrica de coherencia rota en el análisis de crossover de subs: 180° puntúa como alineación perfecta

**Archivo:** `utils/physics/subwoofer/crossoverAnalysis.ts:116-126`

```ts
const phaseDeviation = Math.min(
  Math.abs(phaseAtCrossover),
  Math.abs(180 - Math.abs(phaseAtCrossover))   // ← para φ=180°, esto es 0
);
const coherenceIndex = Math.cos((phaseDeviation * Math.PI) / 180);
```

Con φ = **180° (cancelación total)**: `phaseDeviation = min(180, 0) = 0` → coherencia = 1.0 → status **"optimal"**, "Excelente alineación". Con φ = 90° (suma de +3 dB, aceptable) → coherencia 0 → "critical". La métrica premia la contrafase y castiga el caso intermedio. Además `findOptimalCrossoverAlignment` (líneas 317-370) itera delays **maximizando esta métrica rota**, por lo que puede recomendar un delay que produce cancelación.

Nótese que el módulo paralelo `crossoverIntegration/coherenceCalculator.ts` hace esto **bien** (`coherence = cos(φ)` directo). Son dos implementaciones del mismo concepto con resultados opuestos. Atenuante: `crossoverAnalysis.ts` no está actualmente conectado a la UI (solo lo llama el motor de subs no conectado), pero es una mina enterrada.

---

## 3. Errores confirmados — MODERADOS

### 3.1 `recommendedSubDelay` duplica la compensación de fase del filtro

`alignment.ts:150`: `recommendedSubDelay = timeFlight + groupDelayMs`. Con `timeFlight` ya se compensa el offset físico, y para LR24 la fase relativa LP-HP a fc es 0° → el óptimo es `timeFlight` a secas. Sumar `groupDelayMs` (medio período a fc, ej. 5 ms a 100 Hz) desplaza al sub **180° en la fc**: aplicada literalmente, la recomendación produce cancelación en el crossover, contradiciendo el propio `summationDB` que la misma función calcula. (El LP del sub y el HP del main tienen group delays similares a fc; no hay nada que compensar entre ellos para LR.)

### 3.2 Tres tablas distintas de fase de filtro para la misma pregunta — dos incorrectas

La fase relativa LP-HP en fc aparece en tres módulos con valores diferentes:

| Filtro | `alignment.ts` (✓ correcta) | `crossoverAnalysis.ts:24-30` | `coherenceCalculator.ts:35-45` | `index.ts:791-795` |
|---|---|---|---|---|
| BW12 | 180° | 90° ✗ | 90° ✗ | 90° ✗ |
| BW18 | 270° | 135° ✗ | 135° ✗ | — |
| BW24 | 360°≡0 | 180° ✗ | 180° ✗ | 180° ✗ |
| LR24 | 360°≡0 ✓ | 360° ✓ | 360° ✓ | 360° ✓ |

Los módulos incorrectos usan la fase de **un solo filtro** (n·45°) en vez de la fase **relativa entre las dos ramas** (n·90°). Consecuencia: los mapas de coherencia y el análisis de crossover con filtros Butterworth calculan la fase con un error de 90-180°, y la app se contradice según qué panel se mire. (Para LR24/LR48, el caso más usado, las tres coinciden por accidente del módulo 360.)

### 3.3 "Rear rejection" del heatmap LF compara contra la primera fila del público

`lfHeatmapCalculator.ts:148-151`: la "zona trasera" se define como `y ∈ [yMin−20%, yMin]`, pero el grid solo genera puntos desde `yMin` (que es el borde del escenario, `generateAutoLFGrid` arranca en `stageDepth`). Resultado: la única fila que califica como "rear" es la **primera fila de audiencia**, que además también califica como "front". La métrica `rejection = frontAvg − rearAvg` no mide rechazo trasero (típicamente saldrá negativa porque la primera fila es la más fuerte), y alimenta el score y las advertencias `LOW_REJECTION` del motor de subs.

### 3.4 Mezcla de convenciones de coordenadas entre motores

- Beamforming (`ArrayElement`): **y = altura, z = profundidad** (`index.ts:329-347`).
- timeAlignment / subwoofer / crossoverIntegration / unifiedAnalysis: **y = profundidad, z = altura** (`appStateAdapter.ts:148-152`, etc.).

Cada familia es internamente consistente, pero `subwoofer/index.ts:213-227` pasa `paElements` (convención beamforming) a `analyzeCrossoverRegion` junto con un listener en convención timeAlignment: la distancia PA-oyente se calcula mezclando altura con profundidad (ej. PA a 10 m de altura y oyente a 25 m de fondo → distancia calculada 15 m en vez de 26.5 m). Hoy es latente (módulo no conectado), pero es un accidente esperando a que alguien conecte el motor real de subs (que es justamente lo que pide el hallazgo 2.3).

### 3.5 El worker de beamforming calcula otra física que el hilo principal

`beamformingWorker.ts:113-127`: el worker omite directividad, absorción atmosférica, atenuación por público y **la ganancia del elemento** (`element.gain` no se usa). Si `useWebWorker: true`, los heatmaps cambian según el modo de ejecución. (Hoy el default es `false`.)

### 3.6 Inrush: el código ignora el dato del datasheet y usa valores contradictorios con `constants.ts`

`constants.ts:196-245` define `inrushMultiplier` por amplificador (Class-D moderno: 6-8×, Class-AB: 4×). `index.ts:1131-1136` lo **ignora** y aplica un switch propio: `modern_d: 4, legacy_ab: 10`. Las dos fuentes se contradicen entre sí (y físicamente lo razonable es lo que dice el switch: los AB con toroidal grande tienen inrush alto; entonces los datos de `constants.ts` están mal en la dirección opuesta). Además `calculateElectricalDynamics` (`electrical.ts:70`) usa un tercer valor fijo (4×). Tres respuestas distintas para la misma pregunta.

### 3.7 Breaker principal trifásico dimensionado con la corriente total monofásica

`electrical.ts:147-153`: `totalCurrent = totalWatts/(V·pf)` y con eso se dimensiona el breaker principal. En trifásico la corriente **por fase** es ≈ un tercio de eso (como sí lo calcula correctamente `index.ts:1146-1155`). El breaker y el feeder principal salen ~3× sobredimensionados respecto al criterio del propio sistema. Conservador, pero incorrecto como especificación y contradictorio con el cálculo por fases del reporte de potencia. Además las resistencias de cable de `electrical.ts:105-116` ("@75 °C") son *menores* que las de `constants.ts` a 20 °C — imposible físicamente (la resistencia del cobre sube ~30 % de 20 a 75 °C).

### 3.8 BOM: las torres de delay se listan con el modelo del PA principal

`index.ts:1437`: `item: \`${state.paModel} (${tower.id})\`` — debería ser `tower.model` (el generador de patch sí usa `t.model`). El equipo listado en el Bill of Materials no corresponde a lo configurado. También la cantidad usa `mainPASetup === 'stereo' ? 2 : 1` mientras el patch usa el multiplicador de layout — dos conteos distintos del mismo inventario.

### 3.9 Alturas de caja: tres valores distintos en juego y ninguno viene del modelo

Ningún altavoz en `SPEAKER_MODELS` define `elementHeight`, así que **todas** las cajas usan el default 0.3 m (`index.ts:321`), mientras `lineArrayTransitionDist` usa 0.35 m hardcodeado (`index.ts:640`) y `analyzeWSTCriteria` recibe el default 0.3 (`index.ts:915`). Un K1 real mide ~0.43 m y un Kiva II ~0.14 m: las frecuencias de grating lobes (`c/d`), el límite de acople WST (`c/2d`) y el límite de campo cercano salen mal hasta 2× para los extremos del catálogo.

---

## 4. Heurísticas discutibles (no son "bugs", pero hay que decidirlas conscientemente)

1. **SPL máximo = SPL(1 caja) + 20·log10(N)** (`index.ts:592`, `systemEngine.ts:48`, subs en `index.ts:595`): es la cota superior teórica de suma coherente perfecta en eje (16 cajas ⇒ +24 dB ⇒ un array de K2 "llega" a 171 dB). Como *techo teórico* es matemáticamente defendible; como base del cálculo de headroom (`index.ts:637`) es optimista. Además, la versión "frecuencia-dependiente" a 1 kHz usa el patrón sinc de una línea **recta** — el parámetro `splayAngles` se acepta y **nunca se usa** (`coupling.ts:213-257`) — y el sinc tiene nulos profundos: un cambio de 0.5° en el ángulo del oyente mueve el "SPL máximo" decenas de dB. Métrica inestable por construcción.
2. **Dos STI distintos, ninguno es STI.** `acoustics.ts:199-222` (heurística admitida) y `advancedAnalysis.ts:53-81`, que cita IEC 60268-16 y define pesos MTF por banda **que nunca usa**, y cuya fórmula `1/(1+2πF·RT60)` omite el `/13.8` y la raíz del método real → para RT60=1 s da STI≈0.22 donde el método real da ≈0.55-0.6. Los mapas de "inteligibilidad" están sesgados fuertemente al pesimismo. O se implementa el MTF real (es corto) o se etiqueta como índice propio, pero no como IEC.
3. **Frontfill: dos filosofías contradictorias.** `precedenceAnalysis.ts:151-164` exige que el frontfill llegue **8 ms ANTES** del PA; `systemEngine.ts:55-80` lo sincroniza con el PA (y suma `precedenceMs` para que llegue *después*). La práctica estándar (alineación estilo McCarthy) es sincronizar o dar precedencia al main. Hay que elegir una y aplicarla en ambos módulos — hoy la app recomienda las dos cosas a la vez en paneles distintos.
4. **Heatmap 3D del visualizador** (`heatmapEngine.ts`): usa niveles "calibrados" para que se vea bonito (PA base 70 dB + 20logN, subs 115 + **18**·logN, torres 126) que no guardan relación con el motor real, pero la escala de colores afirma rangos absolutos ("Target 100-106 dB"). Es decoración vendida como medición; al menos debería etiquetarse como relativa.
5. **`autoOptimize` inventa la mejora**: `advancedAnalysis.ts:357-359` reporta "+5 % de cobertura" fijo si hubo cambios, sin recalcular el heatmap. Métrica de mejora fabricada.
6. **`findOptimalCrossoverFrequency`** (`frequencySweep.ts:215`) maximiza coherencia espacial promedio, que crece monotónicamente al bajar la frecuencia (la fase se encoge con λ) → sugiere sistemáticamente la frecuencia más baja del rango, sin considerar la capacidad de las cajas.
7. **Dos modelos de atenuación por público que difieren ~100×**: `coupling.ts:37-64` (0.08-0.30 dB/m, plausible para propagación rasante) vs `calculateOccupancyCorrection` (`acoustics.ts:431-436`, 0.05-0.15 dB/**100 m**, despreciable). Ambos dicen modelar lo mismo.
8. **Rigging DB inconsistente**: para eslingas y grilletes el tonelaje del nombre se trata como **MBS** (⇒ "Sling 1T" con WLL 143 kg), pero para polipastos como **WLL** ("Chain Hoist 1000kg" ⇒ WLL 1000 kg). En el mercado, el tonelaje de una eslinga ES su WLL (MBS = 7×WLL). El error es conservador (7×), pero hace que el selector recomiende hardware absurdamente sobredimensionado y reporta specs que no corresponden a ningún producto real.
9. **Q de directividad** `36000/(θh·θv)` (`acoustics.ts:276`): la esfera son 41 253 grados² — subestima Q un 13 %. Menor, pero gratuito.
10. **Código muerto con matemática rota**: `besselJ1` (usa la asintótica `√(2/πx)·cos(x−3π/4)` desde x=0.01, donde es basura) y `calculatePistonDirectivity` (sustituto `2sin(x)/x²` que diverge y produce "atenuaciones" negativas) en `helpers.ts:13-66`. Hoy nadie los llama — o se corrigen o se eliminan antes de que alguien los use. Igual `calculateDiffractionLoss` (Maekawa, correcto pero sin uso), los pesos MTF, y `calculateGroundEffect`/`analyzeArrayCoupling` duplicados textualmente en `acoustics.ts` y `physics/index.ts`.

---

## 5. Estado de los tests

- `atmospheric.test.ts` valida el bug 2.1 (asserts de valores erróneos) — debe actualizarse con el fix.
- `phaseAlignment.test.ts`, `gainShading.test.ts`, `rigging.test.ts`, `electrical.test.ts`, `roomEQ.test.ts` prueban comportamientos razonables, pero **ningún test cubre**: directividad (2.2), coupling frecuencia-dependiente, beamforming/heatmaps, delays de torre, coherencia de crossover, ni el motor de subs. Justo los módulos con los errores más graves son los que no tienen ni un test.

## 6. Orden de reparación recomendado

1. **`atmospheric.ts`** — corregir T₀₁=273.16 y h en porcentaje (+ actualizar el test). Es el fix de mayor alcance/menor riesgo: una función, todo el sistema mejora.
2. **`coupling.ts`** — signo de la directividad fuera del lóbulo en las dos funciones (cambiar `log10(1/norm)` por `log10(norm)` con el signo correcto y eliminar la discontinuidad en el borde del lóbulo).
3. **`orchestrator.ts`** — conectar el motor real de subs o mostrar "análisis no disponible"; nunca números inventados. (Al conectar: resolver antes 3.4 y 3.3.)
4. **`buildArrayElements` / `autoOptimize`** — reemplazar el "focus point 2/3" por la alineación de `arrivalTimeCalculator` (PA→torre + margen de precedencia), que ya existe y está bien.
5. **`GROUND_ABSORPTION` + `roomEQ`** — unificar la convención (reflectividad vs absorción) y el signo de `depth` entre productor y consumidor.
6. **Unificar en un solo módulo**: tabla de fase de filtros, delay de torre, inrush, coordenadas (documentar la convención), altura de elemento por modelo (añadir `elementHeight` a `SPEAKER_MODELS`).
7. Decidir y documentar las heurísticas de la sección 4 (SPL máximo teórico vs realista, frontfill, STI, heatmap visual).

---

## 7. Adenda: ruteo de las sumas de SPL (pico y promedio) — ¿qué fuentes entran en cada número?

Pregunta auditada: *¿las sumas de SPL contemplan todas las torres, subwoofers y PA, y el pico/promedio está bien manejado?* Respuesta corta: **no**. No existe en toda la aplicación una sola suma de SPL que combine PA + subs + torres + fills con los niveles reales configurados. Cada número visible viene de un subconjunto distinto de fuentes, y conviven **tres convenciones de suma incompatibles** para las mismas cajas.

### 7.1 Mapa de ruteo — qué incluye cada número que ve el usuario

| Número mostrado | PA | Subs | Torres | Front/Out-fills | Tipo de suma |
|---|---|---|---|---|---|
| "SPL Máx" del PA / headroom / PDF (`maxTheoreticalSPL`, `index.ts:592,637`) | ✓ (un solo array) | ✗ | ✗ | ✗ | Coherente `+20·log10(N)` @1 kHz |
| "Sub SPL (Max)" (`maxSubSPL`, `index.ts:595`) | ✗ | ✓ | ✗ | ✗ | Coherente `+20·log10(N)` |
| "Power Alley" (`index.ts:626-631`) | ✓ | **✗** | ✗ | ✗ | Heurística (−3+6 estéreo / +12 arena). Nota: el power alley físico es un fenómeno **de subs**, y aquí se calcula solo con el PA. El módulo LF que sí lo calcula (`lfHeatmapCalculator.powerAlley`) no está conectado |
| Heatmaps beamforming: SPL Mín/Máx/Promedio, cobertura −6 dB, y el "⚠ Posible clipping" del PDF (`coupling.ts:737`, `pdfGenerator.ts:126`) | ✓ **solo mono al centro** | ✗ | ✓ (con el delay erróneo del hallazgo 2.4) | ✗ | Vectorial compleja |
| Dashboard unificado, métricas "del sistema" (`resultIntegrator.ts:120-170`) | ✓ (vía heatmap 1 kHz) | proxy **inventado** (ver 7.3) | ✓ (vía heatmap) | ✗ | Mixta |
| Análisis de zonas (`flexibleZones/zoneAnalysis.ts:47-119`) | ✓ L y R | ✓ caja por caja | ✓ | ✓ | Energética `10·log10(Σ10^(SPL/10))` — **la única ruta completa de la app** |
| `splAtTarget` por torre en la tabla de delays (`systemEngine.ts:106-109`) | ✗ | ✗ | cada torre aislada | ✗ | Ninguna (nunca se suma con el PA ni entre torres) |
| Gráfico de impulso (`index.ts:803-813`) | ✓ | ✓ | **solo `towers[0]`** | ✗ | Visual (gaussianas) |
| Heatmap 3D del visualizador (`heatmapEngine.ts`) | ✓ | ✓ | ✓ | ✓ | Energética, pero con niveles ficticios "calibrados" (sección 4.4) — ruteo completo, física falsa |

### 7.2 Tres convenciones de ganancia de array para las mismas cajas

- Ruta clásica (`index.ts:592-595`, `systemEngine.ts:48`): **+6 dB por duplicación** (`20·log10(N)`, suma coherente).
- Adaptador unificado (`appStateAdapter.ts:442-445`): **+3 dB por duplicación** (`3·log2(N)`, suma energética) para PA y torres.
- `resultIntegrator.ts:146-152`: +3 dB por duplicación **sobre una base inventada de 130 dB** que ignora el modelo de sub configurado.

Con 12 cajas, la diferencia entre paneles es de **~11 dB para el mismo sistema** (+21.6 vs +10.8). Los subs, además, en la ruta clásica reciben +20·log10(N) explícito, pero en zonas se suman energéticamente caja por caja (+3 dB/dupl. implícito): el mismo arreglo de 8 subs "vale" +18 dB en una tarjeta y +9 dB en otra.

### 7.3 La única suma PA+Subs de los números principales es fabricada

`resultIntegrator.ts:144-170`: la contribución de subs al "SPL del sistema" se construye con SPL base **hardcodeado en 130 dB** (ignora `subModel`), atenuado por `20·log10(subDistance)` — que es la distancia del sub **al escenario** (típ. 5 m), no al público — luego multiplicado por un factor arbitrario **0.3** en potencia y con tope de **+4 dB**. Ninguno de esos cuatro pasos tiene justificación física; el resultado no responde a la configuración real.

### 7.4 En estéreo, el motor de beamforming modela un solo array

`index.ts:329-333`: todos los elementos del PA se crean en `x: 0` con el comentario "stereo se manejará por separado" — y nunca se maneja. Los heatmaps, su cobertura −6 dB, las estadísticas del panel y el PDF ignoran el segundo hang completo: ni el nivel extra en el eje central ni el ancho de cobertura real de L/R aparecen en el mapa.

### 7.5 Pico vs promedio: el factor de cresta existe pero nunca se usa

- Todos los SPL de la app parten del **SPL pico de datasheet** (`constants.ts`, ej. K2 = 147 dB es pico).
- `crestFactor = 18` se define (`index.ts:638`), se tipa (`types.ts:34`), se retorna (`index.ts:965`)… y **ningún componente ni cálculo lo consume**. Verificado con búsqueda global.
- Consecuencia: el headroom del PDF (`Target SPL … Headroom`, `pdfGenerator.ts:55`) compara capacidad **pico** contra un objetivo que la propia app trata como **LEQ sostenido** (la advertencia de 108 dB en `index.ts:747-749` habla de "dB LEQ sostenido"). Sin restar el factor de cresta (12–18 dB para programa musical), el headroom mostrado responde a una pregunta distinta de la que el usuario cree estar haciendo.
- Además hay **dos definiciones de "SPL Promedio"**: el heatmap de beamforming promedia los dB aritméticamente (`coupling.ts:794,806` — media geométrica de presión), mientras zonas promedia en potencia lineal (`zoneAnalysis.ts:111-112` — media energética, dominada por los puntos calientes). Para la misma malla pueden diferir varios dB.

### 7.6 Detalles adicionales de ruteo detectados en esta pasada

1. **Signo de `subDistance` contradictorio**: el gráfico de impulso coloca los subs *más lejos* que el PA (`targetDistance + subDistance`, `index.ts:804`), mientras el heatmap 3D (`heatmapEngine.ts:54`) y el adaptador unificado (`appStateAdapter.ts:475`) los colocan *más cerca* del público (misma variable, sentido opuesto). La semántica de la alineación (`recommendedSubDelay` retrasa al sub) implica subs adelantados, así que el impulso desplaza la llegada del sub en la dirección equivocada por `2·subDistance/c`.
2. **El análisis de zonas no aplica directividad ni aire**: todas las fuentes son omnidireccionales y sin absorción atmosférica (`zoneAnalysis.ts:47-75`) — detrás del escenario se predice el mismo SPL que delante, y el promedio de zonas lejanas es optimista en HF. Como suma energética de "promedio" es defendible; como número absoluto por zona, no.
3. **`resultIntegrator` asume que `heatmaps[0]` es 1 kHz** (`resultIntegrator.ts:124-126`): es cierto solo con las frecuencias por defecto; si el usuario cambia `beamformingConfig.frequencies`, la "referencia 1 kHz" pasa a ser otra frecuencia sin aviso.
4. La tabla de torres (`systemEngine.ts:106-109`) calcula el SPL de cada torre usando la distancia **escenario→torre** como distancia de propagación desde la torre, y el `gainTrim` compara el SPL del main en la torre contra el SPL a 1 m de la torre (hallazgo ya listado en 4; afecta el head­room por torre de esta misma tabla).

### 7.7 Conclusión de la adenda

- **¿La suma contempla PA + subs + torres?** Solo el análisis de zonas del dashboard unificado (y el heatmap 3D decorativo). Los números principales — SPL máx, headroom, heatmaps de beamforming, PDF — usan subconjuntos: PA solo, subs solos, o PA+torres sin subs. En estéreo, además, falta medio sistema en los heatmaps.
- **¿Pico y promedio están bien manejados?** No: todo parte de SPL pico de datasheet, el factor de cresta declarado jamás se aplica, el objetivo se trata como LEQ, y hay dos definiciones distintas de "promedio" según el panel.
- **Reparación sugerida**: definir una sola función de suma del sistema (fuentes = PA L/R + subs + torres + fills, suma energética para promedio y cota coherente para pico), un solo `arrayGain`, y aplicar `crestFactor` explícitamente al comparar capacidad pico contra objetivos LEQ. Conectar el power alley de subs real y modelar el segundo hang en estéreo.

---

*Notas de método: los valores ISO se recalcularon con la fórmula completa del estándar y se contrastaron con las tablas publicadas (20 °C/50 % HR). Las verificaciones de directividad y delays son evaluaciones numéricas directas de las funciones del repo. No se modificó ningún archivo de código en esta auditoría.*
