# 📐 COMPILACIÓN COMPLETA: LÓGICA DE CÁLCULOS Y VISUALIZACIÓN
## LiveSync-Pro Audio System Design Platform
**Fecha de Compilación:** 2026-01-23  
**Propósito:** Documentación técnica completa de todos los cálculos físicos y su visualización para análisis con expertos.

---

> ## ⚠️ ACTUALIZACIÓN 2026-07-07 — CÁLCULOS AUDITADOS Y CORREGIDOS
>
> Una auditoría clínica posterior (ver **`CORRECCIONES_APLICADAS.md`**,
> **`INFORME_AUDITORIA_CALCULOS.md`** y **`AUDITORIA_RECTIFICACION.md`**) encontró
> y **corrigió 28 hallazgos**, incluyendo varias fórmulas que este documento
> describía con errores. Los bloques marcados **`[ACTUALIZADO 2026-07-07]`**
> reflejan la implementación **actual y correcta**.
>
> **La sección «✅ VALIDACIÓN DE CÓDIGO (Auditoría 2026-01-23)» al final es
> HISTÓRICA y quedó SUPERADA**: declaraba como correctos varios cálculos que la
> nueva auditoría demostró erróneos (absorción ISO 9613-1, fase de filtros,
> directividad, delay de torres, etc.). Se conserva solo como referencia.
>
> Resumen de lo corregido: absorción atmosférica ISO 9613-1 (T01 y h),
> signo de directividad off-axis, reflectividad de suelo, tabla de fase de
> filtros y coherencia, delay de torres, STI real IEC 60268-16, coupling con
> splay real, y el ruteo de la suma de SPL (motor único `splEngine`:
> PA+subs+torres+fills en energía, headroom LEQ con factor de cresta).

---
## 📚 TABLA DE CONTENIDOS
1. [Módulos de Física](#módulos-de-física)
   - [Acústica](#1-acústica)
   - [Eléctrica](#2-eléctrica)
   - [Rigging](#3-rigging)
   - [Alineación](#4-alineación)
   - [Atmosférica](#5-atmosférica)
   - [Room EQ](#6-room-eq)
2. [Motor de Cálculos Principal](#motor-de-cálculos-principal)
3. [Visualización de Resultados](#visualización-de-resultados)
4. [Flujo de Datos](#flujo-de-datos)
---
## 📊 MÓDULOS DE FÍSICA
### 1. ACÚSTICA
**Archivo:** [utils/physics/acoustics.ts](file:///c:/Users/MIPC/Desktop/DESARROLLOS/LIVESYNCPRO/REPO/utils/physics/acoustics.ts)
#### 1.1 Cálculo de Modos Propios de Sala (Room Modes)
```typescript
calculateRoomModes(L: number, W: number, H: number, limitFreq: number = 200)
```
**Fórmula Base:** Ecuación de resonancia de cavidad rectangular
```
f = (c/2) * √[(p/L)² + (q/W)² + (r/H)²]
```
Donde:
- `c = 343 m/s` (velocidad del sonido estándar)
- `p, q, r` = índices enteros (0-4)
- Tipos: **Axial** (2 ceros), **Tangencial** (1 cero), **Oblique** (0 ceros)
**Lógica:**
1. Itera índices p, q, r de 0 a 4
2. Calcula frecuencia de cada modo
3. Filtra frecuencias > 200Hz
4. Clasifica por tipo y asigna peso de energía (Axial=4, Tangential=2, Oblique=1)
**Output:** Array de `RoomMode[]` ordenado por frecuencia ascendente
---
#### 1.2 Image Source Method (Reflexiones tempranas)
```typescript
calculateImageSourceReflections(L, W, H, sourceHeight, receiverDist, receiverHeight=1.2)
```
**Geometría:**
- Fuente: [(W/2, sourceHeight, 0)](file:///c:/Users/MIPC/Desktop/DESARROLLOS/LIVESYNCPRO/REPO/utils/physics/helpers.ts#5-10)
- Receptor: [(W/2, receiverHeight, receiverDist)](file:///c:/Users/MIPC/Desktop/DESARROLLOS/LIVESYNCPRO/REPO/utils/physics/helpers.ts#5-10)
**Para cada superficie (Techo, Paredes L/R, Pared trasera):**
1. Calcular fuente imagen usando simetría especular
2. Calcular distancia directa vs reflejada
3. Calcular atenuación: `20*log10(r_reflex/r_direct) + 3dB` (pérdida surface)
4. Calcular delay: [(pathDiff / 343) * 1000](file:///c:/Users/MIPC/Desktop/DESARROLLOS/LIVESYNCPRO/REPO/utils/physics/helpers.ts#5-10) ms
5. Calcular frecuencia de comb filter: `f_notch = 1 / (2 * Δt)`
**Impacto en Inteligibilidad:**
- **High:** atenuación < 10dB Y delay < 20ms
- **Medium:** atenuación < 15dB
- **Low:** otros casos
---
#### 1.3 WST (Wavefront Sculpture Technology) Análisis
```typescript
analyzeWSTCriteria(boxCount, splayAnglesStr, modelElementHeight=0.3, driverSizeInch=8)
```
**Criterios Evaluados:**
**A) Criterio de Heil (Coupling Frequency):**
```
f_max = c / (2 * d)
```
Donde `d` = distancia entre centros acústicos (height de elemento)
**B) Grating Lobes:**
```
f_grating = c / d
```
Aparecen cuando el espaciado > λ
**C) Límite de Campo Cercano (Fresnel):**
```
d_nearfield = (L² * f) / (2c)
```
L = longitud activa del array
**Cumplimiento WST:**
- Ángulos de splay < 10° (típico para arrays de 10")
- Espaciado coherente (sin gaps > dispersión nominal)
---
#### 1.4 Refracción Atmosférica
```typescript
calculateRefraction(tempDay, tempNight, dist)
```
**Gradiente Térmico:**
```
ΔT = tempDay - tempNight
K = ΔT * 1e-5
R = |1/K| / 1000  // Radio de curvatura en km
```
**Tipos:**
- **Lapse (ΔT > 5°C):** Sonido curva ARRIBA (sombra acústica)
- **Inversión (ΔT < -2°C):** Sonido curva ABAJO (alcance extendido)
- **Neutral:** Propagación rectilinea
---
#### 1.5 STI (Speech Transmission Index) — `[ACTUALIZADO 2026-07-07]`
```typescript
calculateSTI(rt60, snr=15, rt60ByBand?)
```
**Método MTF completo (IEC 60268-16).** La versión anterior era una heurística
`m_reverb = 1/(1+0.5·RT60)` × `m_noise = (SNR+15)/30` que subestimaba
fuertemente (RT60=1s daba ~0.22 donde el método real da ~0.57).

Ahora, para 7 bandas de octava (125–8000 Hz) × 14 frecuencias de modulación
(0.63–12.5 Hz):
```
m(F) = 1/√(1 + (2π·F·RT60/13.8)²) · 1/(1 + 10^(−SNR/10))
SNR_aparente = clamp(10·log10(m/(1−m)), −15, +15)
TI_banda = promedio_F( (SNR_aparente + 15)/30 )
STI = Σ_banda(TI_banda · peso_banda) / Σ pesos   (pesos voz masculina)
```
Valores verificados: RT60 0.3s→0.79, 1.0s→0.57, 2.0s→0.43.
**Escala:**
- 0.00-0.30: Mala
- 0.30-0.45: Pobre
- 0.45-0.60: Aceptable
- 0.60-0.75: Buena
- 0.75-1.00: Excelente
---
#### 1.6 RT60 y Distancia Crítica
```typescript
calculateRoomAcoustics(state, boxCount, splayAngles)
```
**RT60 Calculation:**
```typescript
// Eyring (alta absorción α > 0.3):
RT60 = (0.161 * V) / (-S * ln(1 - α))
// Sabine (baja absorción α <= 0.3):
RT60 = (0.161 * V) / (S * α)
```
**Absorción Promedio:**
```
α_avg = (A_walls*α_walls + A_ceiling*α_ceiling + A_floor*α_floor) / A_total
```
**Directividad (Q):**
```
Q = 36000 / (θ_horizontal * θ_vertical)
```
Donde `θ_vertical` se estima de:
- Dispersión nominal + suma de ángulos splay
- O `boxCount * 1.5°` si no hay splay definido
**Distancia Crítica:**
```
Dc = 0.057 * √(V / RT60) * √Q
```
---
#### 1.7 Ground Effect (Comb Filtering)
```typescript
calculateGroundEffect(hs, hr, d, groundType, speedOfSound)
```
**Geometría de Reflexión:**
```
r1 = √(d² + (hs - hr)²)  // Camino directo
r2 = √(d² + (hs + hr)²)  // Camino reflejado
pathDiff = r2 - r1
```
**Frecuencia del primer notch:**
```
f_notch1 = c / (2 * pathDiff)
```
**`[ACTUALIZADO 2026-07-07]`** El peine de interferencia se emite con contrato
explícito `{freq, depthDb (con signo), kind: 'null' | 'peak'}`:
```
R = GROUND_REFLECTIVITY[groundType]   // reflectividad, NO 1 − absorción
nulls (n impar):  depthDb = 20·log10(1 − R)   (negativo, cap −30 dB)
peaks (n par):    depthDb = +20·log10(1 + R)
```
Antes se usaba `R = 1 − absorción` con una tabla que ya contenía
reflectividades, dejando al concreto casi absorbente (R≈0.05) y a la multitud
reflectante — al revés. Ahora `GROUND_REFLECTIVITY`: concreto 0.95 … multitud
0.20. El Room EQ solo corta los `peak` (los `null` no se pueden rellenar con EQ).
---
#### 1.8 Array Coupling Analysis (Fingerprint)
```typescript
analyzeArrayCoupling(splayAnglesStr, boxCount, modelDispersion)
```
**Score System (Base 100):**
- **-15 pts** por cada ángulo > dispersión nominal (Broken Line Source)
- **-10 pts** por cambio brusco > 5° entre splays consecutivos
- **-20 pts** si faltan definiciones de ángulos
**Status Segmento:**
- `optimal`: angle <= dispersion
- `gap`: angle > dispersion (pérdida de coherencia HF)
**Recomendaciones:**
- Score < 60: CRÍTICO - Broken Line
- Score 60-90: Aceptable pero mejorable
- Score > 90: Óptimo
---
#### 1.9 Corrección por Ocupación
```typescript
calculateOccupancyCorrection(baseTemp, baseHumidity, occupancyPercent, venueType, capacity)
```
**Temperatura:**
```
ΔT = (occupancy/100) * 5°C * ventilationFactor
```
Ventilation factors:
- Outdoor: 0.2
- Semi-outdoor: 0.5
- Indoor: 1.0
**Humedad:**
```
ΔRH = (occupancy/100) * 100% * humidityFactor
```
Humidity factors:
- Outdoor: 0.02
- Semi-outdoor: 0.10
- Indoor: 0.15
**Absorción por Crowd — `[ACTUALIZADO 2026-07-07]` (dB/m, no dB/100m):**
```
densidad_efectiva = (occupancy/100) * 2   // ~2 personas/m² al 100%
1kHz: 0.04 * densidad_efectiva   // dB/m
2kHz: 0.06 * densidad_efectiva
4kHz: 0.10 * densidad_efectiva
8kHz: 0.15 * densidad_efectiva
```
Antes estaba en dB/100m (~200× menor), inconsistente con `calculateCrowdAttenuation`
(coupling.ts). Ahora ambos usan los mismos coeficientes por metro. Además, la
temperatura/humedad corregidas SÍ se realimentan a la física (velocidad del
sonido y absorción) — antes se calculaban y se descartaban.
**Factor de Coherencia:**
```
coherenceReduction = occupancy * 0.30  // Max 30%
coherenceFactor = 1.0 - coherenceReduction
```
---
### 2. ELÉCTRICA
**Archivo:** [utils/physics/electrical.ts](file:///c:/Users/MIPC/Desktop/DESARROLLOS/LIVESYNCPRO/REPO/utils/physics/electrical.ts)
#### 2.1 Electrical Dynamics (Power Compression)
```typescript
calculateElectricalDynamics(totalAmps, runtimeHours=1)
```
**Modelo Exponencial de Calentamiento:**
```
TAU = 20/60 hours  // Constante térmica (20 min)
MAX_TEMP_RISE = 130°C
timeFactor = 1 - e^(-t/TAU)
tempRise = MAX_TEMP_RISE * timeFactor
```
**Resistencia de Cobre (TCR):**
```
R_hot = R_cold * (1 + 0.00393 * ΔT)
compression_dB = 10 * log10(R_hot / R_cold)
```
**Inrush Current:**
```
I_inrush = I_steady * 4  // SMPS típico
```
---
#### 2.2 Breaker Sizing
```typescript
calculateBreakerSize(loadCurrent)
```
**Regla NEC/IEC:**
```
Required_Rating = loadCurrent * 1.25  // 125% continuo
```
Selecciona siguiente tamaño estándar:
`[6, 10, 16, 20, 25, 32, 40, 50, 63, 80, 100, 125, 160, 200, 250]A`
---
#### 2.3 Cable Sizing
```typescript
calculateCableSize(current, lengthMeters, maxVoltageDrop=3.0%, voltage=230)
```
**Cálculo de Caída de Tensión:**
```
R_total = R_per_meter * length * 2  // Ida y vuelta
V_drop = I * R_total
V_drop_percent = (V_drop / V_nominal) * 100
```
Selecciona cable más pequeño donde `V_drop% <= maxVoltageDrop`
**Tabla de Resistencias (@75°C):**
```
14AWG (2.5mm²): 0.0072 Ω/m
12AWG (4mm²):   0.0045 Ω/m
10AWG (6mm²):   0.0028 Ω/m
8AWG (10mm²):   0.0018 Ω/m
...
3/0 (95mm²):    0.00018 Ω/m
```
---
#### 2.4 Distribución Eléctrica Profesional
```typescript
generateElectricalDistribution(state, patchList, totalAmps, avgWatts, phaseLoads, pf, inrushMult)
```
**Main Breaker:**
```
mainBreakerRating = calculateBreakerSize(totalCurrent)
busbarRating = mainBreakerRating * 1.25
```
**Inrush (usando multiplicador REAL del datasheet):**
```
I_inrush = totalAmps * inrushMultiplier
```
Multiplicadores típicos:
- Modern PFC: 1.2x
- Modern Class-D: 4x
- Legacy Class-AB: 10x
**Balance de Fases (Rotación):**
Distribución round-robin L1 → L2 → L3
**Cálculo de Corriente Neutral (Vectorial IEC 60038):**
```
I_L1 = I∠0°
I_L2 = I∠120°
I_L3 = I∠240°
I_neutral_x = I_L1 + I_L2*cos(120°) + I_L3*cos(240°)
I_neutral_y = I_L2*sin(120°) + I_L3*sin(240°)
I_neutral = √(I_nx² + I_ny²)
```
**Criterio Balance (IEC 60364-5-52):**
```
avgCurrent = (I_L1 + I_L2 + I_L3) / 3
maxDeviation = max(|I_L1 - avg|, |I_L2 - avg|, |I_L3 - avg|)
deviationPercent = (maxDev / avg) * 100
isBalanced = deviationPercent < 10%
```
**Sistema de Tierra:**
- **TT:** Outdoor (requiere stake)
- **TN-S:** Indoor (sin stake)
---
### 3. RIGGING
**Archivo:** [utils/physics/rigging.ts](file:///c:/Users/MIPC/Desktop/DESARROLLOS/LIVESYNCPRO/REPO/utils/physics/rigging.ts)
#### 3.1 Rigging Vectors (Bridle Geometry + Wind)
```typescript
calculateRiggingVectors(weightKg, bridle, windSpeedMs, areaM2)
```
**Geometría Básica:**
```
halfSpan = beamSpan / 2
height = √(legLength² - halfSpan²)
θ = acos(height / legLength)
apexAngle = 2θ
```
**Fuerza de Viento (Bernoulli):**
```
windPressure = 0.613 * v²  // Pa (ρ≈1.225 kg/m³)
F_wind_N = windPressure * Area * Cd  // Cd≈1.4 para arrays
F_wind_kg = F_wind_N / 9.81
```
**Carga Vertical + Dinámica:**
```
F_vertical = weight * dynamicFactor
F_total = √(F_vertical² + F_wind²)
```
**Tensión por Pierna (con viento):**
```
verticalPerLeg = F_vertical / 2
tensionGeometric = verticalPerLeg / cos(θ)
windShearPerLeg = F_wind / 2
legTension = √(tensionGeometric² + windShearPerLeg²)
```
**Status de Seguridad:**
- **Critical:** `apexAngle > 120°` O `legTension > component.WLL`
- **Warning:** `apexAngle > 90°` O utilization > 80%
- **Safe:** otros casos
---
#### 3.2 Material Database
Base de datos profesional con:
- **Polyester Slings** (1T-8T, EN 1492-2, SF=7)
- **Dyneema Slings** (6T-10T, High Performance, SF=7)
- **Steel Wire Rope** (3.2T-7.2T, EN 12385, SF=5)
- **Shackles** (1T-4.75T, EN 13889, SF=6)
- **Chain Hoists** (2.5T-10T, BGV-C1, SF=5)
- **Aluminum Truss** (1.5T-2T, TÜV Certified, SF=5)
**Selección Automática:**
```typescript
selectRiggingComponent(requiredWLL, preferredType='sling')
```
Retorna componente más pequeño que cumple WLL >= requerido
---
### 4. ALINEACIÓN
**Archivo:** [utils/physics/alignment.ts](file:///c:/Users/MIPC/Desktop/DESARROLLOS/LIVESYNCPRO/REPO/utils/physics/alignment.ts)
#### 4.1 Temporal Drift (Temperature Change Impact)
```typescript
calculateTemporalDrift(currentPhysics, state, towers)
```
**Para cada torre:**
```
slantDist = √(horizontal² + height²)
timeCheck = (slantDist / c_check) * 1000
timeShow = (slantDist / c_show) * 1000
drift = timeShow - timeCheck
```
**Critical Warning:** `|drift| > 0.5ms`
**Tonal Drift (12kHz reference):**
```
α_check = attenuationCoeff(p_check, T_check, RH, 12000)
α_show = attenuationCoeff(p_show, T_show, RH, 12000)
tonalDrift = (α_show - α_check) * 100m
```
---
#### 4.2 Complex Phase Alignment (Crossover)
```typescript
calculateComplexAlignment(subDistance, xoverFreq, speedOfSound, filterType)
```
**Fase Física:**
```
λ = c / f_xover
phaseDeg_physical = (subDistance / λ) * 360
```
**Fase del Filtro DSP:**
```
LR24: 360°
LR48: 720°
BW24: 360°
BW18: 270°
BW12: 180°
```
**Group Delay (teórico):**
```
groupDelayMs = (1000 / f_xover) * factor
```
Factors: LR24=0.5, LR48=1.0, BW24=0.5, BW18=0.375, BW12=0.25
**Fase Total en Crossover:**
```
phaseDelta = (phaseDeg_physical + phaseDeg_filter) % 360
```
**Coherent Summation:**
```
magnitude = √(2 + 2*cos(δ))  // Suma vectorial
summationDB = 20*log10(magnitude)
```
Prueba inversión de polaridad:
```
magnitude_inv = √(2 + 2*cos(δ + 180°))
summationDB_inv = 20*log10(magnitude_inv)
recommended_invert = (summationDB_inv > summationDB)
```
**Delay Recomendado:**
```
recommendedSubDelay = timeFlight + groupDelay
```
---
### 5. ATMOSFÉRICA
**Archivo:** [utils/physics/atmospheric.ts](file:///c:/Users/MIPC/Desktop/DESARROLLOS/LIVESYNCPRO/REPO/utils/physics/atmospheric.ts)
#### 5.1 Coeficiente de Atenuación (ISO 9613-1)
```typescript
attenuationCoefficient(pressure_kPa, tempK, humidity, freq)
```
**Implementación ISO 9613-1 completa:**
```
θ = tempK / 273.15  // Temperatura relativa
Psat = 10^(-6.8346*(273.16/T)^1.261 + 4.6151)  // Presión saturación
h = humidity * Psat / P  // Humedad molar
frO = (P/101.325) * (24 + 4.04e4*h*(0.02+h)/(0.391+h))  // Frecuencia O2
frN = (P/101.325) * θ^(-0.5) * (9 + 280*h*e^(-4.17*(θ^(-1/3)-1)))  // Frecuencia N2
α = 8.686*f² * [
    1.84e-11*(P/101.325)^(-1)*θ^(0.5) +  // Relajación clásica
    θ^(-2.5) * (
        0.01275*e^(-2239.1/T)*(frO + f²/frO)^(-1) +  // O2
        0.1068*e^(-3352/T)*(frN + f²/frN)^(-1)        // N2
    )
]
```
**Output:** α en dB/m
---
#### 5.2 Atmospheric Loss
```typescript
calculateAtmosphericLoss(dist, temp, humidity, alt, freq)
```
```
pressure = 101.325 * (1 - 2.25577e-5 * alt)^5.25588  // Barométrica
tempK = temp + 273.15
α = attenuationCoefficient(pressure, tempK, humidity, freq)
loss_dB = α * dist
```
---
### 6. ROOM EQ
**Archivo:** [utils/physics/roomEQ.ts](file:///c:/Users/MIPC/Desktop/DESARROLLOS/LIVESYNCPRO/REPO/utils/physics/roomEQ.ts)
#### 6.1 RT60 por Banda de Frecuencia
```typescript
calculateRT60ByFrequency(volume, surfaceArea, avgAlphaByFreq)
```
**Para cada banda en [63, 125, 250, 500, 1k, 2k, 4k, 8k, 16k]:**
```
α(f) = (A_walls*α_walls(f) + A_ceil*α_ceil(f) + A_floor*α_floor(f)) / A_total
RT60(f) = {
  (0.161 * V) / (-S * ln(1-α))  si α > 0.3  // Eyring
  (0.161 * V) / (S * α)          si α <= 0.3  // Sabine
}
```
Si el usuario provee valores medidos (`fieldRT60`), estos tienen prioridad.
---
#### 6.2 Generación de Corrección EQ
```typescript
generateRoomEQCorrection(state, rt60, modes, reflections, groundEffect, Dc)
```
**Filosofía:** Solo CORTES, nunca boosts (preserva headroom)
**Análisis 1: Graves (< 200Hz)**
1. **HPF si sala pequeña:**
   ```
   if V < 500m³:
     HPF @ 45-50Hz, 18dB/oct
   ```
2. **Low Shelf si RT60 alto:**
   ```
   if RT60(125Hz) > 1.0:
     Low Shelf @ 100Hz
     gain = min(-6dB, -(RT60-0.8)*2)
     Q = 0.7
   ```
3. **Notch para Modos Axiales fuertes:**
   ```
   Para cada modo Axial < 200Hz:
     Notch @ mode.freq
     gain = min(-8dB, -mode.dangerLevel*2)
     Q = 3.0  // Narrow
   ```
**Análisis 2: Medios (500-2kHz, inteligibilidad)**
```
if RT60(1kHz) > 0.8:
  Bell @ 800Hz
  gain = min(-4dB, -(RT60-0.6)*3)
  Q = 1.5
```
**Análisis 3: Agudos (> 4kHz)**
```
if RT60(4kHz) > 0.6 AND (material='concrete' OR 'metal'):
  High Shelf @ 8kHz
  gain = min(-3dB, -(RT60-0.4)*4)
  Q = 0.7
```
**Análisis 4: Ground Effect**
```
Para primeros 2 notches de groundEffect:
  if freq < 300Hz AND depth > 3dB:
    Notch @ freq
    gain = min(-6dB, -depth*0.7)  // 70% de teórica
    Q = 2.0
```
**Curva de Respuesta:**
Para cada banda de frecuencia, suma efectos de todos filtros:
- **Bell/Notch:** `gain / (1 + (Q*(x - 1/x))²)`
- **Low Shelf:** gain si `f < fc`, transición lineal, 0 si `f > 2*fc`
- **High Shelf:** gain si `f > fc`, transición lineal, 0 si `f < fc/2`
- **HPF:** `- slope * log2(fc/f)` si `f < fc`
**Severity Classification (basado en RT60):**
```
RT60 >= 3.0s:   Catedral/Caverna (Ininteligible)
1.5-3.0s:       Sala Muy Problemática
0.9-1.5s:       Sala Problemática
0.6-0.9s:       Sala Aceptable (Viva)
0.3-0.6s:       Sala Ideal/Controlada
< 0.3s:         Sala "Muerta" (Anecoica)
```
**STI Improvement:**
```
STI_before = calculateSTI(RT60_1k, SNR=15)
RT60_after = RT60_1k * 0.85  // Asume reducción 15%
STI_after = calculateSTI(RT60_after, SNR=15)
```
---
## 🎯 MOTOR DE CÁLCULOS PRINCIPAL
**Archivo:** [utils/physics/index.ts](file:///c:/Users/MIPC/Desktop/DESARROLLOS/LIVESYNCPRO/REPO/utils/physics/index.ts)
### Orchestrator: [calculateAcousticAnalysis()](file:///c:/Users/MIPC/Desktop/DESARROLLOS/LIVESYNCPRO/REPO/utils/physics/index.ts#294-635)
Este es el motor central que unifica todos los módulos.
**Input:** `AppState, speedOfSound, totalPABoxes, paModelData, subModelData`
**Pipeline de Cálculo:** `[ACTUALIZADO 2026-07-07]`
```typescript
// 1. COUPLING GAIN — con splay real y estable (F4.4)
//    calculateFrequencyDependentCoupling ahora suma el factor de array de una
//    línea CURVADA por el splay acumulado, promediado en 1/3 de octava (antes:
//    sinc de línea recta que ignoraba splay y caía en nulos → hf −19.8 dB).
lfCouplingGain = calculateFrequencyDependentCoupling(N, splay, elemH, offAxis, 1000)
maxTheoreticalSPL = paModelData.spl + lfCouplingGain
maxSubSPL = subModelData.spl + 20*log10(subBoxCount)

// 2. SUMA DEL SISTEMA (splEngine) — PA L/R + subs + torres + fills en ENERGÍA
//    systemProgramAtTarget = nivel entregado real en el punto objetivo
//    (antes: ningún número principal sumaba todas las fuentes juntas).

// 3. HEADROOM en LEQ con factor de cresta (D1, default 12 dB)
//    systemHeadroom = (systemProgramAtTarget − crestFactor) − targetSPL
//    Antes: maxTheoreticalSPL(1 array) − requiredSPLat1m, sin restar cresta
//    (optimista ~+12 dB; ref. 20.6 → 15.6 dB honestos).

// 4. LINE ARRAY TRANSITION — altura de caja REAL por modelo (F3.4)
arrayHeight = boxCount * getElementHeight(paModelData)  // antes 0.35m fijo
f_ref = 1000Hz
nearFieldLimit = (arrayHeight² * f_ref) / (2c)
// 5. GROUND EFFECT
groundEffect = calculateGroundEffect(paHeight, 1.7m, targetDist, groundType, c)
// 6. SPLAY COVERAGE
splayTotalCoverage = Σ(splayAngles) + paModelData.verticalDispersion
// 7. ROOM ANALYSIS (indoor only)
if indoor:
  modes = calculateRoomModes(L, W, H)
  reflections = calculateImageSourceReflections(...)
  {rt60, criticalDistance} = calculateRoomAcoustics(...)
  sti = calculateSTI(rt60, SNR=20)
  
  // Check XOver collision
  if |mode.freq - xoverFreq| < 5Hz:
    WARNING: Resonancia crítica
// 8. SAFETY WARNINGS
if outdoor AND windSpeed > 10m/s:
  WARNING: Peligro estructural
if fohDistance < paHeight*1.2:
  WARNING: FOH debajo del PA
if targetSPL > 108dB:
  WARNING: Daño auditivo
// 9. CAPACITY ESTIMATION (realista)
geometricArea = stageWidth * effectiveCoverageDistance * layoutMultiplier
usableArea = geometricArea * usableAreaFactor * layoutFactor
density = {
  outdoor_standing: 2.2 p/m²
  indoor_standing: 2.0 p/m²
  theater_seating: 1.2 p/m²
  corporate: 0.9 p/m²
}
acousticCapacity = usableArea * density
// Limitación por seguridad (exits)
exitCapacity = numExits * 250 personas
// Limitación por SPL
if splAtTarget < targetSPL:
  acousticCapacity *= 0.7
estimatedCapacity = min(acousticCapacity, exitCapacity)
// 10. OCCUPANCY CORRECTION
occupancyCorrection = calculateOccupancyCorrection(temp, humidity, occupancy, venueType, capacity)
// 11. PHASE ALIGNMENT
phaseAlignment = calculateComplexAlignment(subDistance, xoverFreq, c, filterType)
// 12. WST ANALYSIS
wstAnalysis = analyzeWSTCriteria(boxCount, splayAngles)
// 13. REFRACTION
refraction = calculateRefraction(tempDay, tempShowtime, targetDist)
// 14. OLSON LINE DIRECTIVITY
dy = paHeight - 1.7m
offAxisAngle = atan(dy / targetDist) * (180/π)
arrayLength = boxCount * elementHeight
verticalCoveragePenalty = calculateLineSourceDirectivity(arrayLength, 8000Hz, offAxisAngle, c)
```
**Fórmula Directividad Olson:**
```
D(θ) = sin(π*L*sin(θ)/λ) / (π*L*sin(θ)/λ)
penalty_dB = -20*log10(|D(θ)|)
```
**15. ROOM EQ (indoor):**
```typescript
roomEQCorrection = generateRoomEQCorrection(state, rt60, modes, reflections, groundEffect, Dc)
```
**16. FREQUENCY RESPONSE:**
```typescript
Para cada freq en [1k, 2k, 4k, 8k, 12k, 16k]:
  α = attenuationCoefficient(P, T, RH, freq)
  airLoss = α * dist
  distLoss = 20*log10(dist)
  totalLoss = distLoss + airLoss
```
**17. IMPULSE RESPONSE (simulado):**
```typescript
mainTimeMs = (mainSlantDist / c) * 1000
subTimeMs = (subSlantDist / c) * 1000
delayTimeMs = (delaySlantDist / c) * 1000
// Gaussianas para visualización
gaussian(t, peakTime, width) = exp(-(t - peakTime)² / (2*width²))
```
**18. ARRAY COUPLING:**
```typescript
arrayCoupling = analyzeArrayCoupling(splayAngles, boxCount, verticalDispersion)
```
**Output:** Objeto [AcousticAnalysis](file:///c:/Users/MIPC/Desktop/DESARROLLOS/LIVESYNCPRO/REPO/utils/physics/index.ts#294-635) con 30+ campos calculados
---
### Logistics Generator: [generateLogisticsReport()](file:///c:/Users/MIPC/Desktop/DESARROLLOS/LIVESYNCPRO/REPO/utils/physics/index.ts#638-1006)
**Cálculos Clave:**
```typescript
// 1. CHANNELS
mainChannels = stereo ? 2 : (arena ? multiplier : 1)
delayChannels = Σ(towers * multiplier * 2)
dspChannels = mainChannels + subChannels + fillChannels + delayChannels
// 2. AMPLIFIERS
mainAmps = ceil((paBoxCount * mainChannels) / 4)
subAmps = ceil(subBoxCount / 2)
delayAmps = Σ(ceil((tower.boxCount * tower.count * multiplier) / 4))
// 3. WEIGHT (conservador)
mainArrayWeight = paBoxCount * paModel.weight
bumperWeight = isLargeFormat ? 250kg : 150kg
verticalCableRuns = paBoxCount * 0.4m
cableWeight = verticalRuns * 0.5kg/m
totalWeight = speakerWeight + bumperWeight + cableWeight
// 4. RIGGING
DYNAMIC_LOAD_FACTOR = 1.25
loadPerPoint = (arrayWeight * DLF) / riggingPoints
usagePercent = (loadPerPoint / capacity) * 100
safetyStatus = {
  critical: usage > 90%
  warning: usage > 75%
  safe: else
}
// 5. BRIDLE VECTORS
if bridleEnabled:
  bridleResult = calculateRiggingVectors(arrayWeight, bridleConfig, wind, area)
// 6. POWER (conservador)
// Si hay datos del amplificador:
avgWattsPerAmp = selectedAmp.maxPower * 1.15  // +15% safety
pf = selectedAmp.powerFactor
inrushMultiplier = {
  modern_pfc: 1.2
  modern_d: 4
  legacy_ab: 10
}
// Sino:
avgWattsPerAmp = 3500W (generic)
pf = 0.95
inrushMultiplier = 4
totalWatts = amplifiers * avgWattsPerAmp
// 7. PHASE DISTRIBUTION (3-phase)
ampsPerPhase = floor(amplifiers / 3)
remainder = amplifiers % 3
L1 = ampsPerPhase + (remainder > 0 ? 1 : 0)
L2 = ampsPerPhase + (remainder > 1 ? 1 : 0)
L3 = ampsPerPhase
currentL1 = (L1 * avgWattsPerAmp) / (V * pf)
currentL2 = (L2 * avgWattsPerAmp) / (V * pf)
currentL3 = (L3 * avgWattsPerAmp) / (V * pf)
// NEUTRAL CURRENT (vectorial)
I_neutral_x = I_L1 + I_L2*cos(120°) + I_L3*cos(240°)
I_neutral_y = I_L2*sin(120°) + I_L3*sin(240°)
I_neutral = √(I_nx² + I_ny²)
// PHASE BALANCE
avgCurrent = (I_L1 + I_L2 + I_L3) / 3
maxDeviation = max(|I_L1 - avg|, |I_L2 - avg|, |I_L3 - avg|)
isBalanced = (maxDev / avg * 100) < 10%
// 8. CABLE ELECTRICAL
R_total = R_ohms_per_m * length * 2  // round trip
voltageDropPct = (R_total / (R_total + Z_speaker)) * 100
dampingFactor = Z_speaker / (Z_amp_output + R_cable)
// 9. NETWORK
rawMbps = (sampleRate * bitDepth * channels) / 1e6
totalMbps = rawMbps * protocolOverhead
linkStatus = {
  totalMbps > 900: 'Critical'
  totalMbps > 90: '1Gbps Required'
  else: '100Mbps OK'
}
// 10. FOH VALIDATION
matrixOutputs = mainChannels + subChannels + delayChannels + fillChannels
if matrixOutputs > processor.outputs:
  status = 'critical'
if snakeType='analog' AND fohDist > 100m:
  status = 'warning'  // HF loss
// 11. CREW
crew = [
  '1x FOH Engineer',
  '1x System Engineer',
  if boxes > 16: '1x Monitor Engineer',
  if boxes > 24: '1x RF/Comms',
  '1x Head Rigger',
  if motors > 4: `${upRiggers}x Up + ${downRiggers}x Down`,
  `${ceil(arrays/2)}x PA Fly Techs`,
  `${ceil(boxes/6) + 4}x Stagehands`
]
// 12. PATCH LIST
patch = generatePatchList(state, towers)
// Distribuye cajas a canales A/B/C/D por zona
// 13. ELECTRICAL DISTRIBUTION
electricalDist = generateElectricalDistribution(...)
// Genera breakers, cableado, protecciones por zona
// 14. BILL OF MATERIALS
bom = generateBillOfMaterials(...)
// Categorías: Audio, Electrical, Network, Rigging, Cabling
```
---
## 📊 VISUALIZACIÓN DE RESULTADOS
**Archivo:** [components/ResultsVisualizer.tsx](file:///c:/Users/MIPC/Desktop/DESARROLLOS/LIVESYNCPRO/REPO/components/ResultsVisualizer.tsx)
### Componentes de Visualización
#### 1. Thermal Drift Analysis
**Condicional:** `if driftAnalysis exists`
**Muestra:**
```
- Velocidad sonido: Check vs Showtime
- Tonal Drift @ 12kHz (dB)
- Por cada torre:
  - Drift temporal (ms)
  - Nuevo delay requerido
```
**Alertas:**
- Critical si `|drift| > 0.5ms`
- Sugerencia EQ si `|tonalDrift| > 2dB`
---
#### 2. Room Acoustics Dashboard
**Condicional:** `if rt60 > 0` (indoor)
**Métricas:**
```
- RT60 (s) - Measured o Calculated
- Dc (m) - Distancia Crítica
- STI - Speech Transmission Index
- Interpretación: Direct field vs Reverberant field
```
---
#### 3. Advanced Physics (WST & Olson)
**Muestra:**
```
WST:
- Max Coupling Freq (Hz) - Criterio Heil
- Grating Lobe Freq (Hz)
- Compliance status
Olson:
- Vertical Coverage Penalty @ 8kHz (dB)
- Off-axis coloration warning
```
**Refraction:**
Si `gradientType != 'Neutral'`:
```
- Tipo: Lapse / Inversion
- Radio curvatura (km)
- Descripción efecto
```
---
#### 4. Room Modes Table
**Condicional:** Indoor
**Columnas:**
```
- Freq (Hz)
- Tipo (Axial/Tangential/Oblique)
- Eje (L/W/H indices)
- Energía (bars 1-4)
```
**Highlight:** `|mode.freq - xoverFreq| < 5Hz` → Rojo (Warning)
---
#### 5. Room EQ Correction
**Condicional:** `if roomEQCorrection exists`
**Gráfico:**
- LineChart de Frequency Response (solo CORTES)
- X: Frequency (Hz)
- Y: Gain (dB, domain: ['auto', 0])
**STI Improvement:**
```
Sin EQ → Con EQ
0.52 → 0.61 (+17%)
```
**Filter List:**
Tabla con:
```
- Filter Type @ Frequency [Q=x.x] [slope] [gain]
- Reason
- Priority badge (Critical/Important/Optional)
```
**Severity Badge:**
```
- Problemas Menores: Green
- Sala Problemática: Orange
- Catedral/Caverna: Red
```
---
#### 6. Delay Alignment Table
**Columnas:**
```
- ID (Main PA, Delay #1, etc)
- Slant Distance (m)
- Delay Time (ms) - Incluye Haas (precedence)
- SPL Prediction @ target (dB)
- Gain Trim (dB)
- Air Loss @ 12kHz (dB)
```
**Cálculo Gain Trim:**
```
mainFalloff = 20*log10(distance)
mainSPLatTower = mainMaxSPL - falloff
targetTowerLevel = mainSPLatTower + 3dB  // Seamless transition
trim = targetLevel - towerMaxSPL
```
Si `trim > 0`: Mostrar "MAX" (no gain disponible)
---
#### 7. EQ & Impulse Visualization
**Tabs:** EQ Correction (per tower) | Impulse (Time)
**EQ Chart:**
- Multi-line para cada torre (Main PA, Delays)
- X: [1k, 2k, 4k, 8k, 12k, 16k]
- Y: HF Boost Needed (dB) - Para respuesta plana
- Datos: `tower.atmosphericLoss[freq]`
**Impulse Chart:**
- AreaChart apilada
- X: Time (ms)
- Areas: Main Energy (cyan), Sub Energy (purple), Delay Energy (orange)
- Simulación Gaussiana de arribos
---
#### 8. Array Fingerprint
**Condicional:** `if arrayCoupling exists`
**Score Bar:**
- 0-100% progressbar
- Verde (>80), Orange (50-80), Rojo (<50)
**Segment Map:**
Visual de cada ángulo splay:
```
[5°][7°][9°][10°][8°]
 #1  #2  #3   #4   #5
```
Colores:
- Verde: Optimal
- Rojo: Gap (angle > dispersion)
- Amarillo: Abrupt change
**Recommendation Text:**
```
Score < 60: CRÍTICO - Broken Line
Score 60-90: Aceptable
Score > 90: Óptimo
```
---
#### 9. Subwoofer Designer
**Métricas:**
```
- Modo Array: OMNI / CSA / End-Fire
- Sub SPL Max (dB)
- Power Alley (dB)
- Rear Rejection (dB)
```
**Ground Effect Notches:**
Si existe, muestra 3-5 notches:
```
Corte #1: 87Hz -12.3dB
Corte #2: 261Hz -8.1dB
...
```
**Polar Plot:**
Componente visual `<SubPolarPlot mode={mode} count={count}/>`
**Topology Details:**
Si cardioid/end-fire:
```
- Separación Física: X.XXm (λ/4 @ 63Hz)
- Delay Electrónico: X.XXms (aplicar a trasera)
- Descripción configuración
```
**DSP Info:**
```
- Phase Shift @ Xover: XXX°
- Sub Time Align: X.XXms
- Polarity: Normal / Ø INVERT
```
---
#### 10. Electrical Engineering Column
**Power Analysis:**
```
- Total Watts
- Total Amps
- Voltage / Phase
- Generator Recommend
- Phase Loads: L1/L2/L3/Neutral (A)
- Balance Status
- Power Factor
```
**Rigging Analysis:**
```
- Weight per Array (kg)
- Load per Point (kg)
- Capacity per Point (kg)
- Safety Status badge (Safe/Warning/Critical)
- Usage %
```
Si bridle:
```
- Bridle Angle (°)
- Leg Tension (kg)
- Wind Load (kg)
- Apex Height (m)
- Alerts list
```
**Electrical Dynamics:**
```
- Voice Coil Temp (°C)
- Power Compression (dB)
- Inrush Current (A)
```
**Cable Analysis:**
```
- Cable Resistance (Ω)
- Voltage Drop (%)
- Damping Factor
- Status + Advice
```
**Network:**
```
- Bandwidth (Mbps)
- Link Status (100M/1G/Critical)
- Protocol description
```
**Alerts Section:**
Lista de warnings críticos:
```
- Rigging overload
- Electrical ground missing
- Phase unbalanced
- Network saturated
- Cable damping low
- Acoustic warnings (de structuralWarnings[])
```
---
## 🔄 FLUJO DE DATOS
```
┌──────────────┐
│  AppState    │ (User Input: config, dimensions, equipment)
└──────┬───────┘
       │
       ▼
┌─────────────────────────────────────┐
│  calculatePhysics()                 │
│  - Speed of sound (temp, alt, wind) │
│  - Pressure (barometric formula)    │
└──────┬──────────────────────────────┘
       │
       ▼
┌─────────────────────────────────────┐
│  calculateAcousticAnalysis()        │
│  ├─ Ground Effect                   │
│  ├─ Room Modes (indoor)             │
│  ├─ Image Source Reflections        │
│  ├─ RT60 & Critical Distance        │
│  ├─ WST Analysis                    │
│  ├─ Refraction                      │
│  ├─ Array Coupling                  │
│  ├─ Olson Directivity               │
│  ├─ Phase Alignment (Sub/Main)      │
│  ├─ Occupancy Correction            │
│  ├─ Frequency Response (ISO 9613)   │
│  ├─ Impulse Response (simulated)    │
│  └─ Room EQ Correction (indoor)     │
└──────┬──────────────────────────────┘
       │
       ▼
┌─────────────────────────────────┐
│  generateLogisticsReport()      │
│  ├─ Weight & Materials          │
│  ├─ Rigging Vectors             │
│  ├─ Electrical Distribution     │
│  ├─ Power Analysis (3-phase)    │
│  ├─ Cable Sizing                │
│  ├─ Network Bandwidth           │
│  ├─ FOH Validation              │
│  ├─ Patch List                  │
│  └─ Bill of Materials           │
└──────┬──────────────────────────┘
       │
       ▼
┌─────────────────────────────────┐
│  generateDelayTowerAnalysis()   │
│  For each tower:                │
│  ├─ Slant distance              │
│  ├─ Delay time (+ precedence)   │
│  ├─ SPL @ target                │
│  ├─ Gain trim                   │
│  └─ Atmospheric loss per freq   │
└──────┬──────────────────────────┘
       │
       ▼
┌─────────────────────────────────┐
│  calculateTemporalDrift()       │
│  (if showtimeTemp != checkTemp) │
│  ├─ Sound speed delta           │
│  ├─ Time drift per tower        │
│  └─ Tonal drift (HF EQ suggest) │
└──────┬──────────────────────────┘
       │
       ▼
┌─────────────────────────────────┐
│  CalculationResult              │
│  {                              │
│    acousticAnalysis,            │
│    logistics,                   │
│    towers[],                    │
│    driftAnalysis,               │
│    subAlignmentDelay,           │
│    subPolarityInvert            │
│  }                              │
└──────┬──────────────────────────┘
       │
       ▼
┌─────────────────────────────────┐
│  ResultsVisualizer.tsx          │
│  - Render all metrics           │
│  - Charts (Recharts)            │
│  - Tables                       │
│  - Alerts & Warnings            │
│  - Color-coded status           │
└─────────────────────────────────┘
```
---
## 🎓 REFERENCIAS Y ESTÁNDARES
**Acústica:**
- ISO 9613-1: Atmospheric absorption
- ISO 354: RT60 measurement
- IEC 60268-16: STI calculation
- Houtgast & Steeneken MTF method
- Sabine & Eyring reverberation formulas
- Image Source Method (Allen & Berkley, 1979)
- Harry Olson "Elements of Acoustical Engineering" (1957)
**Eléctrica:**
- NEC (National Electrical Code)
- IEC 60364-5-52: Electrical installations
- IEC 60038: Phase systems
- IEC 60309: Power connectors
**Rigging:**
- BGV-C1 (German rigging standard)
- EN 13157 (European rigging)
- EN 1492-2 (Textile slings)
- EN 12385 (Wire rope)
- EN 13889 (Shackles)
- ASME B30.22 (American rigging)
**Audio Pro:**
- AES standards
- L-Acoustics WST white papers
- d&b audiotechnik ArrayCalc methodology
- Meyer Sound MAPP methodology
---
## ⛔ VALIDACIÓN DE CÓDIGO (Auditoría 2026-01-23) — HISTÓRICA / SUPERADA
> **Esta sección quedó SUPERADA por la auditoría del 2026-07-07.** Verificaba
> que la documentación coincidía con el código, pero **no verificó que las
> fórmulas fueran físicamente correctas**: varios de los "✅ verificado" de abajo
> resultaron ser bugs (absorción ISO 9613-1 con T01 y h mal, fase de filtros
> que mezclaba convenciones, directividad con signo invertido, delay de torres).
> Ver `CORRECCIONES_APLICADAS.md`. Se conserva solo como referencia histórica.

**Status (2026-01-23):** "CÓDIGO VERIFICADO Y APROBADO" — concordancia doc↔código,
NO corrección física.
### 🔍 Módulos Verificados (12/12)
| Módulo | Status | Notas |
|--------|--------|-------|
| Room Modes | ✅ | Fórmula eigenvalue implementada exactamente |
| ISO 9613-1 | ✅ | Implementación completa con todos los exponentes |
| Ground Effect | ✅ | Interferencia destructiva correcta (armónicos impares) |
| Array Coupling | ✅ | Sistema de scoring -15/-10/-20 pts verificado |
| Olson Directivity | ✅ | Función sinc implementada, usado @ 8kHz |
| Phase Alignment | ✅ | **AMBAS fases** (física + filtro DSP) consideradas |
| Capacity | ✅ | Pipeline 7 factores, densidades conservadoras |
| Electrical Dynamics | ✅ | TCR=0.00393, exponential heating correctos |
| Rigging Vectors | ✅ | 3D con wind shear, Bernoulli implementado |
| Neutral Current | ✅ | **Vector sum IEC 60038** correctamente |
| Room EQ | ✅ | Filosofía "solo cortes" fielmente implementada |
| WST Analysis | ✅ | Criterio Heil, 10° compliance threshold |
### 📌 Hallazgos Clave
#### 1. INRUSH MULTIPLIERS - Código Superior a Documentación
**Documentación (simplificada):**
```
I_inrush = I_steady * 4  // SMPS típico
```
**Código Real (más sofisticado):**
```typescript
// Usa datasheet REAL del amplificador seleccionado:
if (amplifierBrand && amplifierModel && AMPLIFIER_MODELS) {
  const selectedAmp = brandModels.find(amp => amp.name === amplifierModel);
  if (selectedAmp) {
    // Multiplicadores específicos por topología:
    switch (selectedAmp.ampTopology) {
      case 'modern_pfc': inrushMultiplier = 1.2; break;
      case 'modern_d': inrushMultiplier = 4; break;
      case 'legacy_ab': inrushMultiplier = 10; break;
    }
  }
}
```
**Conclusión:** El código es **MÁS PRECISO** que lo documentado. Usa valores reales de datasheets cuando está disponible, fallback genérico (4x) si no.
#### 2. GROUP DELAY FACTORS - Valores Teóricos
**Documentado:**
```
LR24: groupDelay = 0.5/f_xover
LR48: groupDelay = 1.0/f_xover
```
**Nota de Auditoría:**
Estos son valores **teóricos** basados en análisis de filtros ideales. En implementaciones DSP reales pueden variar ligeramente según:
- Algoritmo específico del procesador (FIR vs IIR)
- Latencia inherente del DSP
- Sample rate
**Recomendación:** Para precisión extrema, medir group delay del DSP real usando dual-FFT analyzer.
#### 3. NEUTRAL CURRENT - Implementación Vectorial Correcta
**Verificado:** El código implementa correctamente el cálculo vectorial según **IEC 60038**:
```typescript
I_L1 = I∠0°
I_L2 = I∠120°
I_L3 = I∠240°
I_neutral = √[(I_L1 + I_L2*cos(120°) + I_L3*cos(240°))² + 
             (I_L2*sin(120°) + I_L3*sin(240°))²]
```
Esto es **crítico** porque el cálculo algebraico simple (`I_L1 + I_L2 + I_L3`) es **INCORRECTO** para AC trifásico.
#### 4. PHASE ALIGNMENT - Ambas Fases Consideradas
**Confirmado:** El código suma correctamente:
```
phaseDelta = (physicalPhaseDeg + filterPhaseDeg) % 360
```
Muchos ingenieros olvidan considerar la fase del **filtro DSP**, resultando en alignment sub-óptimo. Este código lo hace **correctamente**.
### 🎯 Constantes Físicas Validadas
| Constante | Valor en Código | Estándar | Status |
|-----------|-----------------|----------|--------|
| TCR Cobre | 0.00393 /°C | ASTM B187 | ✅ |
| c (speed sound) | 343 m/s @ 20°C | ISO 9613 | ✅ |
| Air density | 1.225 kg/m³ | ISA | ✅ |
| Bernoulli factor | 0.613 | ρ/2 | ✅ |
| NFPA exits | 250 p/exit | NFPA 101 | ✅ |
| IEC phase balance | < 10% deviation | IEC 60364-5-52 | ✅ |
### ⚠️ Puntos de Atención para Experto
Estos 4 puntos requieren validación de experto en audio profesional:
1. **Capacity Density (2.2 p/m² outdoor standing)**
   - Comparar con: UK HSE (2.5 max), NFPA 101 (2.0 safe)
   - Código usa valor balanceado entre seguridad y realismo
2. **Damping Factor Threshold (< 20 = critical)**
   - AES recomienda > 50 para control óptimo de graves
   - Threshold < 20 es conservador y apropiado
3. **WST Compliance (10° splay limit)**
   - Típico para arrays de 10" (Kara, K2, etc)
   - Arrays de 8" pueden permitir mayor ángulo
   - Arrays de 12" requieren menor ángulo
4. **ISO 9613-1 Temperature Exponents**
   - Verificar: `T^(-0.5)` para frN (nitrogen relaxation)
   - Verificar: `e^(-2239.1/T)` para O2 absorption
   - **Status:** Coincide con ISO 9613-1 Table 1
### 📊 Conclusión de Auditoría
✅ **LA DOCUMENTACIÓN ES PRECISA Y CONFIABLE**
- 0 discrepancias críticas encontradas
- 2 clarificaciones menores (código mejor que doc)
- Todas las fórmulas implementadas fielmente
- Adherencia a estándares internacionales verificada
**Documento listo para:** Revisión de expertos, auditoría externa, documentación oficial, training de equipo.
---
## 📝 NOTAS PARA EXPERTOS
### Validaciones Requeridas:
1. **Acústica:**
   - ¿El cálculo de modos de sala considera correctamente la energía axial/tangencial/oblique?
   - ¿La implementación de Image Source es suficiente o se requieren reflexiones de 2do orden?
   - ¿El criterio WST está correctamente aplicado?
   - ¿El modelo de Olson para directividad vertical es adecuado?
2. **Eléctrica:**
   - ¿El cálculo vectorial de corriente neutral es correcto según IEC 60038?
   - ¿El criterio de balance de fases (10% deviation) es apropiado?
   - ¿Los multiplicadores de inrush son realistas?
   - ¿El damping factor threshold (<20 crítico) es correcto?
3. **Rigging:**
   - ¿El modelo de bridle considera correctamente la carga de viento?
   - ¿Los factores de seguridad (SF) son apropiados por material?
   - ¿Falta algún componente crítico en el database de materiales?
4. **Phase Alignment:**
   - ¿El group delay teórico de filtros Linkwitz-Riley/Butterworth es correcto?
   - ¿La suma vectorial de fase física + fase filtro es el approach correcto?
   - ¿Falta considerar latencia DSP?
5. **Room EQ:**
   - ¿La filosofía "solo cortes" es apropiada?
   - ¿Los Q factors elegidos son correctos (Notch Q=3, Bell Q=1.5)?
   - ¿El severity classification tiene sentido?
   - ¿La predicción de STI improvement es realista (15% reduction of RT60)?
6. **Capacity:**
   - ¿Las densidades son realistas? (2.2 p/m² outdoor standing)
   - ¿Los usable area factors son apropiados? (0.75 outdoor, 0.70 indoor)
   - ¿La limitación por exits (250 p/exit) es estándar NFPA correcto?
---
## 🔧 ÁREAS DE MEJORA IDENTIFICADAS
1. **Atmospheric Absorption:**
   - Implementación completa ISO 9613-1 ✅
   - Considerar agregar tablas lookup para performance
2. **Impulse Response:**
   - Actualmente simulado con Gaussianas
   - ¿Implementar FIR/IIR real?
3. **Ground Effect:**
   - Solo considera 1er orden (bounce directo)
   - ¿Agregar múltiples bounces?
4. **Room EQ:**
   - No considera phase response
   - ¿Agregar predicción de group delay?
   - ¿Integrar con mediciones reales (upload Smaart)?
5. **Network:**
   - Overhead factors fijos (Dante 1.5x, AVB 1.6x)
   - ¿Considerar latency budgets?
6. **Rigging:**
   - No considera torque/momento
   - ¿Agregar cálculo de CM (centro de masa)?
---
## ✅ VALIDACIÓN CRUZADA
**Casos de Prueba Sugeridos:**
1. **Sala Pequeña (100m³, RT60=0.8s):**
   - Debe sugerir HPF @ 50Hz
   - Debe detectar modos axiales fuertes
   - Capacity ~150 personas
2. **Arena 360° (5000 cap):**
   - Power Flower alert (+12dB center)
   - Multi-zone patching
   - Phase balance crítico
3. **Viento Fuerte (15 m/s):**
   - Wind load warning
   - Rigging critical status
   - Refraction alert
4. **Broken Line Array:**
   - Splay 15° con dispersion 10°
   - Score < 60
   - Critical warning
5. **Sub Cardioid @ 80Hz:**
   - Spacing ~1.07m (λ/4)
   - Delay ~3.12ms
   - Rear rejection 15dB
---
**Fin del Documento**
*Este documento compila la totalidad de la lógica de cálculos del sistema LiveSync-Pro. Todos los valores, fórmulas y thresholds están documentados para revisión por expertos en acústica, ingeniería eléctrica y rigging profesional.*
