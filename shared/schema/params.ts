/**
 * REGISTRO DE PARÁMETROS (inventario técnico, parte 1): una entrada por cada hoja configurable de AppState.
 *
 * Es la semántica que el código no puede inferir por sí solo: etiqueta de la interfaz manual, unidades, rango válido,
 * rango habitual, dependencias, permisos de la IA y limitaciones reales del motor. `default` NO se escribe aquí: lo
 * rellena el generador (inventory.ts) desde lib/defaultState.ts.
 *
 * Reglas de este archivo:
 *  - Código puro, sin dependencias (corre en el navegador, en el Worker y en Node).
 *  - `min`/`max` = rango VÁLIDO: fuera de él la validación rechaza el valor. Se comprobó contra el motor real
 *    (runSystemSimulation) con valores extremos; cuando el motor "tolera" un valor absurdo (p. ej. 1000 m/s de viento) el
 *    rango válido se acota por criterio físico/de interfaz y la limitación se declara en `limitations`.
 *  - `typicalMin`/`typicalMax` = práctica profesional. Solo llevan `reference` cuando hay norma, paper, criterio del
 *    manual o umbral del motor; si no hay fuente, se deja sin `reference` (no se inventan citas).
 *  - Un test (tests/unit/schema/params.test.ts) enumera con el compilador de TypeScript las hojas de AppState y falla si
 *    AppState gana o pierde un campo sin tocar este registro.
 *
 * Fuentes consultadas: components/app/ConfigurationView.tsx y components/EnvironmentalControls.tsx (etiquetas literales),
 * utils/systemEngine.ts, utils/physics/** (uso real de cada parámetro) y el Manual de usuario (data/part2.ts).
 */
import type { AiAccess, CatalogId, Cond, OptionSpec, ParamKind, ParamSpec, SectionId } from './types';

/** Ids de los módulos del inventario (ModuleSpec.id); inventory.ts define su descripción y comprueba que coinciden. */
export type ModuleId =
  | 'atmospheric'
  | 'acoustics'
  | 'groundReflection'
  | 'coupling'
  | 'splEngine'
  | 'alignment'
  | 'subwoofer'
  | 'crossoverIntegration'
  | 'roomEQ'
  | 'electrical'
  | 'rigging'
  | 'logistics'
  | 'beamforming'
  | 'unifiedAnalysis'
  | 'heatmap3d'
  | 'pdfReport'
  | 'dxfExport'
  | 'visualizer3d'
  | 'resultsView'
  | 'configurationView'
  | 'projectHub'
  | 'assistantPanel';

export const MODULE_IDS: ModuleId[] = [
  'atmospheric', 'acoustics', 'groundReflection', 'coupling', 'splEngine', 'alignment', 'subwoofer', 'crossoverIntegration',
  'roomEQ', 'electrical', 'rigging', 'logistics', 'beamforming', 'unifiedAnalysis', 'heatmap3d', 'pdfReport', 'dxfExport',
  'visualizer3d', 'resultsView', 'configurationView', 'projectHub', 'assistantPanel'
];

// ---------------------------------------------------------------------------
// Ayudas de construcción (solo azúcar sintáctico)
// ---------------------------------------------------------------------------

type Spec = Omit<ParamSpec, 'default' | 'aiAccess' | 'usedBy' | 'kind'> & { aiAccess?: AiAccess; usedBy: ModuleId[]; kind?: ParamKind };

const num = (s: Spec): ParamSpec => ({ kind: 'number', aiAccess: 'propose', ...s });
const int = (s: Spec): ParamSpec => ({ kind: 'integer', aiAccess: 'propose', ...s });
const bool = (s: Spec): ParamSpec => ({ kind: 'boolean', aiAccess: 'propose', ...s });
const enm = (s: Spec): ParamSpec => ({ kind: 'enum', aiAccess: 'propose', ...s });
const str = (s: Spec): ParamSpec => ({ kind: 'string', aiAccess: 'propose', ...s });
const cat = (catalog: CatalogId, s: Spec): ParamSpec => ({ kind: 'catalog', catalog, aiAccess: 'propose', ...s });
const list = (s: Spec): ParamSpec => ({ kind: 'numberList', aiAccess: 'propose', ...s });

const o = (value: OptionSpec['value'], label: string, explanation: string): OptionSpec => ({ value, label, explanation });
const eq = (path: string, value: unknown): Cond => ({ path, op: 'eq', value });
const gt = (path: string, value: number): Cond => ({ path, op: 'gt', value });

// Módulos que leen la atmósfera de un proyecto (velocidad del sonido, absorción del aire, ocupación).
const ATMOS: ModuleId[] = ['atmospheric', 'acoustics', 'splEngine', 'alignment', 'beamforming'];

const CONFIG_UI = 'Sin control en la interfaz manual';

// ---------------------------------------------------------------------------
// PARÁMETROS
// ---------------------------------------------------------------------------

export const PARAMS: ParamSpec[] = [
  // ===== ENTORNO Y ATMÓSFERA (acordeón «Entorno y Atmósfera», pestaña «Básico») =====
  num({
    path: 'temperature', label: 'Temperatura EN SITIO (°C)', section: 'env', unit: '°C', min: -20, max: 50, step: 0.5, typicalMin: -10, typicalMax: 50,
    description: 'Temperatura del aire medida en el FOH, a la sombra, durante la prueba de sonido. Fija la velocidad del sonido (Cramer 1993) y, con la humedad y la altitud, la absorción del aire de HF (ISO 9613-1).',
    relatedTo: ['showtimeTemperature', 'humidity', 'altitude', 'venueOccupancy'],
    usedBy: [...ATMOS, 'roomEQ', 'electrical', 'pdfReport'],
    reference: 'Manual §5.1 A (−10 a 50 °C). Cramer, JASA 93(5), 1993: validez declarada 0–30 °C (atmospheric.ts); fuera de ese rango se extrapola.',
    limitations: ['La fórmula de la velocidad del sonido (Cramer) solo está validada entre 0 y 30 °C: fuera se extrapola.', 'También fija la temperatura ambiente del dimensionado de cables (se usa la mayor entre esta y la del show).']
  }),
  num({
    path: 'showtimeTemperature', label: 'Temp. Noche / Show (°C)', section: 'env', unit: '°C', min: -20, max: 50, step: 0.5, typicalMin: -10, typicalMax: 50,
    description: 'Temperatura esperada durante el show. Solo sirve para predecir cuánto se desplazan los delays de las torres (drift) y el cambio de absorción de HF; no cambia el cálculo base. Si es igual a la de sitio, no se calcula drift.',
    relatedTo: ['temperature'],
    usedBy: ['alignment', 'acoustics', 'electrical', 'pdfReport'],
    reference: 'Manual §5.2 F. El motor marca el drift como crítico si algún delay se mueve más de 0.5 ms (alignment.ts).',
    limitations: ['Mantiene el viento y la humedad de la prueba: solo cambia la temperatura.']
  }),
  num({
    path: 'humidity', label: 'Humedad (%)', section: 'env', unit: '%', min: 0, max: 100, step: 1, typicalMin: 30, typicalMax: 90,
    description: 'Humedad relativa del aire. Afecta sobre todo a la absorción de HF: con aire seco (< 30 %) la pérdida de agudos a distancia aumenta mucho (la interfaz muestra una advertencia).',
    relatedTo: ['temperature', 'altitude'],
    usedBy: [...ATMOS, 'roomEQ'],
    reference: 'Manual §5.1 B: interior controlado 40–60 %, exterior verano 60–90 %, invierno/montaña 10–30 %. ISO 9613-1.',
    limitations: ['El motor no falla con valores fuera de 0–100 % (acepta hasta 1000), pero no tienen sentido físico.']
  }),
  num({
    path: 'altitude', label: 'Altitud Geográfica', section: 'env', unit: 'm', min: -500, max: 5000, step: 1, typicalMin: 0, typicalMax: 3650,
    description: 'Altura del recinto sobre el nivel del mar, en la unidad de «Altitud Geográfica (unidad)». Solo afecta a la presión barométrica (y con ella a la velocidad del sonido y a la absorción de HF); ya no resta temperatura por altitud.',
    relatedTo: ['altitudeUnit', 'temperature'],
    usedBy: [...ATMOS, 'roomEQ'],
    reference: 'Manual §5.1 C (0–5000 m, La Paz 3650 m). Cramer (1993) está validada entre 75 y 102 kPa (≈ 2 460 m).',
    limitations: ['La validación usa metros: con altitudeUnit = ft el tope efectivo es 5000 ft (≈ 1524 m).', 'Por encima de ≈ 44 km la presión sale negativa y todo el resultado es NaN.']
  }),
  enm({
    path: 'altitudeUnit', label: 'Altitud Geográfica (unidad)', section: 'env', aiAccess: 'readonly',
    description: 'Unidad con la que se interpreta «Altitud Geográfica». Es una preferencia de visualización del usuario: el motor convierte a metros al entrar (units.ts).',
    relatedTo: ['altitude'],
    options: [o('m', 'm', 'Metros.'), o('ft', 'ft', 'Pies (1 ft = 0.3048 m). El motor los convierte a metros antes de calcular.')],
    usedBy: ['atmospheric', 'acoustics', 'alignment', 'splEngine'],
    limitations: ['La IA no debe cambiarla: alteraría el significado de «altitude» sin cambiar su número.']
  }),
  enm({
    path: 'distanceUnit', label: 'Unidad de distancia (heredada)', section: 'internal', aiAccess: 'readonly',
    description: 'Campo heredado. La interfaz etiqueta todas las distancias en metros y la normalización de unidades lo deja siempre en «m».',
    options: [o('m', 'm', 'Metros (valor efectivo).'), o('ft', 'ft', 'Pies: se normaliza a metros al cargar el proyecto; ya no se genera.')],
    usedBy: ['logistics'],
    limitations: [CONFIG_UI + '.', 'Solo normalizeTowerDistances lo lee (units.ts).']
  }),
  bool({
    path: 'tempAtAltitude', label: 'Temperatura a la altitud (heredado)', section: 'internal', aiAccess: 'readonly',
    description: 'Campo heredado de cuando el motor restaba temperatura por altitud (lapse rate). La interfaz aclara que esa corrección ya no existe.',
    usedBy: [],
    limitations: ['Sin efecto: ningún módulo del motor ni de la interfaz lo lee.', CONFIG_UI + '.']
  }),

  // ===== Pestaña «Viento / Avanzado» =====
  num({
    path: 'windSpeed', label: 'Viento: velocidad media (m/s)', section: 'env', aiAccess: 'confirm', unit: 'm/s', min: 0, max: 30, step: 0.1, typicalMin: 0, typicalMax: 10,
    description: 'Velocidad MEDIA del viento en el recinto. Corrige el tiempo de vuelo del sonido por trayecto (retardos y torres) y los avisos de refracción. Si no se indica la ráfaga de diseño, el rigging usa también este valor como ráfaga. En interior no se aplica a la velocidad del sonido ni al rigging (solo entra en el índice de coherencia prevista).',
    relatedTo: ['windGustMs', 'windDirection', 'venueType', 'paBoxCount', 'riggingCapPerPoint'],
    appliesWhen: [{ path: 'venueType', op: 'neq', value: 'indoor' }],
    appliesWhenText: 'Solo en exterior o carpa; en interior el viento se ignora.',
    usedBy: ['atmospheric', 'alignment', 'rigging', 'acoustics', 'visualizer3d'],
    reference: 'Manual §5.1 D: 10–15 m/s = peligro (límite estructural), > 15 m/s = crítico (bajar el sistema). Ostashev & Wilson (2015) para c_eff = c + v·û. «Detectar Clima» importa wind_speed_10m (media a 10 m).',
    limitations: [
      'Viento uniforme (sin perfil de altura ni turbulencia); la refracción por gradiente de viento no se modela.',
      'Los límites estructurales (PELIGRO/CRÍTICO) se comparan con la RÁFAGA de diseño (el mayor de este valor y windGustMs) y solo se emiten en exterior, no en carpa, aunque en carpa el viento sí se aplica al retardo y al rigging.',
      'En interior el viento no entra en la velocidad del sonido, el retardo ni la carga de viento, pero SÍ reduce el índice acousticAnalysis.predictedCoherence (con 12 m/s pasa de 0.83 a 0.33 en el proyecto base): la fórmula no distingue el recinto.',
      'El motor acepta hasta 1000 m/s sin fallar, sin sentido físico.'
    ]
  }),
  num({
    path: 'windGustMs', label: 'Viento: ráfaga de diseño (m/s)', section: 'env', aiAccess: 'confirm', unit: 'm/s', min: 0, max: 40, step: 0.1, typicalMin: 0, typicalMax: 20,
    description: 'Ráfaga de DISEÑO a la altura del array: es la que carga el rigging (presión de pico, EN 1991-1-4) y la que se compara con los límites operativos de viento. 0 = sin dato: el rigging usa la velocidad media como ráfaga, lo que subestima la carga (la ráfaga real suele ser 1.5–2 veces la media). Nunca se usa una ráfaga menor que la media.',
    relatedTo: ['windSpeed', 'venueType', 'paBoxCount', 'riggingCapPerPoint'],
    appliesWhen: [{ path: 'venueType', op: 'neq', value: 'indoor' }],
    appliesWhenText: 'Solo en exterior o carpa; en interior el viento se ignora.',
    usedBy: ['rigging'],
    reference: 'EN 1991-1-4 (presión de pico q_p, ec. 4.8; c_f ec. 7.7) en rigging.ts calculateWindForce; Manual §5.1 D (límites 10/15 m/s).',
    limitations: [
      '«Detectar Clima» la rellena con wind_gusts_10m de Open-Meteo: valor de MODELO para ahora a 10 m (Open-Meteo no documenta la agregación en `current`), no el máximo de la ventana del evento. Un array más alto o el terreno abierto reciben más viento: con la categoría de terreno II de la EN 1991-1-4, a 15–25 m de altura la velocidad de pico es ≈ 5–12 % mayor y la presión ≈ 11–26 % mayor que a 10 m; no se aplica ese perfil automáticamente.',
      'Viento uniforme sobre el array, en la dirección de la resultante peso+viento.'
    ]
  }),
  num({
    path: 'windDirection', label: 'Dirección hacia la que sopla (° rel. escenario)', section: 'env', unit: '°', min: 0, max: 360, step: 5,
    description: 'Dirección HACIA la que sopla el viento, en grados horarios desde el eje escenario→público: 0° = hacia el público (a favor del sonido), 90° = hacia la derecha mirando desde el escenario, 180° = hacia el escenario (en contra).',
    relatedTo: ['windSpeed', 'stageAzimuthDeg'],
    appliesWhen: [{ path: 'venueType', op: 'neq', value: 'indoor' }, gt('windSpeed', 0)],
    appliesWhenText: 'Solo con viento mayor que 0 en exterior o carpa.',
    usedBy: ['atmospheric', 'alignment', 'acoustics', 'visualizer3d'],
    reference: 'Manual §5.1 D (0° tailwind, 180° headwind, 90°/270° viento cruzado).',
    limitations: ['Solo cuenta la componente a lo largo de cada trayecto (c_eff = c + v·û); el viento cruzado no cambia el retardo.']
  }),
  num({
    path: 'stageAzimuthDeg', label: 'Azimut del Escenario (° desde el norte)', section: 'env', unit: '°', min: 0, max: 360, step: 5, aiAccess: 'readonly',
    description: 'Rumbo geográfico hacia el que apunta el PA. Solo sirve para convertir el viento de «Detectar Clima» (rumbo meteorológico) en dirección relativa al escenario.',
    relatedTo: ['windDirection', 'windFromBearingDeg'],
    usedBy: [],
    limitations: ['El motor no lo lee: solo la interfaz lo usa para convertir el viento de la API.', 'Si falta se asume 0° (PA hacia el norte), un supuesto.']
  }),
  num({
    path: 'windFromBearingDeg', label: 'Rumbo meteorológico del viento (importado)', section: 'internal', unit: '°', min: 0, max: 360, aiAccess: 'readonly',
    description: 'Rumbo DESDE el que sopla el viento según la API de clima (norte = 0°). Lo escribe el botón «Detectar Clima Local & Altitud»; un valor manual en «Dirección» lo borra.',
    relatedTo: ['windDirection', 'stageAzimuthDeg', 'windSpeed'],
    usedBy: [],
    limitations: ['El motor no lo lee. Su presencia indica que el viento se importó de una API (media y ráfaga a 10 m).', CONFIG_UI + '.']
  }),
  num({
    path: 'precedenceMs', label: 'Offset Psicoacústico (Efecto Haas)', section: 'env', unit: 'ms', min: 0, max: 30, step: 0.5, typicalMin: 5, typicalMax: 30,
    description: 'Margen que se añade al retardo de las torres para que lleguen un poco después del PA y la imagen sonora siga en el escenario (efecto de precedencia). Con 5–30 ms el motor recomienda la torre +3 dB sobre el main; con 0 ms (matemático) o fuera de la ventana, a igual nivel.',
    relatedTo: ['towers[].distance', 'towers[].height'],
    usedBy: ['alignment', 'splEngine', 'beamforming', 'resultsView'],
    reference: 'Haas, JAES 20(2), 1972: ventana de fusión 5–30 ms (HAAS_FUSION_WINDOW_MS en alignment.ts). La interfaz recomienda 10–15 ms para festivales; los presets usan 5 / 12 / 15 ms.',
    limitations: ['La ventana 5–30 ms es la intersección conservadora de las cifras de la literatura (cifras exactas del artículo sin verificar).', 'Los presets «Corporativo/Concierto/Festival» lo cambian junto con «SPL Objetivo» y «Distancia FOH».']
  }),

  // ===== Pestaña «Recinto» =====
  enm({
    path: 'venueType', label: 'Tipo de Recinto', section: 'env', aiAccess: 'confirm',
    description: 'Cambia qué modelos acústicos se aplican: reverberación y modos de sala solo en interior; viento y avisos estructurales solo en exterior.',
    options: [
      o('outdoor', 'Outdoor Open Air', 'Aire libre. Sin reverberación (RT60 = 0): solo sonido directo y efecto suelo. Aplica el viento y todos los avisos estructurales de viento.'),
      o('indoor', 'Indoor / Cerrado', 'Recinto cerrado. Calcula RT60 (Eyring), modos de sala, reflexiones tempranas, STI con campo reverberante y EQ de sala. El viento se ignora. Exige las dimensiones de la sala.'),
      o('semi-outdoor', 'Carpa / Cubierto', 'Carpa o cubierto. Para la acústica se trata como exterior (sin RT60 ni modos). La ocupación calienta y humedece el aire a medio camino entre exterior e interior. El viento se aplica pero sin los avisos de viento del exterior.')
    ],
    usedBy: ['acoustics', 'roomEQ', 'atmospheric', 'rigging', 'electrical', 'logistics', 'unifiedAnalysis', 'visualizer3d', 'pdfReport'],
    reference: 'Manual §5.3 G.',
    limitations: ['No existe un modelo acústico de carpa: «semi-outdoor» se comporta como exterior en acústica.', 'El sistema de puesta a tierra supuesto es TT en exterior y TN-S en el resto (electrical.ts).']
  }),
  enm({
    path: 'stageLayout', label: 'Tipo de Escenario', section: 'env',
    description: 'Disposición de escenario y público: fija cuántos arrays principales hay y cuánto se multiplican torres y logística. Con un layout distinto de proscenio, «Configuración» (estéreo/mono) deja de decidir el número de arrays.',
    relatedTo: ['mainPASetup', 'towers[].count'],
    options: [
      o('proscenium', 'Proscenium (Estándar Frontal)', 'Público frente al escenario. 1 array (mono) o 2 (estéreo L/R), según «Configuración».'),
      o('arena_360', 'Arena 360° (N/S/E/W)', '4 arrays (N/S/E/W) y la logística y las torres se multiplican por 4.'),
      o('circular', 'Teatro Circular / In-the-Round', 'Para el motor es igual que Arena 360°: 4 caras (N/S/E/W) y multiplicador 4.'),
      o('thrust', 'Thrust (Pasarela en T)', '3 arrays (izquierda, centro, derecha) y multiplicador 3. El manual recomienda sidefills dedicados.'),
      o('traverse', 'Traverse (Pasarela Central)', '2 arrays (lados A y B) y multiplicador 2.')
    ],
    usedBy: ['logistics', 'splEngine', 'coupling', 'alignment', 'acoustics', 'beamforming', 'heatmap3d', 'unifiedAnalysis', 'visualizer3d', 'dxfExport', 'pdfReport', 'projectHub'],
    reference: 'Manual §5.3 H.',
    limitations: ['Todos los arrays multizona se calculan mirando hacia +y (profundidad): no se orientan hacia sus zonas (splEngine.ts).', 'Los arrays multizona se reparten en una línea separada por «Ancho Escenario», no en 360° real.']
  }),
  enm({
    path: 'groundType', label: 'Superficie Suelo', section: 'env',
    description: 'Superficie sobre la que se propaga el sonido. Fija la reflexión de suelo (efecto peine en el punto objetivo) y, si es «Público», también la densidad de personas usada para estimar la capacidad.',
    relatedTo: ['venueOccupancy', 'expectedAttendees'],
    options: [
      o('grass', 'Césped', 'Césped o pradera normal (Nord2000 clase D, σ ≈ 200 kPa·s/m²). Absorbe parte de la reflexión.'),
      o('grass-compacted', 'Césped compactado (festival)', 'Césped pisado tras el montaje (clase E, σ ≈ 500 kPa·s/m²). Algo más reflectante que el césped.'),
      o('concrete', 'Concreto / Asfalto', 'Hormigón o asfalto denso (clase H): reflexión casi total y nulos de peine muy profundos.'),
      o('crowd', 'Público (Absorbente)', 'Público de pie sobre el área (estimación: clase A por encima de ~250 Hz). Además fija la densidad: 2.2 pax/m² en exterior y 2.0 en interior.'),
      o('sand', 'Arena', 'Arena suelta seca (clase D, estimación).'),
      o('wood', 'Madera (sin control en la interfaz)', 'Tarima o escenario de madera (clase G, estimación). No se puede elegir en la interfaz manual.'),
      o('carpet', 'Moqueta (sin control en la interfaz)', 'Moqueta fina sobre soporte rígido (clase G, estimación). No se puede elegir en la interfaz manual.')
    ],
    usedBy: ['acoustics', 'groundReflection', 'roomEQ'],
    reference: 'Nord2000 / CNOSSOS-EU (clases de impedancia, groundReflection.ts); Delany–Bazley.',
    limitations: ['Un único tipo de suelo uniforme para todo el recinto.', 'La interfaz solo ofrece 5 de los 7 valores (faltan madera y moqueta).', '«Público» mezcla dos conceptos: el suelo acústico y la densidad de la capacidad estimada.']
  }),
  num({
    path: 'backgroundNoiseDbA', label: 'Ruido de Fondo (dB(A)) · STI', section: 'env', unit: 'dB(A)', min: 20, max: 100, step: 1,
    description: 'Ruido en la zona de público, usado para la inteligibilidad (STI). Si no se indica, el motor supone 35 dB(A) en interior y 45 dB(A) en exterior o carpa. Con público conversando suele ser 60–75 dB(A).',
    usedBy: ['acoustics', 'resultsView', 'pdfReport'],
    reference: 'IEC 60268-16 (STI). Valores por defecto: DEFAULT_BACKGROUND_NOISE_DBA en acoustics.ts; Manual/interfaz: 60–75 dB(A) con público.',
    limitations: ['Si se deja vacío el motor usa un supuesto (se indica en los resultados como «supuesto, editable»).', 'La interfaz admite 0–130, pero por debajo de ≈ 20 dB(A) deja de ser realista.']
  }),
  int({
    path: 'expectedAttendees', label: 'Asistentes Esperados (opcional)', section: 'env', unit: 'personas', min: 0, max: 200000, step: 100,
    description: 'Aforo que el usuario espera. Si se indica, SUSTITUYE al aforo estimado por el motor (área × densidad). Vacío o 0 = cálculo automático.',
    relatedTo: ['groundType', 'venueOccupancy'],
    usedBy: ['acoustics'],
    limitations: ['Solo reemplaza la cifra de capacidad: no altera ningún otro cálculo (la ocupación acústica es «Ocupación del Recinto»).']
  }),
  num({
    path: 'venueOccupancy', label: 'Ocupación del Recinto (% Llenura)', section: 'env', unit: '%', min: 0, max: 100, step: 5, typicalMin: 0, typicalMax: 100,
    description: 'Porcentaje de llenado del recinto. Calienta y humedece el aire (más en interior que en exterior), añade absorción del público a HF y reduce el RT60 en interior.',
    relatedTo: ['venueType', 'temperature', 'humidity'],
    usedBy: ['acoustics', 'splEngine', 'roomEQ', 'alignment'],
    reference: 'acoustics.ts calculateOccupancyCorrection: ΔT = 5 °C × ocupación × factor (exterior 0.2, carpa 0.5, interior 1.0); ΔHR = 100 % × ocupación × (0.02 / 0.10 / 0.15).',
    limitations: ['Los factores de calor y humedad por tipo de recinto son estimaciones del motor.', 'El Manual §5.2 E da otras cifras (exterior +1 °C por cada 20 %, humedad +5 % / +20 %) que no coinciden con el motor ni con el panel «Impacto Acústico» de la interfaz.']
  }),

  // ===== ACÚSTICA DE SALA (solo interior) =====
  num({
    path: 'roomDimensions.length', label: 'Dimensiones (m) — L (largo)', section: 'venue', unit: 'm', min: 5, max: 300, step: 1,
    description: 'Largo de la sala (en la dirección escenario→fondo). Con ancho y alto da el volumen para el RT60, los modos de sala y las reflexiones; también acota dónde pueden estar torres, FOH y punto objetivo.',
    relatedTo: ['roomDimensions.width', 'roomDimensions.height', 'targetDistance', 'fohDistance', 'towers[].distance'],
    appliesWhen: [eq('venueType', 'indoor')], appliesWhenText: 'Solo con «Tipo de Recinto» = interior.',
    usedBy: ['acoustics', 'roomEQ', 'unifiedAnalysis', 'visualizer3d'],
    reference: 'Manual §5.4 I.',
    limitations: ['Sala paralelepípeda (cajón de zapatos), techo plano y un único material por superficie.', 'Con valores ≤ 0 el RT60, la distancia crítica y las reflexiones salen NaN/Infinity.']
  }),
  num({
    path: 'roomDimensions.width', label: 'Dimensiones (m) — W (ancho)', section: 'venue', unit: 'm', min: 5, max: 300, step: 1,
    description: 'Ancho de la sala. Entra en el volumen y en las reflexiones laterales; el escenario (distancia entre arrays) debe caber en él.',
    relatedTo: ['roomDimensions.length', 'roomDimensions.height', 'stageWidth'],
    appliesWhen: [eq('venueType', 'indoor')], appliesWhenText: 'Solo con «Tipo de Recinto» = interior.',
    usedBy: ['acoustics', 'roomEQ', 'unifiedAnalysis', 'visualizer3d'],
    reference: 'Manual §5.4 I.',
    limitations: ['Sala paralelepípeda con un único material por superficie.']
  }),
  num({
    path: 'roomDimensions.height', label: 'Dimensiones (m) — H (alto)', section: 'venue', unit: 'm', min: 2.5, max: 60, step: 0.5,
    description: 'Alto de la sala. Debe ser mayor que la altura de colgado del PA; fija el volumen y la reflexión del techo.',
    relatedTo: ['roomDimensions.length', 'roomDimensions.width', 'paHeight'],
    appliesWhen: [eq('venueType', 'indoor')], appliesWhenText: 'Solo con «Tipo de Recinto» = interior.',
    usedBy: ['acoustics', 'roomEQ', 'unifiedAnalysis', 'visualizer3d'],
    reference: 'Manual §5.4 I.',
    limitations: ['Techo plano y horizontal.']
  }),
  enm({
    path: 'roomDimensions.wallMaterial', label: 'Paredes', section: 'venue',
    description: 'Material (único) de las cuatro paredes. Fija su absorción por banda para el RT60 (Eyring) y el EQ de sala.',
    appliesWhen: [eq('venueType', 'indoor')], appliesWhenText: 'Solo con «Tipo de Recinto» = interior.',
    options: [
      o('concrete', 'Concreto', 'Muy reflectante (α ≈ 0.03 a 1 kHz en la tabla del motor): RT60 largo.'),
      o('brick', 'Ladrillo', 'Reflectante (α ≈ 0.04 a 1 kHz).'),
      o('drywall', 'Drywall / Pladur', 'Reflectante en medios y agudos, algo absorbente en graves (α ≈ 0.05 a 1 kHz).'),
      o('wood', 'Madera', 'Moderadamente absorbente (α ≈ 0.10 a 1 kHz).'),
      o('curtain', 'Cortinaje Pesado', 'Muy absorbente (α ≈ 0.60 a 1 kHz): acorta mucho el RT60.')
    ],
    usedBy: ['acoustics', 'roomEQ'],
    reference: 'MATERIAL_ABSORPTION_BY_FREQ en constants.ts (ISO 354 / ASTM C423 según el código). Los α del Manual §5.4 J difieren de la tabla del motor.',
    limitations: ['Un solo material para las cuatro paredes.']
  }),
  enm({
    path: 'roomDimensions.ceilingMaterial', label: 'Techo', section: 'venue',
    description: 'Material del techo. Fija su absorción por banda para el RT60 y la reflexión del techo.',
    appliesWhen: [eq('venueType', 'indoor')], appliesWhenText: 'Solo con «Tipo de Recinto» = interior.',
    options: [
      o('concrete', 'Concreto', 'Muy reflectante (α ≈ 0.03 a 1 kHz).'),
      o('acoustic_tile', 'Cielo Acústico', 'Muy absorbente (α ≈ 0.70 a 1 kHz).'),
      o('metal', 'Metal / Estructura', 'Reflectante (α ≈ 0.05 a 1 kHz).'),
      o('wood', 'Madera', 'Moderadamente absorbente (α ≈ 0.10 a 1 kHz).')
    ],
    usedBy: ['acoustics', 'roomEQ'],
    reference: 'MATERIAL_ABSORPTION_BY_FREQ en constants.ts.'
  }),
  enm({
    path: 'roomDimensions.floorMaterial', label: 'Suelo de la sala', section: 'venue',
    description: 'Material del suelo de la sala. Entra en el RT60 y fija el suelo de debajo del público para el efecto suelo en graves.',
    appliesWhen: [eq('venueType', 'indoor')], appliesWhenText: 'Solo con «Tipo de Recinto» = interior.',
    options: [
      o('concrete', 'Concreto', 'Muy reflectante (α ≈ 0.03 a 1 kHz). Valor por defecto.'),
      o('carpet', 'Moqueta', 'Absorbente en agudos (α ≈ 0.35 a 1 kHz).'),
      o('wood', 'Madera', 'Moderadamente absorbente (α ≈ 0.10 a 1 kHz).'),
      o('tile', 'Baldosa', 'Muy reflectante (α ≈ 0.02 a 1 kHz).')
    ],
    usedBy: ['acoustics', 'roomEQ', 'groundReflection'],
    reference: 'MATERIAL_ABSORPTION_BY_FREQ en constants.ts.',
    limitations: [CONFIG_UI + ': el valor por defecto (concreto) no se puede cambiar desde la pantalla.']
  }),
  bool({
    path: 'roomDimensions.useFieldMeasuredRT60', label: 'Usar RT60 Medido en Campo', section: 'venue',
    description: 'Sustituye el RT60 teórico (Eyring + público + aire) por el valor medido en la sala a 1 kHz (SMAART, REW, método del globo).',
    relatedTo: ['roomDimensions.fieldRT60'],
    appliesWhen: [eq('venueType', 'indoor')], appliesWhenText: 'Solo con «Tipo de Recinto» = interior.',
    usedBy: ['acoustics', 'roomEQ', 'unifiedAnalysis'],
    reference: 'Manual §5.4 L; ISO 3382 (medición del RT60).'
  }),
  num({
    path: 'roomDimensions.fieldRT60', label: 'RT60 @ 1kHz (segundos)', section: 'venue', unit: 's', min: 0.1, max: 10, step: 0.01, typicalMin: 0.4, typicalMax: 4,
    description: 'RT60 medido en la sala a 1 kHz. Con «Usar RT60 Medido en Campo» marcado sustituye al calculado; entra en el STI, la distancia crítica y el EQ de sala.',
    relatedTo: ['roomDimensions.useFieldMeasuredRT60'],
    appliesWhen: [eq('venueType', 'indoor'), { path: 'roomDimensions.useFieldMeasuredRT60', op: 'truthy' }],
    appliesWhenText: 'Solo en interior con «Usar RT60 Medido en Campo» marcado.',
    usedBy: ['acoustics', 'roomEQ', 'unifiedAnalysis'],
    reference: 'Manual §5.4 L. El motor ignora el valor si es ≤ 0.',
    limitations: ['Un valor ≤ 0 se ignora en silencio y se vuelve al RT60 teórico.']
  }),
  // Las siete claves (125Hz … 8kHz) empiezan por un número: el analizador de rutas del validador (`parsePath`) y la forma de
  // ruta que exige el Worker las rechazan. Se registran como UN grupo de solo lectura; la IA no puede proponerlas.
  { path: 'roomDimensions.fieldRT60Bands', kind: 'object', label: 'RT60 medido por banda de octava (s)', section: 'venue', aiAccess: 'readonly',
    description: 'Grupo opcional con el RT60 medido por banda de octava, en segundos (0.1–10), con las claves 125Hz, 250Hz, 500Hz, 1kHz, 2kHz, 4kHz y 8kHz. Solo lo usa el EQ de sala cuando se marca «Usar RT60 Medido en Campo».',
    relatedTo: ['roomDimensions.fieldRT60', 'roomDimensions.useFieldMeasuredRT60'],
    appliesWhen: [eq('venueType', 'indoor'), { path: 'roomDimensions.useFieldMeasuredRT60', op: 'truthy' }],
    appliesWhenText: 'Solo en interior con «Usar RT60 Medido en Campo» marcado.',
    usedBy: ['roomEQ'],
    limitations: [CONFIG_UI + '.', 'Solo lo lee el EQ de sala (roomEQ.ts) y, en 125 Hz, el análisis de modos; el RT60 del STI usa solo «RT60 @ 1kHz».', 'Sus claves empiezan por un número, que el analizador de rutas del validador no admite: se registra como un único grupo y la IA no puede proponerlo.'] },

  // ===== SISTEMA PRINCIPAL (PA) =====
  enm({
    path: 'mainPASetup', label: 'Configuración', section: 'main',
    description: 'Estéreo (dos arrays L/R) o mono (un array central). Solo decide el número de arrays en el layout «Proscenium»; en los demás layouts lo fija el layout.',
    relatedTo: ['stageLayout', 'stageWidth'],
    options: [
      o('stereo', 'Stereo (L/R Arrays)', 'Dos arrays, izquierdo y derecho, separados «Ancho Escenario». Estándar. Duplica cajas, amplificadores y rigging.'),
      o('mono', 'Mono / Center Array', 'Un solo array central. Para recintos pequeños o voz.')
    ],
    appliesWhen: [eq('stageLayout', 'proscenium')], appliesWhenText: 'Solo cuenta con el layout «Proscenium»; los demás fijan el número de arrays por su cuenta.',
    usedBy: ['splEngine', 'logistics', 'alignment', 'beamforming', 'acoustics', 'dxfExport', 'visualizer3d', 'pdfReport'],
    reference: 'Manual §6.1 A.',
    limitations: ['En layouts distintos de proscenio no cambia la simulación (cajas, amplificadores, margen, mapas); solo cambia el listado de materiales.', 'El listado de materiales cuenta los arreglos de rigging como la logística (proscenio: 1 o 2; 360°: 4; thrust: 3; traverse: 2), más torres y out fills (corregido el 2026-10-21; antes usaba «estéreo ? 2 : 1»).']
  }),
  cat('speakers.top', {
    path: 'paModel', label: 'Modelo Main (Top)', section: 'main',
    description: 'Modelo de caja del array principal. Fija SPL máximo a 1 m, peso, cobertura vertical, altura de caja y dimensiones frontales (carga de viento). El valor guardado es «Marca Modelo (SPL nnn)».',
    relatedTo: ['paBoxCount', 'splayAngles', 'riggingCapPerPoint'],
    usedBy: ['splEngine', 'coupling', 'acoustics', 'rigging', 'logistics', 'beamforming', 'roomEQ', 'pdfReport'],
    reference: 'Manual §6.1 B (catálogo de hojas de datos de los fabricantes).',
    limitations: ['Un único modelo para todos los arrays principales (L/R y zonas).', 'Si el nombre no se encuentra en el catálogo el motor usa un genérico de 140 dB y 50 kg por caja y lo avisa; los datos de directividad horizontal solo existen para parte del catálogo.', 'El catálogo no incluye curvas de respuesta medidas (GLL/CLF).']
  }),
  int({
    path: 'paBoxCount', label: 'Cajas Main por Lado', section: 'main', unit: 'cajas', min: 1, max: 24, step: 1, typicalMin: 4, typicalMax: 16, aiAccess: 'confirm',
    description: 'Número de cajas de cada array principal. Cambia mucho el nivel (+6 dB al duplicar en campo lejano), el peso, el rigging, los amplificadores y el presupuesto.',
    relatedTo: ['splayAngles', 'paHeight', 'riggingCapPerPoint', 'riggingPointsPerArray'],
    usedBy: ['splEngine', 'coupling', 'acoustics', 'rigging', 'logistics', 'beamforming', 'dxfExport', 'visualizer3d', 'pdfReport'],
    reference: 'Manual §6.1 C: estándar 8–12, festivales 14–18; el motor avisa por encima de 16 (index.ts).',
    limitations: ['El motor acepta hasta 100 cajas sin fallar, pero el control de la interfaz y el manual limitan a 24.', 'Con 0 casi todo el resultado se invalida; un campo vacío (NaN o null) se sustituye por el valor por defecto en la frontera del motor.']
  }),
  num({
    path: 'paHeight', label: 'Altura Array (m)', section: 'main', unit: 'm', min: 2, max: 40, step: 0.1, typicalMin: 5, typicalMax: 18,
    description: 'Altura sobre el suelo a la que se cuelga el array. El manual la define como el centro acústico del array, pero el motor la usa como la altura de la CAJA SUPERIOR; las demás cuelgan por debajo.',
    relatedTo: ['paBoxCount', 'splayAngles', 'targetDistance', 'roomDimensions.height'],
    usedBy: ['splEngine', 'coupling', 'acoustics', 'alignment', 'beamforming', 'groundReflection', 'logistics', 'visualizer3d', 'dxfExport', 'pdfReport'],
    reference: 'Manual §6.1 D: típico 8–12 m, festivales 12–18 m. El oyente se modela a 1.7 m de altura de oído (index.ts).',
    limitations: ['Semántica: el motor coloca la caja SUPERIOR a esta altura (arrayGeometry.ts); el manual habla de centro del array.', 'Por debajo de la altura de oído (1.7 m) el cálculo pierde sentido físico aunque no devuelva NaN.']
  }),
  num({
    path: 'stageWidth', label: 'Ancho Escenario (m)', section: 'main', unit: 'm', min: 2, max: 120, step: 0.5, typicalMin: 12, typicalMax: 20,
    description: 'Distancia entre los arrays izquierdo y derecho (cada uno a ±ancho/2). También acota el ancho del área de cobertura (3 × el ancho, mínimo 40 m) y la separación de los arrays multizona.',
    relatedTo: ['fohDistance', 'mainPASetup', 'roomDimensions.width'],
    usedBy: ['splEngine', 'alignment', 'beamforming', 'acoustics', 'logistics', 'unifiedAnalysis', 'dxfExport', 'visualizer3d'],
    reference: 'Manual §6.1 E: recomendado 12–20 m; FOH ≈ 1.5 × ancho.'
  }),

  // ----- Subwoofers -----
  cat('speakers.sub', {
    path: 'subModel', label: 'Modelo de Subwoofer', section: 'main',
    description: 'Modelo de subwoofer. Fija SPL máximo a 1 m y peso. El valor guardado es «Marca Modelo (SPL nnn)».',
    relatedTo: ['subBoxCount', 'subArrayMode'],
    appliesWhen: [gt('subBoxCount', 0)], appliesWhenText: 'Solo con al menos un subwoofer.',
    usedBy: ['splEngine', 'subwoofer', 'acoustics', 'logistics', 'unifiedAnalysis', 'pdfReport'],
    reference: 'Manual §6.2 F.',
    limitations: ['Un único modelo para todos los subs. El catálogo no publica la banda de trabajo: el motor supone 31.5–100 Hz para todos.', 'Si el dato del fabricante es de campo libre, el motor suma 6.02 dB de suelo; si no declara el espacio de referencia, supone semiespacio.']
  }),
  enm({
    path: 'subArrayMode', label: 'Topología / Modo', section: 'main',
    description: 'Cómo se disponen y procesan los subs: en línea (omni), en cardioide con fila trasera invertida, o en columna end-fire con retardos. Cambia el rechazo hacia el escenario, el retardo sub↔main y la logística.',
    relatedTo: ['subBoxCount', 'subDistance', 'crossoverFreq'],
    options: [
      o('omni', 'Omnidireccional (Estándar)', 'Línea de subs en el suelo, todos en fase. Máxima eficiencia al frente, pero irradian igual hacia atrás (escenario). En interior el motor lo avisa por acumulación de graves.'),
      o('cardioid', 'Cardioide Invertido (CSA)', 'Fila frontal (60 %) y fila trasera (40 %) con polaridad invertida y retardo d/c: reduce el nivel hacia el escenario. Necesita al menos 3 subs para que exista la fila trasera.'),
      o('end-fire', 'End-Fire Line', 'Columna de subs en profundidad con retardos progresivos que empuja la energía hacia el público. Necesita al menos 2 subs y espacio: (N−1)·1.5 m de profundidad; añade un retardo al main.')
    ],
    appliesWhen: [gt('subBoxCount', 0)], appliesWhenText: 'Solo con al menos un subwoofer.',
    usedBy: ['splEngine', 'subwoofer', 'alignment', 'acoustics', 'unifiedAnalysis', 'dxfExport', 'visualizer3d', 'pdfReport'],
    reference: 'Manual §6.2 G.',
    limitations: ['El proyecto no guarda la geometría real de los subs: el motor supone paso fijo de 1.5 m entre cajas y entre filas y cada caja como fuente omnidireccional.', 'El rechazo de «subArrayStats» reparte el CSA 2/3 delante y 1/3 detrás, mientras que la suma del sistema usa 60 %/40 %.']
  }),
  int({
    path: 'subBoxCount', label: 'Cantidad Total Subs', section: 'main', unit: 'cajas', min: 0, max: 64, step: 1, typicalMin: 4, typicalMax: 48, aiAccess: 'confirm',
    description: 'Número total de subwoofers del sistema (suma de todas las filas). Cambia el nivel de graves, el peso, los amplificadores y la capacidad eléctrica necesaria.',
    relatedTo: ['subModel', 'subArrayMode'],
    usedBy: ['splEngine', 'subwoofer', 'alignment', 'acoustics', 'logistics', 'unifiedAnalysis', 'dxfExport', 'visualizer3d', 'pdfReport'],
    reference: 'Manual §6.2 H: típico 8–16 en recintos pequeños/medianos, festivales 24–48.',
    limitations: ['Los subs se agrupan en un único bloque centrado en x = 0 a la profundidad «Offset Físico Subs»; no hay subs laterales ni distribuidos.', 'Con 0 subs el motor sigue calculando la alineación sub↔main (retardo, polaridad, suma de fase) y el SPL máximo de subs con el modelo elegido: esos resultados no describen ningún sistema real.', 'El motor acepta valores mayores que 64 sin fallar, pero la interfaz limita a 64.']
  }),

  // ----- Frontfills / Outfills -----
  bool({
    path: 'frontFill.enabled', label: 'Frontfills', section: 'main',
    description: 'Activa los altavoces de relleno frontal, al borde del escenario, para las primeras filas (0–5 m).',
    relatedTo: ['frontFill.model', 'frontFill.count', 'frontFill.spacing'],
    usedBy: ['splEngine', 'logistics', 'unifiedAnalysis', 'visualizer3d', 'pdfReport'],
    reference: 'Manual §6.3 I: útil con escenarios altos (> 1.5 m).',
    limitations: ['Geometría fija supuesta por el motor: línea recta a 1 m del escenario y 0.5 m de altura, sin inclinación ni posición editable; se evalúa a 3 m.']
  }),
  cat('speakers.fill', {
    path: 'frontFill.model', label: 'Modelo (Frontfill)', section: 'main',
    description: 'Modelo de las cajas de frontfill (la lista de la interfaz es la de cajas «top»).',
    appliesWhen: [eq('frontFill.enabled', true)], appliesWhenText: 'Solo con los frontfills activados.',
    usedBy: ['splEngine', 'logistics', 'pdfReport'],
    limitations: ['Si no se encuentra en el catálogo el motor usa valores genéricos (130 dB, 20 kg).']
  }),
  int({
    path: 'frontFill.count', label: 'Cantidad (Frontfill)', section: 'main', unit: 'cajas', min: 1, max: 40, step: 1,
    description: 'Número de cajas de frontfill, repartidas en línea con la «Separación».',
    relatedTo: ['frontFill.spacing', 'stageWidth'],
    appliesWhen: [eq('frontFill.enabled', true)], appliesWhenText: 'Solo con los frontfills activados.',
    usedBy: ['splEngine', 'logistics', 'unifiedAnalysis', 'visualizer3d', 'pdfReport'],
    limitations: ['Un campo vacío (NaN o null) se sustituye por el valor por defecto en la frontera del motor.']
  }),
  num({
    path: 'frontFill.spacing', label: 'Separación (m)', section: 'main', unit: 'm', min: 0.5, max: 10, step: 0.5,
    description: 'Separación entre cajas de frontfill. Con el número de cajas fija el ancho cubierto (centrado en el eje).',
    relatedTo: ['frontFill.count', 'stageWidth'],
    appliesWhen: [eq('frontFill.enabled', true)], appliesWhenText: 'Solo con los frontfills activados.',
    usedBy: ['splEngine', 'unifiedAnalysis', 'visualizer3d', 'pdfReport'],
    limitations: ['Con 0 el motor usa 2 m (valor de respaldo).']
  }),
  bool({
    path: 'outFill.enabled', label: 'Outfills / Side PA', section: 'main',
    description: 'Activa los arrays laterales de cobertura exterior (izquierda y derecha) para audiencia fuera del ángulo del PA principal.',
    relatedTo: ['outFill.model', 'outFill.count'],
    usedBy: ['splEngine', 'logistics', 'unifiedAnalysis', 'visualizer3d', 'pdfReport'],
    reference: 'Manual §6.3 J: recintos anchos (> 30 m) o escenarios thrust.',
    limitations: ['El proyecto no guarda posición ni ángulo de los outfills: el motor los coloca a ±(ancho/2 + 2 m) y 0.8 × la altura del PA, como columnas rectas; no calcula su retardo, nivel ni trim.']
  }),
  cat('speakers.fill', {
    path: 'outFill.model', label: 'Modelo (Outfill)', section: 'main',
    description: 'Modelo de las cajas de outfill (la lista de la interfaz es la de cajas «top»).',
    appliesWhen: [eq('outFill.enabled', true)], appliesWhenText: 'Solo con los outfills activados.',
    usedBy: ['splEngine', 'logistics', 'pdfReport'],
    limitations: ['Si no se encuentra en el catálogo el motor usa valores genéricos (138 dB, 30 kg).']
  }),
  int({
    path: 'outFill.count', label: 'Cajas por Lado (Outfill)', section: 'main', unit: 'cajas', min: 1, max: 24, step: 1,
    description: 'Número de cajas de cada outfill (izquierdo y derecho); el total es el doble.',
    appliesWhen: [eq('outFill.enabled', true)], appliesWhenText: 'Solo con los outfills activados.',
    usedBy: ['splEngine', 'logistics', 'unifiedAnalysis', 'visualizer3d', 'pdfReport'],
    limitations: ['Los outfills cuentan en logística, patch y BOM como 2 arrays más de rigging.']
  }),
  list({
    path: 'splayAngles', label: 'Ángulos de Separación (Splay)', section: 'main', unit: '°', min: -30, max: 30, listFormat: 'csv', listLength: { max: 24 },
    description: 'Ángulos entre cajas del array, de arriba abajo, separados por comas. El PRIMER valor es el ángulo de sitio (bumper→caja 1); los siguientes son los splays entre cajas consecutivas. Debe haber tantos valores como cajas; los que falten valen 0.',
    relatedTo: ['paBoxCount', 'paModel', 'paHeight', 'targetDistance'],
    usedBy: ['coupling', 'splEngine', 'acoustics', 'rigging', 'beamforming', 'groundReflection', 'unifiedAnalysis', 'visualizer3d', 'pdfReport'],
    reference: 'Manual §6.4 (el texto dice «una menos que cajas», pero la interfaz y el motor usan una por caja). Urban, Heil & Bauman, JAES 51(10), 2003 (WST); el motor marca «FALLO WST» si algún valor supera 10° (acoustics.ts analyzeWSTCriteria).',
    limitations: [
      'Con la lista vacía el array se calcula recto (0° entre cajas) pero la cobertura vertical se estima con 1.5° por caja: dos supuestos distintos para el mismo caso.',
      'El primer valor es el sitio y no abre el arreglo; el aviso WST lo cuenta igualmente como splay.',
      'El máximo splay real depende del modelo de caja y no está en el catálogo.',
      'Los ángulos sobrantes se ignoran; los que faltan se toman como 0.'
    ]
  }),

  // ===== MONITORES Y ESCENARIO =====
  bool({
    path: 'monitorConfig.wedges.enabled', label: 'Pisos (Wedges)', section: 'monitors',
    description: 'Activa los monitores de piso. Cuentan en pesos, amplificadores, patch, lista de materiales y PDF; no entran en la suma acústica del público.',
    usedBy: ['logistics', 'visualizer3d', 'pdfReport'],
    reference: 'Manual §7.1.',
    limitations: ['Los monitores no se incluyen en ningún cálculo de nivel, cobertura ni STI.']
  }),
  cat('monitors.wedge', {
    path: 'monitorConfig.wedges.model', label: 'Modelo (Pisos)', section: 'monitors',
    description: 'Modelo de monitor de piso (catálogo de monitores).',
    appliesWhen: [eq('monitorConfig.wedges.enabled', true)], appliesWhenText: 'Solo con los pisos activados.',
    usedBy: ['logistics', 'pdfReport'],
    limitations: ['Solo aporta el peso (25 kg de respaldo si no se encuentra).']
  }),
  int({
    path: 'monitorConfig.wedges.count', label: 'Cantidad Total (Pisos)', section: 'monitors', unit: 'unidades', min: 1, max: 64, step: 1, typicalMin: 6, typicalMax: 10,
    description: 'Número total de wedges en el escenario.',
    appliesWhen: [eq('monitorConfig.wedges.enabled', true)], appliesWhenText: 'Solo con los pisos activados.',
    usedBy: ['logistics', 'pdfReport'],
    reference: 'Manual §7.1 B: típico 6–10 (banda de 5–7 personas).'
  }),
  int({
    path: 'monitorConfig.wedges.mixes', label: 'Mezclas', section: 'monitors', unit: 'mezclas', min: 1, max: 32, step: 1, typicalMin: 6, typicalMax: 16,
    description: 'Número de mezclas de monitor independientes (1–2 por músico).',
    appliesWhen: [eq('monitorConfig.wedges.enabled', true)], appliesWhenText: 'Solo con los pisos activados.',
    usedBy: ['pdfReport'],
    reference: 'Manual §7.1 C: estándar 6–8, grandes shows 12–16.',
    limitations: ['Solo aparece en el PDF; no afecta a ningún cálculo (ni a las salidas del procesador).']
  }),
  bool({
    path: 'monitorConfig.sidefills.enabled', label: 'Sidefills', section: 'monitors',
    description: 'Activa los sidefills (monitores laterales de escenario). Cuentan en pesos, amplificadores, patch y BOM; no entran en la suma acústica del público.',
    usedBy: ['logistics', 'visualizer3d', 'pdfReport'],
    reference: 'Manual §7.2.',
    limitations: ['No intervienen en ningún cálculo de nivel o cobertura.']
  }),
  cat('monitors.sidefill', {
    path: 'monitorConfig.sidefills.model', label: 'Modelo (Sidefills)', section: 'monitors',
    description: 'Modelo de sidefill (catálogo de monitores).',
    appliesWhen: [eq('monitorConfig.sidefills.enabled', true)], appliesWhenText: 'Solo con los sidefills activados.',
    usedBy: ['logistics', 'pdfReport'],
    limitations: ['Solo aporta el peso (30 kg de respaldo si no se encuentra).']
  }),
  int({
    path: 'monitorConfig.sidefills.count', label: 'Cajas Totales (L+R)', section: 'monitors', unit: 'cajas', min: 1, max: 16, step: 1, typicalMin: 2, typicalMax: 4,
    description: 'Cajas de sidefill sumando ambos lados. Use un número par para repartir igual entre izquierda y derecha.',
    appliesWhen: [eq('monitorConfig.sidefills.enabled', true)], appliesWhenText: 'Solo con los sidefills activados.',
    usedBy: ['logistics', 'pdfReport'],
    reference: 'Manual §7.2 E: típico 2–4 cajas.',
    limitations: ['Con un número impar el patch (generatePatchList divide entre 2) deja una caja sin asignar; con 1 caja no asigna ninguna.']
  }),
  bool({
    path: 'monitorConfig.iems.enabled', label: 'IEMs (In-Ears)', section: 'monitors',
    description: 'Activa los sistemas de monitoreo inalámbrico intraural.',
    usedBy: ['pdfReport'],
    reference: 'Manual §7.3.',
    limitations: ['Solo aparece en el PDF; no afecta a ningún cálculo, lista de materiales ni red.']
  }),
  int({
    path: 'monitorConfig.iems.count', label: 'Cantidad de Sistemas (IEMs)', section: 'monitors', unit: 'sistemas', min: 1, max: 64, step: 1, typicalMin: 5, typicalMax: 10,
    description: 'Número de sistemas IEM inalámbricos (uno por músico principal).',
    appliesWhen: [eq('monitorConfig.iems.enabled', true)], appliesWhenText: 'Solo con los IEMs activados.',
    usedBy: ['pdfReport'],
    reference: 'Manual §7.3 F: típico 5–10.',
    limitations: ['Solo aparece en el PDF.']
  }),
  enm({
    path: 'monitorConfig.iems.type', label: 'Tipo (IEMs)', section: 'monitors',
    description: 'Mezcla estéreo o mono para los IEMs.',
    options: [o('stereo', 'Stereo', 'Mezcla estéreo: más inmersiva, más ancho de banda de RF.'), o('mono', 'Mono', 'Mezcla mono: más sencilla y con menor ancho de banda de RF.')],
    appliesWhen: [eq('monitorConfig.iems.enabled', true)], appliesWhenText: 'Solo con los IEMs activados.',
    usedBy: ['pdfReport'],
    reference: 'Manual §7.3 G.',
    limitations: ['Solo aparece en el PDF.']
  }),

  // ===== CONTROL FOH & DRIVE =====
  cat('consoles', {
    path: 'fohConfig.consoleModel', label: 'Consola FOH Preferida', section: 'control',
    description: 'Modelo de consola de FOH. Solo documenta el rider (PDF, lista de materiales y equipos del breaker de FOH); no valida entradas/salidas de la consola.',
    relatedTo: ['fohConfig.consoleQuantity'],
    usedBy: ['logistics', 'electrical', 'pdfReport'],
    reference: 'Manual §8.1 B.',
    limitations: ['El manual indica que sirve para «cálculo de I/O» y «validación de outputs», pero el motor no lo hace: solo valida las salidas del Drive Processor.']
  }),
  int({
    path: 'fohConfig.consoleQuantity', label: 'Consola FOH Preferida (cantidad)', section: 'control', unit: 'consolas', min: 1, max: 4, step: 1,
    description: 'Número de consolas (2 = consola de respaldo redundante, según el manual).',
    usedBy: ['pdfReport'],
    reference: 'Manual §8.1 A.',
    limitations: ['Solo aparece en el PDF: la lista de materiales siempre cuenta 1 consola y el consumo eléctrico no la incluye.']
  }),
  cat('processors', {
    path: 'fohConfig.driveProcessor', label: 'Drive Processor', section: 'control',
    description: 'Procesador de sistema (matriz). El motor comprueba que sus salidas bastan para PA, subs, torres y fills; si el modelo no está en la tabla supone 4 entradas y 4 salidas.',
    relatedTo: ['towers[].count', 'frontFill.enabled', 'outFill.enabled'],
    usedBy: ['logistics', 'electrical', 'pdfReport'],
    reference: 'Manual §8.2; DRIVE_PROCESSOR_CAPS en constants.ts.',
    limitations: ['La interfaz solo ofrece 5 procesadores aunque la tabla del motor contiene más de 40.', 'Un nombre fuera de la tabla se trata como 4×4 sin avisar.']
  }),
  enm({
    path: 'fohConfig.consoleMode', label: 'Modo de Operación', section: 'control',
    description: 'Arquitectura del control (una consola, respaldo, monitores separados, split de festival o feed de transmisión). Es informativo: se imprime en el PDF.',
    options: [
      o('Main Only', 'Main Only (Solo FOH)', 'Una sola consola para todo el sistema.'),
      o('Main + Backup', 'Main + Backup (Redundante)', 'Dos consolas en espejo con conmutación instantánea.'),
      o('FOH + Monitors', 'FOH + Monitores (Separados)', 'Consola de FOH y consola de monitores independientes.'),
      o('Split (A/B)', 'Split A/B (Festivales)', 'FOH dividido en dos zonas (escenario A / escenario B).'),
      o('Broadcast Feed', 'Broadcast Feed', 'Feed dedicado para transmisión de TV o streaming.')
    ],
    usedBy: ['pdfReport'],
    reference: 'Manual §8.3.',
    limitations: ['No afecta a ningún cálculo.', 'La opción «Split A/B» de la interfaz guarda el texto «Split (A/B» (sin el paréntesis final), que no coincide con el valor del tipo (ConfigurationView.tsx).']
  }),
  enm({
    path: 'fohConfig.snakeType', label: 'Transporte / Snake', section: 'control',
    description: 'Cómo viaja el audio entre el escenario y el FOH. El motor valida la distancia FOH para cobre analógico y CAT6.',
    relatedTo: ['fohDistance'],
    options: [
      o('digital_fiber', 'Fibra Óptica (Optocore/Redundante)', 'Fibra: distancias largas e inmune a interferencias; el motor no impone límite de distancia.'),
      o('digital_cat6', 'Digital CAT6 (Dante/AES50)', 'Ethernet CAT6: el motor lo marca CRÍTICO si la distancia FOH supera 90 m.'),
      o('analog_copper', 'Analógico (Cobre Multipin)', 'Multipar de cobre: el motor avisa de pérdida de HF si la distancia FOH supera 100 m.'),
      o('mixed', 'Híbrido (Digital + Analog Backup)', 'Digital principal con respaldo analógico; sin validación de distancia en el motor.')
    ],
    usedBy: ['logistics', 'pdfReport'],
    reference: 'SNAKE_LIMITS en constants.ts (cobre 100 m, CAT6 90 m, fibra 2000 m); Manual §8.4.',
    limitations: ['Para la fibra (2000 m) y el modo híbrido el motor no valida la distancia.']
  }),
  str({
    path: 'fohConfig.fohInfrastructure', label: 'Infraestructura FOH', section: 'control',
    description: 'Texto libre que describe la plataforma del FOH (p. ej. «Riser 4x3 m, altura 1.2 m»).',
    usedBy: ['pdfReport'],
    reference: 'Manual §8.5.',
    limitations: ['Solo aparece en el PDF.']
  }),
  str({
    path: 'fohConfig.notes', label: 'Notas FOH', section: 'control', aiAccess: 'readonly',
    description: 'Notas del usuario sobre el FOH. Campo reservado; la interfaz manual no lo muestra.',
    usedBy: [],
    limitations: [CONFIG_UI + '.', 'Ningún módulo lo lee.']
  }),

  // ===== OBJETIVOS DE CALIBRACIÓN =====
  num({
    path: 'subDistance', label: 'Offset Físico Subs (m)', section: 'targets', unit: 'm', min: -20, max: 30, step: 0.1, typicalMin: 0, typicalMax: 5,
    description: 'Posición de los subs respecto a la línea del PA, en metros hacia el público (positivo = más cerca del público, delante del escenario). Fija el retardo y la polaridad sub↔main.',
    relatedTo: ['subArrayMode', 'crossoverFreq', 'crossoverFilterType', 'fohDistance', 'targetDistance'],
    appliesWhen: [gt('subBoxCount', 0)], appliesWhenText: 'Solo con al menos un subwoofer.',
    usedBy: ['alignment', 'splEngine', 'subwoofer', 'acoustics', 'unifiedAnalysis', 'dxfExport', 'visualizer3d'],
    reference: 'Manual §9.2: 0 m = subs volados con los tops, 2–5 m = apilados delante del escenario, negativo = detrás del escenario (raro).',
    limitations: ['Un único valor para todo el bloque de subs; el motor lo toma como la posición de la fila frontal.', 'El retardo se calcula para el oyente de referencia en el FOH (o a 2/3 del punto objetivo si no hay FOH).']
  }),
  num({
    path: 'crossoverFreq', label: 'Frec. Crossover (Hz)', section: 'targets', unit: 'Hz', min: 30, max: 200, step: 1, typicalMin: 80, typicalMax: 100,
    description: 'Frecuencia a la que el DSP divide la señal entre subs y tops. Fija la fase relativa y el retardo/polaridad sub↔main, y se comprueba contra los modos de sala en interior.',
    relatedTo: ['crossoverFilterType', 'subDistance', 'subArrayMode', 'subModel'],
    usedBy: ['alignment', 'subwoofer', 'crossoverIntegration', 'acoustics', 'unifiedAnalysis', 'pdfReport'],
    reference: 'Manual §9.3: típico 80 Hz, 90 Hz o 100 Hz.',
    limitations: ['El motor supone que los subs trabajan entre 31.5 y 100 Hz (SUB_SPECTRUM_RANGE_HZ): un cruce mayor de 100 Hz no está bien representado.', 'El motor acepta de 1 a 20 000 Hz sin fallar, sin sentido físico.']
  }),
  enm({
    path: 'crossoverFilterType', label: 'Tipo Filtro DSP', section: 'targets',
    description: 'Familia y pendiente del filtro de cruce entre subs y tops. Determina la fase relativa en el cruce (si hay que invertir la polaridad del sub) y el retardo de grupo.',
    relatedTo: ['crossoverFreq', 'subDistance'],
    options: [
      o('LR24', 'L-R 24dB/oct (Std)', 'Linkwitz-Riley de 24 dB/oct: estándar; suma en fase en el cruce y gira la fase 360°.'),
      o('BW24', 'Butterworth 24dB', 'Butterworth de 24 dB/oct: la misma pendiente que LR24; en el motor tiene la misma fase relativa (0°) y rotación total (360°).'),
      o('BW12', 'Butterworth 12dB', 'Butterworth de 12 dB/oct: pendiente suave y menor retardo de grupo; la fase relativa es 180°, por lo que el sub suele requerir polaridad invertida.'),
      o('LR48', 'L-R 48dB/oct (sin control en la interfaz)', 'Linkwitz-Riley de 48 dB/oct: pendiente muy pronunciada, retardo de grupo de un periodo y rotación de 720°. No se puede elegir en la interfaz.'),
      o('BW18', 'Butterworth 18dB (sin control en la interfaz)', 'Butterworth de 18 dB/oct (orden 3): fase relativa 270°. No se puede elegir en la interfaz.')
    ],
    usedBy: ['alignment', 'subwoofer', 'crossoverIntegration', 'unifiedAnalysis', 'resultsView', 'pdfReport'],
    reference: 'Manual §9.4. Fases en crossoverFilters.ts (Butterworth y Linkwitz-Riley de orden n: fase relativa n·90°).',
    limitations: ['Las opciones del análisis unificado solo admiten LR12/LR24/LR48/BW24: BW12 y BW18 se tratan como LR24 allí (appStateAdapter.ts).', 'La interfaz ofrece 3 de los 5 valores del tipo.']
  }),
  num({
    path: 'targetSPL', label: 'SPL Objetivo (dB A-Weighted)', section: 'targets', unit: 'dB(A) LEQ', min: 60, max: 125, step: 0.5, typicalMin: 85, typicalMax: 108,
    description: 'Nivel promedio continuo (LEQ, ponderado A) que debe entregar el sistema. NO es el pico. Se compara con lo que el sistema entrega en el punto objetivo, descontando 12 dB de factor de cresta.',
    relatedTo: ['targetDistance', 'fohDistance', 'paBoxCount', 'paModel'],
    usedBy: ['splEngine', 'acoustics', 'beamforming', 'unifiedAnalysis', 'visualizer3d', 'pdfReport'],
    reference: 'Manual §9.5: 85–90 corporativo, 95–98 acústico/teatro, 100–105 rock/pop, 105–110 festivales. El motor avisa por encima de 108 dB LEQ (index.ts).',
    limitations: ['Se evalúa en un único punto (distancia objetivo) y en el eje central, con ruido rosa ideal y factor de cresta fijo de 12 dB.']
  }),
  num({
    path: 'targetDistance', label: 'Distancia al punto objetivo (m)', section: 'targets', unit: 'm', min: 5, max: 250, step: 1, typicalMin: 15, typicalMax: 100,
    description: 'Distancia desde el PA hasta el punto donde se evalúa todo: SPL, headroom, STI, efecto suelo, ángulo de tiro y capacidad. NO es la distancia FOH. La interfaz manual tiene su control en «Objetivos de Calibración» (desde el 2026-10-21; antes quedaba fija en 30 m) y el asistente guiado la pregunta.',
    relatedTo: ['fohDistance', 'targetSPL', 'paHeight', 'splayAngles', 'roomDimensions.length'],
    usedBy: ['acoustics', 'splEngine', 'alignment', 'coupling', 'groundReflection', 'beamforming', 'unifiedAnalysis', 'resultsView', 'pdfReport'],
    reference: 'Manual §9.1 dice que los presets lo cambian; el código de los presets no lo toca (App.tsx applyTargetPreset): los presets fijan nivel, distancia FOH y precedencia.',
    limitations: ['Con 0 o negativo el motor devuelve Infinity/NaN (log de la distancia); un campo vacío se sustituye por el valor por defecto.', 'La malla de cobertura empieza a 5 m.']
  }),
  num({
    path: 'fohDistance', label: 'Distancia FOH (m)', section: 'targets', unit: 'm', min: 5, max: 150, step: 0.5, typicalMin: 15, typicalMax: 50,
    description: 'Distancia del PA a la consola. El motor la usa para el oyente de referencia del retardo sub↔main, para el largo del snake, el cableado y el área del mapa de cobertura; NO fija el punto de cálculo del SPL.',
    relatedTo: ['targetDistance', 'stageWidth', 'paHeight', 'fohConfig.snakeType'],
    usedBy: ['alignment', 'splEngine', 'beamforming', 'logistics', 'unifiedAnalysis', 'acoustics', 'dxfExport', 'visualizer3d'],
    reference: 'Manual §9.6: FOH ≈ 1.5 × ancho del escenario. El motor avisa por debajo de max(15 m, 1.2 × altura del PA) y por encima de 50 m (index.ts).',
    limitations: ['El manual dice que sirve para «calcular el SPL esperado en FOH», pero el SPL se calcula en la distancia objetivo, no en el FOH.']
  }),

  // ===== TORRES DE DELAY (elementos de towers[]) =====
  str({
    path: 'towers[].id', label: 'Nombre', section: 'delays', aiAccess: 'readonly',
    description: 'Identificador de la torre (aparece en los resultados). Los resultados se refieren a ella por este nombre.',
    usedBy: ['alignment', 'logistics', 'unifiedAnalysis', 'resultsView'],
    reference: 'Manual §10.2.1.'
  }),
  num({
    path: 'towers[].distance', label: 'Dist. (m)', section: 'delays', unit: 'm', min: 5, max: 300, step: 0.5,
    description: 'Distancia horizontal desde la línea del PA hasta la torre. Con la altura da la distancia oblicua y el retardo de alineación.',
    relatedTo: ['towers[].height', 'precedenceMs', 'targetDistance', 'roomDimensions.length'],
    usedBy: ['alignment', 'splEngine', 'beamforming', 'logistics', 'acoustics', 'unifiedAnalysis', 'dxfExport', 'visualizer3d', 'pdfReport'],
    reference: 'Manual §10.2.2.',
    limitations: ['Todas las posiciones de una fila están a la misma distancia (misma profundidad), separadas lateralmente por «Ancho L/R».']
  }),
  num({
    path: 'towers[].height', label: 'Alt. caja sup. (m)', section: 'delays', unit: 'm', min: 0, max: 30, step: 0.1,
    description: 'Altura sobre el suelo de la caja SUPERIOR de la columna de la torre (m). La columna cuelga hacia abajo desde ahí, así que con N cajas necesita al menos ≈ N × la altura de una caja (si no, las inferiores quedan bajo el suelo). Es ABSOLUTA, no relativa al PA: así la usan el motor, la vista 3D y el DXF.',
    relatedTo: ['towers[].distance', 'towers[].boxCount', 'paHeight'],
    usedBy: ['alignment', 'splEngine', 'beamforming', 'logistics', 'dxfExport', 'visualizer3d'],
    reference: 'Manual §10.2.3 (altura de la caja superior sobre el suelo, corregido el 2026-11-29; antes decía «relativa al PA»); splEngine.ts buildSystemSources (topZ = height).',
    limitations: ['Decisión H-02 (2026-11-29): la altura es ABSOLUTA (caja superior sobre el suelo) en todo el sistema; la interfaz y el manual la llamaban «relativa al PA». El valor por defecto pasa de 0 a 6 m (la altura del PA); los proyectos antiguos con 0 siguen calculándose igual y la regla tower-underground avisa de que sus cajas quedan bajo el suelo.']
  }),
  num({
    path: 'towers[].width', label: 'Ancho L/R (m)', section: 'delays', unit: 'm', min: 0, max: 100, step: 0.5, typicalMin: 12, typicalMax: 20,
    description: 'Separación lateral entre las posiciones de la torre cuando «Cantidad» es mayor que 1 (centradas en el eje). El manual dice que solo cuenta en estéreo, pero el motor lo aplica siempre que haya varias posiciones.',
    relatedTo: ['towers[].count', 'stageWidth'],
    usedBy: ['splEngine', 'beamforming', 'visualizer3d'],
    reference: 'Manual §10.2.4: valor típico 12–20 m.',
    limitations: ['Con 0 el motor usa 16 m (valor de respaldo).']
  }),
  cat('speakers.top', {
    path: 'towers[].model', label: 'Modelo (Torre)', section: 'delays',
    description: 'Modelo de caja de la torre (puede ser distinto del PA principal).',
    usedBy: ['splEngine', 'alignment', 'beamforming', 'logistics', 'pdfReport'],
    reference: 'Manual §10.2.5.',
    limitations: ['Si no se encuentra en el catálogo la torre queda fuera del mapa de cobertura y se calcula con valores genéricos (avisado en los resultados).', 'Todas las posiciones de una fila usan el mismo modelo y la misma columna recta.']
  }),
  int({
    path: 'towers[].boxCount', label: 'Cajas', section: 'delays', unit: 'cajas', min: 1, max: 24, step: 1, aiAccess: 'confirm',
    description: 'Cajas por columna de torre. Cambia nivel, peso, amplificadores y rigging.',
    relatedTo: ['towers[].count', 'towers[].height'],
    usedBy: ['splEngine', 'beamforming', 'logistics', 'unifiedAnalysis', 'dxfExport', 'pdfReport'],
    reference: 'Manual §10.2.6.',
    limitations: ['Torre recta, sin inclinación: todas las cajas apuntan horizontalmente.', 'Un campo vacío (NaN) o un valor negativo se sustituyen por el valor por defecto en la frontera del motor (antes lanzaban «Invalid array length»).']
  }),
  int({
    path: 'towers[].count', label: 'Cantidad', section: 'delays', unit: 'posiciones', min: 1, max: 8, step: 1, aiAccess: 'confirm',
    description: 'Número de posiciones (columnas) de esta fila de torres; se multiplica por el multiplicador del layout (arena 360: ×4).',
    relatedTo: ['towers[].width', 'stageLayout'],
    usedBy: ['splEngine', 'beamforming', 'logistics', 'unifiedAnalysis', 'dxfExport', 'visualizer3d', 'pdfReport'],
    reference: 'Manual §10.2.7.',
    limitations: ['En los layouts multizona cada fila se repite en todas las zonas.']
  }),
  num({
    path: 'towers[].level', label: 'Ganancia de la torre (dB)', section: 'delays', unit: 'dB', min: -30, max: 10, step: 0.5,
    description: 'Ajuste de ganancia aplicado a la torre en la suma del sistema. El trim recomendado se muestra en los resultados pero no se copia aquí: debe introducirlo el usuario.',
    relatedTo: ['precedenceMs'],
    usedBy: ['splEngine', 'resultsView'],
    limitations: [CONFIG_UI + ' (la pantalla de resultados solo lo muestra).']
  }),
  enm({
    path: 'towers[].distanceUnit', label: 'Unidad de la distancia (torre)', section: 'delays', aiAccess: 'readonly',
    description: 'Unidad en que está guardada la distancia de la torre. La interfaz siempre la etiqueta en metros y las torres nuevas se crean en «m».',
    options: [o('m', 'm', 'Metros.'), o('ft', 'ft', 'Pies: el motor los convierte a metros al entrar (units.ts).')],
    usedBy: ['alignment', 'splEngine', 'logistics'],
    limitations: [CONFIG_UI + '.', 'Si estuviera en pies, la etiqueta «Dist. (m)» de la pantalla mostraría el número en pies.']
  }),

  // ===== INFRAESTRUCTURA: RIGGING Y CARGA =====
  num({
    path: 'riggingCapPerPoint', label: 'Capacidad Máx. por Punto (SWL, kg)', section: 'infra', unit: 'kg', min: 100, max: 10000, step: 10, typicalMin: 250, typicalMax: 2000, aiAccess: 'confirm',
    description: 'Carga de trabajo segura (SWL) de cada punto de colgado, dato del recinto o del rigger. El motor compara la carga por punto con ella: > 60 % advertencia, > 80 % crítico («no volar»).',
    relatedTo: ['riggingPointsPerArray', 'paBoxCount', 'paModel', 'windSpeed', 'windGustMs'],
    usedBy: ['rigging', 'logistics'],
    reference: 'Manual §11.3.1: teatros pequeños 250 kg, medianos 500 kg, arenas 1000 kg, estadios 2000 kg. Umbrales del código en index.ts (el manual da 60 % / 80 %).',
    limitations: ['Dato estructural: no lo puede estimar el motor. Con 0 se usa 1000 kg.', 'Umbrales 60/80 % iguales a los del manual (alineados el 2026-11-29; antes el motor aplicaba 75/90 %). La estimación no sustituye la verificación de un rigger certificado.']
  }),
  enm({
    path: 'riggingPointsPerArray', label: 'Motores por Array (Main)', section: 'infra', aiAccess: 'confirm',
    description: 'Puntos de colgado (motores) de cada array principal. Reparte la carga y habilita los puntos del bumper.',
    relatedTo: ['riggingCapPerPoint', 'bumperPickPointsM.front', 'bumperPickPointsM.rear'],
    options: [
      o(1, '1 Motor', 'Un solo punto: el manual lo reserva para arrays ligeros (< 150 kg); toda la carga recae en un punto.'),
      o(2, '2 Motores', 'Dos puntos: estándar para line arrays profesionales; reparte la carga y permite fijar el ángulo de sitio.')
    ],
    usedBy: ['rigging', 'logistics'],
    reference: 'Manual §11.3.2.',
    limitations: ['Con 0 la carga por punto sale Infinity; un campo vacío se sustituye por el valor por defecto.']
  }),
  num({
    path: 'bumperPickPointsM.front', label: 'Punto Delantero del Bumper (m)', section: 'infra', unit: 'm', min: 0, max: 2, step: 0.05, aiAccess: 'confirm',
    description: 'Distancia del punto de colgado delantero detrás de la bisagra frontal de la primera caja, medida sobre el bumper (hoja del fabricante). Con ambos puntos el motor calcula la carga real de cada motor.',
    relatedTo: ['bumperPickPointsM.rear', 'riggingPointsPerArray'],
    appliesWhen: [eq('riggingPointsPerArray', 2)], appliesWhenText: 'Solo con 2 motores por array.',
    usedBy: ['rigging'],
    reference: 'Manual §11.3.3.',
    limitations: ['El motor ignora el par si falta uno de los dos o si el trasero no es mayor que el delantero.', 'Solo se calcula para modelos con el fondo de la caja publicado.']
  }),
  num({
    path: 'bumperPickPointsM.rear', label: 'Punto Trasero del Bumper (m)', section: 'infra', unit: 'm', min: 0, max: 2, step: 0.05, aiAccess: 'confirm',
    description: 'Distancia del punto de colgado trasero detrás de la bisagra frontal de la primera caja, medida sobre el bumper.',
    relatedTo: ['bumperPickPointsM.front', 'riggingPointsPerArray'],
    appliesWhen: [eq('riggingPointsPerArray', 2)], appliesWhenText: 'Solo con 2 motores por array.',
    usedBy: ['rigging'],
    reference: 'Manual §11.3.3.',
    limitations: ['Debe ser mayor que el punto delantero.']
  }),
  bool({
    path: 'bridleConfig.enabled', label: 'Bridle (activar)', section: 'infra', aiAccess: 'confirm',
    description: 'Activa el cálculo vectorial de una brida (bridle) de dos patas para colgar el array: ángulo de apertura, tensión por pata, viento y eslinga recomendada.',
    relatedTo: ['bridleConfig.beamSpan', 'bridleConfig.legLength'],
    usedBy: ['rigging', 'logistics'],
    limitations: [CONFIG_UI + ': solo existe en proyectos creados por otra vía.']
  }),
  num({
    path: 'bridleConfig.beamSpan', label: 'Bridle: separación entre apoyos (m)', section: 'infra', unit: 'm', min: 0.5, max: 10, step: 0.1, aiAccess: 'confirm',
    description: 'Separación horizontal entre los dos apoyos de la brida. La longitud de pata debe ser mayor que la mitad de este valor.',
    relatedTo: ['bridleConfig.legLength'],
    appliesWhen: [eq('bridleConfig.enabled', true)], appliesWhenText: 'Solo con el bridle activado.',
    usedBy: ['rigging', 'logistics'],
    limitations: [CONFIG_UI + '.', 'Con patas más cortas que la mitad del span la geometría es imposible y la tensión sale Infinity.']
  }),
  num({
    path: 'bridleConfig.legLength', label: 'Bridle: longitud de pata (m)', section: 'infra', unit: 'm', min: 0.5, max: 20, step: 0.1, aiAccess: 'confirm',
    description: 'Longitud de cada pata de la brida. Fija el ángulo de apertura: > 90° es advertencia y > 120° crítico.',
    relatedTo: ['bridleConfig.beamSpan'],
    appliesWhen: [eq('bridleConfig.enabled', true)], appliesWhenText: 'Solo con el bridle activado.',
    usedBy: ['rigging', 'logistics'],
    limitations: [CONFIG_UI + '.']
  }),
  enm({
    path: 'bridleConfig.safetyFactor', label: 'Bridle: factor de seguridad', section: 'infra', aiAccess: 'confirm',
    description: 'Factor de seguridad exigido a cada pata: la carga de rotura mínima de la eslinga debe ser T × factor.',
    options: [o(5, '5:1', 'Factor 5:1.'), o(7, '7:1', 'Factor 7:1.'), o(10, '10:1', 'Factor 10:1: el más conservador.')],
    appliesWhen: [eq('bridleConfig.enabled', true)], appliesWhenText: 'Solo con el bridle activado.',
    usedBy: ['rigging'],
    limitations: [CONFIG_UI + '.']
  }),
  enm({
    path: 'bridleConfig.dynamicFactor', label: 'Bridle: factor dinámico', section: 'infra', aiAccess: 'confirm',
    description: 'Factor que multiplica la carga vertical por el izado o el arranque del motor.',
    options: [o(1.25, '1.25', 'Factor dinámico 1.25 (habitual).'), o(1.5, '1.5', 'Factor dinámico 1.5: más conservador.')],
    appliesWhen: [eq('bridleConfig.enabled', true)], appliesWhenText: 'Solo con el bridle activado.',
    usedBy: ['rigging'],
    limitations: [CONFIG_UI + '.']
  }),

  // ===== INFRAESTRUCTURA: ENERGÍA =====
  enm({
    path: 'powerVoltage', label: 'Voltaje de Amplificación (V)', section: 'infra', aiAccess: 'confirm',
    description: 'Tensión de alimentación con la que se calcula la corriente de cada fase (I = P / (V · cos φ)). El motor la usa como tensión por fase (fase-neutro).',
    relatedTo: ['powerPhase', 'amplifierModel'],
    options: [
      o(110, '110V (Residencial)', '110 V: no recomendado para audio profesional (corrientes muy altas).'),
      o(120, '120V (Std US)', '120 V, estándar de Estados Unidos.'),
      o(208, '208V (Pro Audio 3P)', '208 V entre fases de un sistema trifásico 208Y/120; el motor lo usa como tensión de cada fase.'),
      o(220, '220V', '220 V, estándar habitual en Latinoamérica.'),
      o(230, '230V (Std EU)', '230 V, estándar europeo.'),
      o(240, '240V (UK/AU)', '240 V, Reino Unido y Australia.')
    ],
    usedBy: ['electrical', 'logistics', 'pdfReport'],
    reference: 'Manual §11.1.1. electrical.ts calculateCableSize usa U0 = tensión fase-neutro.',
    limitations: ['Ambigüedad 208 V: es la tensión entre fases; el motor la divide entre 3 fases como si fuera fase-neutro, lo que reduce la corriente calculada respecto a 120 V fase-neutro.', 'El motor acepta cualquier tensión positiva; la lista limita a los valores de la interfaz.']
  }),
  enm({
    path: 'powerPhase', label: 'Fases', section: 'infra', aiAccess: 'confirm',
    description: 'Alimentación monofásica o trifásica. En trifásico los amplificadores se reparten entre L1, L2 y L3 y se calcula el equilibrio y el neutro; en monofásico toda la corriente va por una fase.',
    relatedTo: ['powerVoltage', 'thirdHarmonicPct'],
    options: [
      o('single', 'Monofásica (Single Phase)', 'Una sola fase: mayor corriente, mayor caída de tensión; el neutro lleva toda la corriente de fase.'),
      o('three', 'Trifásica (3-Phase)', 'Tres fases: reparte la carga, calcula el equilibrio de fases (aviso si desvía más del 10 %) y el neutro con armónicos.')
    ],
    usedBy: ['electrical', 'logistics', 'pdfReport'],
    reference: 'Manual §11.1.2. Equilibrio: desviación < 10 % (IEC 60364-5-52, según index.ts).'
  }),
  bool({
    path: 'powerGroundCheck', label: 'Tierra Física Verificada', section: 'infra', aiAccess: 'confirm',
    description: 'Márquela SOLO si alguien comprobó físicamente la conexión a tierra (multímetro o probador, < 5 Ω recomendado). Sin marcar, el reporte incluye una alerta de seguridad.',
    usedBy: ['logistics', 'electrical'],
    reference: 'Manual §11.1.7.',
    limitations: ['Es una afirmación sobre el mundo real que ni el motor ni la IA pueden verificar; solo activa/desactiva el aviso (groundWarning), no cambia el dimensionado.']
  }),
  enm({
    path: 'ampTopology', label: 'Topología de amplificador (derivada)', section: 'infra', aiAccess: 'readonly',
    description: 'Clase del amplificador. La interfaz la rellena sola al elegir marca y modelo (con «Genérico» fija clase AB). Sin modelo elegido el motor usa el factor de potencia conservador 0.70, sea cual sea esta clase; con modelo usa los datos del fabricante.',
    relatedTo: ['amplifierBrand', 'amplifierModel'],
    options: [
      o('modern_pfc', 'modern_pfc', 'Moderno con corrección de factor de potencia (valor por defecto del proyecto). Solo informativo: el factor de potencia sale del modelo elegido o, sin modelo, es 0.70.'),
      o('legacy_ab', 'legacy_ab', 'Clase AB heredada. Solo informativo (rótulo del PDF): el motor usa la clase del MODELO elegido para el inrush (×10) y su factor de potencia.'),
      o('modern_d', 'modern_d', 'Clase D moderna. Solo informativo (rótulo del PDF): el motor usa la clase del MODELO elegido para el inrush (×4) y su factor de potencia.')
    ],
    usedBy: ['electrical', 'pdfReport'],
    limitations: [CONFIG_UI + ' (se deriva de la marca/modelo).', 'Sin modelo de amplificador el motor ignora esta clase y usa el factor de potencia conservador 0.70 (corregido el 2026-11-29; antes salía 0.95 con «Genérico»).']
  }),
  enm({
    path: 'amplifierBrand', label: 'Marca de Amplificador', section: 'infra', aiAccess: 'confirm',
    description: 'Marca del amplificador. Junto con el modelo permite calcular el consumo real de red con datos del fabricante; sin marca ni modelo el motor usa una estimación genérica conservadora: 3500 W de red por amplificador y factor de potencia 0.70.',
    relatedTo: ['amplifierModel', 'ampDutyProfile'],
    options: [
      o('Lab.gruppen', 'Lab.gruppen', 'Amplificadores Class-D (PLM, FP).'),
      o('Powersoft', 'Powersoft', 'Amplificadores Class-D (X, Quattrocanali, M-Force).'),
      o('d&b audiotechnik', 'd&b audiotechnik', 'Amplificadores Class-D (D80, D20, D12, 30D).'),
      o('Crown', 'Crown', 'Mezcla de Class-AB (I-Tech, XTi) y Class-D (DCi).'),
      o('QSC', 'QSC', 'Mezcla de Class-D (PLD, DCA) y Class-AB (GXD).'),
      o('L-Acoustics', 'L-Acoustics', 'Amplificadores Class-D (LA12X, LA8, LA4X, LA-RAK II).'),
      o('Meyer Sound', 'Meyer Sound', 'Amplificadores Class-D (MPS, Galileo GALAXY).'),
      o('Genérico/Otro', 'Genérico/Otro', 'Dos amplificadores genéricos (Class-D 3500 W y Class-AB 2000 W).')
    ],
    usedBy: ['electrical', 'logistics'],
    reference: 'AMPLIFIER_MODELS en constants.ts (potencias y factores de potencia de las hojas de datos, según el código).',
    limitations: ['La interfaz también permite «Genérico (Estimación Conservadora)» = sin marca (null).']
  }),
  cat('amplifiers', {
    path: 'amplifierModel', label: 'Modelo de Amplificador', section: 'infra', aiAccess: 'confirm',
    description: 'Modelo concreto del amplificador de la marca elegida. Da la potencia máxima, el factor de potencia y la corriente de arranque con los que se calcula el consumo, el breaker y los cables.',
    relatedTo: ['amplifierBrand', 'ampDutyProfile'],
    appliesWhen: [{ path: 'amplifierBrand', op: 'truthy' }], appliesWhenText: 'Solo con una marca elegida.',
    usedBy: ['electrical', 'logistics'],
    reference: 'Manual §11.1.4.',
    limitations: ['Si el modelo no pertenece a la marca elegida, el motor cae en silencio a la estimación genérica.', 'Un único modelo de amplificador para todo el sistema (no se distingue PA, subs o torres).']
  }),
  enm({
    path: 'amplifierMode', label: 'Modo del amplificador (heredado)', section: 'internal', aiAccess: 'readonly',
    description: 'Campo heredado sin uso en la interfaz ni en el motor.',
    options: [o('legacy_pfc', 'legacy_pfc', 'Valor por defecto del proyecto.'), o('modern_pfc', 'modern_pfc', 'Sin efecto.'), o('modern_d', 'modern_d', 'Sin efecto.')],
    usedBy: [],
    limitations: ['Sin efecto: ningún módulo lo lee.', CONFIG_UI + '.']
  }),
  enm({
    path: 'ampDutyProfile', label: 'Perfil de Carga (Consumo de Red, requiere modelo)', section: 'infra', aiAccess: 'confirm',
    description: 'Fracción de la potencia de salida que se supone en el consumo de red: música (1/8) o programa pesado (1/3). Solo actúa si hay un modelo de amplificador elegido.',
    relatedTo: ['amplifierModel'],
    options: [
      o('music', 'Música (1/8 de potencia, IEC 60065)', 'Programa musical típico: consumo medio de 1/8 de la potencia máxima de salida. Valor por defecto.'),
      o('heavy', 'Programa pesado / EDM (1/3 de potencia)', 'Programa muy comprimido o EDM: 1/3 de la potencia; aumenta la corriente, el breaker y el generador.')
    ],
    appliesWhen: [{ path: 'amplifierModel', op: 'truthy' }], appliesWhenText: 'Solo con un modelo de amplificador elegido.',
    usedBy: ['electrical', 'logistics'],
    reference: 'IEC 60065 §4.2.4 / IEC 62368-1 Anexo E (1/8 de la potencia); amplifierMainsPower() en electrical.ts.'
  }),
  num({
    path: 'thirdHarmonicPct', label: '3.er armónico medido (% de la corriente de fase; vacío = estimar por PF)', section: 'infra', unit: '%', min: 0, max: 100, step: 1, typicalMin: 0, typicalMax: 33, aiAccess: 'confirm',
    description: 'Contenido del 3.er armónico en la corriente de fase, medido con un analizador de red o tomado de la hoja del fabricante. En trifásico dimensiona el neutro y el cable principal. Vacío = cota √(1 − PF²).',
    relatedTo: ['powerPhase', 'amplifierModel'],
    appliesWhen: [eq('powerPhase', 'three')], appliesWhenText: 'Solo en trifásico: en monofásico el neutro ya lleva toda la corriente de fase y el valor solo se muestra en el análisis.',
    usedBy: ['electrical', 'logistics'],
    reference: 'IEC 60364-5-52:2009 Anexo E, Tabla E.52.1 (según electrical.ts): 0–15 %, 15–33 % por fase; 33–45 % y > 45 % lo fija el neutro.',
    limitations: ['Carga trifásica equilibrada y triplen dominado por el 3.er armónico.', 'En monofásico solo cambian campos informativos de powerAnalysis (thirdHarmonicPct, thirdHarmonicSource, neutralFundamentalA, neutralTriplenA); el neutro y la sección del cable no cambian.']
  }),
  enm({
    path: 'speakerCableGauge', label: 'Calibre Cable Altavoz (Gauge)', section: 'infra', aiAccess: 'confirm',
    description: 'Calibre AWG del cable que va del amplificador a las cajas. Con la longitud fija la resistencia del cable, la caída de tensión y el factor de amortiguamiento (damping factor) efectivo.',
    relatedTo: ['cableLengthMeters'],
    options: [
      o(16, '16 AWG (1.31mm²) - Muy fino', '16 AWG: 0.01317 Ω/m. Solo tiradas muy cortas.'),
      o(14, '14 AWG (2.08mm²) - Estándar Corto', '14 AWG: 0.00828 Ω/m.'),
      o(12, '12 AWG (3.31mm²) - Estándar Pro', '12 AWG: 0.00521 Ω/m.'),
      o(10, '10 AWG (5.26mm²) - Heavy Duty', '10 AWG: 0.00328 Ω/m. Valor por defecto.'),
      o(8, '8 AWG (8.36mm²) - Subs / High Power', '8 AWG: 0.00206 Ω/m.'),
      o(4, '4 AWG (21.2mm²) - Feeder / Extreme', '4 AWG: 0.00082 Ω/m. Para tiradas largas.')
    ],
    usedBy: ['electrical', 'pdfReport'],
    reference: 'CABLE_RESISTANCE_OHMS_PER_M en constants.ts. Manual §11.1.5 (tabla de uso recomendado).',
    limitations: ['El motor supone una carga fija de 4 Ω para todas las cajas (las tops de 8 Ω duplicarían el factor de amortiguamiento) y un factor de amortiguamiento del amplificador de 1000.', 'Los usos recomendados del manual (p. ej. 12 AWG para 15–30 m) dan un factor de amortiguamiento «crítico» con el cálculo del motor.', 'Cualquier valor fuera de la lista (6, 2, 0, 18…) hace que la resistencia salga NaN.']
  }),
  num({
    path: 'cableLengthMeters', label: 'Longitud Cable a Cajas', section: 'infra', unit: 'm', min: 5, max: 100, step: 5, aiAccess: 'confirm',
    description: 'Longitud del cable de altavoz del amplificador a las cajas. El motor la trata como un solo sentido y duplica la resistencia (ida y vuelta).',
    relatedTo: ['speakerCableGauge'],
    usedBy: ['electrical', 'pdfReport'],
    reference: 'Manual §11.1.6: 5–10 m racks volados, 20–30 m racks laterales/FOH, 50–100 m torres lejanas. El manual describe la longitud como «ida + vuelta», pero el motor ya duplica.',
    limitations: ['Una sola longitud para todas las cajas (PA, subs y torres).', 'El motor acepta 1–5000 m; el control de la interfaz solo 5–100 m en pasos de 5.', 'Con 0 el motor usa 25 m, la interfaz muestra 20 m y la lista de materiales 20 m.']
  }),

  // ===== INFRAESTRUCTURA: RED DIGITAL =====
  enm({
    path: 'networkConfig.protocol', label: 'Protocolo', section: 'infra',
    description: 'Protocolo de audio en red. Solo cambia el factor de sobrecarga con el que se calcula el ancho de banda.',
    relatedTo: ['networkConfig.sampleRate', 'networkConfig.bitDepth', 'networkConfig.channelCount'],
    options: [
      o('dante', 'Dante', 'Dante: el ancho de banda se multiplica por 1.2 (sobrecarga del 20 %).'),
      o('avb', 'AVB / Milan', 'AVB / Milan (IEEE 1722): sobrecarga de ×1.1.'),
      o('milan', 'Milan (sin control en la interfaz)', 'Milan: el motor lo trata igual que AVB (×1.1). No se puede elegir en la interfaz.'),
      o('analog', 'Analógico (sin control en la interfaz)', 'Sin red digital: el motor lo calcula como AVB (×1.1), sin sentido físico. No se puede elegir en la interfaz.')
    ],
    usedBy: ['logistics', 'pdfReport'],
    reference: 'Manual §11.2; DIGITAL_AUDIO en constants.ts.',
    limitations: ['Solo se modela el ancho de banda total: no hay latencia, topología ni número de saltos.']
  }),
  enm({
    path: 'networkConfig.sampleRate', label: 'Sample Rate', section: 'infra', unit: 'Hz',
    description: 'Frecuencia de muestreo de la red de audio. A 96 kHz el ancho de banda se duplica.',
    options: [o(48000, '48 kHz', '48 kHz: estándar.'), o(96000, '96 kHz', '96 kHz: alta resolución; duplica el ancho de banda.')],
    usedBy: ['logistics', 'pdfReport'],
    reference: 'Manual §11.2.'
  }),
  enm({
    path: 'networkConfig.bitDepth', label: 'Bit Depth', section: 'infra', unit: 'bit',
    description: 'Profundidad de bits de la red de audio.',
    options: [o(24, '24-bit', '24 bits: estándar profesional.'), o(32, '32-bit Float', '32 bits en coma flotante: un 33 % más de ancho de banda que 24 bits.')],
    usedBy: ['logistics', 'pdfReport'],
    reference: 'Manual §11.2.'
  }),
  int({
    path: 'networkConfig.channelCount', label: 'Canales Totales', section: 'infra', unit: 'canales', min: 1, max: 1024, step: 1, typicalMin: 16, typicalMax: 256,
    description: 'Canales de audio que viajan por la red (PA, subs, fills, torres y monitores). Con la frecuencia de muestreo y los bits da el ancho de banda: hasta 90 Mbps «100 Mbps OK», hasta 900 Mbps «1 Gbps requerido», más «Crítico».',
    relatedTo: ['networkConfig.protocol', 'networkConfig.sampleRate', 'networkConfig.bitDepth'],
    usedBy: ['logistics', 'pdfReport'],
    reference: 'Manual §11.2.4; umbrales de 90 y 900 Mbps en index.ts.',
    limitations: ['El mismo valor cuenta los cables XLR de la lista de materiales (sin relación con los canales realmente usados por el sistema).']
  }),
  bool({
    path: 'networkConfig.redundancy', label: 'Red redundante (sin control en la interfaz)', section: 'infra', aiAccess: 'readonly',
    description: 'Indicador de red redundante (anillo o doble red). Campo sin uso real.',
    usedBy: [],
    limitations: ['Sin efecto: ningún módulo lo lee (no duplica switches, ni ancho de banda, ni cables).', CONFIG_UI + '.']
  }),

  // ===== BEAMFORMING (opciones del análisis; sin control en la interfaz) =====
  bool({
    path: 'beamformingConfig.enabled', label: 'Mapas de cobertura (beamforming)', section: 'beamforming',
    description: 'Activa el cálculo de los mapas de cobertura por bandas de 1/3 de octava (mapa de calor). Es la parte más costosa del cálculo; si se desactiva no hay mapas ni avisos de cobertura.',
    relatedTo: ['beamformingConfig.gridResolution', 'beamformingConfig.frequencies'],
    usedBy: ['beamforming', 'heatmap3d'],
    limitations: [CONFIG_UI + '.']
  }),
  enm({
    path: 'beamformingConfig.gridResolution', label: 'Resolución del mapa', section: 'beamforming',
    description: 'Densidad de la malla del mapa de cobertura: más puntos dan más detalle y más tiempo de cálculo.',
    options: [
      o('low', 'Baja', 'Malla de 25 × 25 puntos: la más rápida.'),
      o('medium', 'Media', 'Malla de 50 × 50 puntos (valor por defecto).'),
      o('high', 'Alta', 'Malla de 75 × 75 puntos.'),
      o('ultra', 'Ultra', 'Malla de 100 × 100 puntos: la más lenta.')
    ],
    appliesWhen: [eq('beamformingConfig.enabled', true)], appliesWhenText: 'Solo con los mapas de cobertura activados.',
    usedBy: ['beamforming'],
    reference: 'coupling.ts generateBeamformingGrid.',
    limitations: [CONFIG_UI + '.', 'Un valor distinto de los cuatro produce mapas con Infinity/NaN.']
  }),
  list({
    path: 'beamformingConfig.frequencies', label: 'Frecuencias del mapa (Hz)', section: 'beamforming', unit: 'Hz', min: 63, max: 16000, listFormat: 'array', listLength: { min: 1, max: 8 },
    description: 'Frecuencias centrales (Hz) para las que se calcula un mapa de cobertura por banda de 1/3 de octava. Por defecto 1, 2, 4, 8 y 16 kHz.',
    relatedTo: ['beamformingConfig.enabled'],
    appliesWhen: [eq('beamformingConfig.enabled', true)], appliesWhenText: 'Solo con los mapas de cobertura activados.',
    usedBy: ['beamforming', 'heatmap3d'],
    reference: 'El espectro del motor cubre 63 Hz–16 kHz (TOP_SPECTRUM_RANGE_HZ en splEngine.ts).',
    limitations: [CONFIG_UI + '.', 'Cada frecuencia añade un mapa completo (≈ 0.5 MB de resultados y tiempo de cálculo): con 30 frecuencias el cálculo pasó de ≈ 0.3 s a ≈ 1.9 s.']
  }),
  bool({
    path: 'beamformingConfig.includeGratingLobes', label: 'Detectar lóbulos de rejilla', section: 'beamforming', aiAccess: 'readonly',
    description: 'Opción prevista para localizar lóbulos de rejilla en los mapas.',
    usedBy: [],
    limitations: ['Sin efecto: ningún módulo lo lee (solo su valor por defecto).', CONFIG_UI + '.']
  }),
  bool({
    path: 'beamformingConfig.useWebWorker', label: 'Usar Web Worker', section: 'beamforming', aiAccess: 'readonly',
    description: 'Opción prevista para calcular fuera del hilo principal.',
    usedBy: [],
    limitations: ['Sin efecto: el cálculo siempre se ejecuta en el Web Worker del motor (physicsClient.ts).', CONFIG_UI + '.']
  }),

  // ===== INTERNO =====
  { path: 'configHistory', kind: 'object', label: 'Historial de cambios del asistente', section: 'internal', aiAccess: 'readonly',
    description: 'Últimos conjuntos de cambios aplicados con el asistente de configuración (permite deshacer). Es metadato del proyecto: no es entrada del motor y no se envía a la IA.',
    usedBy: ['assistantPanel'],
    limitations: ['Máximo 20 conjuntos (MAX_CHANGE_SETS).'] }
];
