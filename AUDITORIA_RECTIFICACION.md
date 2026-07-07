# Auditoría de rectificación — verificación cruzada de las dos auditorías

**Fecha:** 2026-07-06
**Propósito:** unir los dos informes previos (`INFORME_AUDITORIA_CALCULOS.md` — cálculos científicos; adenda §7 — ruteo de sumas de SPL) y **rectificar** que cada hallazgo sea verídico contra el código **actual** (ya con los fixes F1.1–F1.7b aplicados), con foco en las tres preguntas que planteaste:

1. **Orden de los factores** — ¿la *secuencia* de operaciones es la correcta? (no solo la conmutatividad: dónde el orden sí altera el resultado)
2. **Promedios y mediciones** — ¿se promedia en el dominio correcto (dB vs energía)?
3. **Completitud de las sumas** — cuando se suma, ¿se contemplan **todas** las fuentes (PA + subs + torres + fills) y **todas** las variables?

**Método:** cada afirmación de este documento se re-verificó leyendo el código actual y recalculando los números (no se copian del informe anterior). Donde me equivoqué o fui impreciso, lo digo en la Parte D. No hay reafirmación a ciegas.

---

## Parte A — Veredicto de rectificación (estado de cada hallazgo)

Los dos informes originales se escribieron sobre el código **sin corregir**. Desde entonces se aplicaron 8 fixes (Fase 0 + F1.1–F1.7b). Estado real hoy:

| # | Hallazgo original | Re-verificación | Estado | Evidencia |
|---|---|---|---|---|
| §2.1 | Absorción ISO 9613-1 (T01 y h) | α@8kHz: código viejo 12.0 dB/km → real 105.3. **Confirmado y corregido** | ✅ CORREGIDO | commit `3dbd489`, test golden |
| §2.2 | Signo de directividad off-axis | +20 dB a 90° → ahora ≤0 y monótona. **Confirmado y corregido** | ✅ CORREGIDO | `04d2136`, property tests |
| §2.5 | Reflectividad de suelo invertida + Room EQ corta nulls | concreto R 0.05→0.95; EQ ya no corta cancelaciones. **Confirmado y corregido** | ✅ CORREGIDO | `632265b` |
| §2.6/§3.2 | 3 tablas de fase + coherencia (180°="óptimo") | tabla única; contrafase→critical. **Confirmado y corregido** | ✅ CORREGIDO | `b39faee` |
| §2.4 | Delay de torres "focus point 2/3" | 100 m: 100 ms→301.8 ms; mismo valor en systemEngine y beamforming. **Confirmado y corregido** | ✅ CORREGIDO | `82da5c4` |
| §3.1 | `recommendedSubDelay` doble compensación | ya no suma group delay; aplicar la recomendación da +6 dB. **Confirmado y corregido** | ✅ CORREGIDO | `d20a361` |
| §3.4 | Ejes cruzados entre motores | beamforming migrado a {x,ancho; y,prof; z,alt}. **Confirmado y corregido** | ✅ CORREGIDO | `2495d35` |
| §3.3 | Rear rejection contra 1ª fila | grid extendido a y<0. **Confirmado y corregido** | ✅ CORREGIDO | `03928e4` |
| §2.3 | Métricas de sub **inventadas** (110/98/12/85/70) | Sigue vivo: `orchestrator.ts:247-269` aún hardcodea. **Confirmado, PENDIENTE** | ⏳ F1.7c | `runSubwooferAnalysis` |
| §7.1-7.6 | Ruteo SPL (sumas incompletas, pico/LEQ, estéreo) | Confirmado; es Fase 2 completa | ⏳ FASE 2 | ver Parte B/C |
| §3.6 | Inrush contradictorio (3 valores) | Confirmado, no tocado | ⏳ F3.2 | |
| §3.7 | Breaker 3φ con corriente 1φ | Confirmado, no tocado | ⏳ F3.1 | |
| §3.8 | BOM torres con modelo del PA | Confirmado, no tocado | ⏳ F3.3 | |
| §3.9 | `elementHeight` = 0.3 para todos | Confirmado, no tocado | ⏳ F3.4 | |
| §4.1 | Coupling ignora `splayAngles` | Confirmado: el parámetro se acepta y no se usa (`coupling.ts:213`) | ⏳ F4.4 | |
| §4.2 | STI no es STI (2 versiones) | Confirmado, no tocado | ⏳ F4.1 | |

**Rectificación de la Parte A:** las 16 líneas de las dos auditorías se sostienen. Ninguna era falsa. 8 ya están cerradas con test de regresión; 8 siguen pendientes según el plan por fases.

---

## Parte B — Las tres preguntas, verificadas quirúrgicamente

### B1. Orden de los factores — ¿la secuencia es correcta?

Aquí "orden" tiene dos sentidos. Los verifiqué ambos:

**(a) Multiplicaciones conmutativas — donde el orden NO altera (y está bien):**
- `calculateElementContribution` (`coupling.ts:576`): `pressure = base · directividad · aire · crowd · ganancia`. Todos factores lineales multiplicativos → conmutativo. **Correcto.**
- Cadena de capacidad (`index.ts`): `área · factorUtilizable · factorLayout · densidad`. Conmutativo. **Correcto** en orden (los *inputs* son otro tema, ver B3).

**(b) Secuencias donde el orden SÍ altera — el caso crítico:**

| Punto | ¿Orden correcto? | Detalle |
|---|---|---|
| Ángulo off-axis antes del coupling (`index.ts:559`) | ✅ SÍ | El comentario "CALCULATE OFF-AXIS ANGLE FIRST" indica que un bug previo de orden ya fue corregido. Verificado: se calcula antes de `calculateFrequencyDependentCoupling`. |
| Fase física + fase de filtro, luego magnitud (`alignment.ts:103`) | ✅ SÍ | `(physicalPhaseDeg + filterPhaseDeg) % 360` → `√(2+2cos)`. Suma de fases antes del coseno. Correcto. |
| **Promediar en dB antes de pasar a lineal** (`coupling.ts` heatmap) | ❌ NO | Este es el "orden de factores altera el producto" clásico: `mean(log) ≠ log(mean)`. Ver B2. |
| **Corrección por ocupación** (`acoustics.ts:382` → `index.ts:770`) | ❌ NO | Se calcula `correctedTemperature`/`correctedHumidity` **después** de que ya se calcularon velocidad del sonido, absorción y respuesta en frecuencia — y **nunca se realimenta**. El orden correcto sería: ocupación → temp/humedad corregidas → física. Ver C1. |

**Veredicto B1:** el orden es correcto en las multiplicaciones y en la alineación de fase. Hay **dos** inversiones de orden reales: promediar en dB (B2) y la corrección de ocupación calculada tarde y descartada (C1).

---

### B2. Promedios — ¿en qué dominio se promedia?

Inventario completo de **todos** los promedios de SPL/nivel del código:

| Función | Fórmula | Dominio | Veredicto |
|---|---|---|---|
| `zoneAnalysis.calculateZoneSPLStats` (`:111`) | `10·log10(Σ10^(spl/10)/N)` | **Energía** | ✅ CORRECTO |
| `coherenceCalculator.calculateCombinedSPL` (`:146`) | `10·log10(Σ10^(spl/10))` | **Energía** | ✅ CORRECTO |
| `calculateHeatmap.avgSPL` (`coupling.ts`) | `Σspl / N` | **dB aritmético** | ❌ INCORRECTO |
| `lfHeatmapCalculator.avgSPL` | `Σspl / N` | **dB aritmético** | ❌ INCORRECTO |
| `crossoverAnalysis` llegadas (`:72`) | `Σt / N` (media simple de tiempos) | no ponderada | ⚠️ el propio comentario admite "debería ser suma vectorial" |
| `frequencySweep.avgPhase` (`:91`) | `Σφ / N` | media aritmética de un ángulo | ⚠️ una fase es circular; promediar −179° y +179° da 0° (debería ser 180°) |
| `aggregator` score (`:157`) | media ponderada de métricas normalizadas | adimensional | ✅ OK |

**Cuantificación del error del promedio en dB** (recalculado, no estimado): en un heatmap realista (centro 115 dB → bordes 87 dB), la media aritmética de dB da **99.7 dB** y la energética **103.5 dB** → **3.8 dB de diferencia**. En un caso mitad-120/mitad-90 la diferencia sube a **12 dB**. La media energética siempre es ≥ la aritmética; el "SPL Promedio" que muestra el heatmap es **sistemáticamente pesimista** y no coincide con el promedio de zonas para el mismo sistema.

**Veredicto B2:** dos de los cuatro promedios espaciales de SPL están en el dominio equivocado (dB aritmético). Confirma y **cuantifica** el §7.5 de la adenda. Los promedios de zonas y de coherencia sí están bien.

---

### B3. Completitud de las sumas — ¿se contemplan todas las fuentes?

Inventario de **cada** número de SPL y qué fuentes entra en él (re-verificado sobre el código actual):

| Número | PA | Subs | Torres | Fills | ¿Estéreo real? | Suma |
|---|:--:|:--:|:--:|:--:|:--:|---|
| `maxTheoreticalSPL` (`index.ts:476`) | ✅¹ | ❌ | ❌ | ❌ | ❌ | coherente +20logN |
| `maxSubSPL` | ❌ | ✅ | ❌ | ❌ | — | coherente |
| `powerAlleySPL` | ✅ | ❌ | ❌ | ❌ | heurístico | `(max−3)+6` |
| heatmap min/max/avg, cobertura −6dB | ✅ | ❌ | ✅ | ❌ | ❌ (1 array) | vectorial |
| `resultIntegrator` (dashboard) | ✅ | proxy² | ✅ | ❌ | ❌ | mixta |
| **zonas** (`zoneAnalysis`) | ✅ | ✅ | ✅ | ✅ | ✅ | energía |
| `systemEngine` splAtTarget/torre | ❌ | ❌ | 1 sola | ❌ | — | ninguna |
| `frequencyResponse` curva | ✅³ | ❌ | ❌ | ❌ | ❌ | punto único |
| impulso | ✅ | ✅ | `towers[0]` | ❌ | ❌ | visual |

¹ un solo array. ² proxy inventado (130 dB fijo × 0.3). ³ solo pérdida distancia+aire, sin coupling ni directividad.

**Veredicto B3:** confirmado al 100%. **Solo el análisis de zonas suma el sistema completo.** Todos los números que el usuario lee como principales (SPL máx, headroom, heatmaps, power alley, PDF) usan subconjuntos. La respuesta a tu pregunta —"¿se contemplan todas las variantes?"— es **no, salvo en zonas**.

---

## Parte C — Hallazgos NUEVOS de esta pasada (no estaban en las dos auditorías)

### C1. La corrección por ocupación se calcula y se descarta (variable no contemplada)
`calculateOccupancyCorrection` (`acoustics.ts:382`) produce `correctedTemperature`, `correctedHumidity`, `crowdAbsorption`, `coherenceFactor`, `groundReflectionFactor`. En `index.ts:770` **solo** se usan `tempRise`, `humidityRise` y `crowdAbsorption['4000Hz']` para **textos de advertencia**. La temperatura y humedad corregidas **nunca** se realimentan a `calculatePhysics` (velocidad del sonido), ni a `attenuationCoefficient`, ni a `frequencyResponse`. Es decir: un recinto al 100% de ocupación (que sube ~5 °C y ~15% HR) reporta la advertencia pero **calcula toda la física con la temperatura/humedad vacía**. Responde directo a tu pregunta: aquí **no se contemplan todas las variables** — se computan y se tiran. (Corregible en Fase 2: aplicar la corrección antes de `calculatePhysics`.)

### C2. `estimatedAtmosphericLoss` hardcodeado quedó inconsistente tras el fix F1.1
`index.ts:700`: `const estimatedAtmosphericLoss = (targetDistance/100) * 0.5` — un atajo de "~0.5 dB/100m @ 2kHz". Tras corregir la función ISO real (F1.1), el valor físico a 2 kHz es **~0.99 dB/100m** (≈2×) y a 4 kHz ~3 dB/100m. Este atajo alimenta el cálculo de **capacidad de público** (`splAtTarget`), que ahora usa una absorción a mitad de la real mientras el resto de la app usa la corregida. Debe llamar a `attenuationCoefficient` en vez del 0.5 fijo. (Ruteo inconsistente introducido por el propio fix — honestidad: lo generó mi corrección.)

### C3. El cálculo de capacidad usa el SPL coherente de un array como SPL entregado
`index.ts:701`: `splAtTarget = maxTheoreticalSPL − 20log10(d) − atmos − 6`. `maxTheoreticalSPL` es la **cota coherente de un solo array sin subs** (+20logN en eje). Usarla como "SPL que llega al público" mezcla dominios: el pico coherente teórico no es el nivel de programa entregado. La capacidad resultante hereda ese optimismo. (Relacionado con §7.5; lo separo porque el consumidor es la **capacidad de aforo**, no una tarjeta de SPL.)

### C4. `frequencyResponse` promedia bien pero no es "del sistema"
`calculateFrequencyResponse` (`index.ts:238`) devuelve, por banda, solo `−(distancia + aire)` en un punto en eje. No incluye coupling, directividad, subs ni torres. Como **forma** de la curva de aire está bien; presentarla como "mainMag" del sistema induce a leerla como respuesta real. Menor, pero es ruteo: la curva y el heatmap describen sistemas distintos.

---

## Parte D — Autocorrecciones (donde fui impreciso)

En aras de la honestidad que pediste, tres matices sobre mis informes previos:

1. **§7.6.1 (signo de `subDistance`)** — lo presenté como "una de las dos direcciones está mal". Rectifico el matiz: no es que una fórmula esté mal en aislamiento, es que **`subDistance` no tiene una semántica única** entre módulos (impulso lo trata como "detrás del PA", heatmap/adaptador como "delante"). El bug es la **ausencia de convención**, no un signo erróneo aislado. El efecto (impulso desplaza el sub en sentido opuesto al resto) sí es real.

2. **§4.9 (Q de directividad)** — dije "subestima Q un 13%". Correcto en magnitud (36000/41253 = 0.873), pero debo precisar que **41253 tampoco es exacto**: la esfera son 4π·(180/π)² = 41253 grados² solo si los dos ángulos cubren un rectángulo esférico ideal. Con lóbulos reales, `36000` es una aproximación de ingeniería *deliberada* y común. Lo bajo de prioridad: es una convención, no un error franco. Mantengo el hallazgo pero como "elección discutible", no como "bug".

3. **§2.1 (magnitud del error de aire)** — verifiqué "subestima HF ~9×". Preciso: es 8.8× a 8 kHz y 8.9× a 12.5 kHz, pero a 1 kHz el signo se invierte (código viejo *sobre*estimaba 2.4×) y a 125 Hz sobreestimaba 3.8×. La frase "subestima ~9×" es correcta para HF pero incompleta para el espectro entero; el fix corrige ambos extremos.

Ninguna de estas tres cambia una conclusión; ajustan la precisión de la redacción.

---

## Parte E — Conclusión de la rectificación

- **Las dos auditorías son verídicas.** Re-verificado hallazgo por hallazgo contra el código actual: 0 falsos positivos. 8 ya corregidos con test de regresión que lo demuestra; 8 pendientes según el plan.
- **Orden de factores:** correcto en multiplicaciones y fase; **dos** inversiones reales (promedio en dB, ocupación descartada).
- **Promedios:** 2 de 4 promedios espaciales de SPL están en dominio equivocado (dB aritmético, −3.8 a −12 dB vs energía). Zonas y coherencia están bien.
- **Completitud de sumas:** confirmado que **solo zonas** suma PA+subs+torres+fills. El resto usa subconjuntos; en estéreo falta medio sistema en los heatmaps.
- **4 hallazgos nuevos** (C1–C4), todos de la familia "no se contempla una variable" o "ruteo inconsistente": la ocupación se descarta, el atajo de aire quedó desfasado tras el fix, la capacidad usa el pico coherente como nivel entregado, y la curva de frecuencia no es del sistema.

**Recomendación:** los nuevos C1–C4 encajan en la Fase 2 (motor de suma unificado) del plan. C1 (realimentar la ocupación a la física) y C2 (que la capacidad llame a la absorción real) deberían añadirse explícitamente a F2.1/F2.5 antes de tocar el ruteo, porque son exactamente el tipo de "variable no contemplada" que el motor unificado debe resolver de raíz.
