/**
 * Banco de ESCENARIOS profesionales para la auditoría técnica del configurador. Parten de DEFAULT_STATE (lo que recibe
 * un proyecto nuevo) y aplican cambios; cada uno declara su objetivo y el criterio de aceptación, de modo que la
 * prueba pueda repetirse y entenderse. Los ids de equipo son los del catálogo (constants.ts).
 */
import type { AppState } from '../../types';
import { DEFAULT_STATE } from '../../lib/defaultState';
import { speakerOptionValue } from '../../constants';
import { splayPresetText } from '../../lib/splayPresets';

export interface Scenario {
  id: string;
  title: string;
  /** Qué se quiere conseguir (lo que pediría un profesional). */
  objective: string;
  /** Solicitud en lenguaje natural, tal como la escribiría el usuario al asistente. */
  userRequest: string;
  state: AppState;
}

const model = (id: string) => speakerOptionValue(id);
const make = (patch: Partial<AppState>): AppState => ({ ...DEFAULT_STATE, ...patch }) as AppState;
const tower = (id: string, distance: number, boxCount: number, count = 2, width = 16, height = 0) => ({
  id, distance, distanceUnit: 'm' as const, height, model: model('l-acoustics.kara-ii'), boxCount, count, width,
});

export const SCENARIOS: Scenario[] = [
  {
    id: 'festival_outdoor',
    title: 'Festival al aire libre, tiro largo',
    objective: 'Alcanzar 105 dB(A) a 60 m con 14 K2 por lado, 16 subs en cardioide y dos torres de delay, con 4 m/s de viento.',
    userRequest: 'Festival al aire libre para 15.000 personas, público hasta 60 m, escenario de 16 m, verano con 30 °C y algo de viento.',
    state: make({
      venueType: 'outdoor', stageLayout: 'proscenium', groundType: 'grass', temperature: 30, showtimeTemperature: 30, humidity: 60, windSpeed: 4, windDirection: 90,
      paModel: model('l-acoustics.k2'), paBoxCount: 14, splayAngles: splayPresetText('J', 14), paHeight: 9, stageWidth: 16,
      subModel: model('l-acoustics.ks28'), subBoxCount: 16, subArrayMode: 'cardioid', subDistance: 2, crossoverFreq: 80,
      targetSPL: 105, targetDistance: 60, fohDistance: 50, precedenceMs: 15, riggingCapPerPoint: 1500, riggingPointsPerArray: 2,
      towers: [tower('Delay 1', 35, 8), tower('Delay 2', 70, 8)], expectedAttendees: 15000,
    }),
  },
  {
    id: 'theatre_indoor',
    title: 'Teatro interior de 800 localidades',
    objective: 'Alcanzar 95 dB(A) a 25 m con buena inteligibilidad (STI ≥ 0,60, IEC 60268-16) con 8 Kara II por lado.',
    userRequest: 'Teatro de 800 butacas, sala de 40 por 28 metros, techo alto, obra musical con voces; quiero buena inteligibilidad.',
    state: make({
      venueType: 'indoor', stageLayout: 'proscenium', temperature: 22, showtimeTemperature: 22, humidity: 45, venueOccupancy: 80, expectedAttendees: 800,
      roomDimensions: { length: 40, width: 28, height: 14, wallMaterial: 'drywall', ceilingMaterial: 'acoustic_tile', floorMaterial: 'carpet' },
      paModel: model('l-acoustics.kara-ii'), paBoxCount: 8, splayAngles: splayPresetText('Arc', 8), paHeight: 5, stageWidth: 12,
      subModel: model('l-acoustics.ks28'), subBoxCount: 4, subArrayMode: 'omni', targetSPL: 95, targetDistance: 25, fohDistance: 18, precedenceMs: 10,
      towers: [], frontFill: { enabled: true, model: model('l-acoustics.kiva-ii'), count: 6, spacing: 2 },
    }),
  },
  {
    id: 'arena_360',
    title: 'Arena central en 360°',
    objective: 'Cubrir a 45 m con 102 dB(A) con cuatro arreglos (uno por lado) y 24 subs; verificar que la logística multiplica por cuatro.',
    userRequest: 'Concierto en arena con escenario central y público alrededor, 12.000 personas, necesito cuatro colgados.',
    state: make({
      venueType: 'indoor', stageLayout: 'arena_360', temperature: 24, humidity: 50, venueOccupancy: 90, expectedAttendees: 12000,
      roomDimensions: { length: 110, width: 90, height: 25, wallMaterial: 'concrete', ceilingMaterial: 'metal', floorMaterial: 'concrete' },
      paModel: model('l-acoustics.k2'), paBoxCount: 10, splayAngles: splayPresetText('Arc', 10), paHeight: 12, stageWidth: 14,
      subModel: model('l-acoustics.ks28'), subBoxCount: 24, subArrayMode: 'end-fire', subDistance: 0, targetSPL: 102, targetDistance: 45, fohDistance: 35,
      towers: [],
    }),
  },
  {
    id: 'corporate_mono',
    title: 'Evento corporativo en salón, mono',
    objective: 'Cubrir un salón de 25 × 15 m con 90 dB(A) a 15 m con un sistema mono compacto.',
    userRequest: 'Conferencia en un salón de hotel de 25 por 15 metros, unas 300 personas, solo voz y música ambiente.',
    state: make({
      venueType: 'indoor', stageLayout: 'proscenium', mainPASetup: 'mono', temperature: 21, humidity: 40, venueOccupancy: 70, expectedAttendees: 300,
      roomDimensions: { length: 25, width: 15, height: 5, wallMaterial: 'drywall', ceilingMaterial: 'acoustic_tile', floorMaterial: 'carpet' },
      paModel: model('l-acoustics.kiva-ii'), paBoxCount: 6, splayAngles: splayPresetText('Linear', 6), paHeight: 3.5, stageWidth: 6,
      subModel: model('l-acoustics.ks28'), subBoxCount: 2, subArrayMode: 'omni', targetSPL: 90, targetDistance: 15, fohDistance: 12, precedenceMs: 5,
      cableLengthMeters: 10, towers: [], riggingCapPerPoint: 500, riggingPointsPerArray: 1,
    }),
  },
  {
    id: 'high_altitude_cold',
    title: 'Gran altitud y frío (3.500 m, −5 °C)',
    objective: 'Comprobar que el motor ajusta velocidad del sonido, presión y absorción atmosférica en condiciones extremas.',
    userRequest: 'Concierto al aire libre en La Paz, a 3.500 metros, de noche con 5 grados bajo cero.',
    state: make({ venueType: 'outdoor', temperature: -5, showtimeTemperature: -5, humidity: 30, altitude: 3500, tempAtAltitude: false, windSpeed: 2, paBoxCount: 10, splayAngles: splayPresetText('J', 10), targetDistance: 50, fohDistance: 40 }),
  },
  {
    id: 'extreme_wind',
    title: 'Viento fuerte (16 m/s) con arreglo colgado',
    objective: 'Que el motor advierta del riesgo estructural: el manual declara crítico por encima de 15 m/s.',
    userRequest: 'Festival en la costa con rachas fuertes de viento de unos 16 metros por segundo.',
    state: make({ venueType: 'outdoor', windSpeed: 16, windDirection: 180, paBoxCount: 12, riggingCapPerPoint: 1000, riggingPointsPerArray: 2 }),
  },
  {
    id: 'minimal_point_source',
    title: 'Sistema mínimo de fuente puntual, sin subgraves',
    objective: 'Representar un equipo pequeño (2 altavoces de fuente puntual, sin subs ni torres) sin errores.',
    userRequest: 'Fiesta pequeña, dos altavoces sobre trípode y nada más.',
    state: make({
      venueType: 'indoor', roomDimensions: { length: 12, width: 8, height: 3, wallMaterial: 'brick', ceilingMaterial: 'concrete', floorMaterial: 'tile' },
      paModel: model('yamaha.dzr12'), paBoxCount: 1, splayAngles: '', paHeight: 2, stageWidth: 4, subBoxCount: 0, subModel: model('yamaha.dxs18xlf'),
      targetSPL: 90, targetDistance: 8, fohDistance: 6, precedenceMs: 5, towers: [], riggingCapPerPoint: 100, riggingPointsPerArray: 1, cableLengthMeters: 5,
    }),
  },
  {
    id: 'max_stress',
    title: 'Configuración máxima (estrés)',
    objective: 'Medir estabilidad y tiempo del motor con el tamaño más grande que admite la interfaz.',
    userRequest: 'Estadio con todo: 24 cajas por lado, 8 torres, 48 subs, cuatro colgados y monitores completos.',
    state: make({
      venueType: 'outdoor', stageLayout: 'arena_360', paBoxCount: 24, splayAngles: splayPresetText('J', 24), subBoxCount: 48, subArrayMode: 'cardioid',
      targetDistance: 120, fohDistance: 90, towers: Array.from({ length: 8 }, (_, i) => tower(`Delay ${i + 1}`, 40 + i * 12, 12, 2, 20, 2)),
      frontFill: { enabled: true, model: model('l-acoustics.kiva-ii'), count: 12, spacing: 2 }, outFill: { enabled: true, model: model('l-acoustics.kara-ii'), count: 8 },
    }),
  },
];

export const scenarioById = (id: string): Scenario => {
  const s = SCENARIOS.find((x) => x.id === id);
  if (!s) throw new Error(`Escenario desconocido: ${id}`);
  return s;
};
