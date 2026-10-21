/**
 * ANÁLISIS DE CAPACIDADES por ausencia de parámetros: ¿qué necesidades profesionales de configuración NO se pueden
 * expresar en el estado del proyecto (AppState)? Es lo que el asistente no debe prometer ni "inventar".
 *
 * Método (reproducible): cada necesidad declara patrones; se buscan en (a) las rutas reales de DEFAULT_STATE (con los
 * índices de lista normalizados a `[]`) y los miembros de las interfaces de types.ts, y (b) el código del motor
 * (utils/**). Estado resultante:
 *   - supported   : existe al menos un parámetro del proyecto que lo expresa;
 *   - engine_only : el motor tiene la capacidad pero el proyecto no guarda ningún parámetro para ella;
 *   - missing     : ni parámetro ni capacidad en el motor.
 * Cada necesidad "de control" (kind = 'control') es positiva: debe salir `supported`; si no, el patrón está mal y la
 * prueba lo avisa en lugar de dar por buena la ausencia.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DEFAULT_STATE } from '../../lib/defaultState';

export type CapabilityStatus = 'supported' | 'engine_only' | 'missing';

export interface Need {
  id: string;
  title: string;
  /** Por qué importa a un ingeniero de sistemas. */
  why: string;
  kind: 'gap' | 'control';
  impact: 'high' | 'medium' | 'low';
  /** Patrones sobre las rutas del proyecto; basta que uno coincida. */
  state: RegExp[];
  /** Patrón en el código del motor (utils/**) que demuestra que la capacidad existe aunque el proyecto no la guarde. */
  engine?: RegExp;
  /** Qué debe hacer el asistente cuando el usuario pide esto. */
  assistantRule: string;
}

export interface CapabilityRow extends Omit<Need, 'state' | 'engine'> {
  status: CapabilityStatus;
  evidence: string[];
}

const INTERFACES = ['AppState', 'RoomDimensions', 'DelayTower', 'MonitorConfig', 'NetworkConfig', 'FohConfig', 'BridleConfig', 'BeamformingConfig'];

function flatten(value: unknown, prefix = '', out: string[] = [], depth = 0): string[] {
  if (depth > 6) return out;
  if (Array.isArray(value)) {
    if (value.length) flatten(value[0], `${prefix}[]`, out, depth + 1);
    else out.push(`${prefix}[]`);
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) flatten(v, prefix ? `${prefix}.${k}` : k, out, depth + 1);
  } else {
    out.push(prefix);
  }
  return out;
}

/** Miembros declarados de una interfaz (incluye los opcionales, que no aparecen en DEFAULT_STATE). */
export function interfaceMembers(src: string, name: string): string[] {
  const start = src.search(new RegExp(`export interface ${name}\\b`));
  if (start < 0) return [];
  const body = src.slice(start, src.indexOf('\n}', start));
  return [...body.matchAll(/^\s{2}(\w+)\??:/gm)].map((m) => `${name}.${m[1]}`);
}

function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(f)) out.push(p);
  }
  return out;
}

export const NEEDS: Need[] = [
  // --- Controles positivos: deben existir ---
  { id: 'ctl_splay', title: 'Ángulos de splay por caja', why: 'Control: debe existir.', kind: 'control', impact: 'low', state: [/\bsplayAngles\b/], assistantRule: 'Proponer una lista de ángulos.' },
  { id: 'ctl_towers', title: 'Torres de delay con distancia, altura y modelo', why: 'Control: debe existir.', kind: 'control', impact: 'low', state: [/towers\[\]\.distance/, /towers\[\]\.height/], assistantRule: 'Ajustar las existentes.' },
  { id: 'ctl_power', title: 'Tensión y fases de la distribución eléctrica', why: 'Control: debe existir.', kind: 'control', impact: 'low', state: [/\bpowerVoltage\b/, /\bpowerPhase\b/], assistantRule: 'Proponer con confirmación.' },
  { id: 'ctl_wind', title: 'Viento con velocidad y dirección', why: 'Control: debe existir.', kind: 'control', impact: 'low', state: [/\bwindSpeed\b/, /\bwindDirection\b/], assistantRule: 'Proponer el valor del pronóstico que dé el usuario.' },
  { id: 'ctl_sub_mode', title: 'Modo del arreglo de subgraves', why: 'Control: debe existir.', kind: 'control', impact: 'low', state: [/\bsubArrayMode\b/], assistantRule: 'Proponer omni, cardioide o end-fire.' },
  {
    id: 'ctl_site_angle', title: 'Ángulo de sitio del arreglo (primer valor de splayAngles) y altura del PA', kind: 'control', impact: 'low',
    why: 'Control: el apuntamiento vertical se fija con el ángulo de sitio (primer valor de la lista de splay) y paHeight. Un primer análisis lo dio por ausente al buscar un campo "site": el nombre no coincidía con la semántica.',
    state: [/\bsplayAngles\b/, /\bpaHeight\b/], assistantRule: 'Proponer la lista completa de splay indicando que el primer valor es el ángulo de sitio.',
  },
  { id: 'ctl_rt60', title: 'RT60 medido en campo', why: 'Control: debe existir.', kind: 'control', impact: 'low', state: [/RoomDimensions\.fieldRT60/], assistantRule: 'Usar el dato medido si el usuario lo tiene.' },

  // --- Necesidades profesionales que el proyecto podría no poder expresar ---
  {
    id: 'multi_zone', title: 'Varias zonas de público con objetivo propio (balcón, gradas, VIP, FOH)', kind: 'gap', impact: 'high',
    why: 'Un diseño real se valida por zonas con niveles y márgenes distintos, no con un solo punto de referencia.',
    state: [/\bzones?\b/i, /audienceZones?/i, /coverageZones?/i], engine: /analyzeFlexibleZones/,
    assistantRule: 'Decir que el proyecto solo guarda un punto de referencia (targetDistance) y torres; no inventar zonas. Sugerir usar las torres y el mapa 3D para revisar zonas a mano.',
  },
  {
    id: 'audience_rake', title: 'Pendiente de las gradas / alturas del público', kind: 'gap', impact: 'high',
    why: 'La altura del oído sobre el suelo y la pendiente cambian el ángulo de cobertura y la geometría de splay.',
    state: [/rake/i, /seating/i, /tier/i, /audienceHeight/i, /earHeight/i], assistantRule: 'Decir que el motor supone público a nivel; no proponer splay "para gradas" como si estuviera calculado.',
  },
  {
    id: 'obstructions', title: 'Obstrucciones y sombras (pilares, balcones, techos bajos, escenario)', kind: 'gap', impact: 'medium',
    why: 'Bloquean la línea de visión acústica y obligan a fills adicionales.', state: [/obstruct/i, /occlu/i, /pillar/i, /balcony/i], assistantRule: 'Declarar que no se modelan; sugerir front/out fills por criterio.',
  },
  {
    id: 'asym_lr', title: 'Sistema izquierdo y derecho distintos (cajas, modelo, posición)', kind: 'gap', impact: 'medium',
    why: 'Escenarios asimétricos y salas irregulares exigen hang diferente por lado.', state: [/(left|right).*(box|count|model|height)/i, /paBoxCount(L|R|Left|Right)/i], assistantRule: 'Declarar que el proyecto usa un único hang replicado en estéreo.',
  },
  {
    id: 'mixed_models', title: 'Cajas de distintos modelos dentro de un mismo arreglo', kind: 'gap', impact: 'medium',
    why: 'Combinaciones (p. ej. down-fills, bajos de cobertura distinta) son frecuentes en arreglos de gira.', state: [/paModels\b/, /boxModels?\b/, /perBoxModel/i], assistantRule: 'Declarar que un arreglo = un modelo.',
  },
  {
    id: 'sub_height', title: 'Altura y apilado de los subgraves (suelo, volados, en pila)', kind: 'gap', impact: 'medium',
    why: 'La altura cambia el acoplamiento con el suelo y la cobertura en graves.', state: [/subHeight/i, /subElevation/i, /subFlown/i, /subStack/i], assistantRule: 'Declarar que los subs se tratan sobre el suelo.',
  },
  {
    id: 'sub_lateral', title: 'Separación lateral y posición de cada módulo de subgraves', kind: 'gap', impact: 'medium',
    why: 'La separación entre subs define el patrón en graves (gradiente, arreglos en línea o en arco).', state: [/subSpacing/i, /subWidth/i, /subLateral/i, /subPositions?/i], assistantRule: 'Declarar que la disposición la define subArrayMode y subBoxCount.',
  },
  {
    id: 'target_curve', title: 'Curva objetivo / "house curve" por banda de frecuencia', kind: 'gap', impact: 'medium',
    why: 'El nivel objetivo se define normalmente por banda con una curva de referencia, no con un solo dB(A).', state: [/targetCurve/i, /houseCurve/i, /targetSpectrum/i], assistantRule: 'Declarar que solo hay un objetivo global en dB(A) y no proponer curvas.',
  },
  {
    id: 'measured_directivity', title: 'Datos medidos del fabricante (GLL/CLF/balloons) por modelo', kind: 'gap', impact: 'high',
    why: 'Es lo que hace la predicción comparable con ArrayCalc, Soundvision o EASE; hoy se usan modelos analíticos.', state: [/\bgll\b/i, /\bclf\b/i, /balloon/i, /measuredDirectivity/i],
    assistantRule: 'Decir que las cajas se modelan analíticamente (no datos medidos del fabricante) y que la precisión absoluta no equivale a la de un balloon medido.',
  },
  {
    id: 'import_measurements', title: 'Importar mediciones (Smaart, REW) para contrastar la predicción', kind: 'gap', impact: 'high',
    why: 'Cerrar el ciclo predicción ↔ medición es lo que convierte la herramienta en estándar.', state: [/smaart/i, /\brew\b/i, /importMeasurement/i, /measuredTrace/i], assistantRule: 'Decir que solo se puede introducir a mano el RT60 medido (fieldRT60); no hay importación de trazas ni comparación predicción-medición.',
  },
  {
    id: 'cad_import', title: 'Importar planos de la sala (DXF/CAD/3D)', kind: 'gap', impact: 'medium',
    why: 'Las dimensiones reales de la sala suelen venir de un plano.', state: [/importCad/i, /floorPlan/i, /dxfImport/i, /roomMesh/i], assistantRule: 'Pedir las dimensiones numéricas; no prometer importar planos.',
  },
  {
    id: 'scenes_variants', title: 'Escenarios / variantes comparables (A/B) en un mismo proyecto', kind: 'gap', impact: 'medium',
    why: 'Comparar alternativas (p. ej. 12 frente a 14 cajas) sin duplicar el proyecto.', state: [/scenes?\b/i, /variants?\b/i, /alternatives?\b/i], assistantRule: 'Sugerir duplicar el proyecto; el historial del asistente permite deshacer pero no mantener dos variantes vivas.',
  },
  {
    id: 'thermal_gradient', title: 'Perfil vertical de temperatura / viento con la altura', kind: 'gap', impact: 'low',
    why: 'En tiro largo exterior la refracción por gradientes desvía el sonido.', state: [/lapse/i, /temperatureProfile/i, /windProfile/i, /thermalGradient/i], engine: /gradientType/,
    assistantRule: 'Decir que se usan temperatura y viento únicos; el motor tiene un tipo de gradiente interno pero no es un parámetro del proyecto.',
  },
  {
    id: 'eq_processing', title: 'Ecualización y procesado por canal (PEQ, limitadores)', kind: 'gap', impact: 'low',
    why: 'El Room EQ sugerido no se guarda como parte de la configuración.', state: [/\beq(Bands|Curve|Preset)/i, /limiter/i, /peq/i], assistantRule: 'Declarar que el procesado no es un parámetro del proyecto; el motor solo lo sugiere.',
  },
];

export function evaluateCapabilities(root = process.cwd()): CapabilityRow[] {
  const types = readFileSync(join(root, 'types.ts'), 'utf8');
  const paths = [
    ...flatten(DEFAULT_STATE as unknown as Record<string, unknown>),
    ...INTERFACES.flatMap((i) => interfaceMembers(types, i)),
  ];
  const engineDir = join(root, 'utils');
  const engineText = existsSync(engineDir) ? walk(engineDir).map((f) => readFileSync(f, 'utf8')).join('\n') : '';

  return NEEDS.map(({ state, engine, ...rest }) => {
    const hits = paths.filter((p) => state.some((re) => re.test(p))).slice(0, 5);
    let status: CapabilityStatus;
    const evidence: string[] = [];
    if (hits.length) {
      status = 'supported';
      evidence.push(...hits.map((h) => `parámetro: ${h}`));
    } else if (engine && engine.test(engineText)) {
      status = 'engine_only';
      evidence.push(`el motor lo implementa (${engine}) pero ningún campo de AppState lo guarda`);
    } else {
      status = 'missing';
      evidence.push(`ninguna ruta de AppState coincide con ${state.map(String).join(' | ')}`);
    }
    return { ...rest, status, evidence };
  });
}
