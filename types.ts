

export interface SpeakerModel {
  name: string;
  category: 'top' | 'sub';
  type: 'line_array_large' | 'line_array_medium' | 'line_array_compact' | 'point_source_single' | 'subwoofer';
  spl: number;
  weight: number;
  verticalDispersion: number; // Nominal vertical dispersion in degrees
  impedance?: number; // Ohms (Default 8 or 4)
}

export interface SpeakerBrand {
  [key: string]: SpeakerModel[];
}

export interface DelayTower {
  id: string;
  distance: number;
  distanceUnit: 'm' | 'ft';
  height: number; // New: Elevation difference relative to Main PA
  model: string;
  boxCount: number;
  count: number;
  width: number;
}

export interface RoomDimensions {
  length: number;
  width: number;
  height: number;
  wallMaterial: 'concrete' | 'drywall' | 'curtain' | 'brick' | 'wood';
  ceilingMaterial: 'concrete' | 'acoustic_tile' | 'wood' | 'metal';
  floorMaterial: 'concrete' | 'carpet' | 'wood' | 'tile';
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
    count: number; // Total boxes (L+R)
  };
  iems: {
    enabled: boolean;
    count: number; // Number of systems/packs
    type: 'stereo' | 'mono';
  };
}

export type StageLayout = 'proscenium' | 'arena_360' | 'circular' | 'thrust' | 'traverse';

export interface AppState {
  // Environmental
  temperature: number;
  showtimeTemperature: number; // New: For drift calculation
  humidity: number;
  altitude: number;
  altitudeUnit: 'm' | 'ft';
  tempAtAltitude: boolean;
  windSpeed: number;
  windDirection: number;
  
  // Venue
  venueType: 'outdoor' | 'indoor' | 'semi-outdoor';
  stageLayout: StageLayout; // NEW: Stage Configuration
  groundType: 'grass' | 'concrete' | 'crowd' | 'sand' | 'wood' | 'carpet';
  roomDimensions?: RoomDimensions; // New for RT60
  
  // System Main
  mainPASetup: 'stereo' | 'mono';
  paModel: string;
  paHeight: number;
  stageWidth: number;
  paBoxCount: number;
  speakerCableGauge: 4 | 8 | 10 | 12 | 14 | 16; // AWG Updated
  cableLengthMeters: number; // NEW: Critical for damping factor
  
  // Subwoofers
  subModel: string;
  subBoxCount: number;
  subArrayMode: 'omni' | 'cardioid' | 'end-fire'; // NEW: Array Topology
  subDistance: number;
  crossoverFreq: number;
  crossoverFilterType: 'LR24' | 'BW24' | 'LR48' | 'BW12'; // New DSP Filter Type
  splayAngles: string;
  
  // Fills (NEW)
  frontFill: {
    enabled: boolean;
    model: string;
    count: number;
    spacing: number;
  };
  outFill: {
    enabled: boolean;
    model: string;
    count: number; // Per side
  };

  // Monitors (NEW)
  monitorConfig: MonitorConfig;

  // Targets & Calibration
  targetSPL: number;
  targetDistance: number;
  fohDistance: number;
  precedenceMs: number; // HAAS EFFECT OFFSET
  
  // Infrastructure & Safety (NEW)
  riggingCapPerPoint: number; // SWL in kg
  riggingPointsPerArray: 1 | 2;
  powerVoltage: number; // 110, 120, 208, 220, 230, 240
  powerPhase: 'single' | 'three';
  powerGroundCheck: boolean;
  ampTopology: 'modern_pfc' | 'legacy_ab'; // New: Affects Power Factor
  networkConfig: NetworkConfig; // New: Digital Audio
  fohConfig: FohConfig; // NEW: Control Requirements

  // Delay Towers
  towers: DelayTower[];
}

// --- NEW PROJECT STRUCTURE ---
export interface Project {
  id: string;
  name: string;
  client?: string;
  createdAt: number;
  lastModified: number;
  data: AppState;
  team_id?: string; // New: Supports Corporate/Team projects
}

export interface UserProfile {
  id: string;
  email: string;
  subscription_status: 'active' | 'expired' | 'partner' | 'trial';
  subscription_tier?: 'standard' | 'corporate'; // New: Defines feature set level
  team_id?: string | null; // New: Links user to a corporate team
  role?: 'owner' | 'member' | 'admin'; // New: Permissions
}

export interface ArrayCouplingResult {
    score: number; // 0-100
    issues: string[];
    segmentMap: { index: number; angle: number; status: 'optimal' | 'gap' | 'overlap' }[];
    recommendation: string;
}

export interface FrequencyPoint {
    freq: number;
    mainMag: number; // dB at target
    airLoss: number; // dB lost to air
    distanceLoss: number; // dB lost to distance
}

export interface ImpulsePoint {
    timeMs: number;
    mainEnergy: number;
    subEnergy: number;
    delayEnergy: number; // For the first delay tower
}

export interface AcousticAnalysis {
  maxTheoreticalSPL: number;
  maxSubSPL: number;
  powerAlleySPL: number;
  paRequiredSPLAt1m: number;
  lineArrayTransitionDist: number;
  
  // Updated Ground Effect Structure
  groundEffect: {
    notches: { freq: number; depth: number }[];
    reflectionCoeff: number;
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
}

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
  };
  riggingAnalysis: {
    weightPerMainArray: number;
    loadPerPoint: number;
    capacityPerPoint: number;
    safetyStatus: 'safe' | 'warning' | 'critical';
    safetyMargin: number; // Percentage used
  };
  electricalAnalysis: {
    cableResistance: number;
    voltageDropPct: number;
    effectiveDampingFactor: number; // The critical "muddy bass" metric
    status: 'excellent' | 'good' | 'poor' | 'critical';
    advice: string; // Specific recommendation
  };
  networkAnalysis: {
    bandwidthMbps: number;
    linkStatus: '100Mbps OK' | '1Gbps Required' | 'Critical';
    description: string;
  };
  fohValidation: FohValidation; // NEW
  powerRequirements: string;
  patchList: PatchLine[]; // New: Automated IO List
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

export interface CalculationResult {
  soundSpeed: number;
  localTemp: number;
  
  subAlignmentDelay: number;
  subPolarityInvert: boolean; // NEW: Phase Warning
  
  acousticAnalysis: AcousticAnalysis;
  logistics: LogisticsReport;
  driftAnalysis: DriftAnalysis | null;

  towers: {
    id: string;
    delayTime: number;
    distanceMeters: number;
    slantDistanceMeters: number; // NEW: Actual hypotenuse distance
    splAtTarget: number;
    gainTrim: number; // NEW: Level Alignment (Gain Shading)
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