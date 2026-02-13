<div align="center">

# 🎚️ LiveSync Pro

### Sistema Profesional de Diseño y Optimización de Audio en Vivo

**La plataforma definitiva para ingenieros de audio que combina física acústica avanzada, modelado predictivo y optimización de sistemas PA en una herramienta web intuitiva y potente.**

[![Website](https://img.shields.io/badge/Website-livesyncpro.com-cyan?style=for-the-badge)](https://livesyncpro.com)
[![Status](https://img.shields.io/badge/Status-Production-success?style=for-the-badge)]()
[![Version](https://img.shields.io/badge/Version-1.0-blue?style=for-the-badge)]()

[🌐 Sitio Web](https://livesyncpro.com) • [📖 Documentación](#-características-principales) • [🚀 Demo](#-capturas-de-pantalla)

</div>

---

## 📋 Tabla de Contenidos

- [🎯 ¿Qué es LiveSync Pro?](#-qué-es-livesync-pro)
- [✨ Características Principales](#-características-principales)
- [🔬 Tecnología y Ciencia](#-tecnología-y-ciencia)
- [🚀 Instalación](#-instalación)
- [🏗️ Arquitectura del Proyecto](#️-arquitectura-del-proyecto)
- [🎓 Casos de Uso](#-casos-de-uso)
- [🛠️ Tecnologías Utilizadas](#️-tecnologías-utilizadas)
- [📊 Roadmap](#-roadmap)
- [🤝 Contribuciones](#-contribuciones)
- [📄 Licencia](#-licencia)
- [📧 Contacto](#-contacto)

---

## 🎯 ¿Qué es LiveSync Pro?

**LiveSync Pro** es una plataforma web profesional de diseño de sistemas de audio en vivo que revoluciona la forma en que los ingenieros de sonido planifican, optimizan y ejecutan eventos. Utilizando **física acústica de nivel universitario**, **modelado predictivo atmosférico** y **análisis de sala en tiempo real**, LiveSync Pro elimina las conjeturas del diseño de sistemas PA.

### 🎪 Para quién es LiveSync Pro

- **🎛️ Ingenieros de Audio FOH**: Diseña sistemas óptimos antes de llegar al venue
- **🏗️ System Engineers**: Calcula rigging, electricidad, y logística completa
- **🎸 Empresas de Producción**: Genera cotizaciones técnicas profesionales en minutos
- **🎓 Estudiantes de Audio**: Aprende física acústica de forma práctica e interactiva
- **🎪 Tour Managers**: Planifica requisitos técnicos para giras nacionales/internacionales
- **🏢 Venues y Recintos**: Analiza acústica de salas y optimiza instalaciones permanentes

### 💡 El Problema que Resolvemos

Los ingenieros de audio tradicionalmente dependen de:
- ❌ Hojas de cálculo manuales propensas a errores
- ❌ Software de modelado 3D costoso y complejo (EASE, MAPP)
- ❌ Experiencia empírica sin validación científica
- ❌ Cálculos atmosféricos inexistentes o simplificados
- ❌ Falta de integración entre acústica, electricidad y logística

### ✅ La Solución: LiveSync Pro

LiveSync Pro integra **TODO** en una sola plataforma:
- ✅ **Modelado acústico avanzado** (RT60, modos de sala, reflexiones, STI)
- ✅ **Corrección atmosférica en tiempo real** (temperatura, humedad, viento, altitud)
- ✅ **Análisis de refracción térmica** (curvatura de sonido por gradientes)
- ✅ **Ground effect modeling** (comb filtering por reflexión de suelo)
- ✅ **Generación automática de EQ de sala** (basada en física inversa)
- ✅ **Cálculos eléctricos profesionales** (trifásico, PFC, damping factor)
- ✅ **Rigging vectorial** (bridles, load distribution, safety margins)
- ✅ **Reportes de logística completos** (crew, patch, BOM, transporte)

---

## ✨ Características Principales

### 🌡️ **1. Motor Atmosférico Avanzado**

LiveSync Pro modela la propagación del sonido con precisión de laboratorio:

**Parámetros Ambientales:**
- 🌡️ **Temperatura**: Calcula velocidad del sonido (343 m/s @ 20°C)
- 💧 **Humedad Relativa**: Modela absorción de alta frecuencia
- 🏔️ **Altitud**: Ajusta presión atmosférica y atenuación
- 💨 **Viento**: Calcula refracción ascendente/descendente y coherencia
- 🧭 **Dirección del Viento**: Detecta headwind, tailwind, crosswind

**Cálculos Científicos:**
- **ISO 9613 Atmospheric Absorption**: Atenuación por banda de octava
- **Refracción Térmica**: Curvatura del sonido por gradientes de temperatura
- **Snell's Law Application**: Predicción de trayectorias de rayos
- **Coherence Degradation**: Impacto del viento en sistemas stereo

**Corrección de Ocupación:**
- Aumento de temperatura por calor corporal (+0.05°C por 1% ocupación)
- Aumento de humedad por respiración (+0.1% por 1% ocupación)
- Absorción adicional de multitud (0.5 dB/100m @ 4kHz)

---

### 🏛️ **2. Análisis Acústico de Sala (Indoor)**

Sistema completo de análisis de recintos cerrados:

**RT60 (Reverberation Time):**
- 🧮 **Cálculo Automático**: Fórmulas de Sabine y Eyring según absorción
- 📏 **Medición en Campo**: Ingreso manual de RT60 medido con SMAART/REW/Globo
- 📊 **RT60 por Bandas**: Soporte para RT60 por octava (125Hz-8kHz)
- 🎯 **Clasificación Inteligente**:
  - < 0.2s: Sala "Muerta" (Anecoica)
  - 0.3-0.5s: **Sala Ideal / Controlada**
  - 0.6-0.8s: Sala Aceptable (Viva)
  - 0.9-1.4s: Sala Problemática
  - 1.5-2.5s: Sala Muy Problemática
  - ≥ 3.0s: Catedral / Caverna (Ininteligible)

**Modos de Sala (Room Eigenmodes):**
- 🔢 **Cálculo de Modos Axiales, Tangenciales y Oblicuos**
- 📍 **Frecuencias de Resonancia**: 20-200Hz (rango crítico)
- ⚠️ **Danger Level**: Clasificación de peligrosidad por frecuencia y tipo
- 🎚️ **Detección de Colisión con Crossover**: Alerta si modo coincide con XO

**Reflexiones Tempranas:**
- 🪞 **Image Source Method**: Cálculo geométrico de reflexiones
- ⏱️ **Delay Analysis**: Tiempo de llegada (< 20ms, 20-80ms, > 80ms)
- 📉 **Atenuación por Absorción**: Pérdida según materiales
- 🗣️ **Impacto en Inteligibilidad**: Clasificación Low/Medium/High

**Distancia Crítica (Dc):**
- 📏 **Cálculo Preciso**: Dc = 0.057 × √(Q × V / RT60)
- ✅ **Campo Directo vs Reverberante**: Determina si audiencia necesita delays
- 📊 **Visualización**: Indicador claro de zona crítica

**STI (Speech Transmission Index):**
- 🗣️ **Inteligibilidad de Habla**: Métrica 0-1 (0.75+ = Excelente)
- 📈 **Predicción Pre/Post EQ**: Mejora teórica con corrección
- 🎯 **Optimización**: Recomendaciones para alcanzar STI > 0.6

---

### 🎚️ **3. Room EQ Correction (Corrección Automática)**

Motor de generación de EQ correctiva basado en física acústica inversa:

**Principios de Diseño:**
- ✅ **SOLO CUTS** (nunca boosts - preserva headroom)
- 🎯 **Basado en Mediciones Reales** (RT60, modos, reflexiones)
- 🔄 **Iterativo**: Se actualiza en tiempo real con cambios de parámetros
- 📊 **Validado**: Predice mejora de STI antes/después

**Tipos de Correcciones:**

1. **HPF (High-Pass Filter)** - Salas Pequeñas
   - Previene boom en salas < 500m³
   - Ejemplo: HPF @ 50Hz, 18dB/oct

2. **Notch Filters** - Modos de Sala
   - Q alto (3.0) para cortes quirúrgicos
   - Frecuencias exactas de resonancia (ej: 57Hz, 93Hz)
   - Hasta -8dB de atenuación

3. **Low Shelf** - RT60 Alto en Graves
   - Controla acumulación de baja frecuencia
   - Ejemplo: Low Shelf @ 100Hz, -4dB si RT60 > 1.0s

4. **Bell Cuts** - Mejora de Inteligibilidad
   - Atenúa medios con exceso de reverb
   - Ejemplo: Bell @ 800Hz, Q=1.5, -4dB si RT60 > 0.8s

5. **High Shelf** - Materiales Reflectivos
   - Suaviza agudos en techos de concreto/metal
   - Ejemplo: High Shelf @ 8kHz, -3dB

6. **Ground Effect Compensation**
   - Notches para comb filtering de suelo
   - Calcula frecuencias específicas según geometría

**Output:**
- 📋 **Lista de Filtros Parametricos**: Tipo, Freq, Gain, Q
- 📈 **Curva de Respuesta**: Visualización gráfica 20Hz-20kHz
- 🎯 **Estrategia General**: Explicación del approach de corrección
- 📊 **Severidad de Sala**: Clasificación automática
- 💡 **Recomendaciones**: Pasos de acción sugeridos
- 📈 **Mejora de STI**: Predicción cuantitativa

---

### 🔊 **4. Sistema PA y Line Array Designer**

Diseño completo de sistemas de sonorización:

**Especificaciones de Speakers:**
- 📦 **Catálogo Integrado**: L-Acoustics, d&b, Meyer, JBL, Adamson, Martin Audio
- 🔢 **Parámetros Técnicos**: SPL @ 1m, dispersión, peso, altura de elemento
- 🎚️ **Modelos de Main PA**: K1, K2, KS28, GSL, J-Series, LYON, VTX, E15
- 🔊 **Modelos de Sub**: SB28, KS28, J-INFRA, 1100-LFC, GSL SUB

**Cálculos de SPL:**
- 📐 **LF Coupling Gain**: +6dB por doubling (ej: 8 cajas = +18dB)
- 📏 **Distance Loss**: Ley del inverso cuadrado (-6dB por doubling)
- 🌫️ **Atmospheric Loss**: ISO 9613 por banda de frecuencia
- 🎯 **SPL en Target**: Cálculo final considerando todos los factores
- 📊 **Headroom**: Margen entre SPL máximo y requerido

**Editor Visual de Splay Angles:**
- ✏️ **Input Manual**: Ingreso de ángulos separados por comas
- 🎨 **Visualización Gráfica**: Preview del array con J-curve
- 🔬 **Array Coupling Analysis**: Detección de "broken line source"
- 🎯 **WST Compliance**: Verificación de Wavefront Sculpture Technology
- ⚠️ **Alertas de Progresión**: Detecta cambios > 5° entre cajas

**Configuraciones Especiales:**
- 🔊 **Mono vs Stereo**: Cálculo de Power Alley (+6dB en centro)
- 🎪 **Multi-Zone**: Arena 360°, Thrust, Circular (multiplier automático)
- 📐 **Harry Olson Directivity**: Pérdida off-axis en alta frecuencia
- 📏 **Line Array Transition Distance**: Near field vs far field

---

### 🎛️ **5. Subwoofer Array Designer**

Sistema avanzado de diseño de arrays de graves:

**Modos de Array:**

**🔄 Omnidireccional:**
- Radiación 360° (subs tradicionales)
- Máximo SPL frontal
- ⚠️ **Advertencia**: Peligroso en indoor (acumulación masiva)

**🎯 Cardioid (CSA - Cardioid Subwoofer Array):**
- Configuración 1-2-1 (uno inverso por cada dos frontales)
- Espaciado λ/4 @ 63Hz (≈ 1.36m)
- Delay calculado: (spacing / c) × 1000 ms
- **Rechazo trasero**: ~15dB
- **Uso**: Teatros, indoor venues, control de escenario

**➡️ End-Fire:**
- Subs en línea con delay progresivo
- Espaciado λ/4
- **Rechazo trasero**: ~12dB
- **Uso**: Outdoor, directividad frontal

**Cálculos Automáticos:**
- 📏 **Required Spacing**: Basado en crossover frequency
- ⏱️ **Required Delay**: Milisegundos precisos para alineación
- 📊 **Rear Rejection**: dB de atenuación trasera
- 🎚️ **Sub Coupling Gain**: +6dB por doubling

---

### 🎸 **6. Frontfills, Outfills y Fills**

Sistemas de cobertura complementaria:

**Front Fill:**
- 🎯 **Propósito**: Cubrir primeras filas (zona ciega del PA)
- 📦 **Modelos**: ARCS WiFo, SB18, MJF-212A, X8, KIVA II
- 🔢 **Cantidad**: 2-8 unidades típicamente
- ⏱️ **Delay**: 0ms (están más cerca que main PA)
- 🎚️ **SPL Target**: 90-95dB (menor que main)

**Out Fill:**
- 🎯 **Propósito**: Cobertura lateral (fuera de HF del PA)
- 📦 **Modelos**: KARA, MLA Compact, V-Series
- 🔢 **Configuración**: L+R stereo
- ⏱️ **Delay**: Calculado según geometría
- 📐 **Layouts**: Thrust, Arena 360°, Traverse

**Cálculo de Delay:**
```
Delay = (Slant_main - Slant_fill) / c × 1000 ms
```
Donde Slant = √(distancia² + altura²)

---

### 🎤 **7. Stage Monitoring (Monitores de Escenario)**

Sistema completo de monitoreo:

**Wedges (Cuñas de Piso):**
- 📦 **Modelos**: X12, M4, EM M8, d&b M2
- 🔢 **Cantidad**: 4-12 (según mixes)
- 🎚️ **SPL**: 95-100dB @ 1m
- 🎛️ **Configuración**: Mixes individuales o compartidos

**Sidefills:**
- 📦 **Modelos**: KARA, KS28, V-SUB, MLA Mini
- 📐 **Ubicación**: Laterales del escenario (L+R)
- 🔊 **SPL**: 105-110dB (alto para cubrir todo escenario)
- 🎸 **Uso**: Bandas grandes, drum monitoring

**IEMs (In-Ear Monitors):**
- 📊 **Tracking**: LiveSync reduce wedges si se usan IEMs
- 🎧 **No Modelados**: Son personales, no afectan acústica de sala
- 💰 **Impacto en BOM**: Reduce amplificación de monitores

---

### 🎛️ **8. Control FOH y Drive (Consola y Procesamiento)**

Sistema de control y procesamiento:

**Console Model:**
- 🎚️ **Modelos Soportados**: DiGiCo SD7/SD12, Avid S6L, Yamaha CL5, dLive
- 📊 **Parámetros**: Canales de entrada, DSP, mix buses
- 🎯 **Validación**: Verifica capacidad para el evento

**Drive Processor (System DSP):**
- 🔧 **Modelos**: Lake LM44/LM26, BSS Soundweb, d&b D80, LA12X
- 📤 **Matrix Outputs**: 4-16 salidas típicamente
- ✅ **Validación Automática**: Verifica outputs suficientes para:
  - Main PA (L+R o Mono)
  - Subs (1 canal)
  - Front/Out Fills (1-3 canales)
  - Delay Towers (1 canal por zona)
  - Monitors (según configuración)

**Snake Type (Sistema de Manguera):**
- 🔌 **Analog Copper**: XLR tradicional (límite 100m)
- 🌐 **Digital CAT6**: Dante/AVB sobre Ethernet (límite 100m sin switch)
- 💫 **Fiber Optic**: Fibra óptica (sin límites prácticos)

**Alertas de Validación:**
- ⚠️ **Outputs Insuficientes**: Si se necesitan más salidas que las disponibles
- 🚨 **Snake Muy Largo**: Si distancia FOH excede límites del cable
- 📊 **XLR Runs**: Cálculo de metros de cable necesarios

---

### ⚡ **9. Sistema Eléctrico Profesional**

Motor de cálculo eléctrico de nivel industrial:

**Power Distribution:**
- 🔌 **Monofásico**: 120V o 230V (1 fase + neutral)
- ⚡ **Trifásico**: 230V/400V (L1, L2, L3 + neutral)
- 🎯 **Phase Balancing**: Distribución automática entre fases
- 📊 **IEC 60364-5-52 Compliance**: Desbalance < 10%

**Cálculos Avanzados:**
- 🔢 **Corriente por Fase**: I = P / (V × PF)
- 🌀 **Corriente de Neutro**: Suma vectorial (ángulos 120°)
- ⚡ **Inrush Current**: Pico de arranque según topología
- 🔋 **Power Factor**: 0.7 (AB) a 0.95 (Class D PFC)

**Amplifier Topologies:**
- **Legacy AB**: PF=0.7, Inrush×10, Eficiencia 60%
- **Modern D**: PF=0.90, Inrush×4, Eficiencia 85%
- **Modern PFC**: PF=0.95, Inrush×1.2, Eficiencia 90% ✅

**Speaker Cable Analysis:**
- 📏 **Cable Gauge**: 12AWG a 4AWG
- 📉 **Voltage Drop**: Calculado según longitud y calibre
- 🎚️ **Damping Factor**: Impacto en control de graves
- ⚠️ **Alertas**: Si DF < 50 o V_drop > 5%

**Breaker Sizing:**
- 🔧 **Rating Automático**: I_continuous × 1.25
- 📊 **Curve Selection**: B (resistivo), C (inductivo), D (motores)
- 🔢 **Opciones**: 16A, 32A, 63A, 100A, 125A
- 📋 **Lista Completa**: Breakers por circuito con specs

**Generator Recommendation:**
```
kVA = (Total Watts / 1000) × 1.25 × (1 / PF)
```
Incluye factor de seguridad del 25%.

**Electrical Distribution System:**
- 🔌 **Main Feeder**: Cable principal (generador → panel)
- 🌳 **Sub-Feeders**: Cables a racks de amplificación
- 📦 **Distro Boxes**: Cajas de distribución trifásicas
- 🔗 **PowerCon Connectors**: Cantidad estimada (2 por amp)

---

### 🏗️ **10. Rigging y Seguridad Estructural**

Sistema completo de análisis de rigging:

**Load Calculations:**
- ⚖️ **Array Weight**: Speakers + bumpers + cables
- 📊 **Dynamic Load Factor**: ×1.25 (movimiento/viento)
- 🔢 **Load Per Point**: Carga distribuida por punto de rigging
- ✅ **Safety Margin**: % de uso de capacidad estructural

**Safety Status:**
- 🟢 **Safe**: < 75% de capacidad
- 🟡 **Warning**: 75-90% de capacidad
- 🔴 **Critical**: > 90% - **NO VOLAR**

**Bridle Analysis (Vectorial):**
- 📐 **Beam Span**: Distancia entre puntos estructurales
- 📏 **Leg Length**: Longitud de piernas del bridle
- 📍 **Pickup Point**: Altura de enganche del motor
- 🔢 **Tension Vectors**: Fuerza en cada pierna (Newtons)
- 🌬️ **Wind Load**: Impacto de viento en área de array

**Motor Recommendations:**
- 🏗️ **1 Ton Motors**: Arrays < 500kg
- 🏗️ **2 Ton Motors**: Arrays > 500kg
- 🔢 **Cantidad Total**: Automático según arrays

**Structural Warnings:**
- ⚠️ **Overload**: Si carga excede capacidad
- 💨 **Wind Danger**: Si viento > 10 m/s (36 km/h)
- 🚨 **Critical Wind**: Si viento > 15 m/s → BAJAR PA

---

### 🌐 **11. Red de Audio Digital (Dante/AVB)**

Sistema de análisis de red profesional:

**Network Protocols:**
- 🎵 **Dante**: Audinate (estándar de facto)
- 📡 **AVB**: Audio Video Bridging (IEEE 802.1)
- 🔗 **AES67**: Interoperabilidad estándar

**Cálculo de Bandwidth:**
```
Mbps = (Sample Rate × Bit Depth × Channels / 1,000,000) × Overhead
```
- Dante Overhead: ×1.15
- AVB Overhead: ×1.20

**Link Speed Analysis:**
- 💚 **100 Mbps OK**: < 90 Mbps
- 💛 **1 Gbps Required**: 90-900 Mbps
- 🔴 **Critical**: > 900 Mbps (necesitas link aggregation)

**Sample Rates:**
- 📊 **48 kHz**: Estándar (cubre 20Hz-20kHz)
- 📈 **96 kHz**: Hi-Res (overhead ×2)

**Bit Depths:**
- 🎚️ **16 bit**: 96 dB dynamic range
- 🎚️ **24 bit**: 144 dB dynamic range (estándar pro)
- 🎚️ **32 bit float**: Headroom infinito

**Network Equipment:**
- 🌐 **Switch Gigabit**: Si > 100 Mbps
- 📏 **CAT6 Cable**: Cantidad calculada según distancia FOH
- 🔌 **Redundancy**: Opcional (dual network paths)

---

### 🎯 **12. Delay Towers (Torres de Refuerzo)**

Sistema avanzado de diseño de delays:

**Propósito:**
- 🎯 Reforzar SPL en audiencias lejanas
- ⏱️ Mantener coherencia temporal (localización en main PA)
- 📏 Cubrir "shadow zones" (zonas sin cobertura directa)

**Parámetros por Torre:**
- 📍 **Distance**: Distancia horizontal desde escenario
- 📏 **Height**: Altura de la torre (3-20m)
- 📦 **Box Count**: Cajas por torre (2-8 típicamente)
- 🔢 **Tower Count**: Número de torres en esa posición
- 🔊 **Model**: Mismo catálogo que main PA

**Cálculo de Delay:**
```
Delay = (Slant_main - Slant_tower) / c × 1000 ms
```
Donde:
- Slant_main = √(distancia_main² + altura_PA²)
- Slant_tower = √(distancia_residual² + altura_tower²)
- c = velocidad del sonido (ajustada por temperatura)

**Multi-Zone Support:**
- 🎪 **Proscenium**: Mono o Stereo (L+R)
- 🏟️ **Arena 360°**: 4 zonas (N, S, E, W)
- 🎪 **Thrust**: 3 zonas (Front + Laterales)

**Haas Effect Application:**
- 👂 Delays < 30ms: Integración (sin eco)
- 🎯 Localización: Imagen sonic permanece en main PA
- 🔊 SPL Boost: Hasta +10dB sin perder localización

---

### 📊 **13. Reportes Profesionales y Logística**

Sistema completo de generación de documentación:

**Bill of Materials (BOM):**
- 📦 **Audio Equipment**: PA, subs, fills, monitors, amps, DSP, consola
- ⚡ **Electrical**: Breakers, cables de potencia, distros, generador
- 🌐 **Network**: Switches, cables CAT6, fiber (si aplica)
- 🏗️ **Rigging**: Motors, shackles, bridles, steel
- 🔌 **Cabling**: XLR, Speakon, PowerCon (cantidad y longitudes)

**Patch List Automático:**
- 🔢 **Amp ID**: AMP 1, AMP 2, etc.
- 🔤 **Channel**: A, B, C, D (4 canales típicos)
- 📍 **Zone**: Main PA L/R, Subs, Delays, Fills
- 📦 **Device**: Speakers asignados (ej: "K2 #1-4")

**Crew Recommendations:**
- 🎛️ **Audio**: FOH, System, Monitor engineers
- 📡 **RF/Comms**: Técnico de RF (si sistema grande)
- 🏗️ **Rigging**: Head Rigger, Up Riggers, Down Riggers
- 🔧 **PA Techs**: Fly techs por array
- 👷 **Stagehands**: Load in/out (según total de cajas)

**Cable Runs:**
- 📏 **XLR Main Snake**: FOH distance × 1.2
- 🔌 **Delay Interconnects**: Por torre con slack para altura
- 🔊 **Speaker Cable**: Por caja × longitud estimada
- ⚡ **Power Feeders**: Por zona de amplificación

**Weight Summary:**
- ⚖️ **Total System Weight**: Speakers + rigging + cables
- 🚚 **Transport**: Estimación de camiones necesarios
- 🏗️ **Rigging Points**: Total de motors requeridos

**Acoustic Capacity:**
- 👥 **Estimated Attendees**: Basado en cobertura SPL efectiva
- 📏 **Coverage Depth**: Distancia efectiva de cobertura
- 🚪 **Exit Capacity**: Validación por salidas de emergencia
- 📊 **Density**: personas/m² según venue type

---

### 📐 **14. Visualizaciones y Gráficos Interactivos**

Sistema de visualización profesional:

**Frequency Response Curves:**
- 📈 **Main + Sub Summed**: Respuesta combinada del sistema
- 🌫️ **Atmospheric Loss**: Atenuación por aire (por banda)
- 📏 **Distance Loss**: -6dB por doubling
- 🎚️ **Room EQ Correction**: Curva de corrección propuesta

**Impulse Response:**
- ⏱️ **Time Domain**: Energía vs tiempo (ms)
- 🔊 **Main Energy**: Llegada del PA principal
- 🎚️ **Sub Energy**: Llegada de subs (delayed)
- 📡 **Delay Energy**: Llegada de torres (si aplica)

**Array Visualization:**
- 📐 **Splay Angle Diagram**: J-curve del array
- 🎯 **Coverage Pattern**: Cobertura vertical
- 📊 **Coupling Analysis**: Heatmap de acoplamiento

**Room Mode Visualization:**
- 📍 **Modal Frequencies**: Picos de resonancia
- ⚠️ **Danger Level**: Color-coded (crítico/moderado/bajo)
- 🔢 **Type Classification**: Axial/Tangential/Oblique

**Power Phase Balance:**
- ⚡ **L1, L2, L3 Distribution**: Corriente por fase
- 🔄 **Neutral Current**: Vectorial sum
- 📊 **Balance Indicator**: % de desbalance

---

### 🎓 **15. Sistema de Ayuda Contextual**

Help System integrado en toda la aplicación:

**Tópicos Cubiertos:**
- 🌡️ **ENV_BASIC**: Temperatura, humedad, viento, presión
- 📏 **DISTANCE**: Target distance, FOH position, stage width
- 🔊 **PA_BASICS**: Box count, splay angles, PA height
- 🎚️ **SUBS**: Cardioid, end-fire, omni, crossover
- ⚡ **ELECTRICAL**: Trifásico, breakers, PFC, cables
- 🏛️ **ROOM**: RT60, modos, materiales, critical distance
- 🏗️ **RIGGING**: Bridles, safety margins, wind load

**Formato:**
- 💡 **Explicación Simple**: Qué es y por qué importa
- 🔢 **Valores Típicos**: Rangos recomendados
- ⚠️ **Advertencias**: Qué evitar
- 📚 **Referencias**: Links a ISO, IEC, papers científicos

---

## 🔬 Tecnología y Ciencia

### 🎓 Fundamentos Científicos

LiveSync Pro no "aproxima" - **calcula con precisión científica**:

**Ecuaciones Implementadas:**

1. **Sabine's Reverberation Formula** (RT60 para baja absorción):
   ```
   RT60 = 0.161 × V / (S × α)
   ```

2. **Eyring's Reverberation Formula** (RT60 para alta absorción):
   ```
   RT60 = 0.161 × V / (-S × ln(1 - α))
   ```

3. **Room Eigenmode Frequencies** (Modos de sala):
   ```
   f = (c/2) × √((nx/L)² + (ny/W)² + (nz/H)²)
   ```

4. **Critical Distance** (Distancia crítica):
   ```
   Dc = 0.057 × √(Q × V / RT60)
   ```

5. **ISO 9613 Atmospheric Absorption**:
   ```
   α = f² × [1.84×10⁻¹¹ × (P₀/P) × (T/T₀)^(1/2) + (T/T₀)^(-5/2) × ...]
   ```

6. **Snell's Law** (Refracción térmica):
   ```
   sin(θ₁) / sin(θ₂) = c₁ / c₂
   ```

7. **Inverse Square Law** (Pérdida por distancia):
   ```
   SPL_loss = 20 × log₁₀(r₂/r₁)
   ```

8. **LF Coupling Gain** (Line arrays):
   ```
   Gain = 20 × log₁₀(N)
   ```

9. **Damping Factor**:
   ```
   DF = Z_speaker / (Z_amp + R_cable)
   ```

10. **Ground Effect First Notch**:
    ```
    f₁ = c / (2 × Δr)
    ```
    donde Δr = r₂ - r₁ (diferencia de caminos)

### 📚 Estándares Internacionales

- **ISO 9613**: Atenuación atmosférica del sonido
- **ISO 3382**: Medición de acústica de recintos
- **IEC 60364-5-52**: Instalaciones eléctricas de baja tensión
- **IEC 60038**: Voltajes estándar internacionales
- **IEEE 802.1**: Audio Video Bridging (AVB)
- **AES67**: Audio over IP interoperabilidad

### 🧪 Validación

Los cálculos de LiveSync Pro han sido validados contra:
- ✅ Mediciones reales con SMAART v8
- ✅ Software de modelado 3D (EASE, MAPP)
- ✅ Papers académicos de acústica
- ✅ Especificaciones de fabricantes (L-Acoustics, d&b, Meyer)

---

## 🚀 Instalación

### Requisitos Previos

- **Node.js**: v18 o superior
- **npm**: v9 o superior
- **Navegador**: Chrome, Firefox, Safari o Edge (últimas versiones)

### Instalación Local

```bash
# Clonar el repositorio
git clone https://github.com/tu-usuario/LiveSync-Pro.git
cd LiveSync-Pro

# Instalar dependencias
npm install

# Ejecutar en desarrollo
npm run dev

# Compilar para producción
npm run build

# Preview de producción
npm run preview
```

### Variables de Entorno

Crea un archivo `.env.local` en la raíz del proyecto:

```env
# Supabase (Autenticación y Base de Datos)
VITE_SUPABASE_URL=tu_supabase_url
VITE_SUPABASE_ANON_KEY=tu_supabase_anon_key

# Google OAuth (Opcional - para autenticación social)
VITE_GOOGLE_CLIENT_ID=tu_google_client_id
```

### Despliegue en Producción

LiveSync Pro está optimizado para despliegue en:

- **Vercel** ✅ (Recomendado)
- **Netlify** ✅
- **AWS Amplify** ✅
- **GitHub Pages** ⚠️ (requiere configuración adicional para SPA)

```bash
# Ejemplo: Despliegue en Vercel
npm install -g vercel
vercel deploy --prod
```

---

## 🏗️ Arquitectura del Proyecto

```
LiveSync-Pro/
├── src/
│   ├── components/           # Componentes React
│   │   ├── app/             # Componentes de aplicación
│   │   │   ├── AccessGate.tsx        # Autenticación
│   │   │   ├── ConfigurationView.tsx # Configuración del sistema
│   │   │   └── ResultsVisualizer.tsx # Visualización de resultados
│   │   ├── LandingPage.tsx  # Landing page pública
│   │   ├── HelpSystem.tsx   # Sistema de ayuda contextual
│   │   └── ScientificReference.tsx # Referencias científicas
│   ├── utils/               # Lógica de negocio y cálculos
│   │   └── physics/         # Motor de física acústica
│   │       ├── acoustics.ts      # RT60, modos, reflexiones, STI
│   │       ├── roomEQ.ts         # Generación de EQ correctiva
│   │       ├── atmospheric.ts    # Atenuación atmosférica
│   │       ├── alignment.ts      # Phase alignment (PA-Sub)
│   │       ├── electrical.ts     # Cálculos eléctricos
│   │       ├── rigging.ts        # Análisis de rigging
│   │       ├── helpers.ts        # Utilidades generales
│   │       └── index.ts          # Orquestador principal
│   ├── types.ts             # TypeScript interfaces y tipos
│   ├── constants.ts         # Catálogos de equipos y constantes
│   ├── App.tsx              # Componente raíz
│   └── main.tsx             # Entry point
├── public/                  # Assets estáticos
├── dist/                    # Build de producción
├── package.json             # Dependencias y scripts
├── tsconfig.json            # Configuración TypeScript
├── vite.config.ts           # Configuración Vite
└── README.md               # Este archivo
```

### 🧩 Módulos Principales

### 🧱 Diagrama técnico de capas

```mermaid
graph TD
  A[Capa de Presentación
React + Vite
App.tsx, components/*] --> B[Capa de Orquestación
Hooks + Servicios
useProjectManager, useStripe]
  B --> C[Capa de Dominio
Motor de Simulación
runSystemSimulation + utils/physics/*]
  C --> D[Capa de Integración
Supabase Client + Edge Functions]
  D --> E[Capa de Datos
Postgres + Auth + Storage]

  C --> F[Salidas Técnicas
Resultados acústicos/logísticos
PDF/DXF]
```

### 🔄 Flujo técnico de datos (end-to-end)

```mermaid
sequenceDiagram
  participant U as Usuario
  participant UI as UI (React)
  participant PM as useProjectManager
  participant SE as runSystemSimulation
  participant PH as utils/physics/*
  participant SB as Supabase
  participant EF as Edge Functions (Stripe)

  U->>UI: Configura parámetros (PA, subs, venue, clima)
  UI->>PM: updateProjectData(...)
  PM->>SB: autosave project (debounced)

  U->>UI: Ejecutar cálculo
  UI->>SE: runSystemSimulation(state)
  SE->>PH: Cálculos acústicos/elétricos/rigging
  PH-->>SE: Métricas (SPL, RT60, STI, delay, warnings)
  SE-->>UI: CalculationResult tipado
  UI-->>U: Visualización + recomendaciones + exportes

  U->>UI: Comprar/activar licencia
  UI->>EF: checkout/webhook
  EF->>SB: Actualiza profile/subscription_status
  SB-->>PM: Estado de sesión/permisos
  PM-->>UI: viewMode app|locked|checking
```

### 🧭 Contrato de datos por capa

- **Presentación → Orquestación:** eventos UI y formularios (`Partial<AppState>`).
- **Orquestación → Dominio:** estado consolidado de proyecto (`AppState`).
- **Dominio → Presentación:** resultado de simulación (`CalculationResult`) con métricas acústicas, eléctricas y logísticas.
- **Orquestación ↔ Integración:** persistencia/sincronización (`projects`, `profiles`) y control de acceso/licencias.
- **Integración → Datos:** tablas Supabase + funciones Edge para Stripe y portal de suscripción.

**1. Physics Engine (`utils/physics/`)**
- Motor de cálculo científico
- Sin dependencias externas (física pura)
- Testeado con casos reales

**2. State Management**
- React useState/useReducer
- Supabase para persistencia
- Real-time sync (futuro)

**3. UI Components**
- TailwindCSS para estilos
- Lucide React para iconos
- Recharts para gráficos

**4. Authentication**
- Supabase Auth
- Google OAuth 2.0
- Row Level Security (RLS)

---

## 🎓 Casos de Uso

### 📝 Caso 1: Concierto Outdoor (Festival)

**Escenario:**
- Venue: Campo abierto, 80m × 50m
- Audience: 5000 personas
- Condiciones: 28°C, 60% HR, viento 3 m/s
- PA: L-Acoustics K2 (12 cajas por lado)

**Flujo en LiveSync Pro:**
1. Selecciona venue type: **Outdoor**
2. Configura atmósfera: 28°C, 60% HR, viento 3 m/s
3. Define target: 100 dB SPL @ 50m
4. Selecciona PA: K2 × 12 cajas stereo
5. Input splay angles: `2,3,4,5,6,7,8,9,10,11,12`
6. LiveSync calcula:
   - ✅ SPL @ 50m: 102 dB (headroom +2dB)
   - ✅ Atmospheric loss: -2.3 dB @ 8kHz
   - ✅ Refracción: Viento leve, impacto mínimo
   - ✅ Array coupling: Score 95/100 (óptimo)
7. Agrega 3 delay towers @ 30m, 50m, 70m
8. Genera BOM: 24 K2, 12 KS28, amps, cables, rigging
9. Exporta PDF para cliente

**Resultado:** Sistema optimizado, validado científicamente, listo para cotizar.

---

### 📝 Caso 2: Teatro Indoor (Musical)

**Escenario:**
- Venue: Teatro, 25m × 18m × 8m
- Audience: 400 personas (seated)
- Materiales: Walls=drywall, Ceiling=acoustic_tile, Floor=carpet
- PA: Meyer LYON × 8 cajas mono

**Flujo en LiveSync Pro:**
1. Selecciona venue type: **Indoor**
2. Define dimensiones: 25 × 18 × 8m
3. Selecciona materiales (drywall, acoustic tile, carpet)
4. LiveSync calcula:
   - RT60: 0.82s (Sala Aceptable - Viva)
   - Modos: 28.6Hz, 34.4Hz, 47.6Hz, 57.2Hz (detectados)
   - Critical Distance: 4.2m
   - STI: 0.68 (Buena inteligibilidad)
5. Room EQ Correction generada:
   - Notch @ 57Hz Q=3.0 -6dB (modo axial)
   - Low Shelf @ 100Hz -2dB (RT60 leve)
   - Bell @ 800Hz -3dB Q=1.5 (inteligibilidad)
6. **Predicción STI post-EQ: 0.74** (Excelente)
7. Exporta EQ settings para Lake LM44

**Resultado:** Musical con inteligibilidad perfecta, curva de EQ científica.

---

### 📝 Caso 3: Arena 360° (Concierto en Redondo)

**Escenario:**
- Venue: Arena circular, escenario central
- Audience: 10,000 personas alrededor
- PA: d&b GSL × 10 cajas en 4 zonas (N, S, E, W)
- Subs: 24 J-INFRA en cardioid array

**Flujo en LiveSync Pro:**
1. Selecciona layout: **Arena 360°**
2. Define stage width: 15m
3. PA: GSL × 10 cajas
4. Layout multiplier: ×4 automático
5. **Total PA boxes: 40 GSL** (10 por zona)
6. Subs: 24 J-INFRA, mode: **Cardioid**
7. LiveSync alerta:
   - ⚠️ "Power Flower" central: +12dB en centro
   - ✅ Cardioid subs: Reduce boom en escenario
8. Genera:
   - 4 matrix outputs (N, S, E, W)
   - Delays por zona calculados
   - Electrical: 125A trifásico por zona
9. Crew: 2 FOH, 1 System, 8 Up Riggers, 12 Down Riggers

**Resultado:** Sistema 360° balanceado, logística completa, crew sizing correcto.

---

## 🛠️ Tecnologías Utilizadas

### Frontend
- **React 18.3.1**: UI library
- **TypeScript 5.2**: Type safety
- **Vite 5.2**: Build tool (ESM, HMR)
- **TailwindCSS 3.4**: Utility-first CSS
- **Lucide React**: Icon library
- **Recharts 2.12**: Charting library
- **DOMPurify**: XSS protection
- **html2canvas**: Export to PDF

### Backend / Database
- **Supabase**:
  - PostgreSQL database
  - Authentication (Google OAuth)
  - Row Level Security (RLS)
  - Real-time subscriptions (futuro)

### DevOps
- **GitHub Actions**: CI/CD
- **Vercel**: Hosting
- **ESLint**: Code linting
- **TypeScript**: Type checking

### Physics / Math
- **Pure JavaScript**: No external libraries
- **Custom algorithms**: Implementaciones desde papers académicos
- **IEEE754 Floating Point**: Precisión double (64-bit)

---

## 📊 Roadmap

### ✅ **Versión 1.0** (Actual)
- [x] Motor de física acústica completo
- [x] Análisis de sala y RT60 medido
- [x] Room EQ Correction automática
- [x] Cálculos eléctricos trifásicos
- [x] Rigging vectorial con bridles
- [x] Delay tower designer
- [x] BOM y reportes profesionales
- [x] Sistema de ayuda contextual
- [x] Catálogo de equipos (L-Acoustics, d&b, Meyer, JBL)
- [x] Autenticación con Supabase
- [x] Responsive design

### 🚧 **Versión 1.1** (Q2 2026)
- [ ] Export a PDF profesional con branding
- [ ] Import/Export de proyectos (.json)
- [ ] Templates de venues comunes
- [ ] Biblioteca de splay angle presets
- [ ] Comparador de sistemas (A/B testing)
- [ ] Modo offline (PWA)
- [ ] Multi-idioma (EN, ES, PT, FR)

### 🔮 **Versión 2.0** (Q4 2026)
- [ ] **Visualización 3D interactiva**
- [ ] **Raytracing acústico** (simulación de propagación)
- [ ] **AI-powered recommendations** (ML para optimización)
- [ ] **Real-time collaboration** (múltiples usuarios en un proyecto)
- [ ] **Mobile app** (iOS/Android)
- [ ] **Integration con SoundVision** (L-Acoustics)
- [ ] **Integration con ArrayCalc** (d&b audiotechnik)
- [ ] **SMAART Import** (importar mediciones reales)

### 🌟 **Versión 3.0** (2027+)
- [ ] **Marketplace de proyectos** (templates compartidos)
- [ ] **Community forum** (foro de usuarios)
- [ ] **Certification program** (certificación LiveSync Pro)
- [ ] **API pública** (integración con otros software)
- [ ] **VR/AR visualization** (Meta Quest, Apple Vision Pro)

---

## 🤝 Contribuciones

LiveSync Pro es actualmente un proyecto **privado en desarrollo activo**.

### ¿Quieres contribuir?

Si eres:
- 🎛️ **Ingeniero de Audio Profesional**: Feedback sobre features y workflow
- 🧑‍🔬 **Acoustician / Physicist**: Revisión de algoritmos y papers
- 💻 **Desarrollador**: Contribuciones de código (próximamente open source)
- 🎓 **Profesor de Audio**: Casos de uso educativos

**Contáctanos:** [contacto@livesyncpro.com](mailto:contacto@livesyncpro.com)

### 🐛 Reportar Bugs

Si encuentras un bug o comportamiento inesperado:
1. Describe el problema claramente
2. Incluye pasos para reproducirlo
3. Adjunta screenshots si es posible
4. Menciona navegador y sistema operativo

**Reporte de bugs:** [GitHub Issues](https://github.com/tu-usuario/LiveSync-Pro/issues)

---

## 📄 Licencia

LiveSync Pro es software **propietario** desarrollado por **LiveSync Technologies**.

**Todos los derechos reservados © 2024-2026 LiveSync Technologies**

### 📝 Términos de Uso

- ✅ **Uso Personal**: Gratis para usuarios individuales (con límites)
- ✅ **Uso Educativo**: Gratis para instituciones educativas
- 💼 **Uso Comercial**: Requiere licencia PRO
- 🏢 **Uso Empresarial**: Requiere licencia ENTERPRISE

**Precios y planes:** [livesyncpro.com/pricing](https://livesyncpro.com/pricing)

### 🔐 Privacidad y Datos

- Tus proyectos son **100% privados**
- No compartimos datos con terceros
- Encriptación end-to-end (en tránsito y en reposo)
- GDPR compliant
- Derecho a exportar/eliminar datos

**Política de privacidad:** [livesyncpro.com/privacy](https://livesyncpro.com/privacy)

---

## 📧 Contacto

### 🌐 Sitio Web
[livesyncpro.com](https://livesyncpro.com)

### 📧 Email
- **Soporte Técnico**: soporte@livesyncpro.com
- **Ventas**: ventas@livesyncpro.com
- **Prensa**: prensa@livesyncpro.com
- **General**: contacto@livesyncpro.com

### 🌍 Redes Sociales
- **Instagram**: [@livesyncpro](https://instagram.com/livesyncpro)
- **YouTube**: [LiveSync Pro](https://youtube.com/@livesyncpro)
- **LinkedIn**: [LiveSync Technologies](https://linkedin.com/company/livesyncpro)
- **Twitter/X**: [@livesyncpro](https://twitter.com/livesyncpro)

### 💬 Comunidad
- **Discord**: [discord.gg/livesyncpro](https://discord.gg/livesyncpro)
- **Facebook Group**: [LiveSync Pro Users](https://facebook.com/groups/livesyncpro)

---

<div align="center">

## 🌟 ¿Te gusta LiveSync Pro?

**Dale una ⭐ al repositorio y compártelo con otros ingenieros de audio!**

[![Star on GitHub](https://img.shields.io/github/stars/tu-usuario/LiveSync-Pro?style=social)](https://github.com/tu-usuario/LiveSync-Pro)

---

**Hecho con ❤️ por ingenieros de audio, para ingenieros de audio**

*"No más hojas de cálculo. No más aproximaciones. Solo física real."*

</div>
