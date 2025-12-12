// types.ts
//

export interface AcousticAnalysis {
  maxTheoreticalSPL: number;
  maxSubSPL: number;
  powerAlleySPL: number;
  paRequiredSPLAt1m: number;
  lineArrayTransitionDist: number;
  
  groundEffect: {
    notches: { freq: number; depth: number }[];
    reflectionCoeff: number;
  } | null;

  splayTotalCoverage: number;
  structuralWarnings: string[]; 
  
  predictedCoherence: number; 
  subArrayStats: {
    rearRejectionDB: number;
    requiredSpacing: number; 
    requiredDelay: number; 
    description: string;
  } | null;
  
  rt60: number; 
  criticalDistance: number; 
  phaseShiftAtXover: number; 

  systemHeadroom: number;
  crestFactor: number;

  coverageDepth: number; 
  estimatedCapacity: number; 

  arrayCoupling: ArrayCouplingResult | null;
  
  frequencyResponse: FrequencyPoint[];
  impulseResponse: ImpulsePoint[];
  
  phaseAlignment: PhaseAlignmentResult;

  roomModes: RoomMode[];
  reflections: ImageSourceReflection[];
  wstAnalysis: WSTAnalysis;
  sti: number; 
  refraction: RefractionAnalysis;
  
  verticalCoveragePenalty: number; 
  offAxisColoration: boolean; 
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
    phaseLoad: { l1: number; l2: number; l3: number; neutral: number };
    phaseBalanced: boolean;
    powerFactorUsed: number;
  };
  riggingAnalysis: {
    weightPerMainArray: number;
    loadPerPoint: number;
    capacityPerPoint: number;
    safetyStatus: 'safe' | 'warning' | 'critical';
    safetyMargin: number; 
    bridleDetails?: RiggingVectorResult; 
  };
  electricalAnalysis: {
    cableResistance: number;
    voltageDropPct: number;
    effectiveDampingFactor: number; 
    status: 'excellent' | 'good' | 'poor' | 'critical';
    advice: string; 
  };
  powerDynamics: ElectricalDynamics; 
  
  networkAnalysis: {
    bandwidthMbps: number;
    linkStatus: '100Mbps OK' | '1Gbps Required' | 'Critical';
    description: string;
  };
  fohValidation: FohValidation; 
  powerRequirements: string;
  patchList: PatchLine[]; 
}

export interface DriftAnalysis {
  soundSpeedCheck: number;
  soundSpeedShow: number;
  deltaSpeed: number;
  critical: boolean;
  tonalDrift: number; 
  towers: {
    id: string;
    originalDelay: number;
    driftMs: number; 
    newDelayRequired: number;
  }[];
}

export interface CalculationResult {
  soundSpeed: number;
  localTemp: number;
  
  subAlignmentDelay: number;
  subPolarityInvert: boolean; 
  
  acousticAnalysis: AcousticAnalysis;
  logistics: LogisticsReport;
  driftAnalysis: DriftAnalysis | null;

  towers: {
    id: string;
    delayTime: number;
    distanceMeters: number;
    slantDistanceMeters: number; 
    splAtTarget: number;
    gainTrim: number; 
    headroomWarning: boolean;
    atmosphericLoss: { [freq: number]: number };
  }[];
}

export enum Tab {
  BASIC = 'BASIC',
  ADVANCED = 'ADVANCED',
  VENUE = 'VENUE'
}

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
  website?: string; 
  whatsapp?: string; 
  tier?: 'standard' | 'pro'; 
}

export interface SpeakerModel {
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
}

export type StageLayout = 'proscenium' | 'arena_360' | 'circular' | 'thrust' | 'traverse';

export interface AppState {
  temperature: number;
  showtimeTemperature: number; 
  humidity: number;
  altitude: number;
  altitudeUnit: 'm' | 'ft';
  tempAtAltitude: boolean;
  windSpeed: number;
  windDirection: number;
  venueType: 'outdoor' | 'indoor' | 'semi-outdoor';
  stageLayout: StageLayout; 
  groundType: 'grass' | 'concrete' | 'crowd' | 'sand' | 'wood' | 'carpet';
  roomDimensions?: RoomDimensions; 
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
  bridleConfig?: BridleConfig; 
  powerVoltage: number; 
  powerPhase: 'single' | 'three';
  powerGroundCheck: boolean;
  ampTopology: 'modern_pfc' | 'legacy_ab'; 
  networkConfig: NetworkConfig; 
  fohConfig: FohConfig; 
  towers: DelayTower[];
}

export interface Project {
  id: string;
  name: string;
  client?: string;
  createdAt: number;
  lastModified: number;
  data: AppState;
  team_id?: string; 
}

// UPDATE: Aligned with Supabase DB Schema
export interface UserProfile {
  id: string;
  email: string;
  subscription_status: 'active' | 'expired' | 'trial';
  subscription_tier: 'standard' | 'partner' | 'corporate';
  team_id?: string | null; 
  role?: 'owner' | 'member' | 'admin';
  full_name?: string; // New
  avatar_url?: string; // New
  company_name?: string; // New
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

export interface ElectricalDynamics {
  powerCompressionDB: number; 
  voiceCoilTemp: number; 
  inrushCurrentAmps: number; 
  continuousCurrentAmps: number;
}