/**
 * APP STATE ADAPTER
 *
 * Convierte el AppState de LiveSync-Pro al formato
 * requerido por el Sistema de Análisis Unificado.
 */

import type { AppState, DelayTower, SpeakerModel } from '../../../types';
import type {
  UnifiedSource,
  VenueDefinition,
  UnifiedAnalysisOptions
} from './types';
import { findSpeakerModel as resolveSpeakerModel } from '../../../constants';

/**
 * Datos del modelo con el resolvedor único del catálogo (constants.findSpeakerModel).
 */
function findSpeakerModel(modelName: string): SpeakerModel | null {
  return resolveSpeakerModel(modelName)?.model ?? null;
}

// ============================================================================
// MAIN ADAPTER FUNCTION
// ============================================================================

/**
 * Convierte el estado de la aplicación a fuentes unificadas
 */
export function appStateToSources(state: AppState): UnifiedSource[] {
  const sources: UnifiedSource[] = [];

  // 1. Main PA Arrays
  const mainPASources = createMainPASources(state);
  sources.push(...mainPASources);

  // 2. Subwoofers
  const subSources = createSubwooferSources(state);
  sources.push(...subSources);

  // 3. Delay Towers
  const delaySources = createDelayTowerSources(state);
  sources.push(...delaySources);

  // 4. Frontfills
  if (state.frontFill?.enabled) {
    const frontfillSources = createFrontfillSources(state);
    sources.push(...frontfillSources);
  }

  // 5. Outfills
  if (state.outFill?.enabled) {
    const outfillSources = createOutfillSources(state);
    sources.push(...outfillSources);
  }

  return sources;
}

/**
 * Convierte el estado de la aplicación a definición de venue
 */
export function appStateToVenue(state: AppState): VenueDefinition {
  const targetDistance = state.targetDistance || 50;
  const stageWidth = state.stageWidth || 12;

  // Calcular bounds basados en la configuración
  const xMax = Math.max(stageWidth * 1.5, 30);
  const yMax = Math.max(targetDistance * 1.2, 60);

  const venue: VenueDefinition = {
    name: 'Venue',
    type: mapVenueType(state.venueType),
    bounds: {
      xMin: -xMax / 2,
      xMax: xMax / 2,
      yMin: 0,
      yMax: yMax
    },
    ceilingHeight: state.venueType === 'indoor' && state.roomDimensions
      ? state.roomDimensions.height
      : null,
    acoustics: state.venueType === 'indoor' && state.roomDimensions
      ? {
          rt60: state.roomDimensions.useFieldMeasuredRT60
            ? state.roomDimensions.fieldRT60 || 1.2
            : undefined
        }
      : undefined,
    stagePosition: { x: 0, y: 0, z: 0 },
    fohPosition: { x: 0, y: state.fohDistance, z: 1.2 }
  };

  return venue;
}

/**
 * Convierte el estado a opciones de análisis
 */
export function appStateToOptions(state: AppState): UnifiedAnalysisOptions {
  return {
    speedOfSound: undefined, // Se calculará automáticamente
    temperature: state.temperature,
    humidity: state.humidity,
    listenerHeight: 1.2,
    resolution: 2,

    // Incluir todos los módulos
    includeSubwooferAnalysis: state.subBoxCount > 0,
    includeTimeAlignment: true,
    includeCrossoverAnalysis: state.subBoxCount > 0,
    includeZoneAnalysis: false, // Por ahora no definimos zonas

    // Crossover
    crossoverFrequency: state.crossoverFreq,
    crossoverFilterType: mapFilterTypeForOptions(state.crossoverFilterType),
    includeFrequencySweep: true,

    // Subwoofer
    includeMutualCoupling: true,
    subFrequencies: [31.5, 40, 50, 63, 80, 100],

    // Timing
    delayPrecedenceMargin: state.precedenceMs,
    frontfillPrecedenceMargin: 5
  };
}

// ============================================================================
// SOURCE CREATORS
// ============================================================================

function createMainPASources(state: AppState): UnifiedSource[] {
  const sources: UnifiedSource[] = [];
  const speakerData = findSpeakerModel(state.paModel);
  const nominalSPL = speakerData?.spl || 140;

  if (state.mainPASetup === 'stereo') {
    // Left PA
    sources.push({
      id: 'main-pa-left',
      name: 'PA Principal Izquierdo',
      type: 'main-pa',
      position: {
        x: -(state.stageWidth / 2),
        y: 0,
        z: state.paHeight
      },
      orientation: 0,
      tilt: calculateArrayTilt(state),
      delay: 0,
      gain: 0,
      polarity: 'normal',
      nominalSPL: nominalSPL + calculateArrayGain(state.paBoxCount),
      model: state.paModel,
      enabled: true,
      horizontalCoverage: 110,
      verticalCoverage: calculateVerticalCoverage(state),
      lowCutoff: state.crossoverFreq,
      filterType: mapFilterTypeForSource(state.crossoverFilterType),
      group: 'main-pa'
    });

    // Right PA
    sources.push({
      id: 'main-pa-right',
      name: 'PA Principal Derecho',
      type: 'main-pa',
      position: {
        x: state.stageWidth / 2,
        y: 0,
        z: state.paHeight
      },
      orientation: 0,
      tilt: calculateArrayTilt(state),
      delay: 0,
      gain: 0,
      polarity: 'normal',
      nominalSPL: nominalSPL + calculateArrayGain(state.paBoxCount),
      model: state.paModel,
      enabled: true,
      horizontalCoverage: 110,
      verticalCoverage: calculateVerticalCoverage(state),
      lowCutoff: state.crossoverFreq,
      filterType: mapFilterTypeForSource(state.crossoverFilterType),
      group: 'main-pa'
    });
  } else {
    // Mono PA (Center)
    sources.push({
      id: 'main-pa-center',
      name: 'PA Principal Centro',
      type: 'main-pa',
      position: {
        x: 0,
        y: 0,
        z: state.paHeight
      },
      orientation: 0,
      tilt: calculateArrayTilt(state),
      delay: 0,
      gain: 0,
      polarity: 'normal',
      nominalSPL: nominalSPL + calculateArrayGain(state.paBoxCount),
      model: state.paModel,
      enabled: true,
      horizontalCoverage: 110,
      verticalCoverage: calculateVerticalCoverage(state),
      lowCutoff: state.crossoverFreq,
      filterType: mapFilterTypeForSource(state.crossoverFilterType),
      group: 'main-pa'
    });
  }

  return sources;
}

function createSubwooferSources(state: AppState): UnifiedSource[] {
  if (state.subBoxCount === 0) return [];

  const sources: UnifiedSource[] = [];
  const speakerData = findSpeakerModel(state.subModel);
  const nominalSPL = speakerData?.spl || 135;
  const subSpacing = calculateSubSpacing(state);

  // Distribuir subs según el modo
  const subPositions = calculateSubPositions(state, subSpacing);

  subPositions.forEach((pos, idx) => {
    const isDelayed = state.subArrayMode !== 'omni' && idx >= Math.floor(state.subBoxCount / 2);

    sources.push({
      id: `sub-${idx + 1}`,
      name: `Subwoofer ${idx + 1}`,
      type: 'subwoofer',
      position: pos,
      orientation: 0,
      tilt: 0,
      delay: isDelayed ? calculateSubDelay(state, subSpacing) : 0,
      gain: 0,
      polarity: isDelayed && state.subArrayMode === 'cardioid' ? 'inverted' : 'normal',
      nominalSPL,
      model: state.subModel,
      enabled: true,
      highCutoff: state.crossoverFreq,
      filterType: mapFilterTypeForSource(state.crossoverFilterType),
      boundaryCoupling: {
        groundDistance: 0, // Asumimos subs en el suelo
        wallDistance: null,
        sideWallDistance: null
      },
      arrayMode: mapSubArrayMode(state.subArrayMode),
      group: 'subwoofers'
    });
  });

  return sources;
}

function createDelayTowerSources(state: AppState): UnifiedSource[] {
  const sources: UnifiedSource[] = [];

  state.towers.forEach((tower, towerIdx) => {
    const speakerData = findSpeakerModel(tower.model);
    const nominalSPL = speakerData?.spl || 138;

    // Use tower.id directly as the name (matches calcResult.towers naming)
    // Only add position suffix if count > 1
    const baseName = tower.id || `Delay Tower ${towerIdx + 1}`;

    for (let i = 0; i < tower.count; i++) {
      const xPos = tower.count === 1
        ? 0
        : (i - (tower.count - 1) / 2) * (tower.width / (tower.count - 1 || 1));

      // Use consistent naming with calcResult.towers
      const sourceName = tower.count > 1
        ? `${baseName} (Posición ${i + 1})`
        : baseName;

      sources.push({
        id: tower.count === 1 ? tower.id.toLowerCase().replace(/\s+/g, '-') : `delay-${towerIdx + 1}-${i + 1}`,
        name: sourceName,
        type: 'delay-tower',
        position: {
          x: xPos,
          y: tower.distance,
          z: Number.isFinite(tower.height) ? tower.height : 6 // misma cota absoluta de la caja superior que el motor (un 0 explícito es 0, no 6)
        },
        orientation: 0,
        tilt: -5, // Típico down-tilt para delays
        delay: 0, // El sistema calculará el delay requerido
        gain: tower.level || 0,
        polarity: 'normal',
        nominalSPL: nominalSPL + calculateArrayGain(tower.boxCount),
        model: tower.model,
        enabled: true,
        horizontalCoverage: 100,
        verticalCoverage: tower.boxCount * 5, // Estimación
        lowCutoff: state.crossoverFreq,
        filterType: mapFilterTypeForSource(state.crossoverFilterType),
        group: 'delays'
      });
    }
  });

  return sources;
}

function createFrontfillSources(state: AppState): UnifiedSource[] {
  if (!state.frontFill?.enabled) return [];

  const sources: UnifiedSource[] = [];
  const speakerData = findSpeakerModel(state.frontFill.model);
  const nominalSPL = speakerData?.spl || 125;
  const count = state.frontFill.count || 4;
  const spacing = state.frontFill.spacing || 2;
  const totalWidth = (count - 1) * spacing;
  const startX = -totalWidth / 2;

  for (let i = 0; i < count; i++) {
    sources.push({
      id: `frontfill-${i + 1}`,
      name: `Frontfill ${i + 1}`,
      type: 'frontfill',
      position: {
        x: startX + i * spacing,
        y: 1, // 1m desde el borde del escenario
        z: 0.5 // A nivel del lip del escenario
      },
      orientation: 0,
      tilt: -15, // Apuntando hacia abajo
      delay: 0, // El sistema calculará
      gain: 0,
      polarity: 'normal',
      nominalSPL,
      model: state.frontFill.model,
      enabled: true,
      horizontalCoverage: 120,
      verticalCoverage: 60,
      lowCutoff: 120, // Típico HPF para frontfills
      group: 'frontfills'
    });
  }

  return sources;
}

function createOutfillSources(state: AppState): UnifiedSource[] {
  if (!state.outFill?.enabled) return [];

  const sources: UnifiedSource[] = [];
  const speakerData = findSpeakerModel(state.outFill.model);
  const nominalSPL = speakerData?.spl || 130;
  const count = state.outFill.count || 2;

  // Outfills típicamente en los lados del escenario
  const positions = count === 2
    ? [{ x: -(state.stageWidth / 2 + 2), side: 'L' }, { x: state.stageWidth / 2 + 2, side: 'R' }]
    : [{ x: -(state.stageWidth / 2 + 2), side: 'L' }];

  positions.forEach((pos, idx) => {
    sources.push({
      id: `outfill-${pos.side}`,
      name: `Outfill ${pos.side}`,
      type: 'outfill',
      position: {
        x: pos.x,
        y: 0,
        z: state.paHeight * 0.8 // Ligeramente más bajo que el PA principal
      },
      orientation: pos.side === 'L' ? 45 : -45, // Apuntando hacia afuera
      tilt: -10,
      delay: 0, // El sistema calculará
      gain: -3, // Típicamente -3dB respecto al PA principal
      polarity: 'normal',
      nominalSPL,
      model: state.outFill.model,
      enabled: true,
      horizontalCoverage: 90,
      lowCutoff: state.crossoverFreq,
      filterType: mapFilterTypeForSource(state.crossoverFilterType),
      group: 'outfills'
    });
  });

  return sources;
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

function mapVenueType(venueType: AppState['venueType']): VenueDefinition['type'] {
  switch (venueType) {
    case 'indoor': return 'arena';
    case 'outdoor': return 'outdoor';
    case 'semi-outdoor': return 'festival';
    default: return 'custom';
  }
}

/**
 * Maps filter type for UnifiedAnalysisOptions (only LR12, LR24, LR48, BW24 allowed)
 */
function mapFilterTypeForOptions(filterType: AppState['crossoverFilterType']): 'LR12' | 'LR24' | 'LR48' | 'BW24' {
  switch (filterType) {
    case 'LR24': return 'LR24';
    case 'LR48': return 'LR48';
    case 'BW24': return 'BW24';
    default: return 'LR24'; // Default to LR24 for unsupported types
  }
}

/**
 * Maps filter type for UnifiedSource (full set of filter types)
 */
function mapFilterTypeForSource(filterType: AppState['crossoverFilterType']): UnifiedSource['filterType'] {
  switch (filterType) {
    case 'LR24': return 'LR24';
    case 'LR48': return 'LR48';
    case 'BW12': return 'BW12';
    case 'BW18': return 'BW18';
    case 'BW24': return 'BW24';
    default: return 'LR24';
  }
}

function mapSubArrayMode(mode: AppState['subArrayMode']): UnifiedSource['arrayMode'] {
  switch (mode) {
    case 'omni': return 'omnidirectional';
    case 'cardioid': return 'cardioid';
    case 'end-fire': return 'endfire';
    default: return 'omnidirectional';
  }
}

function calculateArrayGain(boxCount: number): number {
  // Cada duplicación de cajas añade ~3dB
  return Math.log2(boxCount) * 3;
}

function calculateArrayTilt(state: AppState): number {
  // Calcular tilt basado en altura y distancia objetivo
  const heightAboveListeners = state.paHeight - 1.2; // Altura del oyente
  const angleRad = Math.atan2(heightAboveListeners, state.targetDistance);
  return -(angleRad * 180 / Math.PI);
}

function calculateVerticalCoverage(state: AppState): number {
  // Cobertura vertical basada en splay total
  if (!state.splayAngles) return state.paBoxCount * 5;

  const angles = state.splayAngles.split(',').map(a => parseFloat(a.trim()) || 0);
  const totalSplay = angles.reduce((sum, a) => sum + a, 0);
  return totalSplay + 5; // Añadir margen
}

function calculateSubSpacing(state: AppState): number {
  // Espaciado basado en frecuencia de crossover
  const wavelength = 343 / state.crossoverFreq;
  return wavelength / 4; // Lambda/4 para cardioid
}

function calculateSubPositions(
  state: AppState,
  spacing: number
): Array<{ x: number; y: number; z: number }> {
  const positions: Array<{ x: number; y: number; z: number }> = [];
  const count = state.subBoxCount;
  const subY = state.subDistance || 0;

  if (state.subArrayMode === 'omni') {
    // Distribución lineal centrada
    const totalWidth = (count - 1) * 1.5; // 1.5m entre subs
    const startX = -totalWidth / 2;

    for (let i = 0; i < count; i++) {
      positions.push({
        x: startX + i * 1.5,
        y: subY,
        z: 0
      });
    }
  } else if (state.subArrayMode === 'cardioid') {
    // Fila frontal + fila trasera invertida
    const frontCount = Math.ceil(count / 2);
    const rearCount = Math.floor(count / 2);
    const frontWidth = (frontCount - 1) * 1.5;
    const rearWidth = (rearCount - 1) * 1.5;

    // Fila frontal
    for (let i = 0; i < frontCount; i++) {
      positions.push({
        x: -frontWidth / 2 + i * 1.5,
        y: subY,
        z: 0
      });
    }

    // Fila trasera (más atrás por spacing)
    for (let i = 0; i < rearCount; i++) {
      positions.push({
        x: -rearWidth / 2 + i * 1.5,
        y: subY - spacing,
        z: 0
      });
    }
  } else if (state.subArrayMode === 'end-fire') {
    // Columna con spacing progresivo
    for (let i = 0; i < count; i++) {
      positions.push({
        x: 0,
        y: subY - i * spacing,
        z: 0
      });
    }
  }

  return positions;
}

function calculateSubDelay(state: AppState, spacing: number): number {
  // Delay para compensar el spacing físico
  const speedOfSound = 343; // m/s a 20°C
  return (spacing / speedOfSound) * 1000; // ms
}

// ============================================================================
// EXPORT
// ============================================================================

export const AppStateAdapter = {
  toSources: appStateToSources,
  toVenue: appStateToVenue,
  toOptions: appStateToOptions
};

export default AppStateAdapter;
