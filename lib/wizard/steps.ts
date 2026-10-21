/**
 * Secuencia del asistente de configuración guiada. Cada paso pregunta un grupo pequeño de parámetros relacionados
 * (rutas del registro shared/schema/params.ts) en lenguaje llano; la secuencia se adapta al proyecto (p. ej. la sala
 * solo se pregunta en interior, los subgraves solo si hay subgraves). Los controles, rangos, opciones y
 * explicaciones salen del registro, no se duplican aquí.
 */
import type { AppState } from '../../types';
import type { WizardStep } from './types';

export type EventKind = 'corp' | 'concert' | 'festival';

/**
 * Tipos de evento = los presets que ya ofrece la configuración manual (Objetivos de Calibración): objetivo de nivel,
 * distancia de FOH y margen de precedencia. No son una regla del asistente: son los valores del manual de la app.
 */
export const EVENT_PRESETS: Record<EventKind, { label: string; description: string; values: Pick<AppState, 'targetSPL' | 'fohDistance' | 'precedenceMs'> }> = {
  corp: { label: 'Corporativo / conferencia', description: 'Voz y música de fondo, nivel moderado.', values: { targetSPL: 95, fohDistance: 25, precedenceMs: 5 } },
  concert: { label: 'Concierto', description: 'Banda en vivo, nivel medio-alto.', values: { targetSPL: 102, fohDistance: 35, precedenceMs: 12 } },
  festival: { label: 'Festival', description: 'Gran audiencia, nivel alto y tiro largo.', values: { targetSPL: 105, fohDistance: 50, precedenceMs: 15 } },
};

export const WIZARD_STEPS: WizardStep[] = [
  {
    id: 'event',
    title: 'El evento y el recinto',
    intro: 'Empezamos por lo básico: dónde será y qué tipo de evento es. Con eso ajustamos el nivel objetivo y las distancias de partida.',
    fields: [
      { path: 'targetSPL', widget: 'eventType', label: 'Tipo de evento' },
      { path: 'venueType' },
      { path: 'stageLayout' },
      { path: 'expectedAttendees' },
    ],
  },
  {
    id: 'conditions',
    title: 'Condiciones del lugar',
    intro: 'La temperatura, la humedad y el viento cambian la velocidad del sonido y cuánto se pierden los agudos con la distancia. Si no los sabes, deja los valores por defecto y ajústalos después.',
    optional: true,
    fields: [
      { path: 'temperature' },
      { path: 'humidity' },
      { path: 'altitude' },
      { path: 'windSpeed' },
      { path: 'windDirection' },
      { path: 'groundType' },
    ],
  },
  {
    id: 'room',
    title: 'Dimensiones del recinto',
    intro: 'En interior, el tamaño y los materiales de la sala determinan cuánto dura la reverberación y la inteligibilidad de la voz.',
    when: (d) => d.venueType === 'indoor' || d.venueType === 'semi-outdoor',
    fields: [
      { path: 'roomDimensions.length' },
      { path: 'roomDimensions.width' },
      { path: 'roomDimensions.height' },
      { path: 'roomDimensions.wallMaterial' },
      { path: 'roomDimensions.ceilingMaterial' },
      { path: 'roomDimensions.floorMaterial' },
      { path: 'backgroundNoiseDbA' },
    ],
  },
  {
    id: 'geometry',
    title: 'Escenario, público y distancias',
    intro: 'Cuánto debe sonar y a qué distancia: el sistema se dimensiona para alcanzar el nivel objetivo en el punto más lejano que quieres cubrir.',
    fields: [
      { path: 'stageWidth' },
      { path: 'mainPASetup' },
      { path: 'targetSPL' },
      { path: 'targetDistance' },
      { path: 'fohDistance' },
    ],
  },
  {
    id: 'main',
    title: 'Sistema principal (PA)',
    intro: 'Elige el modelo y cuántas cajas cuelgan en cada lado. Puedes pedir al motor que calcule cuántas hacen falta para tu objetivo.',
    fields: [
      { path: 'paModel' },
      { path: 'paBoxCount', widget: 'sizing' },
      { path: 'paHeight' },
      { path: 'splayAngles', widget: 'splay' },
    ],
  },
  {
    id: 'subs',
    title: 'Subgraves',
    intro: 'Los subgraves llevan la energía de las frecuencias bajas. Su disposición decide si el sonido grave también llega al escenario.',
    fields: [
      { path: 'subBoxCount' },
      { path: 'subModel' },
      { path: 'subArrayMode' },
      { path: 'subDistance' },
      { path: 'crossoverFreq' },
      { path: 'crossoverFilterType' },
    ],
  },
  {
    id: 'fills',
    title: 'Refuerzos y torres de delay',
    intro: 'Los front fills cubren las primeras filas; las torres de delay refuerzan al público lejano. Cada torre se retrasa para que el sonido siga pareciendo venir del escenario.',
    optional: true,
    fields: [
      { path: 'frontFill.enabled' },
      { path: 'frontFill.model' },
      { path: 'frontFill.count' },
      { path: 'frontFill.spacing' },
      { path: 'outFill.enabled' },
      { path: 'outFill.model' },
      { path: 'outFill.count' },
      { path: 'towers', widget: 'towers', label: 'Torres de delay' },
      { path: 'precedenceMs' },
    ],
  },
  {
    id: 'monitors',
    title: 'Monitores del escenario',
    intro: 'Los monitores y los in-ear cuentan en la lista de equipos, el cableado y la red de audio.',
    optional: true,
    fields: [
      { path: 'monitorConfig.wedges.enabled' },
      { path: 'monitorConfig.wedges.model' },
      { path: 'monitorConfig.wedges.count' },
      { path: 'monitorConfig.wedges.mixes' },
      { path: 'monitorConfig.sidefills.enabled' },
      { path: 'monitorConfig.sidefills.model' },
      { path: 'monitorConfig.sidefills.count' },
      { path: 'monitorConfig.iems.enabled' },
      { path: 'monitorConfig.iems.count' },
      { path: 'monitorConfig.iems.type' },
    ],
  },
  {
    id: 'safety',
    title: 'Rigging y electricidad',
    intro: 'Estos datos afectan a la seguridad. Los valores de capacidad los fija el recinto o el rigger, no el asistente: confírmalos con quien corresponda antes de dar por buenos los resultados.',
    fields: [
      { path: 'riggingCapPerPoint' },
      { path: 'riggingPointsPerArray' },
      { path: 'powerVoltage' },
      { path: 'powerPhase' },
      { path: 'powerGroundCheck' },
      { path: 'speakerCableGauge' },
      { path: 'cableLengthMeters' },
    ],
  },
  {
    id: 'control',
    title: 'Consola y red de audio',
    intro: 'La consola, el procesador y la red de audio determinan el cableado y el ancho de banda necesarios.',
    optional: true,
    fields: [
      { path: 'fohConfig.consoleModel' },
      { path: 'fohConfig.driveProcessor' },
      { path: 'fohConfig.snakeType' },
      { path: 'networkConfig.protocol' },
      { path: 'networkConfig.sampleRate' },
      { path: 'networkConfig.bitDepth' },
      { path: 'networkConfig.channelCount' },
      { path: 'networkConfig.redundancy' },
    ],
  },
];

/** Pasos que se muestran para el borrador actual (la secuencia se adapta a las respuestas). */
export const activeSteps = (draft: AppState): WizardStep[] => WIZARD_STEPS.filter((s) => !s.when || s.when(draft));
