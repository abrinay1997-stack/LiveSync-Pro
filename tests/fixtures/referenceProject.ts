import { AppState } from '../../types';

/**
 * PROYECTO DE REFERENCIA CONGELADO (Fase 0 del plan de corrección)
 *
 * Sistema realista usado por los tests de regresión y golden:
 * - 12× K2 estéreo colgado a 6 m, splay progresivo
 * - 12× KS28 en modo omni al frente del escenario
 * - 2 torres de delay Kara II (8 cajas) a 60 m
 * - Outdoor, 20 °C / 50 % HR, nivel del mar
 *
 * Los nombres de modelo están en el formato que guarda la UI
 * (`${brand} ${m.name}`, con el sufijo "(SPL xxx)"). Desde la auditoría 2026-10
 * se resuelven con constants.findSpeakerModel (id, nombre, nombre normalizado o
 * alias), así que también resolverían sin el sufijo; un modelo inexistente ya no
 * cae en silencio al genérico, genera un aviso en los resultados.
 *
 * NO modificar este fixture al corregir física: los cambios intencionados
 * de resultados se reflejan actualizando el snapshot en el MISMO commit
 * del fix, nunca cambiando el sistema de referencia.
 */
export const REFERENCE_STATE: AppState = {
    temperature: 20,
    showtimeTemperature: 20,
    distanceUnit: 'm',
    humidity: 50,
    altitude: 0,
    altitudeUnit: 'm',
    tempAtAltitude: false,
    windSpeed: 0,
    windDirection: 0,
    venueType: 'outdoor',
    stageLayout: 'proscenium',
    groundType: 'grass',
    roomDimensions: {
        length: 30, width: 20, height: 10,
        wallMaterial: 'concrete', ceilingMaterial: 'metal', floorMaterial: 'concrete'
    },
    venueOccupancy: 0,
    mainPASetup: 'stereo',
    paModel: 'L-Acoustics K2 (SPL 147)',
    paHeight: 6,
    stageWidth: 12,
    paBoxCount: 12,
    speakerCableGauge: 10,
    cableLengthMeters: 20,
    subModel: 'L-Acoustics KS28 (SPL 145)',
    subBoxCount: 12,
    subArrayMode: 'omni',
    subDistance: 0,
    crossoverFreq: 80,
    crossoverFilterType: 'LR24',
    splayAngles: '1,1,2,2,3,3,4,4,5,5,6',
    frontFill: { enabled: false, model: 'L-Acoustics Kara II (SPL 142)', count: 6, spacing: 2 },
    outFill: { enabled: false, model: 'L-Acoustics Kara II (SPL 142)', count: 8 },
    monitorConfig: {
        wedges: { enabled: false, model: 'L-Acoustics X15 HiQ (SPL 138)', count: 8, mixes: 8 },
        sidefills: { enabled: false, model: 'L-Acoustics Kara II (Side) (SPL 142)', count: 6 },
        iems: { enabled: false, count: 4, type: 'stereo' }
    },
    targetSPL: 105,
    targetDistance: 30,
    fohDistance: 40,
    precedenceMs: 15,
    riggingCapPerPoint: 1000,
    riggingPointsPerArray: 2,
    powerVoltage: 220,
    powerPhase: 'three',
    powerGroundCheck: false,
    ampTopology: 'modern_pfc',
    amplifierBrand: null,
    amplifierModel: null,
    amplifierMode: 'legacy_pfc',
    networkConfig: { protocol: 'dante', sampleRate: 48000, bitDepth: 24, channelCount: 64, redundancy: true },
    fohConfig: {
        consoleModel: 'DiGiCo Quantum 338', consoleQuantity: 1, consoleMode: 'Main Only',
        driveProcessor: 'Lake LM44', snakeType: 'digital_fiber',
        fohInfrastructure: 'Riser 4m x 3m (Techada)', notes: ''
    },
    towers: [
        { id: 'Delay 1', distance: 60, distanceUnit: 'm', height: 6, model: 'L-Acoustics Kara II (SPL 142)', boxCount: 8, count: 2, width: 16 }
    ],
    beamformingConfig: {
        enabled: true,
        gridResolution: 'medium',
        frequencies: [1000, 2000, 4000, 8000, 16000],
        includeGratingLobes: true,
        useWebWorker: false
    }
} as AppState;
