/**
 * INVENTARIO TÉCNICO DE LA APLICACIÓN (parte 3): lo construye el código, lo consultan la IA y el asistente de configuración.
 *
 * `buildInventory()` reúne el registro de parámetros (params.ts), las reglas (rules.ts), los catálogos reales de equipos
 * (constants.ts), los módulos del motor, las métricas de resultados, las acciones de la interfaz y las limitaciones
 * transversales del producto. El generador (scripts/generate-app-inventory.ts) lo escribe en
 * worker/knowledge/app-inventory.json; el Worker lo lee de ahí y NO importa este archivo (arrastraría el catálogo y el
 * estado por defecto de la aplicación).
 *
 * Puede importarse desde el navegador, las pruebas y los scripts de Node; no desde worker/.
 */
import { SCHEMA_VERSION } from './types';
import type {
  ActionSpec,
  AppInventory,
  CatalogEntry,
  CatalogSpec,
  ModuleSpec,
  ParamSpec,
  ResultSpec,
  SectionId
} from './types';
import { PARAMS, MODULE_IDS } from './params';
import type { ModuleId } from './params';
import { ruleSpecs } from './rules';
import { SPEAKER_MODELS, MONITOR_MODELS, AMPLIFIER_MODELS, DRIVE_PROCESSOR_CAPS, speakerOptionValue } from '../../constants';
import { DEFAULT_STATE } from '../../lib/defaultState';
import { resolveHorizontalDirectivity } from '../../utils/physics/elementDirectivity';
import type { SpeakerBrand, SpeakerModel } from '../../types';

// ---------------------------------------------------------------------------
// Secciones
// ---------------------------------------------------------------------------

export const SECTIONS: AppInventory['sections'] = [
  { id: 'env', label: 'Entorno y Atmósfera', description: 'Acordeón «Entorno y Atmósfera» de la Configuración del Sistema, con tres pestañas: Básico (temperatura, humedad, altitud), Viento / Avanzado (viento, azimut, precedencia de Haas, temperatura del show) y Recinto (tipo de recinto, layout, suelo, ruido de fondo, ocupación y asistentes).' },
  { id: 'venue', label: 'Recinto (acústica de sala)', description: 'Bloque «Acústica de Sala (RT60)» de la pestaña Recinto. Solo visible y aplicable cuando el tipo de recinto es interior: dimensiones, materiales y RT60 medido.' },
  { id: 'main', label: 'Sistema Principal (PA)', description: 'Acordeón «Sistema Principal (PA)»: configuración estéreo/mono, modelo y cajas del array, altura, ancho del escenario, subwoofers, frontfills, outfills y ángulos de splay.' },
  { id: 'monitors', label: 'Monitores y Escenario (Stage World)', description: 'Acordeón «Monitores y Escenario»: pisos (wedges), sidefills e IEMs.' },
  { id: 'control', label: 'Control FOH & Drive', description: 'Acordeón «Control FOH & Drive»: consola, procesador de sistema, modo de operación, transporte (snake) e infraestructura del FOH.' },
  { id: 'targets', label: 'Objetivos de Calibración', description: 'Acordeón «Objetivos de Calibración»: offset de subs, cruce y filtro, SPL objetivo, distancia al punto objetivo y distancia FOH.' },
  { id: 'delays', label: 'Torres de Delay', description: 'Acordeón «Torres de Delay»: inventario de torres (distancia, altura, ancho, modelo, cajas y cantidad).' },
  { id: 'infra', label: 'Infraestructura, Red y Seguridad', description: 'Acordeón «Infraestructura, Red y Seguridad»: energía y amplificadores, cable de altavoz, red digital de audio y rigging y carga.' },
  { id: 'beamforming', label: 'Beamforming (opciones del análisis)', description: 'Opciones del mapa de cobertura por bandas. No tienen control en la interfaz manual; se guardan en el proyecto con valores por defecto.' },
  { id: 'internal', label: 'Interno', description: 'Campos heredados, derivados o metadatos del proyecto: no visibles o sin efecto. La IA no puede cambiarlos.' }
];

// ---------------------------------------------------------------------------
// Catálogos
// ---------------------------------------------------------------------------

type Specs = CatalogEntry['specs'];

/** Entradas de un catálogo de altavoces: `id` = el valor que guarda el proyecto («Marca Modelo (SPL nnn)»). */
const speakerEntries = (brands: SpeakerBrand, category: SpeakerModel['category'] | null, detail: 'full' | 'min'): CatalogEntry[] => {
  const out: CatalogEntry[] = [];
  for (const [brand, models] of Object.entries(brands)) {
    for (const m of models) {
      if (category && m.category !== category) continue;
      const value = m.id ? speakerOptionValue(m.id) : `${brand} ${m.name}`;
      // 'min': mismas entradas que el catálogo completo (se consultan allí): solo id, nombre y marca.
      const specs: Specs = {};
      if (detail === 'full') {
        specs.spl = m.spl;
        specs.weightKg = m.weight;
        specs.type = m.type;
        specs.verticalDispersionDeg = m.verticalDispersion;
        if (m.elementHeight !== undefined) specs.elementHeightM = m.elementHeight;
        // Cobertura horizontal solo si hay dato publicado (si no, el motor usa una mediana estimada).
        const h = resolveHorizontalDirectivity(m);
        if (!h.estimated) specs.horizontalDispersionDeg = h.deg;
        // Dimensiones de la hoja técnica: habilitan el área de viento y la mecánica del array.
        if (m.dimensionsMm !== undefined) specs.hasDimensions = true;
        if (m.id) specs.stableId = m.id;
      }
      // `name` = «Marca Modelo» sin el sufijo «(SPL nnn)»: así validateValue (que compara id y nombre sin distinguir
      // mayúsculas) acepta lo que escribiría una persona o un modelo de lenguaje y lo normaliza al id exacto.
      const name = `${brand} ${m.name.replace(/\s*\(SPL\s*[\d.]+\)\s*$/i, '')}`;
      out.push(detail === 'full' ? { id: value, name, brand, specs } : { id: value, name, specs });
    }
  }
  return out;
};

const CONSOLES: { tier: string; models: string[] }[] = [
  { tier: 'Prosumer / Small Format', models: ['PreSonus StudioLive 64S', 'Behringer X32', 'Midas M32 LIVE'] },
  { tier: 'Rental / Professional Standard', models: ['Allen & Heath dLive S7000', 'Yamaha CL5', 'DiGiCo SD12'] },
  { tier: 'High-End / Touring', models: ['DiGiCo Quantum 338', 'Avid S6L-24C', 'Yamaha Rivage PM7'] }
];

/** Procesadores que ofrece el selector de la interfaz (ConfigurationView.tsx). */
const UI_PROCESSORS = ['Lake LM44', 'Meyer Galaxy 816', 'Outline Newton', 'DirectAudio.MP', 'Internal Console Matrix'];

export const buildCatalogs = (): CatalogSpec[] => {
  const tops = speakerEntries(SPEAKER_MODELS, 'top', 'full');
  return [
    { id: 'speakers.top', label: 'Cajas del sistema principal y de las torres (categoría «top»)', entries: tops },
    { id: 'speakers.sub', label: 'Subwoofers', entries: speakerEntries(SPEAKER_MODELS, 'sub', 'full') },
    { id: 'speakers.fill', label: 'Cajas de frontfill y outfill (la lista de la interfaz es la de las cajas «top»; mismas entradas que speakers.top, datos allí)', entries: speakerEntries(SPEAKER_MODELS, 'top', 'min') },
    { id: 'monitors.wedge', label: 'Monitores de piso', entries: speakerEntries(MONITOR_MODELS, null, 'full') },
    { id: 'monitors.sidefill', label: 'Sidefills (mismas entradas que monitors.wedge; datos allí)', entries: speakerEntries(MONITOR_MODELS, null, 'min') },
    {
      id: 'amplifiers',
      label: 'Amplificadores (el valor guardado es el nombre del modelo; amplifierBrand guarda la marca)',
      entries: Object.entries(AMPLIFIER_MODELS).flatMap(([brand, models]) =>
        models.map((a): CatalogEntry => ({
          id: a.name, name: `${brand} ${a.name}`, brand,
          specs: { maxPowerW: a.maxPower, channels: a.channels, powerFactor: a.powerFactor, inrushMultiplier: a.inrushMultiplier, class: a.class, ampTopology: a.ampTopology }
        })))
    },
    {
      id: 'consoles',
      label: 'Consolas FOH que ofrece la interfaz (solo documentan el rider; no se validan entradas/salidas)',
      entries: CONSOLES.flatMap((g) => g.models.map((m): CatalogEntry => ({ id: m, name: m, specs: { tier: g.tier } })))
    },
    {
      id: 'processors',
      label: 'Drive Processors con sus entradas/salidas (inUi = lo ofrece la interfaz; los demás solo se leen de proyectos importados)',
      entries: Object.entries(DRIVE_PROCESSOR_CAPS).map(([name, caps]): CatalogEntry => ({ id: name, name, specs: { inputs: caps.inputs, outputs: caps.outputs, inUi: UI_PROCESSORS.includes(name) } }))
    }
  ];
};

// ---------------------------------------------------------------------------
// Resultados (métricas de CalculationResult)
// ---------------------------------------------------------------------------

const r = (path: string, label: string, producedBy: ModuleId, meaning: string, unit?: string): ResultSpec => ({ path, label, producedBy, meaning, ...(unit ? { unit } : {}) });

export const RESULTS: ResultSpec[] = [
  // Atmósfera
  r('soundSpeed', 'Velocidad del sonido', 'atmospheric', 'Velocidad del sonido en las condiciones de sitio (Cramer 1993), con la humedad y la altitud.', 'm/s'),
  r('localTemp', 'Temperatura local', 'atmospheric', 'Temperatura de sitio usada por el motor.', '°C'),
  // Nivel y cobertura
  r('acousticAnalysis.systemHeadroom', 'Headroom del sistema', 'splEngine', 'LEQ sostenible que entrega todo el sistema en el punto objetivo (pico − 12 dB de cresta, ponderado A) menos el SPL objetivo. Negativo = el sistema no llega al objetivo.', 'dB'),
  r('acousticAnalysis.crestFactor', 'Factor de cresta', 'splEngine', 'Diferencia pico–LEQ supuesta para la música (12 dB).', 'dB'),
  r('acousticAnalysis.maxTheoreticalSPL', 'SPL máximo teórico del array', 'coupling', 'SPL de pico a 1 m del array principal: SPL de la caja más la ganancia de acoplamiento a 1 kHz.', 'dB'),
  r('acousticAnalysis.maxSubSPL', 'SPL máximo de los subs', 'acoustics', 'SPL de pico a 1 m de los subs: SPL de la caja + 20·log10(N) (suma coherente simple).', 'dB'),
  r('acousticAnalysis.paRequiredSPLAt1m', 'SPL requerido a 1 m', 'acoustics', 'Nivel que debería dar el PA a 1 m para alcanzar el objetivo en el punto objetivo (solo por distancia).', 'dB'),
  r('acousticAnalysis.coverageDepth', 'Profundidad de cobertura', 'acoustics', 'Distancia hasta donde el sistema alcanza el objetivo (la distancia objetivo, o el 75 % si no llega).', 'm'),
  r('acousticAnalysis.estimatedCapacity', 'Capacidad estimada', 'acoustics', 'Personas que caben en el área cubierta: área útil × densidad, limitada por salidas de emergencia y reducida un 30 % si no se alcanza el objetivo; el usuario puede sustituirla con «Asistentes Esperados».', 'personas'),
  r('acousticAnalysis.beamformingAnalysis.warnings', 'Avisos de cobertura', 'beamforming', 'Avisos del mapa por bandas: cobertura baja (< 60 % del área dentro de 6 dB del objetivo) o variación excesiva (> 30 dB).'),
  r('acousticAnalysis.beamformingAnalysis.heatmaps', 'Mapas de cobertura', 'beamforming', 'Mapas de SPL por banda de 1/3 de octava para las frecuencias configuradas (nivel LEQ de banda, mínimo, máximo, media y % de cobertura).'),
  // Array
  r('acousticAnalysis.lfCouplingGain', 'Ganancia de acoplamiento a 1 kHz', 'coupling', 'Ganancia de campo lejano del array hacia el oyente respecto a una caja en su eje, a 1 kHz.', 'dB'),
  r('acousticAnalysis.hfCouplingGain', 'Ganancia de acoplamiento a 8 kHz', 'coupling', 'Igual que la anterior a 8 kHz.', 'dB'),
  r('acousticAnalysis.lfCouplingEfficiency', 'Eficiencia de acoplamiento a 1 kHz', 'coupling', 'Qué parte del techo de ganancia (cajas que apuntan al oyente) se consigue a 1 kHz.', '%'),
  r('acousticAnalysis.hfCouplingEfficiency', 'Eficiencia de acoplamiento a 8 kHz', 'coupling', 'Igual que la anterior a 8 kHz; dato informativo.', '%'),
  r('acousticAnalysis.verticalCoveragePenalty', 'Pérdida de cobertura vertical HF', 'coupling', 'Pérdida estimada a 8 kHz de la caja mejor apuntada al oyente (cota superior).', 'dB'),
  r('acousticAnalysis.offAxisColoration', 'Coloración fuera de eje', 'coupling', 'Verdadero si ninguna caja apunta al punto objetivo (pérdida HF > 6 dB).'),
  r('acousticAnalysis.gratingLobeAnalysis.severity', 'Lóbulos de rejilla', 'coupling', 'Severidad de los lóbulos de rejilla del array (none/minor/moderate/severe), con criterio por vía (WST).'),
  r('acousticAnalysis.lineArrayTransitionDist', 'Distancia de transición campo cercano/lejano', 'coupling', 'Distancia a 1 kHz a partir de la cual el array se comporta como fuente puntual (L²·f/2c).', 'm'),
  r('acousticAnalysis.splayTotalCoverage', 'Cobertura vertical total', 'coupling', 'Suma de los ángulos de splay más la dispersión vertical de una caja.', '°'),
  r('acousticAnalysis.wstAnalysis.isWSTCompliant', 'Cumple WST', 'acoustics', 'Falso si algún ángulo de splay supera 10°.'),
  r('acousticAnalysis.groundEffect', 'Efecto suelo', 'groundReflection', 'Nulos y picos del peine de suelo en el punto objetivo (frecuencia y profundidad) con el suelo elegido.'),
  r('acousticAnalysis.predictedCoherence', 'Coherencia de fase prevista', 'acoustics', 'Índice heurístico 0–1 por distancia y viento (25 m / distancia × (1 − viento/20)), sin fuente publicada; el viento cuenta también en interior.'),
  // Sala
  r('acousticAnalysis.rt60', 'RT60', 'acoustics', 'Tiempo de reverberación a frecuencias medias (Eyring + público + aire) o el medido; 0 en exterior.', 's'),
  r('acousticAnalysis.criticalDistance', 'Distancia crítica', 'acoustics', 'Distancia a la que el campo directo iguala al reverberante (0.057·√(V/RT60)·√Q); 0 en exterior.', 'm'),
  r('acousticAnalysis.sti', 'STI', 'acoustics', 'Índice de transmisión de la palabra (0–1) en el punto objetivo, IEC 60268-16 método indirecto.'),
  r('acousticAnalysis.stiDetails.noiseIsDefault', 'Ruido de fondo supuesto', 'acoustics', 'Verdadero si el STI usó el ruido de fondo por defecto en lugar de uno introducido.'),
  r('acousticAnalysis.roomModes', 'Modos de sala', 'acoustics', 'Modos propios por debajo de la frecuencia de Schroeder (máx. 200 Hz) con su nivel de peligro; solo interior.'),
  r('acousticAnalysis.reflections', 'Reflexiones tempranas', 'acoustics', 'Reflexiones de techo, paredes y fondo (retardo, atenuación, frecuencia de peine, impacto en la inteligibilidad); solo interior.'),
  r('acousticAnalysis.roomEQCorrection.severity', 'Severidad de la sala', 'roomEQ', 'Clasificación de la sala y estrategia de EQ de corrección; solo interior.'),
  r('acousticAnalysis.refraction.gradientType', 'Gradiente térmico', 'acoustics', 'Normal, inversión o neutro según la temperatura de la prueba y del show.'),
  r('acousticAnalysis.structuralWarnings', 'Avisos del análisis', 'acoustics', 'Lista de avisos y alertas (modelos no encontrados, viento, FOH, headroom, WST, lóbulos de rejilla, cobertura…).'),
  // Subs y alineación
  r('acousticAnalysis.subArrayStats.rearRejectionDB', 'Rechazo trasero de los subs', 'subwoofer', 'Rechazo hacia el escenario del cardioide o end-fire configurado en la octava de 63 Hz (monopolos, campo lejano).', 'dB'),
  r('acousticAnalysis.phaseAlignment.summationDB', 'Suma sub+main en el cruce', 'alignment', 'Suma en dB de las dos ramas en el cruce con el retardo recomendado.', 'dB'),
  r('subAlignmentDelay', 'Retardo de los subs', 'alignment', 'Retardo a aplicar a los subs (ms ≥ 0) para alinearlos con el main en el oyente de referencia (FOH).', 'ms'),
  r('subPolarityInvert', 'Polaridad de los subs', 'alignment', 'Verdadero si hay que invertir la polaridad del sub junto con ese retardo.'),
  r('subMainAlignment.residualSummationDb', 'Suma residual sub↔main', 'alignment', 'Suma en el cruce tras aplicar el retardo y la polaridad recomendados.', 'dB'),
  // Torres
  r('towers[].delayTime', 'Retardo de la torre', 'alignment', 'Retardo a aplicar a la torre (ms): alineación en su zona de cobertura más la precedencia, más el retardo del main si lo hay.', 'ms'),
  r('towers[].gainTrim', 'Trim de la torre', 'alignment', 'Ajuste de ganancia recomendado (dB) para que, en el punto de referencia, la torre quede +3 dB sobre el main (dentro de la ventana de Haas) o a igual nivel.', 'dB'),
  r('towers[].splAtTarget', 'Nivel de la torre en su zona', 'alignment', 'LAeq de la torre sola en su zona de referencia, a plena potencia y sin trim.', 'dB(A)'),
  r('towers[].headroomWarning', 'Torre sin nivel suficiente', 'alignment', 'Verdadero si la torre sola no alcanza el objetivo en su zona (o no radia).'),
  r('driftAnalysis.critical', 'Drift crítico', 'alignment', 'Verdadero si algún delay se desplaza más de 0.5 ms entre la temperatura de la prueba y la del show.'),
  r('driftAnalysis.towers[].driftMs', 'Drift por torre', 'alignment', 'Desplazamiento del retardo de cada torre entre la prueba y el show.', 'ms'),
  // Logística
  r('logistics.totalWeight', 'Peso total', 'logistics', 'Peso de cajas, bumpers y cableado de todo el sistema.', 'kg'),
  r('logistics.totalBoxes', 'Total de cajas', 'logistics', 'Cajas de PA, subs, torres, fills y monitores.', 'cajas'),
  r('logistics.amplifiers', 'Amplificadores', 'logistics', 'Número de amplificadores de 4 canales necesarios.', 'equipos'),
  r('logistics.dspChannels', 'Canales de DSP', 'logistics', 'Canales de procesamiento necesarios.', 'canales'),
  r('logistics.crew', 'Personal sugerido', 'logistics', 'Lista de roles técnicos y número de personas.'),
  r('logistics.fohValidation.status', 'Validación del FOH', 'logistics', 'safe / warning / critical según las salidas del procesador y el largo del snake.'),
  r('logistics.networkAnalysis.bandwidthMbps', 'Ancho de banda de red', 'logistics', 'Mbps de la red de audio con la sobrecarga del protocolo; «100Mbps OK», «1Gbps Required» o «Critical».', 'Mbps'),
  r('logistics.patchList', 'Patch list', 'logistics', 'Reparto automático de cajas a amplificadores y canales.'),
  r('logistics.billOfMaterials', 'Lista de materiales', 'logistics', 'Equipos de audio, eléctricos, red, rigging y cableado.'),
  // Energía
  r('logistics.powerAnalysis.totalWatts', 'Potencia de red', 'electrical', 'Potencia activa total consumida de la red.', 'W'),
  r('logistics.powerAnalysis.totalAmps', 'Corriente por fase', 'electrical', 'Corriente de la fase más cargada (o total en monofásico).', 'A'),
  r('logistics.powerAnalysis.apparentPowerKVA', 'Potencia aparente', 'electrical', 'Potencia aparente S = P / cos φ, base del generador recomendado.', 'kVA'),
  r('logistics.powerAnalysis.phaseBalanced', 'Fases equilibradas', 'electrical', 'Verdadero si ninguna fase se desvía más del 10 % del promedio.'),
  r('logistics.powerAnalysis.groundWarning', 'Aviso de tierra', 'electrical', 'Verdadero si la tierra física no está verificada.'),
  r('logistics.powerAnalysis.generatorRecommend', 'Generador recomendado', 'electrical', 'Potencia aparente × 1.25 (carga ≤ 80 %).'),
  r('logistics.electricalAnalysis.effectiveDampingFactor', 'Factor de amortiguamiento efectivo', 'electrical', 'Factor de amortiguamiento visto por la caja con el cable elegido (carga de 4 Ω).'),
  r('logistics.electricalAnalysis.voltageDropPct', 'Caída de tensión en el cable', 'electrical', 'Fracción de la señal que se pierde en la resistencia del cable de altavoz.', '%'),
  r('logistics.electricalDistribution.mainBreaker.rating', 'Breaker principal', 'electrical', 'Calibre del magnetotérmico principal por fase (null = ninguno normalizado basta).', 'A'),
  r('logistics.electricalDistribution.errors', 'Errores de dimensionamiento eléctrico', 'electrical', 'Mensajes cuando ningún breaker o conductor normalizado cubre la carga.'),
  // Rigging
  r('logistics.riggingAnalysis.loadPerPoint', 'Carga por punto', 'rigging', 'Carga de cada punto de colgado (peso × 1.25 y viento).', 'kg'),
  r('logistics.riggingAnalysis.safetyStatus', 'Estado del rigging', 'rigging', 'safe / warning (> 60 % de la capacidad por punto) / critical (> 80 %, o geometría o motor sin reserva; se juzga el punto MÁS cargado).'),
  r('logistics.riggingAnalysis.safetyMargin', 'Uso de la capacidad por punto', 'rigging', 'Porcentaje de la capacidad máxima por punto que se usa.', '%'),
  r('logistics.riggingAnalysis.windLoadKg', 'Carga de viento sobre el array', 'rigging', 'F = c_f · ½ρv² · A sobre un array principal (EN 1991-1-4).', 'kg'),
  r('logistics.riggingAnalysis.arrayMechanics', 'Mecánica del array', 'rigging', 'Centro de gravedad, pickpoint, carga de cada motor y de los eslabones (solo modelos con fondo de caja publicado).')
];

// ---------------------------------------------------------------------------
// Módulos
// ---------------------------------------------------------------------------

type ModuleDef = Omit<ModuleSpec, 'inputs' | 'outputs'> & { id: ModuleId; inputs?: string[] };

const MODULE_DEFS: ModuleDef[] = [
  { id: 'atmospheric', label: 'Atmósfera', kind: 'engine', description: 'Velocidad del sonido en aire húmedo (Cramer 1993), absorción del aire ISO 9613-1 y viento efectivo por trayecto (c_eff = c + v·û).',
    reference: 'ISO 9613-1; Cramer, JASA 93(5), 1993; Ostashev & Wilson (2015).', limitations: ['Cramer validada entre 0 y 30 °C y 75–102 kPa; fuera se extrapola.', 'Viento uniforme sin perfil ni turbulencia.'] },
  { id: 'acoustics', label: 'Acústica y agregador del análisis', kind: 'engine', description: 'Agregador calculateAcousticAnalysis: RT60 (Eyring + público + aire), distancia crítica, modos de sala, reflexiones, STI, capacidad, avisos estructurales y corrección por ocupación.',
    reference: 'Eyring; ISO 3382; IEC 60268-16 (STI); Molloy (Q).', limitations: ['Sala paralelepípeda; semi-outdoor se trata como exterior.', 'La capacidad es una estimación por área y densidad.'] },
  { id: 'groundReflection', label: 'Efecto suelo', kind: 'engine', description: 'Peine de suelo en el punto objetivo con coeficiente de onda esférica (Chien–Soroka) e impedancia de Delany–Bazley por tipo de suelo.',
    reference: 'Nord2000 / CNOSSOS-EU (clases de impedancia); Delany & Bazley.', limitations: ['Suelo plano y homogéneo; fuente omnidireccional; sin turbulencia ni refracción.'] },
  { id: 'coupling', label: 'Acoplamiento del line array', kind: 'engine', description: 'Ganancia de campo lejano del array a 1 kHz y 8 kHz, eficiencia, lóbulos de rejilla por vía, cobertura vertical HF y geometría de la cadena de cajas con sus splays.',
    reference: 'Urban, Heil & Bauman (WST), JAES 51(10), 2003; Ureda, JAES 52(5), 2004.', limitations: ['Directividad horizontal solo para parte del catálogo; el resto usa una mediana (estimación).', 'Cajas rígidas de cara plana; el centro acústico se toma en el centro de la cara.'] },
  { id: 'splEngine', label: 'Suma del sistema (SPL)', kind: 'engine', description: 'Única suma del sistema: PA, subs, torres y fills por bandas de 1/3 de octava con suma compleja caja a caja dentro de cada agrupación y energía entre agrupaciones; LAeq con ponderación A y factor de cresta de 12 dB.',
    reference: 'IEC 61260-1 (bandas), IEC 61672-1 (ponderación A).', limitations: ['Espectro rosa ideal y cresta fija; sin respuesta en frecuencia propia de cada caja.', 'Hangs multizona todos hacia +y; fills sin ángulo; torres sin inclinación.', 'Sin reflexión de suelo para cajas elevadas.'] },
  { id: 'alignment', label: 'Alineación temporal', kind: 'engine', description: 'Retardo y polaridad sub↔main con geometría real en el FOH, retardo y trim de torres con precedencia de Haas, y drift térmico de los delays.',
    reference: 'Haas, JAES 20(2), 1972; Linkwitz–Riley.', limitations: ['El oyente de referencia es un punto en el eje central.', 'Ventana de Haas 5–30 ms (cifras sin verificar).'] },
  { id: 'subwoofer', label: 'Motor de subgraves', kind: 'engine', description: 'Disposición, retardos, polaridades y rechazo del arreglo de subs (omni, cardioide CSA, end-fire) con paso fijo de 1.5 m.',
    limitations: ['Geometría real no guardada en el proyecto; cada caja es un monopolo.', 'Reparto CSA 60/40 en la suma frente a 2/3–1/3 en las estadísticas de rechazo.'] },
  { id: 'crossoverIntegration', label: 'Integración del cruce', kind: 'engine', description: 'Análisis de coherencia sub/main alrededor del cruce (barrido en frecuencia) para el análisis unificado.', limitations: ['Los filtros BW12 y BW18 se tratan como LR24 en las opciones del análisis unificado.'] },
  { id: 'roomEQ', label: 'EQ de sala', kind: 'engine', description: 'Puntos de ecualización recomendados para la sala a partir del RT60 por banda, los modos y las reflexiones. Solo interior.', limitations: ['Solo lo usa el RT60 medido por bandas si se rellena (sin control en la interfaz).'] },
  { id: 'electrical', label: 'Energía y cableado', kind: 'engine', description: 'Consumo de red con datos del amplificador (1/8 de potencia), corrientes por fase y neutro con armónicos, breakers y cables por IEC 60364-5-52, generador, factor de amortiguamiento y caída de tensión del cable de altavoz.',
    reference: 'IEC 60364-5-52 (ampacidad, Anexo E armónicos, Anexo G caída de tensión); IEC 60065 / IEC 62368-1 (ciclo de carga); ISO 8528-1.', limitations: ['Carga de altavoz fija de 4 Ω; una sola longitud y calibre.', 'Sin estimación de consumo de torres frente a PA por separado.'] },
  { id: 'rigging', label: 'Rigging', kind: 'engine', description: 'Carga por punto con viento (EN 1991-1-4), bridle (estática de dos patas), eslinga recomendada y mecánica del array (centro de gravedad, pickpoint, motores y eslabones).',
    reference: 'EN 1991-1-4; EN 1492-2 (eslingas).', limitations: ['No sustituye al software del fabricante ni a un rigger certificado.', 'Viento = ráfaga de diseño introducida a la altura del array.', 'Mecánica del array solo para modelos con fondo de caja publicado.'] },
  { id: 'logistics', label: 'Logística', kind: 'engine', description: 'Peso, cajas, amplificadores, canales de DSP, personal, patch list, lista de materiales, validación del procesador y del snake, y ancho de banda de la red de audio.', limitations: ['El BOM usa «estéreo ? 2 : 1» como multiplicador de rigging y torres aunque el layout tenga más zonas.'] },
  { id: 'beamforming', label: 'Mapas de cobertura', kind: 'engine', description: 'Mapas de SPL por banda de 1/3 de octava sobre una malla del área de público, con avisos de cobertura baja y variación excesiva.', limitations: ['Malla de 25 a 100 puntos por lado; ≈ 0.5 MB por frecuencia.', 'Con 5 subfrecuencias el error por celda del mapa por banda llega a 1.5–3 dB (p95).'] },
  { id: 'unifiedAnalysis', label: 'Análisis unificado', kind: 'engine', description: 'Agregador de diagnósticos: puntuación del sistema, advertencias y recomendaciones a partir de subs, torres, fills, cruce y sala.' },
  { id: 'heatmap3d', label: 'Mapa 3D de nivel', kind: 'engine', description: 'Textura del mapa 3D con el nivel real del sistema (por bandas, ponderación A, relativo al objetivo).' },
  { id: 'pdfReport', label: 'Informe PDF', kind: 'tool', description: 'Informe técnico del sistema en PDF (configuración, resultados, rider, listas). En el plan Gratis lleva un pie en cada página.', limitations: ['Algunos datos solo aparecen aquí y no afectan al cálculo (modo de la consola, mezclas de pisos, IEMs).'] },
  { id: 'dxfExport', label: 'Exportación DXF', kind: 'tool', description: 'Plano del escenario, arrays, subs, torres y FOH en DXF para CAD.', limitations: ['Requiere plan Pro.', 'Dibuja los subs en la disposición del modo, no la geometría real.'] },
  { id: 'visualizer3d', label: 'Visor 3D', kind: 'screen', description: 'Escena 3D del escenario, el PA, los subs, las torres, los fills y los monitores, con el mapa de predicción de SPL.' },
  { id: 'resultsView', label: 'Resultados', kind: 'screen', description: 'Pantalla de resultados: tablas de torres, análisis acústico, logística, red, energía, rigging, análisis unificado, recomendaciones y descarga de PDF/DXF.' },
  { id: 'configurationView', label: 'Configuración del Sistema', kind: 'screen', description: 'Pantalla con los acordeones de configuración y el botón fijo «CALCULAR SISTEMA».' },
  { id: 'projectHub', label: 'Project Hub', kind: 'screen', description: 'Lista de proyectos con crear, abrir, renombrar, duplicar, eliminar, compartir con el equipo y gestión de equipo y suscripción.' },
  { id: 'assistantPanel', label: 'Ingeniero IA', kind: 'panel', description: 'Panel de chat con el asistente técnico: responde con la documentación y el inventario, y propone cambios de configuración validados.' }
];

/**
 * Agrupa las rutas de entrada de un módulo: si lee TODAS las hojas de un grupo (roomDimensions, towers[], monitorConfig…)
 * se anota la raíz del grupo; si no, las hojas. Ahorra espacio en el JSON; expandInputs lo deshace.
 */
const groupOf = (path: string): string => path.split('.')[0];
const groupLeaves = (): Map<string, string[]> => {
  const m = new Map<string, string[]>();
  for (const p of PARAMS) {
    const g = groupOf(p.path);
    m.set(g, [...(m.get(g) ?? []), p.path]);
  }
  return m;
};
export const compressInputs = (paths: string[]): string[] => {
  const set = new Set(paths);
  const out: string[] = [];
  const done = new Set<string>();
  for (const [g, leaves] of groupLeaves()) {
    const mine = leaves.filter((l) => set.has(l));
    if (mine.length === 0 || done.has(g)) continue;
    done.add(g);
    if (leaves.length >= 3 && mine.length === leaves.length) out.push(g);
    else out.push(...mine);
  }
  return out;
};
/** Inversa de compressInputs: raíces de grupo → hojas del registro. */
export const expandInputs = (inputs: string[]): string[] => {
  const groups = groupLeaves();
  return inputs.flatMap((i) => (groups.has(i) && groups.get(i)!.length >= 3 && !PARAMS.some((p) => p.path === i) ? groups.get(i)! : [i]));
};

const hasUiControl = (p: ParamSpec): boolean => p.section !== 'internal' && !(p.limitations ?? []).some((l) => l.startsWith('Sin control en la interfaz manual'));

export const buildModules = (): ModuleSpec[] => {
  const ids = new Set(MODULE_DEFS.map((m) => m.id));
  for (const id of MODULE_IDS) if (!ids.has(id)) throw new Error(`Módulo sin definir: ${id}`);
  return MODULE_DEFS.map((m) => {
    const inputs = m.id === 'configurationView'
      ? PARAMS.filter(hasUiControl).map((p) => p.path)
      : m.id === 'assistantPanel' || m.id === 'resultsView' || m.id === 'projectHub'
        ? []
        : PARAMS.filter((p) => p.usedBy.includes(m.id)).map((p) => p.path);
    const outputs = RESULTS.filter((x) => x.producedBy === m.id).map((x) => x.path);
    const { inputs: _unused, ...rest } = m;
    return { ...rest, inputs: compressInputs(inputs), outputs };
  });
};

// ---------------------------------------------------------------------------
// Acciones
// ---------------------------------------------------------------------------

export const ACTIONS: ActionSpec[] = [
  { id: 'calculate-system', label: 'CALCULAR SISTEMA', where: 'Configuración del Sistema (botón fijo inferior)', description: 'Ejecuta el motor completo con la configuración del proyecto (Web Worker) y abre los resultados. Es de solo lectura sobre el proyecto.', permission: 'ai-propose', requires: null },
  { id: 'create-project', label: 'Crear Proyecto Ahora', where: 'Project Hub (botón de nuevo proyecto)', description: 'Crea un proyecto con nombre y cliente a partir de los valores por defecto. El plan Gratis admite 3 proyectos propios en la nube.', permission: 'ai-propose', requires: null },
  { id: 'rename-project', label: 'Renombrar', where: 'Project Hub (menú de la tarjeta del proyecto)', description: 'Cambia el nombre del proyecto.', permission: 'user-only', requires: null },
  { id: 'duplicate-project', label: 'Duplicar', where: 'Project Hub (menú de la tarjeta del proyecto)', description: 'Crea una copia del proyecto.', permission: 'user-only', requires: null },
  { id: 'delete-project', label: 'Eliminar', where: 'Project Hub (menú de la tarjeta del proyecto)', description: 'Borra el proyecto de forma permanente.', permission: 'ai-forbidden', requires: null },
  { id: 'share-project-team', label: 'Compartir con Equipo / Hacer Privado', where: 'Project Hub (menú de la tarjeta del proyecto)', description: 'Comparte el proyecto con los miembros del equipo o lo vuelve privado.', permission: 'user-only', requires: 'team' },
  { id: 'reset-project', label: 'Restablecer configuración', where: 'Cabecera de la aplicación (botón de reinicio)', description: 'Vuelve la configuración del proyecto a los valores por defecto, tras confirmación.', permission: 'ai-forbidden', requires: null },
  { id: 'apply-splay-preset', label: 'Presets de splay (0° / J-Shape / Arco Constante)', where: 'Sistema Principal (PA) → Ángulos de Separación', description: 'Rellena los ángulos de splay con una de tres formas predefinidas para el número de cajas actual.', permission: 'ai-propose', requires: null },
  { id: 'apply-target-preset', label: 'Asistente de Objetivos (Corporativo / Concierto / Festival)', where: 'Objetivos de Calibración', description: 'Ajusta SPL objetivo, distancia FOH y precedencia (95 dB/25 m/5 ms, 102/35/12, 105/50/15). No cambia la distancia al punto objetivo.', permission: 'ai-propose', requires: null },
  { id: 'add-tower', label: 'AÑADIR FILA', where: 'Torres de Delay', description: 'Añade una torre (40 m, 4 cajas, modelo Kara II, ancho = 130 % del escenario). La IA no crea ni elimina torres.', permission: 'user-only', requires: null },
  { id: 'remove-tower', label: 'Eliminar torre (papelera)', where: 'Torres de Delay (cada fila)', description: 'Quita una torre del inventario.', permission: 'user-only', requires: null },
  { id: 'detect-local-weather', label: 'Detectar Clima Local & Altitud', where: 'Entorno y Atmósfera → Básico', description: 'Pide la ubicación al navegador y consulta la API Open-Meteo para rellenar temperatura, humedad, viento (velocidad media y ráfaga a 10 m, valores de modelo para ahora), dirección y altitud.', permission: 'user-only', requires: null },
  { id: 'view-3d', label: 'Visor 3D', where: 'Resultados (botón del visor)', description: 'Muestra o esconde la escena 3D con el mapa de predicción.', permission: 'user-only', requires: null },
  { id: 'copy-report', label: 'Copiar reporte', where: 'Resultados', description: 'Copia al portapapeles el resultado completo en JSON.', permission: 'user-only', requires: null },
  { id: 'export-pdf', label: 'Descargar PDF', where: 'Resultados', description: 'Genera el informe técnico en PDF. En el plan Gratis incluye un pie «Calculado con LiveSync Pro» en cada página; el PDF sin marca requiere Pro.', permission: 'user-only', requires: null },
  { id: 'export-dxf', label: 'Exportar DXF', where: 'Resultados', description: 'Genera el plano en DXF para CAD.', permission: 'user-only', requires: 'pro' },
  { id: 'apply-ai-proposals', label: 'Aplicar propuestas de la IA', where: 'Asistente de configuración (revisión valor actual → propuesto)', description: 'Aplica al proyecto las propuestas validadas que el usuario acepte; guarda un conjunto de cambios para poder deshacerlo. Los parámetros de seguridad estructural o eléctrica piden una confirmación aparte.', permission: 'ai-propose', requires: null },
  { id: 'undo-ai-changes', label: 'Deshacer cambios del asistente', where: 'Asistente de configuración (historial)', description: 'Revierte un conjunto de cambios aplicado con el asistente (últimos 20).', permission: 'user-only', requires: null },
  { id: 'ask-ai-engineer', label: 'Ingeniero IA', where: 'Panel de asistente', description: 'Pregunta al asistente técnico. En el plan Gratis hay 3 preguntas de bienvenida; Pro tiene IA completa.', permission: 'user-only', requires: null },
  { id: 'manage-subscription', label: 'Gestionar suscripción', where: 'Project Hub', description: 'Abre el portal de facturación (cambio de plan, métodos de pago, cancelación).', permission: 'ai-forbidden', requires: null },
  { id: 'team-management', label: 'Gestión de equipo (unirse, salir, disolver, expulsar)', where: 'Project Hub (panel de equipo)', description: 'Operaciones sobre el equipo del Corporativo PRO (hasta 10 personas).', permission: 'ai-forbidden', requires: 'team' },
  { id: 'logout', label: 'Cerrar sesión', where: 'Cabecera de la aplicación', description: 'Cierra la sesión del usuario.', permission: 'ai-forbidden', requires: null }
];

// ---------------------------------------------------------------------------
// Limitaciones transversales
// ---------------------------------------------------------------------------

export const LIMITATIONS: string[] = [
  'Un único modelo de PA para todos los arrays principales (L/R y zonas) y un único modelo de sub para todo el bloque de subs.',
  'Los subs se agrupan en un solo bloque centrado en x = 0, con la fila frontal a «Offset Físico Subs» y paso fijo de 1.5 m entre cajas y filas; el proyecto no guarda su geometría real y cada caja es un monopolo.',
  'El cardioide (CSA) se reparte 60 % delante y 40 % detrás en la suma del sistema, pero el rechazo de las estadísticas del subgrave usa un tercio de cajas traseras (dos disposiciones distintas para la misma configuración).',
  'Las torres son columnas rectas sin inclinación (todas sus cajas apuntan horizontalmente); todas las posiciones de una fila comparten modelo, distancia y altura, separadas lateralmente por «Ancho L/R».',
  'Frontfills y outfills no guardan posición ni ángulo: geometría fija supuesta por el motor; los outfills no tienen retardo, nivel ni trim propios.',
  'Los monitores (pisos, sidefills, IEMs) no entran en ninguna suma de nivel, cobertura ni STI: solo en peso, amplificadores, patch, lista de materiales y PDF.',
  'En los layouts arena 360°, circular, thrust y traverse todos los arrays se calculan mirando hacia +y; no se orientan hacia su zona.',
  'Acústica de sala solo para recintos interiores con forma de paralelepípedo y un único material por superficie; «Carpa / Cubierto» se trata como exterior.',
  'Un único punto de evaluación (distancia objetivo, en el eje central) para el SPL, el headroom, el STI y el efecto suelo; el FOH solo fija la alineación sub↔main, el cableado y el área del mapa.',
  'Un único tipo de suelo para todo el recinto; «Público» es a la vez un tipo de suelo acústico y la densidad de personas usada para la capacidad.',
  'Espectro de ruido rosa ideal con factor de cresta fijo de 12 dB; sin respuesta en frecuencia propia de cada caja, sin datos medidos GLL/CLF y con directividad horizontal solo para parte del catálogo.',
  'Viento uniforme, sin perfil de altura ni turbulencia; en el rigging se interpreta como ráfaga de diseño a la altura del array.',
  'El índice «Coherencia de fase prevista» es una heurística sin fuente publicada (25 m / distancia objetivo × (1 − viento/20)): usa el viento también en interior y, por debajo de 0.7, activa el aviso LOW_PREDICTED_COHERENCE del análisis unificado.',
  'Eléctrico: una sola tensión, una sola acometida, una sola longitud y calibre de cable de altavoz para todas las cajas, carga fija de 4 Ω y un único modelo de amplificador para todo el sistema.',
  'Red: solo se calcula el ancho de banda total de audio; no hay latencia, topología ni redundancia.',
  'Parámetros que se guardan pero no cambian ningún cálculo: modo de operación y cantidad de consolas, infraestructura del FOH, mezclas de pisos, IEMs, redundancia de red, tempAtAltitude, amplifierMode, includeGratingLobes y useWebWorker.',
  'Parámetros con efecto pero sin control en la interfaz manual: distancia al punto objetivo, material del suelo de la sala, RT60 por bandas, ganancia de torre, bridle y opciones del mapa de cobertura.',
  'Un campo numérico vacío en la interfaz guarda NaN (null tras sincronizar con la nube): el motor propaga NaN a casi todos los resultados o, con las cajas de una torre, lanza una excepción.',
  'Los catálogos solo contienen SPL, peso, cobertura vertical, tipo y, para algunos modelos, altura, dimensiones y cobertura horizontal; no incluyen respuesta en frecuencia, banda de trabajo de los subs ni sensibilidad.'
];

// ---------------------------------------------------------------------------
// Construcción
// ---------------------------------------------------------------------------

/** Valor por defecto de un parámetro desde DEFAULT_STATE ('towers[]' se toma de la primera torre). */
const defaultFor = (path: string): unknown => {
  let cur: any = DEFAULT_STATE;
  for (const tok of path.split('.')) {
    const isArr = tok.endsWith('[]');
    const key = isArr ? tok.slice(0, -2) : tok;
    if (cur === null || cur === undefined) return undefined;
    cur = cur[key];
    if (isArr) cur = Array.isArray(cur) ? cur[0] : undefined;
  }
  return cur;
};

export interface BuildInventoryOptions {
  /** sha256 del texto de `interface AppState {…}` de types.ts (lo calcula el generador o la prueba). */
  sourceHash?: string;
}

export const UNKNOWN_SOURCE_HASH = 'unknown';

export const buildInventory = (opts: BuildInventoryOptions = {}): AppInventory => {
  const params: ParamSpec[] = PARAMS.map((p) => {
    const d = defaultFor(p.path);
    return d === undefined ? { ...p } : { ...p, default: d };
  });
  return {
    schemaVersion: SCHEMA_VERSION,
    sourceHash: opts.sourceHash ?? UNKNOWN_SOURCE_HASH,
    sections: SECTIONS,
    params,
    rules: ruleSpecs(),
    actions: ACTIONS,
    modules: buildModules(),
    results: RESULTS,
    catalogs: buildCatalogs(),
    limitations: LIMITATIONS
  };
};

// ---------------------------------------------------------------------------
// Tabla compacta para el prompt
// ---------------------------------------------------------------------------

export const COMPACT_MAX_CHARS = 12000;

const trunc = (s: string, n: number): string => (s.length <= n ? s : s.slice(0, n - 1) + '…');

const rangeText = (p: ParamSpec): string => {
  if (p.kind === 'numberList') {
    const len = p.listLength ? `lista ${p.listLength.min ?? 0}-${p.listLength.max ?? '∞'} valores; cada valor ` : 'cada valor ';
    return `${len}${p.min ?? ''}..${p.max ?? ''}`;
  }
  if (p.min === undefined && p.max === undefined) return '';
  const typ = p.typicalMin !== undefined || p.typicalMax !== undefined ? ` (hab ${p.typicalMin ?? ''}..${p.typicalMax ?? ''})` : '';
  return `${p.min ?? ''}..${p.max ?? ''}${typ}`;
};

/**
 * Tabla de parámetros de una línea cada uno para el prompt del asistente:
 * `ruta|etiqueta|tipo|unidad|rango|opciones|acceso|aplica-si`. Omite los de solo lectura (la IA no puede cambiarlos) y
 * lista los catálogos por id (sus entradas van aparte). Cabe en COMPACT_MAX_CHARS.
 */
export const compactForPrompt = (inv: Pick<AppInventory, 'params'>): string => {
  const lines = [
    'ruta|etiqueta|tipo|unidad|rango|opciones|acceso|aplica-si',
    'acceso: p=propone, c=propone y exige confirmación aparte; los de solo lectura se omiten. rango: min..max (hab = habitual). opciones separadas por coma. Torres: towers[i].campo (i desde 0).'
  ];
  for (const p of inv.params) {
    if (p.aiAccess === 'readonly') continue;
    const opts = p.kind === 'enum' ? (p.options ?? []).map((x) => String(x.value)).join(',') : p.kind === 'catalog' ? `catálogo:${p.catalog}` : '';
    const applies = p.appliesWhenText ? trunc(p.appliesWhenText, 56) : '';
    lines.push([p.path, trunc(p.label, 42), p.kind, p.unit ?? '', rangeText(p), opts, p.aiAccess === 'confirm' ? 'c' : 'p', applies].join('|'));
  }
  return lines.join('\n');
};

export type { SectionId };
