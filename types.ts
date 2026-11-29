
export interface AcousticAnalysis {
  maxTheoreticalSPL: number;
  maxSubSPL: number;
  /** Nivel pico (dB(A)) en el eje central a la distancia objetivo, donde se suman los arreglos L y R (el mismo que fija el margen). */
  powerAlleySPL: number;
  paRequiredSPLAt1m: number;
  lineArrayTransitionDist: number;
  
  // Updated Ground Effect Structure
  // depthDb con signo: negativo = cancelación (null), positivo = refuerzo (peak)
  groundEffect: {
    notches: { freq: number; depthDb: number; kind: 'null' | 'peak' }[];
    /** |Q| (coeficiente de reflexión de onda esférica) en el primer nulo; 1 = suelo rígido; null = sin nulo en 20 Hz–20 kHz. */
    reflectionCoeff: number | null;
    /** Altura (m) de la fuente puntual equivalente: centro acústico de la cadena (caja que apunta al oyente; ronda 4B). */
    sourceHeightM?: number;
    /** Suelo usado (groundReflection.ts): resistividad efectiva, clase Nord2000 y si es estimación. */
    ground?: {
      type: string;
      flowResistivityKPa: number | null;
      nord2000Class: string;
      estimated: boolean;
      source: string;
      /** Público: σ del suelo de debajo, que refleja por debajo de transitionHz (ronda 4B). */
      underlyingFlowResistivityKPa?: number | null;
      transitionHz?: number;
    };
  } | null;

  splayTotalCoverage: number;
  structuralWarnings: string[]; // Critical safety warnings
  
  // New Engineering Metrics
  predictedCoherence: number; // 0 to 1 score based on distance/wind
  subArrayStats: {
    rearRejectionDB: number;
    requiredSpacing: number; // Meters
    requiredDelay: number; // ms
    description: string;
  } | null;
  
  // New Acoustics
  rt60: number; // Reverberation Time
  criticalDistance: number; // Dc point
  phaseShiftAtXover: number; // Degrees
  
  // Headroom & Dynamics (NEW)
  systemHeadroom: number;
  crestFactor: number;

  // Coverage & Capacity (NEW)
  coverageDepth: number; // -6dB point
  estimatedCapacity: number; // Pax

  // New Array Fingerprint
  arrayCoupling: ArrayCouplingResult | null;
  
  // NEW: Advanced Smaart-like Data
  frequencyResponse: FrequencyPoint[];
  impulseResponse: ImpulsePoint[];
  
  // NEW: Complex Phase Data
  phaseAlignment: PhaseAlignmentResult;

  // --- EXPERT MODULES (NEW) ---
  roomModes: RoomMode[]; // solo f ≤ min(200 Hz, f_Schroeder)
  /** Resumen del análisis modal (acoustics.analyzeRoomModes); null en exterior. */
  roomModeAnalysis?: {
    schroederFrequencyHz: number;  // f_S = 2000·√(T125/V)
    analysisLimitHz: number;       // min(200, f_S)
    modalBandwidthHz: number;      // 2.2/T125
    modeCountTo200Hz: number;      // conteo exacto
    weylEstimateTo200Hz: number;   // control asintótico
  } | null;
  reflections: ImageSourceReflection[];
  wstAnalysis: WSTAnalysis;
  sti: number; // Speech Transmission Index (0-1)
  /** Supuestos y desglose del STI (IEC 60268-16:2011, método indirecto). */
  stiDetails?: {
    speechLevelDbA: number;      // nivel de la voz en el oyente (dB(A))
    backgroundNoiseDbA: number;  // ruido de fondo usado (dB(A))
    noiseIsDefault: boolean;     // true si el ruido es el valor por defecto (supuesto)
    listenerDistanceM: number;   // distancia fuente–oyente usada para q
    directToReverberant1k: number | null; // q a 1 kHz (null = campo libre)
    mtiByBand: Record<number, number>;
  };
  refraction: RefractionAnalysis;
  
  // --- PHYSICS V2 METRICS (Harry Olson / Bessel) ---
  verticalCoveragePenalty: number; // dB loss due to Line Source Directivity (Olson)
  offAxisColoration: boolean; // True if HF loss > 6dB

  // --- COUPLING ANALYSIS (NEW - Fase 3: Frequency-Dependent Coupling) ---
  lfCouplingGain: number; // Coupling gain @ 1kHz (dB)
  hfCouplingGain: number; // Coupling gain @ 8kHz (dB)
  lfCouplingEfficiency: number; // Porcentaje de eficiencia LF (0-100%)
  hfCouplingEfficiency: number; // % de eficiencia HF frente a N_ef,D = Σ D_i (cajas que apuntan al oyente; ronda 4B), informativo
  gratingLobeAnalysis: {
    hasGratingLobes: boolean;
    firstGratingLobeFreq: number;
    criticalFrequencies: number[];
    severity: 'none' | 'minor' | 'moderate' | 'severe';
    recommendation: string;
  };

  // --- BEAMFORMING ANALYSIS (NEW - Fase 1+2: Heatmap SPL) ---
  beamformingAnalysis: BeamformingAnalysis | null;

  // --- ROOM EQ CORRECTION (Indoor Only) ---
  roomEQCorrection: RoomEQCorrection | null;
}

// ... rest of the file stays exactly the same ...
// Keep existing interfaces below AcousticAnalysis (PatchLine, FohValidation, etc.)
export interface PatchLine {
  id: string;
  zone: string;
  ampId: string;
  channel: string;
  device: string;
}

export interface FohValidation {
  status: 'safe' | 'warning' | 'critical';
  matrixOutputsNeeded: number;
  matrixOutputsAvailable: number;
  messages: string[];
}

export interface EquipmentItem {
  category: string;
  item: string;
  quantity: number;
  unit: string;
  notes?: string;
}

export interface BillOfMaterials {
  audio: EquipmentItem[];
  electrical: EquipmentItem[];
  network: EquipmentItem[];
  rigging: EquipmentItem[];
  cabling: EquipmentItem[];
}

export interface LogisticsReport {
  totalWeight: number;
  totalBoxes: number;
  dspChannels: number;
  amplifiers: number;
  cabling: {
    xlrMainRuns: { count: number; length: number; type: string }[];
    xlrInterconnects: { count: number; length: number; type: string }[];
    speakerRuns: number;
  };
  crew: string[];
  powerAnalysis: {
    totalWatts: number;
    totalAmps: number;
    voltage: number;
    phase: string;
    generatorRecommend: string;
    groundWarning: boolean;
    phaseLoad: { l1: number; l2: number; l3: number; neutral: number }; // New Phase Balance
    phaseBalanced: boolean;
    powerFactorUsed: number; // New
    /** Potencia aparente S = P/cos φ (kVA) */
    apparentPowerKVA?: number;
    /** Fracción de potencia de salida usada para el consumo (1/8 música, 1/3 pesado); null = genérico */
    dutyCycle?: number | null;
    usingGenericAmp?: boolean;
    /** 3.er armónico usado (% de la corriente de fase). */
    thirdHarmonicPct?: number;
    /** 'measured' = introducido por el usuario; 'estimated' = cota superior √(1 − PF²). */
    thirdHarmonicSource?: 'measured' | 'estimated';
    /** Componente fundamental del neutro (desequilibrio), A. */
    neutralFundamentalA?: number;
    /** Componente de 3.er armónico del neutro (suma aritmética de las fases), A. */
    neutralTriplenA?: number;
  };
  riggingAnalysis: {
    weightPerMainArray: number;
    loadPerPoint: number;
    capacityPerPoint: number;
    safetyStatus: 'safe' | 'warning' | 'critical';
    safetyMargin: number; // Percentage used
    bridleDetails?: RiggingVectorResult; // NEW: Advanced Vector Math
    /** Carga de viento sobre un array principal (kg-fuerza), EN 1991-1-4: F = q·c_f·A_ref. */
    windLoadKg?: number;
    /** Área frontal de viento del array principal (m²). */
    windAreaM2?: number;
    /** 'datasheet' = ancho × alto frontal de la hoja técnica; 'fallback' = estimación conservadora por tipo. */
    windAreaSource?: 'datasheet' | 'fallback';
    /** Avisos del análisis de rigging (área de viento estimada, hipótesis de ráfaga…). */
    warnings?: string[];
    /** CdG, pickpoint, motores y carga por eslabón del array principal (ronda 5B; null sin fondo de caja). */
    arrayMechanics?: import('./utils/physics/rigging').ArrayMechanicsResult | null;
  };
  electricalAnalysis: {
    cableResistance: number;
    voltageDropPct: number;
    effectiveDampingFactor: number; // The critical "muddy bass" metric
    status: 'excellent' | 'good' | 'poor' | 'critical';
    advice: string; // Specific recommendation
  };
  // NEW: Dynamics
  powerDynamics: ElectricalDynamics; 
  
  networkAnalysis: {
    bandwidthMbps: number;
    linkStatus: '100Mbps OK' | '1Gbps Required' | 'Critical';
    description: string;
  };
  fohValidation: FohValidation; // NEW
  powerRequirements: string;
  patchList: PatchLine[]; // New: Automated IO List
  electricalDistribution?: any; // Professional electrical distribution plan (breakers, protections, inrush)
  billOfMaterials?: BillOfMaterials; // NEW: Complete equipment list
}

export interface DriftAnalysis {
  soundSpeedCheck: number;
  soundSpeedShow: number;
  deltaSpeed: number;
  critical: boolean;
  tonalDrift: number; // New: dB difference at HF
  towers: {
    id: string;
    originalDelay: number;
    driftMs: number; // How many ms the signal will be late/early
    newDelayRequired: number;
  }[];
}

/**
 * Alineación sub↔main en un oyente de referencia con geometría real
 * (utils/physics/alignment.ts → calculateSubMainAlignment).
 */
export interface SubMainAlignment {
  /** Distancia horizontal del oyente de referencia a la línea de PA (m). */
  referenceDistanceM: number;
  /** 'foh' = posición de FOH; 'two_thirds_depth' = 2/3 de la profundidad de audiencia. */
  referenceSource: 'foh' | 'two_thirds_depth';
  /** Altura de oído usada (m). */
  listenerHeightM: number;
  /** |P_main − L| (m). */
  mainPathM: number;
  /** |P_sub − L| (m). */
  subPathM: number;
  /** Δt = (|P_main − L| − |P_sub − L|)/c en ms. > 0: el sub llega antes. */
  arrivalDifferenceMs: number;
  /** Delay a aplicar a los subs (ms, ≥ 0). */
  subDelayMs: number;
  /** Delay a aplicar al main (ms, ≥ 0) cuando el main llega antes. */
  mainDelayMs: number;
  /** Frecuencia de crossover evaluada (Hz). */
  crossoverFreq: number;
  /** Fase relativa LP−HP del filtro en fc (°). */
  filterPhaseDeg: number;
  /** Fase relativa en fc sin ningún delay aplicado, [0, 360) (°). */
  uncompensatedPhaseDeg: number;
  /** Suma en fc sin delay: 10·log10(2 + 2·cos φ) (dB respecto a una fuente). */
  uncompensatedSummationDb: number;
  /** Polaridad del sub recomendada junto con el delay. */
  polarityInvert: boolean;
  /** Fase residual en fc tras aplicar delay y polaridad recomendados (°). */
  residualPhaseDeg: number;
  /** Suma residual en fc tras compensar (dB respecto a una fuente). */
  residualSummationDb: number;
}

export interface CalculationResult {
  soundSpeed: number;
  localTemp: number;

  /** Delay de los subs (ms) = subMainAlignment.subDelayMs. */
  subAlignmentDelay: number;
  /** Polaridad del sub que acompaña a subAlignmentDelay (fase del filtro en fc). */
  subPolarityInvert: boolean;
  /** Detalle geométrico de la alineación sub↔main (opcional por compatibilidad). */
  subMainAlignment?: SubMainAlignment;
  /** Avisos de modelos de altavoz no encontrados o resueltos por alias (también en structuralWarnings). */
  modelWarnings?: string[];

  acousticAnalysis: AcousticAnalysis;
  logistics: LogisticsReport;
  driftAnalysis: DriftAnalysis | null;

  towers: {
    id: string;
    delayTime: number;
    distanceMeters: number;
    slantDistanceMeters: number; // NEW: Actual hypotenuse distance
    /**
     * LAeq predicho (dB(A)) de la fuente sola en su zona, a plena potencia y sin trim (ronda 4B,
     * MED-3): torres en el punto de referencia del delay/trim, front fill a 3 m; splEngine por
     * bandas ponderado A − 12 dB de cresta, la base del objetivo. 0 en la fila del Main PA.
     */
    splAtTarget: number;
    /** Trim recomendado (dB) = L_main(ref) + Δ − L_tower(ref) (alignment.calculateTowerGainTrim). */
    gainTrim: number;
    /** Punto y niveles usados para el trim (opcional por compatibilidad). */
    gainTrimReference?: {
      /** Profundidad del punto de referencia (m desde la línea de escenario). */
      depthM: number;
      /** LAeq del main en el punto, a plena potencia (dB(A), por bandas; ronda 5A). */
      mainLevelDb: number;
      /** LAeq de la torre sin trim en el punto, a plena potencia (dB(A), por bandas; ronda 5A). */
      towerLevelDb: number;
      /** Δ aplicado (dB): +3 dentro de la ventana de Haas, 0 fuera. */
      levelOffsetDb: number;
    };
    /** splAtTarget < objetivo (dB(A) LEQ): la fuente sola no alcanza el objetivo en su zona. */
    headroomWarning: boolean;
    atmosphericLoss: { [freq: number]: number };
  }[];
}

export enum Tab {
  BASIC = 'BASIC',
  ADVANCED = 'ADVANCED',
  VENUE = 'VENUE'
}

// --- DIRECTORY TYPES ---
export type BusinessModel = 'Venta' | 'Alquiler' | 'Producción' | 'Servicio Integral';
export type Specialty = 'Main PA' | 'Infraestructura' | 'Red y Seguridad' | 'Rigging' | 'Electricidad' | 'Dante/AVB' | 'Sub Array' | 'FOH' | 'Line Array';

export interface Provider {
  id: string;
  name: string;
  models: BusinessModel[];
  specialties: Specialty[];
  email: string;
  phone: string;
  location?: string;
  description?: string;
  website?: string; // New
  whatsapp?: string; // New
  tier?: 'standard' | 'pro'; // New
}
// Add missing types that might be relied upon by other files but weren't in the snippet
export interface SpeakerModel {
  /** Id estable del catálogo (`marca.modelo`, p. ej. "l-acoustics.k2"). No cambia aunque cambie `name`. */
  id?: string;
  name: string;
  category: 'top' | 'sub';
  type: 'line_array_large' | 'line_array_medium' | 'line_array_compact' | 'point_source_single' | 'subwoofer';
  spl: number;
  weight: number;
  verticalDispersion: number; 
  impedance?: number; 
  driverSizeInches?: number; 
  elementHeight?: number;
  voiceCoilDiameter?: number;
  /**
   * Dimensiones exteriores publicadas por el fabricante (mm). `heightFront` es la
   * altura de la cara frontal (las cajas de line array son trapezoidales). Solo se
   * rellena con el dato de la hoja técnica; `source` cita el documento. Se usa para
   * el área frontal de viento (EN 1991-1-4, A_ref = ancho × alto frontal).
   */
  dimensionsMm?: { width: number; heightFront: number; depth?: number; source: string };
  /**
   * Espacio de referencia del `spl` de la hoja de datos: 'full-space' (4π) o
   * 'half-space' (2π, sobre el suelo). Si falta: semiespacio para subgraves y
   * campo libre para el resto (supuesto, subwoofer/subwooferPhysics.ts).
   */
  splReferenceSpace?: 'full-space' | 'half-space';
}

export interface SpeakerBrand {
  [key: string]: SpeakerModel[];
}

export interface DelayTower {
  id: string;
  distance: number;
  distanceUnit: 'm' | 'ft';
  height: number;
  model: string;
  boxCount: number;
  count: number;
  width: number;
  level?: number; // Gain adjustment in dB (optional)
}

export interface RoomDimensions {
  length: number;
  width: number;
  height: number;
  wallMaterial: 'concrete' | 'drywall' | 'curtain' | 'brick' | 'wood';
  ceilingMaterial: 'concrete' | 'acoustic_tile' | 'wood' | 'metal';
  floorMaterial: 'concrete' | 'carpet' | 'wood' | 'tile';

  // RT60 Measured in Field (optional override)
  useFieldMeasuredRT60?: boolean;
  fieldRT60?: number; // @ 1kHz in seconds

  // Advanced: RT60 by octave bands (optional)
  fieldRT60Bands?: {
    '125Hz'?: number;
    '250Hz'?: number;
    '500Hz'?: number;
    '1kHz'?: number;
    '2kHz'?: number;
    '4kHz'?: number;
    '8kHz'?: number;
  };
}

export interface NetworkConfig {
  protocol: 'dante' | 'avb' | 'milan' | 'analog';
  sampleRate: 48000 | 96000;
  bitDepth: 24 | 32;
  channelCount: number;
  redundancy: boolean;
}

export interface FohConfig {
  consoleModel: string;
  consoleQuantity: number;
  consoleMode: 'Main Only' | 'Main + Backup' | 'FOH + Monitors' | 'Split (A/B)' | 'Broadcast Feed';
  driveProcessor: string;
  snakeType: 'analog_copper' | 'digital_fiber' | 'digital_cat6' | 'mixed';
  fohInfrastructure: string;
  notes: string;
}

export interface MonitorConfig {
  wedges: {
    enabled: boolean;
    model: string;
    count: number;
    mixes: number;
  };
  sidefills: {
    enabled: boolean;
    model: string;
    count: number; 
  };
  iems: {
    enabled: boolean;
    count: number; 
    type: 'stereo' | 'mono';
  };
}

export interface BridleConfig {
  enabled: boolean;
  beamSpan: number; 
  legLength: number; 
  safetyFactor: 5 | 7 | 10; 
  dynamicFactor: 1.25 | 1.5; 
}

export interface RiggingVectorResult {
  bridleAngle: number; 
  legTension: number; 
  verticalLoad: number; 
  horizontalLoad: number; 
  apexHeight: number; 
  safetyStatus: 'safe' | 'warning' | 'critical';
  alerts: string[];
  windLoadKg: number;
  dynamicTotalLoad: number;
  /** Tensión de la pata de sotavento (kg); ≤ 0 → pata floja. */
  leewardLegTension?: number;
  /** Presión dinámica q = ½ρv² usada (Pa), EN 1991-1-4 ec. 4.10 con v = velocidad introducida. */
  windPressurePa?: number;
  /** Coeficiente de fuerza c_f usado (EN 1991-1-4). */
  windForceCoefficient?: number;
  /** Área de referencia A_ref (m²) usada para el viento. */
  windAreaM2?: number;
  /** Carga de rotura mínima exigida a cada pata: T × factor de seguridad del bridle (kg). */
  requiredBreakingStrength?: number;
  /** Factor de seguridad real del componente recomendado: MBS / T. */
  achievedSafetyFactor?: number;
  recommendedComponent?: string;
}

export type StageLayout = 'proscenium' | 'arena_360' | 'circular' | 'thrust' | 'traverse';

import type { ConfigChangeSet } from './shared/schema/types';

export interface AppState {
  temperature: number;
  showtimeTemperature: number;
  humidity: number;
  altitude: number;
  altitudeUnit: 'm' | 'ft';
  distanceUnit: 'm' | 'ft';
  tempAtAltitude: boolean;
  /** Velocidad MEDIA del viento (m/s): corrige el tiempo de vuelo del sonido (retardos, torres) y los avisos de refracción. */
  windSpeed: number;
  /**
   * Ráfaga de DISEÑO (m/s) a la altura del array: carga de viento del rigging (EN 1991-1-4) y límites operativos. 0 o ausente = sin
   * dato (se usa `windSpeed`, como antes). La ráfaga efectiva nunca es menor que la media (`designWindGustMs`).
   */
  windGustMs?: number;
  /**
   * Dirección HACIA la que sopla el viento, relativa al escenario (°): horario en
   * planta desde el eje escenario→público. 0 = hacia el público, 90 = hacia +x
   * (derecha mirando desde el escenario), 180 = hacia el escenario. Ver
   * atmospheric.ts (windVectorStage). En interior el viento no se aplica.
   */
  windDirection: number;
  /**
   * Azimut geográfico del escenario (°, horario desde el norte): rumbo hacia el
   * que apunta el PA (del escenario al público). Convierte el rumbo meteorológico
   * de la API de clima a `windDirection`. Por defecto 0 (PA hacia el norte, supuesto).
   */
  stageAzimuthDeg?: number;
  /** Rumbo meteorológico DESDE el que sopla el viento (°, norte = 0), si vino de la API. */
  windFromBearingDeg?: number;
  venueType: 'outdoor' | 'indoor' | 'semi-outdoor';
  stageLayout: StageLayout; 
  groundType: 'grass' | 'grass-compacted' | 'concrete' | 'crowd' | 'sand' | 'wood' | 'carpet';
  roomDimensions?: RoomDimensions;
  expectedAttendees?: number; // User-defined expected number of attendees (overrides calculated capacity)
  venueOccupancy: number; // Percentage 0-100 of venue occupancy for acoustic correction
  /**
   * Ruido de fondo en la zona de público, dB(A) (dato para el STI, IEC 60268-16).
   * Opcional: si falta se usa DEFAULT_BACKGROUND_NOISE_DBA (acoustics.ts),
   * 35 dB(A) en interior y 45 dB(A) en exterior/carpa (supuesto editable).
   */
  backgroundNoiseDbA?: number;
  mainPASetup: 'stereo' | 'mono';
  paModel: string;
  paHeight: number;
  stageWidth: number;
  paBoxCount: number;
  speakerCableGauge: 4 | 8 | 10 | 12 | 14 | 16; 
  cableLengthMeters: number; 
  subModel: string;
  subBoxCount: number;
  subArrayMode: 'omni' | 'cardioid' | 'end-fire';
  // Profundidad de los subs por DELANTE de la línea del PA, en metros hacia el
  // público (convención única F2.6: positivo = más cerca de la audiencia).
  // Un punto de audiencia a targetDistance queda a (targetDistance − subDistance)
  // de los subs. appStateAdapter, heatmapEngine y splEngine ya lo usan así.
  subDistance: number;
  crossoverFreq: number;
  crossoverFilterType: 'LR24' | 'BW24' | 'LR48' | 'BW18' | 'BW12'; 
  splayAngles: string;
  frontFill: {
    enabled: boolean;
    model: string;
    count: number;
    spacing: number;
  };
  outFill: {
    enabled: boolean;
    model: string;
    count: number; 
  };
  monitorConfig: MonitorConfig;
  targetSPL: number;
  targetDistance: number;
  fohDistance: number;
  precedenceMs: number; 
  riggingCapPerPoint: number; 
  riggingPointsPerArray: 1 | 2;
  /** Puntos delantero y trasero del bumper (m detrás de la bisagra frontal de la caja 1), si se conocen (ronda 5B). */
  bumperPickPointsM?: { front: number; rear: number };
  bridleConfig?: BridleConfig;
  powerVoltage: number;
  powerPhase: 'single' | 'three';
  powerGroundCheck: boolean;
  ampTopology: 'modern_pfc' | 'legacy_ab' | 'modern_d';
  amplifierBrand: string | null;
  amplifierModel: string | null;
  amplifierMode: 'legacy_pfc' | 'modern_pfc' | 'modern_d';
  /** Perfil de carga para el consumo de red: 'music' = 1/8 potencia (IEC 60065 §4.2.4), 'heavy' = 1/3. Por defecto 'music'. */
  ampDutyProfile?: 'music' | 'heavy';
  /**
   * 3.er armónico de la corriente de fase de la carga (%), medido con un analizador de
   * red o tomado de la hoja del fabricante. Sin dato se usa la cota √(1 − PF²).
   * Se usa para el neutro y el feeder (IEC 60364-5-52 Anexo E).
   */
  thirdHarmonicPct?: number;
  networkConfig: NetworkConfig; 
  fohConfig: FohConfig;
  towers: DelayTower[];
  beamformingConfig?: BeamformingConfig; // NEW - Fase 1+2: Configuración de beamforming
  /**
   * Historial de cambios aplicados con el asistente de configuración (últimos MAX_CHANGE_SETS): permite deshacer.
   * Es metadato del proyecto: no es entrada del motor y no se envía a la IA como contexto.
   */
  configHistory?: ConfigChangeSet[];
}

export interface Project {
  id: string;
  name: string;
  client?: string;
  createdAt: number;
  lastModified: number;
  data: AppState;
  team_id?: string;
  user_id?: string;
}

export interface UserProfile {
  id: string;
  email: string;
  name?: string | null;
  avatar_url?: string | null;
  /** Estado efectivo calculado por el servidor (incluye vencimiento y herencia de equipo). */
  subscription_status: 'active' | 'expired' | 'partner' | 'trial' | 'past_due' | 'cancelled';
  subscription_tier?: 'standard' | 'corporate';
  subscription_end_date?: string | null;
  payment_method?: 'stripe' | 'paypal_legacy' | 'manual' | 'license' | 'none' | string;
  cancel_at_period_end?: boolean;
  /** Nombre comercial del plan de Stripe (lo resuelve el servidor a partir del precio). */
  plan_name?: string | null;
  /** true si existe un cliente de Stripe (habilita el portal de facturación). */
  has_stripe_customer?: boolean;
  /** Acceso a la app decidido por el servidor. */
  has_access?: boolean;
  inherited_from_team?: boolean;
  is_admin?: boolean;
  // Equipo
  team_id?: string | null;
  role?: 'owner' | 'member';
  /** Nombre del equipo y código de invitación (este último solo para el dueño). */
  team_name?: string | null;
  team_join_code?: string | null;
  team_max_members?: number;
  /** Plan efectivo y funciones habilitadas, decididos por el servidor (docs/ESTRATEGIA_CRECIMIENTO.md §10). */
  plan?: PlanId;
  features?: PlanFeatures;
}

export type PlanId = 'free' | 'core' | 'partner' | 'corporate';

export interface PlanFeatures {
  /** Proyectos propios permitidos en la nube (3 en Gratis); null = sin límite comercial. */
  cloud_projects_limit: number | null;
  own_projects: number;
  export_cad: boolean;
  export_clean_pdf: boolean;
  full_band_maps: boolean;
  ai: 'full' | 'trial';
  /** Preguntas de bienvenida al Ingeniero IA que le quedan al plan Gratis (0..3). */
  ai_trial_remaining: number;
  teams: boolean;
}

/** Oferta de lanzamiento activa (GET /api/public/promo), o null. */
export interface LaunchPromo {
  code: string;
  percent: number;
  ends_at: string | null;
}

export interface ArrayCouplingResult {
    score: number; 
    issues: string[];
    segmentMap: { index: number; angle: number; status: 'optimal' | 'gap' | 'overlap' }[];
    recommendation: string;
}

export interface FrequencyPoint {
    freq: number;
    mainMag: number; 
    airLoss: number; 
    distanceLoss: number; 
}

export interface ImpulsePoint {
    timeMs: number;
    mainEnergy: number;
    subEnergy: number;
    delayEnergy: number; 
}

export interface PhaseAlignmentResult {
  phaseDelta: number;
  timeOffset: number;
  summationDB: number;
  polarityInvert: boolean;
  warning?: string;
  filterGroupDelay: number;
  recommendedSubDelay: number; // Recommended delay for subs in ms
  recommendedPolarity: 'normal' | 'inverted'; // Recommended polarity
}

export interface RoomMode {
  freq: number;
  type: 'Axial' | 'Tangential' | 'Oblique';
  axis: string; 
  dangerLevel: number; 
}

export interface ImageSourceReflection {
  surface: 'Ceiling' | 'Left Wall' | 'Right Wall' | 'Rear Wall';
  delayMs: number;
  attenuationDb: number;
  combFilterFreq: number; 
  intelligibilityImpact: 'Low' | 'Medium' | 'High';
}

export interface WSTAnalysis {
  maxCouplingFreq: number; 
  gratingLobeFreq: number; 
  isWSTCompliant: boolean;
  activeLengthMeters: number;
  nearFieldLimit: number; 
}

export interface RefractionAnalysis {
  gradientType: 'Normal' | 'Inversion' | 'Neutral';
  curvatureRadiusKm: number;
  effectDescription: string;
  shadowZoneStart?: number;
}

export interface EQPoint {
  frequency: number;      // Hz
  gain: number;          // dB (negativo = cut)
  filterType: 'Bell' | 'HPF' | 'LPF' | 'Notch' | 'High Shelf' | 'Low Shelf';
  Q?: number;            // Factor de calidad (para Bell y Notch)
  slope?: number;        // dB/oct para filtros HPF/LPF
  reason: string;        // "Modo axial 63Hz", "RT60 alto en graves", etc.
  priority: 'Critical' | 'Important' | 'Optional';
}

export interface RoomEQCorrection {
  points: EQPoint[];
  frequencyResponse: { freq: number; db: number }[]; // Para graficar
  overallStrategy: string;
  severity:
    | 'Sala "Muerta" (Anecoica)'
    | 'Sala Ideal / Controlada'
    | 'Sala Aceptable (Viva)'
    | 'Sala Problemática'
    | 'Sala Muy Problemática'
    | 'Catedral / Caverna (Ininteligible)'
    | 'Problemas Menores' // Deprecated, mantener por compatibilidad
    | 'Problemas Moderados'; // Deprecated, mantener por compatibilidad
  recommendations: string[];
  /**
   * @deprecated Ya no se calcula (auditoría física 2026-10, MED): el EQ no cambia D/R ni
   * el STI de IEC 60268-16. Se conserva el tipo para leer proyectos antiguos; generateRoomEQCorrection
   * nunca lo rellena, así que la sección del PDF que lo usa no se dibuja.
   */
  stiImprovement?: { before: number; after: number; percentImprovement: number };
}

export interface ElectricalDynamics {
  powerCompressionDB: number;
  voiceCoilTemp: number;
  inrushCurrentAmps: number;
  continuousCurrentAmps: number;
}

// ========================================================================
// BEAMFORMING & HEATMAP TYPES (Fase 1+2)
// ========================================================================

/**
 * Punto 3D en el espacio para cálculos de beamforming.
 * CONVENCIÓN ÚNICA DE EJES (F1.7a): la misma que timeAlignment/subwoofer/
 * unifiedAnalysis — {x: ancho, y: profundidad, z: altura}.
 */
export interface BeamformingPoint {
  x: number;  // Ancho: distancia horizontal desde el centro del escenario (m)
  y: number;  // Profundidad: distancia desde la línea de escenario, + hacia el público (m)
  z: number;  // Altura desde el suelo (m)
}

/**
 * Elemento individual del array (caja) con su posición y orientación
 */
export interface ArrayElement {
  index: number;                    // Índice del elemento (0-based)
  position: BeamformingPoint;       // Posición 3D del centro acústico
  splayAngle: number;               // Ángulo de splay en grados (0 = horizontal)
  delay: number;                    // Delay electrónico en ms
  gain: number;                     // Nivel relativo en dB (0 = nominal)
  model: string;                    // Modelo del altavoz
  verticalDispersion: number;       // Dispersión vertical nominal (grados)
  horizontalDispersion: number;     // Dispersión horizontal nominal (grados)
  nominalSPL: number;               // SPL nominal @ 1m (dB) - NUEVO
  /** Altura de la cara de la caja h (m) para la directividad vertical (sinc de la línea). Por defecto 0.3 m. */
  elementHeight?: number;
  /** Frecuencia de control de patrón horizontal (Hz): por debajo la cobertura se ensancha ∝ 1/f (Keele 1975). */
  horizontalControlHz?: number;
  /** Agrupación física: 'pa-L', 'pa-R', 'pa-C', 'tower-<i>-<j>' (torre i, posición j). */
  group?: string;
}

/**
 * Grid de puntos para análisis de cobertura
 */
export interface BeamformingGrid {
  xMin: number;       // Mínimo X (m)
  xMax: number;       // Máximo X (m)
  yMin: number;       // Mínimo Y (altura, m)
  yMax: number;       // Máximo Y (altura, m)
  zMin: number;       // Mínimo Z (profundidad, m)
  zMax: number;       // Máximo Z (profundidad, m)
  xResolution: number; // Número de puntos en X
  yResolution: number; // Número de puntos en Y
  zResolution: number; // Número de puntos en Z (típicamente 1 para 2D)
}

/**
 * Resultado del cálculo de beamforming en un punto específico
 */
export interface BeamformingPointResult {
  position: BeamformingPoint;
  spl: number;          // SPL total en dB
  phase: number;        // Fase resultante en grados
  magnitude: number;    // Magnitud de presión compleja
  contributors: {       // Contribución de cada elemento
    elementIndex: number;
    pressure: number;
    phase: number;
    distance: number;
  }[];
  /** Coherencia de fase |Σ e^{jφ}|/N de los contribuidores, precalculada al enviar el resultado a la
   *  interfaz (utils/physicsTasks.ts: compactForTransfer vacía entonces `contributors`). */
  phaseCoherence?: number;
}

/**
 * Mapa de calor completo para una frecuencia
 */
export interface HeatmapData {
  frequency: number;                          // Frecuencia de análisis (Hz)
  grid: BeamformingGrid;                      // Definición del grid
  points: BeamformingPointResult[];           // Resultados por punto
  splMatrix: number[][];                      // Matriz [x][y] de SPL para visualización
  minSPL: number;                             // SPL mínimo en el grid
  maxSPL: number;                             // SPL máximo en el grid
  avgSPL: number;                             // SPL promedio
  coverage6dB: number;                        // Porcentaje del área con >targetSPL-6dB (o bandTargetSPL−6 en mapas por banda)
  gratingLobeLocations?: BeamformingPoint[];  // Ubicación de grating lobes detectados
  /**
   * 'band_leq': nivel LEQ por banda de 1/3 de octava (suma compleja en subfrecuencias,
   * promedio en potencia, − factor de cresta − 10·log10 N_b; bandHeatmap.ts).
   * Ausente o 'peak_single_frequency': suma coherente del pico de catálogo a una frecuencia.
   */
  levelType?: 'band_leq' | 'peak_single_frequency';
  /**
   * Objetivo por banda (dB, nivel de banda sin ponderar); referencia de coverage6dB en mapas por banda.
   * 'A' (por defecto desde la ronda 4B): targetSPL − 10·log10 Σ_b 10^(A_b/10) = targetSPL − 11.88 dB
   * con 25 bandas; 'Z': targetSPL − 10·log10(spectrumBands).
   */
  bandTargetSPL?: number;
  /** Ponderación del objetivo de banda ancha del que sale bandTargetSPL. */
  bandTargetWeighting?: 'A' | 'Z';
  /** Factor de cresta restado al SPL de pico de catálogo (dB). */
  crestFactorDb?: number;
  /** Bandas de 1/3 de octava del espectro rosa de referencia. */
  spectrumBands?: number;
  /** Subfrecuencias (Hz) promediadas en potencia dentro de la banda. */
  subFrequencies?: number[];
}

/**
 * Resultado completo del análisis de beamforming
 */
export interface BeamformingAnalysis {
  enabled: boolean;                  // Si el análisis está habilitado
  elements: ArrayElement[];          // Elementos del array
  heatmaps: HeatmapData[];          // Heatmaps por frecuencia
  frequencies: number[];             // Frecuencias analizadas [1k, 2k, 4k, 8k, 16k]
  targetSPL: number;                // SPL objetivo (dB)
  computeTimeMs: number;            // Tiempo de cómputo en ms
  warnings: string[];               // Alertas de cobertura
}

/**
 * Configuración para el motor de beamforming
 */
export interface BeamformingConfig {
  enabled: boolean;                 // Activar/desactivar cálculo completo
  gridResolution: 'low' | 'medium' | 'high' | 'ultra'; // Resolución del grid
  frequencies: number[];            // Frecuencias a analizar
  includeGratingLobes: boolean;     // Detectar ubicación de grating lobes
  useWebWorker: boolean;            // Usar Web Worker para performance
}