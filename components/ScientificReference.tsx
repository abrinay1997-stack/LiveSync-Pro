import React, { useState, useMemo } from 'react';
import { X, Search, BookOpen, ChevronDown, ChevronRight, Atom } from 'lucide-react';

// --- SCIENTIFIC REFERENCE DATABASE ---

export type ReferenceCategory =
  | 'atmospheric'
  | 'acoustic'
  | 'phase'
  | 'electrical'
  | 'rigging'
  | 'digital'
  | 'room'
  | 'thermal';

export interface ScientificReference {
  id: string;
  category: ReferenceCategory;
  name: string;
  description: string;
  formula?: string;
  formulaExplanation?: string;
  standard?: string;
  source: string;
  units?: string;
  variables?: Record<string, string>; // Variable definitions
}

export const SCIENTIFIC_REFERENCES: ScientificReference[] = [
  // --- ATMOSPHERIC & ENVIRONMENTAL ---
  {
    id: 'iso-9613-1',
    category: 'atmospheric',
    name: 'ISO 9613-1:1993',
    description: 'Atenuación del sonido durante la propagación al aire libre. Calcula la absorción atmosférica debido a la temperatura, humedad y presión.',
    formula: 'α = 8.686 × f² × [1.84×10⁻¹¹√(T/Tᵣ)/pᵣ + (T/Tᵣ)⁻²·⁵ × (0.01275×e⁻²²³⁹·¹/T)/(fᵣO + f²/fᵣO) + (0.1068×e⁻³³⁵²/T)/(fᵣN + f²/fᵣN)]',
    formulaExplanation: 'Coeficiente de atenuación atmosférica (dB/m). Incluye absorción clásica y relajación molecular de O₂ y N₂.',
    standard: 'ISO 9613-1:1993',
    source: 'International Organization for Standardization',
    units: 'dB/m',
    variables: {
      'α': 'Coeficiente de atenuación',
      'f': 'Frecuencia (Hz)',
      'T': 'Temperatura absoluta (K)',
      'Tᵣ': 'Temperatura de referencia 293.15K (20°C)',
      'pᵣ': 'Presión de referencia 101.325 kPa',
      'fᵣO': 'Frecuencia de relajación del oxígeno',
      'fᵣN': 'Frecuencia de relajación del nitrógeno',
      'h': 'Concentración molar de vapor de agua'
    }
  },
  {
    id: 'molar-concentration',
    category: 'atmospheric',
    name: 'Concentración Molar de Vapor de Agua',
    description: 'Fórmula para calcular la humedad absoluta del aire. Fundamental para ISO 9613-1.',
    formula: 'h = (RH/100) × (pₛₐₜ/p)',
    formulaExplanation: 'La concentración molar de vapor de agua afecta las frecuencias de relajación molecular.',
    standard: 'ISO 9613-1:1993',
    source: 'International Organization for Standardization',
    variables: {
      'h': 'Concentración molar de vapor (adimensional, 0-1)',
      'RH': 'Humedad relativa (%)',
      'pₛₐₜ': 'Presión de saturación (kPa)',
      'p': 'Presión atmosférica total (kPa)'
    }
  },
  {
    id: 'sound-speed',
    category: 'atmospheric',
    name: 'Velocidad del Sonido en Aire',
    description: 'Velocidad de propagación del sonido en aire seco a temperatura ambiente.',
    formula: 'c = 331.3 + 0.6T',
    formulaExplanation: 'Aproximación lineal válida entre -20°C y +40°C. La humedad tiene efecto secundario (<1%).',
    standard: 'Física Clásica (Newton-Laplace)',
    source: 'Fundamentos de Acústica',
    units: 'm/s',
    variables: {
      'c': 'Velocidad del sonido (m/s)',
      'T': 'Temperatura (°C)'
    }
  },
  {
    id: 'wind-refraction',
    category: 'atmospheric',
    name: 'Refracción por Gradiente de Viento',
    description: 'El viento crea gradientes de velocidad que refractan las ondas sonoras hacia arriba (headwind) o abajo (tailwind).',
    formula: 'Δc = v × cos(θ)',
    formulaExplanation: 'Componente vectorial del viento en dirección de propagación. Afecta el frente de onda.',
    standard: 'Principio de Snell aplicado a atmósfera',
    source: 'Outdoor Sound Propagation Studies',
    units: 'm/s',
    variables: {
      'Δc': 'Cambio efectivo en velocidad del sonido',
      'v': 'Velocidad del viento (m/s)',
      'θ': 'Ángulo entre viento y dirección de propagación'
    }
  },

  // --- ACOUSTIC THEORY ---
  {
    id: 'inverse-square',
    category: 'acoustic',
    name: 'Ley del Inverso del Cuadrado',
    description: 'Pérdida de nivel por distancia en fuentes omnidireccionales (punto).',
    formula: 'SPL(d) = SPL(d₀) - 20×log₁₀(d/d₀)',
    formulaExplanation: 'Cada duplicación de distancia reduce 6dB. Válido en campo lejano (fuentes puntuales).',
    standard: 'Ley Física Universal',
    source: 'Acústica Fundamental',
    units: 'dB',
    variables: {
      'SPL(d)': 'Nivel de presión sonora a distancia d',
      'd': 'Distancia al oyente (m)',
      'd₀': 'Distancia de referencia (generalmente 1m)'
    }
  },
  {
    id: 'cylindrical-spreading',
    category: 'acoustic',
    name: 'Propagación Cilíndrica (Line Array)',
    description: 'Pérdida de nivel en fuentes lineales coherentes (Line Arrays en campo cercano).',
    formula: 'SPL(d) = SPL(d₀) - 10×log₁₀(d/d₀)',
    formulaExplanation: 'Cada duplicación de distancia reduce solo 3dB. Válido dentro del Line Array Limit.',
    standard: 'Teoría de Fuentes Lineales',
    source: 'Harry F. Olson - Acoustical Engineering (1957)',
    units: 'dB',
    variables: {
      'SPL(d)': 'Nivel de presión sonora a distancia d',
      'd': 'Distancia al oyente (m)',
      'd₀': 'Distancia de referencia'
    }
  },
  {
    id: 'sabine-rt60',
    category: 'room',
    name: 'Fórmula de Sabine (RT60)',
    description: 'Tiempo de reverberación en salas con absorción distribuida uniformemente.',
    formula: 'RT60 = 0.161 × V / A',
    formulaExplanation: 'Tiempo que tarda el sonido en decaer 60dB. Válido para RT60 < 2s y absorción difusa.',
    standard: 'Wallace Clement Sabine (1898)',
    source: 'Fundamentos de Acústica Arquitectónica',
    units: 's (segundos)',
    variables: {
      'V': 'Volumen de la sala (m³)',
      'A': 'Absorción total (m² Sabine)',
      'A = Σ(αᵢ × Sᵢ)': 'Suma de coeficiente × superficie'
    }
  },
  {
    id: 'eyring-rt60',
    category: 'room',
    name: 'Fórmula de Eyring (RT60)',
    description: 'Corrección de Sabine para salas con alta absorción o distribución no uniforme.',
    formula: 'RT60 = 0.161 × V / [-S × ln(1 - ᾱ)]',
    formulaExplanation: 'Más precisa que Sabine cuando ᾱ > 0.3. Considera reflexiones múltiples logarítmicamente.',
    standard: 'Carl F. Eyring (1930)',
    source: 'Journal of the Acoustical Society of America',
    units: 's (segundos)',
    variables: {
      'V': 'Volumen (m³)',
      'S': 'Superficie total (m²)',
      'ᾱ': 'Coeficiente promedio de absorción'
    }
  },
  {
    id: 'room-modes',
    category: 'room',
    name: 'Frecuencias de Modos Propios (Eigenmodes)',
    description: 'Resonancias naturales de salas cerradas (ondas estacionarias).',
    formula: 'f(p,q,r) = (c/2) × √[(p/L)² + (q/W)² + (r/H)²]',
    formulaExplanation: 'Modos Axiales (1 entero ≠0), Tangenciales (2 enteros ≠0), Oblicuos (3 enteros ≠0).',
    standard: 'Ecuación de Helmholtz para cavidades rectangulares',
    source: 'Física Ondulatoria',
    units: 'Hz',
    variables: {
      'p, q, r': 'Índices enteros (0, 1, 2, 3...)',
      'L, W, H': 'Largo, ancho, alto de la sala (m)',
      'c': 'Velocidad del sonido (m/s)'
    }
  },
  {
    id: 'critical-distance',
    category: 'room',
    name: 'Distancia Crítica (Dc)',
    description: 'Distancia donde el sonido directo = sonido reverberante (campo difuso).',
    formula: 'Dc = 0.057 × √(Q × V / RT60)',
    formulaExplanation: 'Más allá de Dc, el sonido reverberante domina, reduciendo inteligibilidad.',
    standard: 'Teoría de Campo Difuso',
    source: 'Acústica de Salas',
    units: 'm',
    variables: {
      'Q': 'Factor de directividad de la fuente',
      'V': 'Volumen de la sala (m³)',
      'RT60': 'Tiempo de reverberación (s)'
    }
  },
  {
    id: 'sti',
    category: 'room',
    name: 'STI - Speech Transmission Index',
    description: 'Métrica objetiva de inteligibilidad del habla (0 = ininteligible, 1 = perfecto).',
    formula: 'STI = f(MTF, SNR, RT60)',
    formulaExplanation: 'Función de Transferencia de Modulación ponderada. STI > 0.6 = Bueno, > 0.75 = Excelente.',
    standard: 'IEC 60268-16',
    source: 'International Electrotechnical Commission',
    variables: {
      'MTF': 'Modulation Transfer Function',
      'SNR': 'Signal-to-Noise Ratio',
      'RT60': 'Reverb Time'
    }
  },

  // --- PHASE & ALIGNMENT ---
  {
    id: 'phase-difference',
    category: 'phase',
    name: 'Diferencia de Fase por Distancia',
    description: 'Desfase angular entre dos fuentes debido a diferencia de tiempo de llegada.',
    formula: 'Δφ = 360 × f × Δt',
    formulaExplanation: 'A 90Hz, 1ms = 32.4°. Media longitud de onda (180°) causa cancelación total.',
    standard: 'Teoría de Ondas',
    source: 'Fundamentos de Acústica',
    units: 'grados (°)',
    variables: {
      'Δφ': 'Diferencia de fase (grados)',
      'f': 'Frecuencia (Hz)',
      'Δt': 'Diferencia de tiempo (segundos)'
    }
  },
  {
    id: 'coherent-summation',
    category: 'phase',
    name: 'Suma Coherente (Vector)',
    description: 'Suma de dos fuentes considerando fase relativa.',
    formula: 'L_total = 20×log₁₀|1 + e^(jΔφ)| = 20×log₁₀√[2 + 2×cos(Δφ)]',
    formulaExplanation: 'Δφ=0° → +6dB, Δφ=90° → +3dB, Δφ=120° → 0dB, Δφ=180° → -∞dB (cancelación).',
    standard: 'Suma Vectorial de Fasores',
    source: 'Teoría de Señales',
    units: 'dB',
    variables: {
      'Δφ': 'Diferencia de fase entre fuentes (grados)',
      'j': 'Unidad imaginaria'
    }
  },
  {
    id: 'group-delay-lr24',
    category: 'phase',
    name: 'Group Delay Linkwitz-Riley 24dB/oct',
    description: 'Retardo de grupo en crossover LR24. Fase acumulada = 360° a frecuencia de corte.',
    formula: 'τg = 0.5 / fc',
    formulaExplanation: 'LR24 (4° orden Butterworth cascadeado) tiene respuesta de fase simétrica.',
    standard: 'Siegfried Linkwitz & Russ Riley (1976)',
    source: 'Audio Engineering Society',
    units: 's (segundos)',
    variables: {
      'τg': 'Group delay (s)',
      'fc': 'Frecuencia de crossover (Hz)'
    }
  },
  {
    id: 'group-delay-bw12',
    category: 'phase',
    name: 'Group Delay Butterworth 12dB/oct',
    description: 'Retardo de grupo en filtro Butterworth de 2° orden.',
    formula: 'τg = 0.25 / fc',
    formulaExplanation: 'BW12 tiene menor retardo que LR24 pero suma no plana (-3dB en crossover).',
    standard: 'Stephen Butterworth (1930)',
    source: 'Filter Design Theory',
    units: 's (segundos)',
    variables: {
      'τg': 'Group delay (s)',
      'fc': 'Frecuencia de crossover (Hz)'
    }
  },
  {
    id: 'haas-effect',
    category: 'phase',
    name: 'Efecto Haas (Precedencia)',
    description: 'Ventana de fusión temporal donde el cerebro localiza la primera fuente.',
    formula: 'Δt_fusion < 30-40ms',
    formulaExplanation: 'Sonidos dentro de 1-30ms se integran como volumen. >40ms se perciben como eco discreto.',
    standard: 'Helmut Haas (1949) - Precedence Effect',
    source: 'Psychoacoustics',
    variables: {
      'Δt': 'Diferencia de tiempo entre llegadas (ms)',
      '1-5ms': 'Suma coherente (comb filtering)',
      '5-30ms': 'Fusión (aumenta volumen, no localización)',
      '>30-40ms': 'Eco discreto'
    }
  },

  // --- ELECTRICAL ENGINEERING ---
  {
    id: 'ohms-law',
    category: 'electrical',
    name: 'Ley de Ohm',
    description: 'Relación fundamental entre voltaje, corriente y resistencia.',
    formula: 'V = I × R  |  P = V × I  |  P = I² × R',
    formulaExplanation: 'Base de todos los cálculos eléctricos. Potencia disipada es proporcional al cuadrado de la corriente.',
    standard: 'Georg Simon Ohm (1827)',
    source: 'Fundamentos de Electricidad',
    units: 'V (Voltios), A (Amperios), Ω (Ohmios), W (Watts)',
    variables: {
      'V': 'Voltaje (V)',
      'I': 'Corriente (A)',
      'R': 'Resistencia (Ω)',
      'P': 'Potencia (W)'
    }
  },
  {
    id: 'voltage-drop',
    category: 'electrical',
    name: 'Caída de Voltaje en Cable',
    description: 'Pérdida de voltaje por resistencia del conductor.',
    formula: 'Vdrop = I × R_cable = I × (ρ × 2L / A)',
    formulaExplanation: 'Factor 2 porque la corriente va y vuelve. Caída >3% degrada rendimiento del amplificador.',
    standard: 'NEC Article 210.19(A)',
    source: 'National Electrical Code',
    units: 'V (Voltios)',
    variables: {
      'I': 'Corriente de carga (A)',
      'ρ': 'Resistividad del cobre (0.0172 Ω·mm²/m)',
      'L': 'Longitud del cable (m)',
      'A': 'Área transversal del conductor (mm²)'
    }
  },
  {
    id: 'damping-factor',
    category: 'electrical',
    name: 'Factor de Amortiguamiento',
    description: 'Capacidad del amplificador para controlar el movimiento del altavoz.',
    formula: 'DF = Z_load / (Z_amp + Z_cable)',
    formulaExplanation: 'DF > 100 es bueno. DF < 20 produce bajos "flojos" (excursión no controlada del cono).',
    standard: 'Teoría de Amplificadores',
    source: 'Audio Engineering',
    variables: {
      'Z_load': 'Impedancia del altavoz (Ω)',
      'Z_amp': 'Impedancia de salida del amp (Ω)',
      'Z_cable': 'Resistencia del cable (Ω)'
    }
  },
  {
    id: 'breaker-sizing-nec',
    category: 'electrical',
    name: 'Dimensionado de Breaker (NEC 125%)',
    description: 'Regla de seguridad para cargas continuas (>3 horas).',
    formula: 'I_breaker ≥ I_load × 1.25',
    formulaExplanation: 'Carga continua no debe exceder 80% de la capacidad del breaker.',
    standard: 'NEC Article 430.32',
    source: 'National Electrical Code',
    units: 'A (Amperios)',
    variables: {
      'I_breaker': 'Corriente nominal del breaker (A)',
      'I_load': 'Corriente de carga continua (A)'
    }
  },
  {
    id: 'three-phase-power',
    category: 'electrical',
    name: 'Potencia Trifásica',
    description: 'Cálculo de potencia total en sistemas trifásicos balanceados.',
    formula: 'P = √3 × V_line × I_line × PF',
    formulaExplanation: 'Factor √3 ≈ 1.732 aparece por suma vectorial de 3 fases a 120°.',
    standard: 'Sistemas Eléctricos Trifásicos',
    source: 'IEC 60038',
    units: 'W (Watts)',
    variables: {
      'V_line': 'Voltaje línea-línea (V)',
      'I_line': 'Corriente de línea (A)',
      'PF': 'Factor de potencia (0.9-0.95 típico)'
    }
  },
  {
    id: 'inrush-current',
    category: 'electrical',
    name: 'Corriente de Irrupción (Inrush)',
    description: 'Pico transitorio al encender transformadores/amplificadores.',
    formula: 'I_inrush ≈ 4 × I_nominal',
    formulaExplanation: 'Dura 20-30ms. Puede disparar breakers si no están dimensionados (curva C o D).',
    standard: 'Comportamiento de Transformadores',
    source: 'IEEE Std 141',
    units: 'A (Amperios)',
    variables: {
      'I_inrush': 'Corriente pico transitoria',
      'I_nominal': 'Corriente nominal de operación'
    }
  },

  // --- RIGGING & SAFETY ---
  {
    id: 'wll-definition',
    category: 'rigging',
    name: 'WLL - Working Load Limit',
    description: 'Carga máxima segura de trabajo para componentes de rigging.',
    formula: 'WLL = MBS / SF',
    formulaExplanation: 'El Safety Factor (SF) típico es 5:1 a 7:1 para eventos con público.',
    standard: 'BGV-C1, EN 13157, ASME B30.22',
    source: 'Rigging Safety Standards',
    units: 'kg o kN',
    variables: {
      'WLL': 'Working Load Limit (carga segura)',
      'MBS': 'Minimum Breaking Strength (resistencia a ruptura)',
      'SF': 'Safety Factor (5, 6 o 7)'
    }
  },
  {
    id: 'bridle-geometry',
    category: 'rigging',
    name: 'Geometría de Bridle (Tensión en Patas)',
    description: 'Tensión en las eslingas de un bridle de 2 patas con peso y viento en el plano del bridle (equilibrio del nudo).',
    formula: 'T₁ = W/(2·cos θ) + H/(2·sin θ);  T₂ = W/(2·cos θ) − H/(2·sin θ)',
    formulaExplanation: 'T₁ es la pata de barlovento (caso más desfavorable); si T₂ ≤ 0 la pata de sotavento queda floja y el bridle es inestable. Cada pata debe tener MBS ≥ T₁ × SF. Ángulos >120° causan tensiones excesivas. Óptimo: 60-90°.',
    standard: 'Estática de fuerzas concurrentes en el plano (Beer & Johnston, Statics, cap. 2)',
    source: 'Mechanical Engineering',
    units: 'kg o N',
    variables: {
      'T₁, T₂': 'Tensión en cada pata del bridle',
      'W': 'Peso suspendido × factor dinámico',
      'H': 'Carga horizontal de viento en el plano del bridle',
      'θ': 'Ángulo entre pata y vertical',
      'SF': 'Factor de seguridad exigido (5, 7 o 10)'
    }
  },
  {
    id: 'wind-load',
    category: 'rigging',
    name: 'Carga de Viento (Drag Force)',
    description: 'Fuerza horizontal del viento sobre la cara frontal del array.',
    formula: 'F = c_f × ½ × ρ × v² × A_ref',
    formulaExplanation: 'Viento de 15 m/s (~54 km/h) genera q = 141 Pa con ρ = 1.25 kg/m³. 12 × K2 (A_ref = 12 × 1.338 m × 0.354 m = 5.68 m², c_f = 1.80): F ≈ 1439 N ≈ 147 kg. v debe ser la ráfaga de diseño a la altura del array; con la velocidad media 10 min, la presión pico es 1.7–2.4 veces mayor (EN 1991-1-4 ec. 4.8).',
    standard: 'EN 1991-1-4:2005 ec. 5.3 y 4.10; c_f = 1.80 de §7.4.3 ec. 7.7 (cuerpo plano elevado)',
    source: 'Eurocódigo 1, parte 1-4 (acciones del viento)',
    units: 'N (Newtons)',
    variables: {
      'ρ': 'Densidad del aire (1.25 kg/m³, EN 1991-1-4 §4.5)',
      'v': 'Velocidad de ráfaga (m/s)',
      'c_f': 'Coeficiente de fuerza (1.80)',
      'A_ref': 'Área frontal: N cajas × ancho × alto frontal de la hoja técnica (m²)'
    }
  },
  {
    id: 'en-1492-2',
    category: 'rigging',
    name: 'EN 1492-2 (Eslingas Textiles)',
    description: 'Estándar europeo para eslingas de poliéster, nylon y Dyneema. Define códigos de color, WLL, factor de seguridad mínimo (7:1) y marcado obligatorio.',
    standard: 'EN 1492-2:2000+A1:2008',
    source: 'European Committee for Standardization'
  },
  {
    id: 'bgv-c1',
    category: 'rigging',
    name: 'BGV-C1 (Eventos & Escenarios)',
    description: 'Normativa alemana de seguridad para instalaciones escénicas y de producción. Obliga inspección anual, certificación TÜV, libro de vuelo (logbook) y personal calificado.',
    standard: 'BGV-C1 / DGUV Vorschrift 17',
    source: 'Deutsche Gesetzliche Unfallversicherung'
  },

  // --- DIGITAL AUDIO ---
  {
    id: 'dante-bandwidth',
    category: 'digital',
    name: 'Ancho de Banda Dante',
    description: 'Consumo de red para transporte de audio Dante.',
    formula: 'BW = Fs × BitDepth × Channels × 1.2',
    formulaExplanation: 'Factor 1.2 = 20% overhead (headers Ethernet, PTP, control). 64ch@48k/24bit ≈ 89 Mbps.',
    standard: 'Audinate Dante Specification',
    source: 'Dante Domain Manager Documentation',
    units: 'Mbps (Megabits por segundo)',
    variables: {
      'Fs': 'Sample Rate (48000 o 96000 Hz)',
      'BitDepth': '24 o 32 bits',
      'Channels': 'Número de canales de audio',
      '1.2': 'Overhead de protocolo (20%)'
    }
  },
  {
    id: 'ptp-precision',
    category: 'digital',
    name: 'PTP - Precision Time Protocol',
    description: 'Sincronización de relojes en redes de audio (Dante/AVB).',
    formula: 'Jitter < 1 µs',
    formulaExplanation: 'PTPv2 (IEEE 1588) mantiene sincronización sub-microsegundo entre dispositivos.',
    standard: 'IEEE 1588-2008 (PTPv2)',
    source: 'Institute of Electrical and Electronics Engineers',
    units: 'µs (microsegundos)',
    variables: {
      'Jitter': 'Variación de sincronización de reloj',
      'Master Clock': 'Dispositivo que distribuye el reloj',
      'Slave Clocks': 'Dispositivos que se sincronizan'
    }
  },
  {
    id: 'avb-latency',
    category: 'digital',
    name: 'AVB/Milan Latency Bound',
    description: 'Latencia máxima garantizada en redes AVB certificadas.',
    formula: 'Latency ≤ 2ms (7 hops)',
    formulaExplanation: 'AVB reserva ancho de banda en hardware (IEEE 802.1Qav) garantizando entrega determinista.',
    standard: 'IEEE 802.1BA (AVB), Milan Protocol',
    source: 'Avnu Alliance',
    units: 'ms (milisegundos)'
  },

  // --- THERMAL DYNAMICS ---
  {
    id: 'power-compression',
    category: 'thermal',
    name: 'Compresión de Potencia (Thermal)',
    description: 'Pérdida de SPL debido al calentamiento de la bobina de voz.',
    formula: 'ΔL = -20 × log₁₀[1 + α × (T - T₀)]',
    formulaExplanation: 'Con el amplificador como fuente de tensión, p ∝ 1/R_E (20·log, no 10·log). El cobre aumenta su resistencia un 0.393 %/°C: +50 °C → 1.6 dB; +100 °C → 2.9 dB; +130 °C → 3.6 dB.',
    standard: 'Small, JAES 20(5) 1972 (η0 ∝ Bl²/R_E); Button, JAES 40(1/2) 1992',
    source: 'Electroacústica',
    units: 'dB',
    variables: {
      'ΔL': 'Pérdida de nivel (dB)',
      'α': 'Coeficiente térmico del material (Cu: 0.00393/°C)',
      'T': 'Temperatura actual de la bobina (°C)',
      'T₀': 'Temperatura ambiente (20°C)'
    }
  },
  {
    id: 'voice-coil-resistance',
    category: 'thermal',
    name: 'Resistencia de Bobina vs Temperatura',
    description: 'Incremento de impedancia por calentamiento.',
    formula: 'R(T) = R₀ × [1 + α × (T - T₀)]',
    formulaExplanation: 'Una bobina de 8 Ω a 20 °C pasa a 9.6 Ω a 70 °C y a 12.1 Ω a 150 °C (8 × (1 + 0.00393 × ΔT)).',
    standard: 'Resistividad del Cobre',
    source: 'Física de Materiales',
    units: 'Ω (Ohmios)',
    variables: {
      'R(T)': 'Resistencia a temperatura T',
      'R₀': 'Resistencia nominal (20°C)',
      'α': 'Coef. térmico (0.00393 para cobre)',
      'T': 'Temperatura de la bobina (°C)'
    }
  },
  {
    id: 'thermal-time-constant',
    category: 'thermal',
    name: 'Constante de Tiempo Térmico',
    description: 'Velocidad de calentamiento/enfriamiento de un driver.',
    formula: 'τ = m × Cp / h',
    formulaExplanation: 'Drivers de compresión: τ ≈ 30-60s. Woofers grandes: τ ≈ 5-10min.',
    standard: 'Termodinámica',
    source: 'Thermal Management',
    units: 's (segundos)',
    variables: {
      'τ': 'Constante de tiempo',
      'm': 'Masa térmica del driver',
      'Cp': 'Calor específico',
      'h': 'Coeficiente de transferencia de calor'
    }
  },

  // --- WST & LINE ARRAY THEORY ---
  {
    id: 'wst-spacing',
    category: 'acoustic',
    name: 'WST - Wavefront Sculpture Technology',
    description: 'Criterio de espaciado para mantener frente de onda coherente (evitar Grating Lobes).',
    formula: 'd < λ/2 = c / (2×f)',
    formulaExplanation: 'Para f=10kHz, d debe ser <17mm. Espaciado físico + ángulo splay determinan distancia efectiva.',
    standard: 'Christian Heil (L-Acoustics, 1992)',
    source: 'AES Convention Paper',
    units: 'm',
    variables: {
      'd': 'Distancia entre centros acústicos',
      'λ': 'Longitud de onda',
      'f': 'Frecuencia límite'
    }
  },
  {
    id: 'olson-directivity',
    category: 'acoustic',
    name: 'Directividad de Fuente Lineal (Olson)',
    description: 'Respuesta fuera del eje vertical de un Line Array.',
    formula: 'R(θ) = |sin(x)/x| donde x = (π×H×sin(θ))/λ',
    formulaExplanation: 'Función sinc. Primer null ocurre cuando H×sin(θ) = λ.',
    standard: 'Harry F. Olson - Acoustical Engineering (1957)',
    source: 'Line Source Theory',
    variables: {
      'θ': 'Ángulo vertical fuera del eje',
      'H': 'Altura del arreglo lineal',
      'λ': 'Longitud de onda'
    }
  },
  {
    id: 'line-array-limit',
    category: 'acoustic',
    name: 'Line Array Limit (Transición)',
    description: 'Distancia de transición entre campo cercano cilíndrico (-3dB) y campo lejano esférico (-6dB).',
    formula: 'D_limit ≈ H² × f / (2×c)',
    formulaExplanation: 'Para H=5m, f=1kHz: D ≈ 36m. Más allá, decae como fuente puntual.',
    standard: 'Teoría de Difracción',
    source: 'Line Array Predictive Software',
    units: 'm',
    variables: {
      'H': 'Longitud total del arreglo (m)',
      'f': 'Frecuencia (Hz)',
      'c': 'Velocidad del sonido (m/s)'
    }
  }
];

// --- CATEGORY METADATA ---
export const CATEGORY_INFO: Record<ReferenceCategory, { name: string; icon: string; color: string }> = {
  atmospheric: { name: 'Atmosférico & Ambiental', icon: '🌡️', color: 'bg-blue-500/20 border-blue-500/30 text-blue-300' },
  acoustic: { name: 'Teoría Acústica', icon: '🔊', color: 'bg-purple-500/20 border-purple-500/30 text-purple-300' },
  phase: { name: 'Fase & Alineamiento', icon: '〰️', color: 'bg-cyan-500/20 border-cyan-500/30 text-cyan-300' },
  electrical: { name: 'Ingeniería Eléctrica', icon: '⚡', color: 'bg-yellow-500/20 border-yellow-500/30 text-yellow-300' },
  rigging: { name: 'Rigging & Seguridad', icon: '🔗', color: 'bg-red-500/20 border-red-500/30 text-red-300' },
  digital: { name: 'Audio Digital', icon: '💾', color: 'bg-green-500/20 border-green-500/30 text-green-300' },
  room: { name: 'Acústica de Salas', icon: '🏛️', color: 'bg-indigo-500/20 border-indigo-500/30 text-indigo-300' },
  thermal: { name: 'Dinámica Térmica', icon: '🔥', color: 'bg-orange-500/20 border-orange-500/30 text-orange-300' }
};

// --- REACT COMPONENTS ---

export const ScientificReferenceModal = ({
  isOpen,
  onClose
}: {
  isOpen: boolean;
  onClose: () => void;
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<ReferenceCategory | 'all'>('all');
  const [expandedItems, setExpandedItems] = useState<Set<string>>(new Set());

  // Filter references
  const filteredReferences = useMemo(() => {
    return SCIENTIFIC_REFERENCES.filter(ref => {
      const matchesSearch =
        ref.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        ref.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
        ref.standard?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        ref.id.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesCategory = selectedCategory === 'all' || ref.category === selectedCategory;

      return matchesSearch && matchesCategory;
    });
  }, [searchTerm, selectedCategory]);

  // Group by category
  const groupedReferences = useMemo(() => {
    const groups: Record<ReferenceCategory, ScientificReference[]> = {
      atmospheric: [],
      acoustic: [],
      phase: [],
      electrical: [],
      rigging: [],
      digital: [],
      room: [],
      thermal: []
    };

    filteredReferences.forEach(ref => {
      groups[ref.category].push(ref);
    });

    return groups;
  }, [filteredReferences]);

  const toggleExpanded = (id: string) => {
    setExpandedItems(prev => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex justify-end pointer-events-none">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity pointer-events-auto"
        onClick={onClose}
      />

      {/* Main Panel - Wider for formulas */}
      <div className="relative w-full max-w-4xl h-full bg-slate-950/95 border-l border-white/10 shadow-2xl transform transition-transform pointer-events-auto flex flex-col overflow-hidden">

        {/* Header */}
        <div className="p-6 border-b border-white/10 bg-gradient-to-r from-cyan-500/10 to-purple-500/10">
          <div className="flex justify-between items-start mb-4">
            <div className="flex items-center gap-3">
              <div className="bg-cyan-500/20 p-3 rounded-xl text-cyan-400">
                <Atom size={28} />
              </div>
              <div>
                <h2 className="text-2xl font-bold text-white">Referencias Científicas</h2>
                <p className="text-xs text-slate-400 uppercase tracking-wider font-medium mt-1">
                  Biblioteca de Fundamentos Científicos
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white hover:bg-white/10 p-2 rounded-full transition-colors"
            >
              <X size={24} />
            </button>
          </div>

          {/* Search Bar */}
          <div className="relative">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input
              type="text"
              placeholder="Buscar por nombre, estándar, fórmula... (ej: ISO 9613-1, Sabine, Ohm)"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-12 pr-4 py-3 bg-black/30 border border-white/10 rounded-xl text-white placeholder-slate-500 focus:border-cyan-500/50 focus:outline-none transition-colors"
            />
          </div>

          {/* Category Filter Pills */}
          <div className="flex flex-wrap gap-2 mt-4">
            <button
              onClick={() => setSelectedCategory('all')}
              className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                selectedCategory === 'all'
                  ? 'bg-white text-black'
                  : 'bg-white/10 text-slate-400 hover:bg-white/20'
              }`}
            >
              Todos ({SCIENTIFIC_REFERENCES.length})
            </button>
            {Object.entries(CATEGORY_INFO).map(([key, info]) => {
              const count = SCIENTIFIC_REFERENCES.filter(r => r.category === key).length;
              return (
                <button
                  key={key}
                  onClick={() => setSelectedCategory(key as ReferenceCategory)}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                    selectedCategory === key
                      ? info.color
                      : 'bg-white/10 text-slate-400 hover:bg-white/20'
                  }`}
                >
                  {info.icon} {info.name} ({count})
                </button>
              );
            })}
          </div>

          {/* Results Counter */}
          <p className="text-xs text-slate-500 mt-3">
            {filteredReferences.length} referencia{filteredReferences.length !== 1 ? 's' : ''} encontrada{filteredReferences.length !== 1 ? 's' : ''}
          </p>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar">

          {/* Grouped Results */}
          {(Object.entries(groupedReferences) as [ReferenceCategory, ScientificReference[]][]).map(([category, refs]) => {
            if (refs.length === 0) return null;
            const catInfo = CATEGORY_INFO[category];

            return (
              <div key={category} className="space-y-3">
                <h3 className="text-sm font-bold uppercase tracking-wider text-slate-400 flex items-center gap-2">
                  <span className="text-lg">{catInfo.icon}</span>
                  {catInfo.name}
                  <span className="text-xs text-slate-600">({refs.length})</span>
                </h3>

                <div className="space-y-2">
                  {refs.map(ref => {
                    const isExpanded = expandedItems.has(ref.id);

                    return (
                      <div
                        key={ref.id}
                        className={`border rounded-xl transition-all ${catInfo.color} ${
                          isExpanded ? 'bg-white/5' : 'bg-white/0 hover:bg-white/5'
                        }`}
                      >
                        {/* Header - Always Visible */}
                        <button
                          onClick={() => toggleExpanded(ref.id)}
                          className="w-full p-4 text-left flex items-start justify-between gap-3"
                        >
                          <div className="flex-1 min-w-0">
                            <h4 className="font-bold text-white mb-1 flex items-center gap-2">
                              {ref.name}
                              {ref.standard && (
                                <span className="text-[10px] px-2 py-0.5 bg-white/10 rounded-full font-mono">
                                  {ref.standard}
                                </span>
                              )}
                            </h4>
                            <p className="text-xs text-slate-400 line-clamp-2">
                              {ref.description}
                            </p>
                          </div>
                          <div className="text-slate-400 pt-1">
                            {isExpanded ? <ChevronDown size={18} /> : <ChevronRight size={18} />}
                          </div>
                        </button>

                        {/* Expanded Details */}
                        {isExpanded && (
                          <div className="px-4 pb-4 space-y-4 border-t border-white/10 pt-4">

                            {/* Formula */}
                            {ref.formula && (
                              <div className="bg-black/40 p-4 rounded-lg border border-white/10">
                                <p className="text-[10px] uppercase tracking-widest text-cyan-400 font-bold mb-2">
                                  Fórmula
                                </p>
                                <code className="text-sm font-mono text-white block overflow-x-auto whitespace-pre-wrap break-all">
                                  {ref.formula}
                                </code>
                                {ref.formulaExplanation && (
                                  <p className="text-xs text-slate-400 mt-2 italic">
                                    {ref.formulaExplanation}
                                  </p>
                                )}
                              </div>
                            )}

                            {/* Variables */}
                            {ref.variables && (
                              <div>
                                <p className="text-[10px] uppercase tracking-widest text-purple-400 font-bold mb-2">
                                  Variables
                                </p>
                                <div className="space-y-1.5">
                                  {Object.entries(ref.variables).map(([symbol, meaning]) => (
                                    <div key={symbol} className="flex gap-3 text-xs">
                                      <code className="text-cyan-300 font-mono font-bold min-w-[60px]">
                                        {symbol}
                                      </code>
                                      <span className="text-slate-400">=</span>
                                      <span className="text-slate-300">{meaning}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Units */}
                            {ref.units && (
                              <div className="flex items-center gap-2">
                                <span className="text-[10px] uppercase tracking-widest text-yellow-400 font-bold">
                                  Unidades:
                                </span>
                                <code className="text-xs text-yellow-300 font-mono">{ref.units}</code>
                              </div>
                            )}

                            {/* Source */}
                            <div className="pt-2 border-t border-white/5">
                              <p className="text-[10px] text-slate-600">
                                Fuente: <span className="text-slate-400">{ref.source}</span>
                              </p>
                            </div>

                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* No Results */}
          {filteredReferences.length === 0 && (
            <div className="text-center py-12">
              <Search className="mx-auto text-slate-600 mb-3" size={48} />
              <p className="text-slate-400 text-sm">
                No se encontraron referencias que coincidan con tu búsqueda.
              </p>
              <p className="text-slate-600 text-xs mt-1">
                Intenta con otros términos o selecciona una categoría diferente.
              </p>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="p-4 border-t border-white/10 bg-black/20">
          <div className="flex justify-between items-center text-[10px] text-slate-600">
            <p>LiveSync Pro - Scientific Reference Library</p>
            <p>{SCIENTIFIC_REFERENCES.length} referencias científicas documentadas</p>
          </div>
        </div>

      </div>
    </div>
  );
};

// Export trigger button component
export const ScientificReferenceTrigger = ({
  onClick,
  className = ""
}: {
  onClick: () => void;
  className?: string
}) => (
  <button
    onClick={onClick}
    className={`flex items-center gap-2 px-4 py-2 bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-500/30 rounded-xl text-cyan-300 hover:text-cyan-200 transition-all ${className}`}
    title="Referencias Científicas"
  >
    <Atom size={18} />
    <span className="text-sm font-medium">Referencias Científicas</span>
  </button>
);