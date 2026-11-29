/**
 * Secuencia del asistente de configuración guiada: UNA PREGUNTA POR PANTALLA, en lenguaje llano. Las preguntas básicas
 * bastan para tener un sistema dimensionado; las de detalle (`advanced`) solo se hacen si el usuario elige afinar.
 * La secuencia se adapta a las respuestas: la sala solo se pregunta en interior, los detalles de subgraves solo si hay
 * subgraves, etc. Los controles, rangos, opciones y explicaciones salen del registro (shared/schema/params.ts).
 */
import type { AppState, DelayTower } from '../../types';
import type { WizardQuestion } from './types';
import { DEFAULT_SPEAKER_MODELS } from '../../constants';

export type EventKind = 'corp' | 'concert' | 'festival';

/**
 * Tipos de evento = los presets que ya ofrece la configuración manual (Objetivos de Calibración): objetivo de nivel,
 * distancia de FOH y margen de precedencia. No son una regla del asistente: son los valores del manual de la app.
 */
export const EVENT_PRESETS: Record<EventKind, { label: string; description: string; values: Pick<AppState, 'targetSPL' | 'fohDistance' | 'precedenceMs'> }> = {
  corp: { label: 'Corporativo', description: 'Voz y música de fondo, nivel moderado.', values: { targetSPL: 95, fohDistance: 25, precedenceMs: 5 } },
  concert: { label: 'Concierto', description: 'Banda en vivo, nivel medio-alto.', values: { targetSPL: 102, fohDistance: 35, precedenceMs: 12 } },
  festival: { label: 'Festival', description: 'Gran audiencia, nivel alto y tiro largo.', values: { targetSPL: 105, fohDistance: 50, precedenceMs: 15 } },
};

const indoorish = (d: AppState) => d.venueType === 'indoor' || d.venueType === 'semi-outdoor';

/** Torre de delay nueva con los valores de partida de la interfaz manual. */
export const newTower = (draft: AppState): DelayTower => ({
  id: `Delay ${draft.towers.length + 1}`,
  distance: 40,
  height: Math.min(30, draft.paHeight || 6), // altura de la caja superior sobre el suelo (H-02): por defecto, la del PA (máx. 30 m, el rango del campo)
  model: DEFAULT_SPEAKER_MODELS.tower,
  boxCount: 4,
  count: 1,
  width: Math.round((draft.stageWidth || 12) * 1.3),
  distanceUnit: 'm',
});

/** Cantidad de subgraves al responder «sí» cuando no había ninguno: el valor por defecto de un proyecto nuevo. */
export const DEFAULT_SUB_COUNT = 12;

export const WIZARD_QUESTIONS: WizardQuestion[] = [
  // ---------------------------------------------------------------- Básicas
  {
    id: 'event',
    title: '¿Qué tipo de evento es?',
    hint: 'Con eso ajustamos el nivel y las distancias de partida; podrás cambiarlos después.',
    widget: 'eventType',
    fields: [{ path: 'targetSPL' }],
  },
  {
    id: 'venue',
    title: '¿Dónde será?',
    hint: 'Al aire libre el viento cuenta; en interior, la sala y su reverberación.',
    fields: [{ path: 'venueType', short: { outdoor: 'Exterior', indoor: 'Interior', 'semi-outdoor': 'Carpa' } }],
  },
  {
    id: 'room',
    title: '¿Qué medidas tiene la sala?',
    hint: 'El tamaño decide cuánto dura la reverberación y qué tan clara se entiende la voz.',
    when: indoorish,
    fields: [{ path: 'roomDimensions.length', label: 'Largo' }, { path: 'roomDimensions.width', label: 'Ancho' }, { path: 'roomDimensions.height', label: 'Alto' }],
  },
  {
    id: 'attendees',
    title: '¿Cuánta gente esperas?',
    hint: 'Solo para estimar la capacidad y el ruido del público. Puedes omitirlo.',
    optional: true,
    fields: [{ path: 'expectedAttendees', optional: true }],
  },
  {
    id: 'distance',
    title: '¿Hasta qué distancia llega el público?',
    hint: 'El sistema se dimensiona para alcanzar el nivel objetivo en el punto más lejano que quieres cubrir.',
    fields: [{ path: 'targetDistance' }],
  },
  {
    id: 'level',
    title: '¿Qué nivel quieres en el público?',
    hint: 'Nivel sostenido (LAeq) en el punto más lejano. Por encima de 105 dB(A) hace falta mucho más sistema.',
    fields: [{ path: 'targetSPL' }],
  },
  {
    id: 'pa',
    title: '¿Qué sistema principal usarás?',
    hint: 'El modelo de caja del arreglo principal; de aquí salen potencia, peso y dispersión.',
    fields: [{ path: 'paModel' }],
  },
  {
    id: 'boxes',
    title: '¿Cuántas cajas por lado?',
    hint: 'Si no lo sabes, deja que el motor calcule el mínimo que alcanza tu objetivo.',
    widget: 'sizing',
    fields: [{ path: 'paBoxCount' }],
  },
  {
    id: 'hang',
    title: '¿Cómo se cuelga el sistema?',
    hint: 'La altura del colgado y el ancho del escenario cambian la cobertura y el apuntamiento.',
    fields: [{ path: 'paHeight', label: 'Altura de colgado del PA' }, { path: 'stageWidth', label: 'Ancho del escenario' }],
  },
  {
    id: 'subs',
    title: '¿Llevas subgraves?',
    hint: 'Llevan la energía de las frecuencias bajas.',
    widget: 'toggle',
    fields: [{ path: 'subBoxCount' }],
    toggle: {
      isOn: (d) => (d.subBoxCount ?? 0) > 0,
      patches: (on, d) => [{ path: 'subBoxCount', value: on ? ((d.subBoxCount ?? 0) > 0 ? d.subBoxCount : DEFAULT_SUB_COUNT) : 0 }],
    },
  },
  {
    id: 'subsDetail',
    title: '¿Cuántos y cómo se colocan?',
    hint: 'Cardioide y end-fire reducen el grave que llega al escenario; omni es el más simple.',
    when: (d) => (d.subBoxCount ?? 0) > 0,
    fields: [{ path: 'subBoxCount', label: 'Cantidad de subgraves' }, { path: 'subArrayMode', label: 'Disposición', short: { omni: 'Omni', cardioid: 'Cardioide', 'end-fire': 'End-fire' } }],
  },
  {
    id: 'rigging',
    title: '¿Qué carga admite cada punto de colgado?',
    hint: 'La fija el recinto o el rigger, no el asistente: confírmala con quien corresponda.',
    fields: [{ path: 'riggingCapPerPoint' }],
  },
  {
    id: 'power',
    title: '¿Qué alimentación eléctrica hay?',
    hint: 'Tensión, fases y si la tierra de protección está verificada.',
    fields: [{ path: 'powerPhase', label: 'Fases', short: { single: 'Monofásica', three: 'Trifásica' } }, { path: 'powerVoltage', label: 'Tensión (V)' }, { path: 'powerGroundCheck', label: 'Tierra de protección verificada' }],
  },

  // ---------------------------------------------------------------- Detalle (solo si se elige afinar)
  {
    id: 'layout',
    title: '¿Cómo es el escenario?',
    hint: 'Un escenario central o circular multiplica los arreglos principales.',
    advanced: true,
    optional: true,
    fields: [{ path: 'stageLayout' }],
  },
  {
    id: 'materials',
    title: '¿De qué materiales es la sala?',
    hint: 'Las paredes, el techo y el suelo fijan la reverberación.',
    advanced: true,
    optional: true,
    when: indoorish,
    fields: [{ path: 'roomDimensions.wallMaterial', label: 'Paredes' }, { path: 'roomDimensions.ceilingMaterial', label: 'Techo' }, { path: 'roomDimensions.floorMaterial', label: 'Suelo' }],
  },
  {
    id: 'climate',
    title: '¿Qué clima esperas?',
    hint: 'La temperatura, la humedad y el viento cambian la velocidad del sonido y cuánto se pierden los agudos.',
    advanced: true,
    optional: true,
    fields: [{ path: 'temperature', label: 'Temperatura (°C)' }, { path: 'humidity', label: 'Humedad (%)' }, { path: 'windSpeed', label: 'Viento medio (m/s)' }],
  },
  {
    id: 'wind-gust',
    title: '¿Qué ráfaga de viento hay que soportar?',
    hint: 'Es la que empuja el array y decide si se puede volar. Si no la sabes, déjala en 0: usaremos el viento medio (la ráfaga real suele ser 1.5–2 veces mayor).',
    advanced: true,
    optional: true,
    when: (d) => d.venueType !== 'indoor',
    fields: [{ path: 'windGustMs', label: 'Ráfaga de diseño (m/s)' }],
  },
  {
    id: 'splay',
    title: '¿Cómo se curva el arreglo?',
    hint: 'Define hacia dónde apunta cada caja. «Automático» deja el arreglo recto.',
    advanced: true,
    optional: true,
    widget: 'splay',
    fields: [{ path: 'splayAngles' }],
  },
  {
    id: 'towers',
    title: '¿Necesitas torres de delay?',
    hint: 'Refuerzan al público lejano; cada torre se retrasa para que el sonido siga pareciendo venir del escenario.',
    advanced: true,
    widget: 'toggle',
    fields: [{ path: 'towers' }],
    toggle: {
      isOn: (d) => d.towers.length > 0,
      patches: (on, d) => [{ path: 'towers', value: on ? (d.towers.length > 0 ? d.towers : [newTower(d)]) : [] }],
    },
  },
  {
    id: 'towersDetail',
    title: 'Tus torres de delay',
    hint: 'Distancia desde el PA, altura y cajas de cada torre.',
    advanced: true,
    when: (d) => d.towers.length > 0,
    widget: 'towers',
    fields: [{ path: 'towers' }],
  },
  {
    id: 'fills',
    title: '¿Necesitas refuerzos de cobertura?',
    hint: 'Los front fills cubren las primeras filas; los out fills, los laterales.',
    advanced: true,
    optional: true,
    fields: [{ path: 'frontFill.enabled', label: 'Front fill (primeras filas)' }, { path: 'outFill.enabled', label: 'Out fill (laterales)' }],
  },
  {
    id: 'monitors',
    title: '¿Habrá monitores en el escenario?',
    hint: 'Cuentan en la lista de equipos, el cableado y la red de audio.',
    advanced: true,
    optional: true,
    fields: [
      { path: 'monitorConfig.wedges.enabled', label: 'Monitores de piso' },
      { path: 'monitorConfig.sidefills.enabled', label: 'Sidefills' },
      { path: 'monitorConfig.iems.enabled', label: 'In-ear' },
    ],
  },
  {
    id: 'cable',
    title: '¿Qué cable de altavoz usarás?',
    hint: 'Un cable largo o fino pierde definición en graves.',
    advanced: true,
    optional: true,
    fields: [{ path: 'speakerCableGauge', label: 'Calibre (AWG)' }, { path: 'cableLengthMeters', label: 'Longitud (m)' }],
  },
  {
    id: 'network',
    title: '¿Qué red de audio usas?',
    hint: 'Decide el ancho de banda necesario.',
    advanced: true,
    optional: true,
    fields: [{ path: 'networkConfig.protocol', label: 'Protocolo' }, { path: 'networkConfig.channelCount', label: 'Canales' }],
  },
];

/** Preguntas que se muestran para el borrador actual (y según el usuario quiera o no afinar detalles). */
export const activeQuestions = (draft: AppState, fineTune: boolean): WizardQuestion[] =>
  WIZARD_QUESTIONS.filter((q) => (!q.advanced || fineTune) && (!q.when || q.when(draft)));

/** ¿Hay preguntas de detalle aplicables? (si no, no se ofrece «afinar»). */
export const hasAdvanced = (draft: AppState): boolean => WIZARD_QUESTIONS.some((q) => q.advanced && (!q.when || q.when(draft)));
