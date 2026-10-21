/**
 * BATERÍA de pruebas de la auditoría técnica del configurador (se ejecuta con scripts/run-config-audit.ts).
 *
 * Cada prueba declara su objetivo, las condiciones, el criterio de aceptación y la referencia; produce `Comparison`
 * (esperado frente a obtenido) y, de los fallos, `Finding` clasificados. Si no hay una referencia fiable para un caso,
 * se registra como NO concluyente (pass = null) en lugar de aprobarlo.
 */
import type { AppState, CalculationResult } from '../../types';
import type { Comparison, Finding, FindingClass } from '../../shared/schema/types';
import { runSystemSimulation } from '../../utils/systemEngine';
import { attenuationCoefficient } from '../../utils/physics/atmospheric';
import { DEFAULT_STATE } from '../../lib/defaultState';
import { runCoherenceChecks } from '../../lib/audit/checks';
import { engineSummary } from '../../lib/audit/findings';
import { SCENARIOS, scenarioById, type Scenario } from './scenarios';
import { dynamicPressurePa, FT_TO_M, iso9613Alpha, speedOfSoundHumid, standardPressureKPa, standardPressurePa } from './references';
import { normalizeStateUnits } from '../../utils/physics/units';

export interface TimedRun {
  result: CalculationResult | null;
  ms: number;
  /** Tamaño del resultado serializado; solo se mide si se pide (serializar 100+ MB es lento). */
  resultBytes: number;
  error?: string;
}

/** Ejecuta el motor midiendo el tiempo (y, si se pide, el tamaño del resultado); captura excepciones. */
export function timedRun(state: AppState, measureBytes = false): TimedRun {
  const t0 = performance.now();
  try {
    const result = runSystemSimulation(state);
    const ms = performance.now() - t0;
    return { result, ms, resultBytes: measureBytes ? JSON.stringify(result).length : 0 };
  } catch (e) {
    return { result: null, ms: performance.now() - t0, resultBytes: 0, error: (e as Error).message };
  }
}

/** Rutas con NaN o Infinity en un resultado (el motor no debe devolverlos nunca). */
export function nonFinitePaths(value: unknown, path = '', out: string[] = [], depth = 0): string[] {
  if (out.length > 20 || depth > 8) return out;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) out.push(path);
  } else if (Array.isArray(value)) {
    value.slice(0, 400).forEach((v, i) => nonFinitePaths(v, `${path}[${i}]`, out, depth + 1));
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) nonFinitePaths(v, path ? `${path}.${k}` : k, out, depth + 1);
  }
  return out;
}

/**
 * Valores no finitos que el motor devuelve A PROPÓSITO como centinelas documentados (no son defectos):
 *  - radio de curvatura = ∞ cuando no hay gradiente térmico (gradientType 'Neutral'; la interfaz no lo muestra en ese caso);
 *  - caída de tensión = NaN cuando ningún conductor único cumple (sizeMm2 = null y `errors` lo informa).
 * Se aceptan SOLO si se cumple la condición que los justifica; cualquier otro caso sigue contando como defecto.
 */
export function unexpectedNonFinite(result: CalculationResult): { unexpected: string[]; sentinels: string[] } {
  const all = nonFinitePaths(result);
  const unexpected: string[] = [];
  const sentinels: string[] = [];
  const r = result as any;
  for (const p of all) {
    if (p === 'acousticAnalysis.refraction.curvatureRadiusKm' && r.acousticAnalysis?.refraction?.curvatureRadiusKm === Infinity && r.acousticAnalysis.refraction.gradientType === 'Neutral') sentinels.push(p);
    else if (p === 'logistics.electricalDistribution.cableSpecs.mainFeeder.voltageDropPct' && Number.isNaN(r.logistics?.electricalDistribution?.cableSpecs?.mainFeeder?.voltageDropPct)
      && r.logistics.electricalDistribution.cableSpecs.mainFeeder.sizeMm2 === null && (r.logistics.electricalDistribution.errors?.length ?? 0) > 0) sentinels.push(p);
    else unexpected.push(p);
  }
  return { unexpected, sentinels };
}

const round = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;
const cmp = (c: Comparison): Comparison => c;

// ---------------------------------------------------------------------------
// 1. Escenarios profesionales
// ---------------------------------------------------------------------------
export interface ScenarioOutcome {
  scenario: Scenario;
  run: TimedRun;
  comparisons: Comparison[];
  summary: Record<string, number | string | boolean | null>;
}

export function runScenarios(): ScenarioOutcome[] {
  return SCENARIOS.map((scenario) => {
    const run = timedRun(scenario.state);
    const comparisons: Comparison[] = [];
    const r = run.result;
    comparisons.push(cmp({
      id: `${scenario.id}:no_exception`, title: 'El motor evalúa la configuración sin errores', criterion: 'sin excepciones',
      expected: true, obtained: !run.error, pass: !run.error, reference: 'contrato del motor', note: run.error,
    }));
    if (r) {
      const { unexpected: bad, sentinels } = unexpectedNonFinite(r);
      comparisons.push(cmp({
        id: `${scenario.id}:finite`, title: 'Ningún resultado es NaN ni infinito (salvo los centinelas documentados)', criterion: '0 valores no finitos fuera de los centinelas',
        expected: 0, obtained: bad.length, pass: bad.length === 0, reference: 'contrato del motor',
        note: [bad.length ? `en ${bad.slice(0, 5).join(', ')}` : '', sentinels.length ? `centinelas documentados aceptados: ${sentinels.join(', ')}` : ''].filter(Boolean).join(' · ') || undefined,
      }));
      comparisons.push(cmp({
        id: `${scenario.id}:models`, title: 'Todos los modelos de equipo se resuelven en el catálogo', criterion: '0 avisos de modelo',
        expected: 0, obtained: r.modelWarnings?.length ?? 0, pass: (r.modelWarnings?.length ?? 0) === 0, reference: 'catálogo de equipos',
        note: r.modelWarnings?.join(' | '),
      }));
      for (const c of runCoherenceChecks(scenario.state, r)) comparisons.push({ ...c, id: `${scenario.id}:${c.id}` });
      comparisons.push(...objectiveChecks(scenario, r));
    }
    return { scenario, run, comparisons, summary: engineSummary(r) };
  });
}

/** Criterios de aceptación propios del objetivo de cada escenario (lo que pediría el profesional). */
function objectiveChecks(s: Scenario, r: CalculationResult): Comparison[] {
  const out: Comparison[] = [];
  const a = r.acousticAnalysis;
  const add = (c: Omit<Comparison, 'id'> & { key: string }) => out.push({ ...c, id: `${s.id}:${c.key}` });
  if (['festival_outdoor', 'theatre_indoor', 'arena_360', 'corporate_mono'].includes(s.id)) {
    add({ key: 'headroom', title: `El sistema alcanza el objetivo de ${s.state.targetSPL} dB(A) a ${s.state.targetDistance} m`, criterion: 'margen ≥ 0 dB',
      expected: '≥ 0', obtained: round(a.systemHeadroom, 2), unit: 'dB', pass: a.systemHeadroom >= 0, reference: 'objetivo declarado por el usuario' });
  }
  if (s.id === 'theatre_indoor') {
    add({ key: 'sti', title: 'Inteligibilidad de la palabra aceptable', criterion: 'STI ≥ 0,60', expected: '≥ 0,60', obtained: round(a.sti, 2), pass: a.sti >= 0.6, reference: 'IEC 60268-16 (calificación "buena")' });
  }
  if (s.id === 'arena_360') {
    const w = r.logistics.totalBoxes;
    const perArray = s.state.paBoxCount;
    add({ key: 'logistics_x4', title: 'La logística multiplica los arreglos principales por 4 en 360°', criterion: 'cajas principales ≥ 4 × cajas por arreglo',
      expected: `≥ ${4 * perArray}`, obtained: w, pass: w >= 4 * perArray, reference: 'definición de la disposición 360° (manual §5.3)' });
  }
  if (s.id === 'high_altitude_cold') {
    const p = standardPressureKPa(s.state.altitude);
    const alpha = iso9613Alpha(8000, s.state.temperature + 273.15, s.state.humidity, p);
    const engineAlpha = attenuationCoefficient(p, s.state.temperature + 273.15, s.state.humidity, 8000);
    add({ key: 'alpha_8k', title: 'Absorción a 8 kHz a 3.500 m y −5 °C frente a ISO 9613-1', criterion: '|Δ| ≤ 2 % relativo', expected: round(alpha, 5), obtained: round(engineAlpha, 5), unit: 'dB/m',
      pass: Math.abs(engineAlpha - alpha) / alpha <= 0.02, reference: 'ISO 9613-1:1993 (implementación independiente)' });
  }
  if (s.id === 'extreme_wind') {
    const critical = a.structuralWarnings.some((w) => /CR[ÍI]TICO|PELIGRO/i.test(w));
    add({ key: 'wind_warning', title: 'Aviso crítico por viento de 16 m/s (> 15 m/s)', criterion: 'aviso estructural crítico', expected: true, obtained: critical, pass: critical, reference: 'manual §5.2: > 15 m/s crítico' });
    add({ key: 'rigging_status_vs_wind', title: 'El estado de rigging es coherente con el aviso crítico de viento', criterion: 'rigging ≠ "safe" si hay aviso crítico de viento',
      expected: 'warning|critical', obtained: r.logistics.riggingAnalysis.safetyStatus, pass: r.logistics.riggingAnalysis.safetyStatus !== 'safe',
      reference: 'coherencia interna de los avisos', note: 'La carga de viento sobre el arreglo no supera la capacidad por punto, pero el aviso pide detener el show.' });
  }
  return out;
}

// ---------------------------------------------------------------------------
// 2. Pruebas metamórficas: cómo debe cambiar un resultado al cambiar una entrada (física conocida)
// ---------------------------------------------------------------------------
interface Metamorphic {
  id: string;
  title: string;
  reference: string;
  criterion: string;
  base: AppState;
  change: (s: AppState) => AppState;
  metric: (r: CalculationResult) => number;
  /** Devuelve [pass, esperado (texto)] a partir de la variación. */
  judge: (before: number, after: number) => { pass: boolean; expected: string };
  unit?: string;
}

const base = (patch: Partial<AppState> = {}): AppState => ({ ...DEFAULT_STATE, splayAngles: '', ...patch }) as AppState;
/** Solo el PA principal (sin subs, torres ni fills): aísla la ley de la distancia del resto del sistema. */
const paOnly = (patch: Partial<AppState> = {}): AppState => base({
  subBoxCount: 0, towers: [], frontFill: { ...DEFAULT_STATE.frontFill, enabled: false }, outFill: { ...DEFAULT_STATE.outFill, enabled: false }, ...patch,
});

const METAMORPHIC: Metamorphic[] = [
  {
    id: 'headroom_vs_target', title: 'El margen baja exactamente lo que sube el nivel objetivo (+10 dB)', reference: 'definición de margen = capacidad − objetivo',
    criterion: 'Δ margen = −10 dB (±0,05)', base: base(), change: (s) => ({ ...s, targetSPL: s.targetSPL + 10 }),
    metric: (r) => r.acousticAnalysis.systemHeadroom, unit: 'dB', judge: (b, a) => ({ pass: Math.abs(a - b + 10) <= 0.05, expected: 'Δ = −10' }),
  },
  {
    id: 'headroom_vs_distance_point', title: 'Una caja sola: al duplicar la distancia (30 → 60 m) el nivel cae entre 3 y 8 dB', reference: 'ley inversa: −6 dB por duplicación (fuente puntual) más absorción del aire y efecto suelo',
    criterion: '−8 ≤ Δ ≤ −3 dB', base: paOnly({ paBoxCount: 1, paHeight: 6 }), change: (s) => ({ ...s, targetDistance: 60 }),
    metric: (r) => r.acousticAnalysis.systemHeadroom, unit: 'dB', judge: (b, a) => ({ pass: a - b <= -3 && a - b >= -8, expected: '−8 … −3' }),
  },
  {
    id: 'headroom_vs_distance_line', title: 'Arreglo de 12 cajas apuntado: al duplicar la distancia (30 → 60 m) el nivel cae entre 3 y 8 dB', reference: 'fuente lineal: −3 dB (campo cercano) a −6 dB (campo lejano) por duplicación, más absorción del aire',
    criterion: '−8 ≤ Δ ≤ −3 dB', base: paOnly({ paBoxCount: 12, paHeight: 10, splayAngles: '0,0.5,1,1.5,2,3,4,5,7,9,11' }), change: (s) => ({ ...s, targetDistance: 60 }),
    metric: (r) => r.acousticAnalysis.systemHeadroom, unit: 'dB', judge: (b, a) => ({ pass: a - b <= -3 && a - b >= -8, expected: '−8 … −3' }),
  },
  {
    id: 'headroom_vs_boxes', title: 'Más cajas no reducen el margen (8 → 16)', reference: 'suma de fuentes: más cajas, más capacidad', criterion: 'Δ margen ≥ 0',
    base: base({ paBoxCount: 8 }), change: (s) => ({ ...s, paBoxCount: 16 }), metric: (r) => r.acousticAnalysis.systemHeadroom, unit: 'dB', judge: (b, a) => ({ pass: a >= b, expected: '≥ 0' }),
  },
  {
    id: 'max_spl_monotonic', title: 'El SPL máximo teórico no baja al pasar de 12 a 14 cajas', reference: 'una caja más no puede reducir la capacidad máxima', criterion: 'Δ ≥ −0,5 dB',
    base: base({ paBoxCount: 12 }), change: (s) => ({ ...s, paBoxCount: 14 }), metric: (r) => r.acousticAnalysis.maxTheoreticalSPL, unit: 'dB', judge: (b, a) => ({ pass: a - b >= -0.5, expected: '≥ −0,5' }),
  },
  {
    id: 'sound_speed_vs_temp', title: 'La velocidad del sonido sube ≈ 0,6 m/s por °C (+10 °C, humedad 50 %)', reference: 'mezcla de gases ideales aire + vapor (c = √(γRT/M)); el motor usa Cramer (1993)', criterion: 'Δc = referencia (±0,3 m/s)',
    base: base({ temperature: 15, showtimeTemperature: 15 }), change: (s) => ({ ...s, temperature: 25, showtimeTemperature: 25 }), metric: (r) => r.soundSpeed, unit: 'm/s',
    judge: (b, a) => {
      const d = speedOfSoundHumid(25, 50, standardPressurePa(0)) - speedOfSoundHumid(15, 50, standardPressurePa(0));
      return { pass: Math.abs(a - b - d) <= 0.3, expected: `Δ = ${round(d, 2)}` };
    },
  },
  {
    id: 'tower_delay_vs_distance', title: 'El delay de una torre crece Δd/c al alejarla 20 m', reference: 'Δt = Δd/c con c = 343 m/s', criterion: '|Δ − 58,3 ms| ≤ 5 ms',
    base: base({ towers: [{ ...DEFAULT_STATE.towers[0], distance: 20 }] }), change: (s) => ({ ...s, towers: [{ ...s.towers[0], distance: 40 }] }),
    metric: (r) => r.towers.find((t) => t.id === 'Delay 1')!.delayTime, unit: 'ms', judge: (b, a) => ({ pass: Math.abs(a - b - (20 / 343) * 1000) <= 5, expected: `Δ = ${round((20 / 343) * 1000, 1)}` }),
  },
  {
    id: 'wind_load_quadratic', title: 'La carga de viento es cuadrática con la velocidad (5 → 10 m/s: ×4)', reference: 'EN 1991-1-4: q = ½·ρ·v²', criterion: 'cociente = 4 (±2 %)',
    base: base({ windSpeed: 5 }), change: (s) => ({ ...s, windSpeed: 10 }), metric: (r) => r.logistics.riggingAnalysis.windLoadKg ?? 0,
    judge: (b, a) => ({ pass: b > 0 && Math.abs(a / b - dynamicPressurePa(10) / dynamicPressurePa(5)) <= 0.08, expected: 'cociente = 4' }),
  },
  {
    id: 'rigging_margin_vs_capacity', title: 'Duplicar la capacidad por punto reduce a la mitad el margen usado', reference: 'margen = carga ÷ capacidad', criterion: 'cociente = 0,5 (±0,02)',
    base: base({ riggingCapPerPoint: 1000 }), change: (s) => ({ ...s, riggingCapPerPoint: 2000 }), metric: (r) => r.logistics.riggingAnalysis.safetyMargin,
    judge: (b, a) => ({ pass: b > 0 && Math.abs(a / b - 0.5) <= 0.02, expected: 'cociente = 0,5' }),
  },
  {
    id: 'weight_vs_boxes', title: 'Cada caja principal añadida suma al menos su peso de catálogo × arreglos', reference: 'catálogo: K2 = 56 kg; 2 arreglos en estéreo', criterion: 'Δ peso ≥ 4 cajas × 56 kg × 2',
    base: base({ paBoxCount: 8 }), change: (s) => ({ ...s, paBoxCount: 12 }), metric: (r) => r.logistics.totalWeight, unit: 'kg', judge: (b, a) => ({ pass: a - b >= 4 * 56 * 2, expected: `≥ ${4 * 56 * 2}` }),
  },
  {
    id: 'voltage_drop_vs_cable', title: 'La caída de tensión crece con la longitud del cable (×2 → entre ×1,8 y ×2,05)', reference: 'R = ρ·L/S; caída = R/(R + Z)', criterion: '1,8 ≤ cociente ≤ 2,05',
    base: base({ cableLengthMeters: 20 }), change: (s) => ({ ...s, cableLengthMeters: 40 }), metric: (r) => r.logistics.electricalAnalysis.voltageDropPct, unit: '%',
    judge: (b, a) => ({ pass: a / b >= 1.8 && a / b <= 2.05, expected: '1,8 … 2,05' }),
  },
  {
    id: 'damping_vs_cable', title: 'El factor de amortiguamiento baja con la longitud del cable', reference: 'DF = Z/(Z_amp + R_cable)', criterion: 'Δ DF < 0',
    base: base({ cableLengthMeters: 20 }), change: (s) => ({ ...s, cableLengthMeters: 40 }), metric: (r) => r.logistics.electricalAnalysis.effectiveDampingFactor, judge: (b, a) => ({ pass: a < b, expected: '< 0' }),
  },
  {
    id: 'current_vs_boxes', title: 'La corriente total sube con el número de cajas', reference: 'más amplificación, más consumo', criterion: 'Δ corriente > 0',
    base: base({ paBoxCount: 8 }), change: (s) => ({ ...s, paBoxCount: 16 }), metric: (r) => r.logistics.powerAnalysis.totalAmps, unit: 'A', judge: (b, a) => ({ pass: a > b, expected: '> 0' }),
  },
];

export function runMetamorphic(): Comparison[] {
  return METAMORPHIC.map((m) => {
    const b = timedRun(m.base);
    const a = timedRun(m.change(m.base));
    if (!b.result || !a.result) {
      return cmp({ id: `meta:${m.id}`, title: m.title, criterion: m.criterion, expected: 'ejecución', obtained: b.error ?? a.error ?? 'error', pass: false, reference: m.reference });
    }
    const before = m.metric(b.result);
    const after = m.metric(a.result);
    const j = m.judge(before, after);
    return cmp({
      id: `meta:${m.id}`, title: m.title, criterion: m.criterion, expected: j.expected, obtained: `${round(before, 3)} → ${round(after, 3)} (Δ ${round(after - before, 3)})`, unit: m.unit,
      pass: j.pass, reference: m.reference,
    });
  });
}

// ---------------------------------------------------------------------------
// 3. Invarianza de unidades
// ---------------------------------------------------------------------------
export function runUnitInvariance(): Comparison[] {
  const s = scenarioById('festival_outdoor').state;
  const ref = timedRun(s).result!;
  const out: Comparison[] = [];
  const keys: [string, (r: CalculationResult) => number][] = [
    ['margen (dB)', (r) => r.acousticAnalysis.systemHeadroom],
    ['delay torre 1 (ms)', (r) => r.towers.find((t) => t.id === 'Delay 1')!.delayTime],
    ['velocidad del sonido (m/s)', (r) => r.soundSpeed],
    ['absorción a 8 kHz en torre 2 (dB)', (r) => r.towers.find((t) => t.id === 'Delay 2')!.atmosphericLoss[8000]],
  ];
  const variants: { id: string; title: string; state: AppState }[] = [
    { id: 'towers_ft', title: 'Torres con la distancia en pies (misma geometría)', state: { ...s, towers: s.towers.map((t) => ({ ...t, distance: t.distance / FT_TO_M, distanceUnit: 'ft' as const })) } },
    { id: 'altitude_ft', title: 'Altitud en pies (misma altitud)', state: { ...s, altitude: 1200, altitudeUnit: 'm' as const } },
  ];
  const altFt = { ...s, altitude: 1200 / FT_TO_M, altitudeUnit: 'ft' as const };
  const refAlt = timedRun({ ...s, altitude: 1200 }).result!;
  const altRes = timedRun(altFt).result!;
  const ftRes = timedRun(variants[0].state).result!;
  for (const [label, f] of keys) {
    out.push(cmp({ id: `units:towers_ft:${label}`, title: `${variants[0].title}: ${label}`, criterion: '|Δ| ≤ 1e-6 (relativo)', expected: round(f(ref), 6), obtained: round(f(ftRes), 6), pass: Math.abs(f(ftRes) - f(ref)) <= 1e-6 * Math.max(1, Math.abs(f(ref))), reference: 'invarianza de unidades (1 ft = 0,3048 m)' }));
    out.push(cmp({ id: `units:altitude_ft:${label}`, title: `Altitud de 1.200 m expresada en pies: ${label}`, criterion: '|Δ| ≤ 1e-6 (relativo)', expected: round(f(refAlt), 6), obtained: round(f(altRes), 6), pass: Math.abs(f(altRes) - f(refAlt)) <= 1e-6 * Math.max(1, Math.abs(f(refAlt))), reference: 'invarianza de unidades' }));
  }
  // La unidad global de distancia es un campo heredado: la interfaz trabaja siempre en metros y normaliza al cargar
  // (utils/physics/units.ts: normalizeStateUnits). Se comprueba ese contrato, no que el motor la interprete.
  const legacy = normalizeStateUnits({ ...s, distanceUnit: 'ft' });
  out.push(cmp({
    id: 'units:distanceUnit_global', title: 'Un proyecto con `distanceUnit: "ft"` se normaliza a metros antes de calcular', criterion: 'normalizeStateUnits deja distanceUnit = "m"',
    expected: 'm', obtained: legacy.distanceUnit, pass: legacy.distanceUnit === 'm', reference: 'contrato de units.ts (la UI solo ofrece metros)',
    note: 'Campo heredado sin efecto propio: el asistente no debe proponerlo. Solo las torres (distanceUnit propio) y la altitud convierten pies.',
  }));
  return out;
}

// ---------------------------------------------------------------------------
// 4. Absorción atmosférica en una rejilla de climas (referencia ISO 9613-1 independiente)
// ---------------------------------------------------------------------------
export function runAirAbsorptionGrid(): Comparison[] {
  const climates = [
    { name: '20 °C, 50 % HR, nivel del mar', t: 20, rh: 50, alt: 0 },
    { name: '35 °C, 80 % HR, nivel del mar', t: 35, rh: 80, alt: 0 },
    { name: '5 °C, 30 % HR, 1.500 m', t: 5, rh: 30, alt: 1500 },
    { name: '−5 °C, 30 % HR, 3.500 m', t: -5, rh: 30, alt: 3500 },
    { name: '28 °C, 20 % HR (seco), 600 m', t: 28, rh: 20, alt: 600 },
    { name: '15 °C, 95 % HR, nivel del mar', t: 15, rh: 95, alt: 0 },
  ];
  const freqs = [500, 1000, 2000, 4000, 8000, 12000, 16000];
  return climates.map((c) => {
    const p = standardPressureKPa(c.alt);
    let worst = 0;
    let worstF = 0;
    for (const f of freqs) {
      const ref = iso9613Alpha(f, c.t + 273.15, c.rh, p);
      const eng = attenuationCoefficient(p, c.t + 273.15, c.rh, f);
      const rel = Math.abs(eng - ref) / ref;
      if (rel > worst) { worst = rel; worstF = f; }
    }
    return cmp({
      id: `air:${c.t}_${c.rh}_${c.alt}`, title: `Absorción atmosférica, ${c.name}`, criterion: 'error relativo máximo ≤ 2 % entre 500 Hz y 16 kHz',
      expected: '≤ 2 %', obtained: worst === 0 ? '0 % (coincide con la referencia en las 7 frecuencias)' : `${round(worst * 100, 3)} % (peor a ${worstF} Hz)`, pass: worst <= 0.02,
      reference: 'ISO 9613-1:1993 (reimplementación de las ecuaciones de la norma)',
      note: 'La referencia reimplementa las mismas ecuaciones: detecta regresiones y errores de integración, no un error de la norma. La comparación con los valores publicados está en air:iso9613-2_table2.',
    });
  });
}

/**
 * Valores PUBLICADOS (no calculados por nosotros): ISO 9613-2:1996, tabla 2, coeficiente de atenuación atmosférica
 * en dB/km a 101,325 kPa. Están redondeados a 1–3 cifras, así que la tolerancia es el mayor de 3 % y 0,06 dB/km.
 */
const ISO9613_2_TABLE2: { t: number; rh: number; values: number[] }[] = [
  { t: 10, rh: 70, values: [0.1, 0.4, 1.0, 1.9, 3.7, 9.7, 32.8, 117] },
  { t: 20, rh: 70, values: [0.1, 0.3, 1.1, 2.8, 5.0, 9.0, 22.9, 76.6] },
  { t: 30, rh: 70, values: [0.1, 0.3, 1.0, 3.1, 7.4, 12.7, 23.1, 59.3] },
  { t: 15, rh: 20, values: [0.3, 0.6, 1.2, 2.7, 8.2, 28.2, 88.8, 202] },
  { t: 15, rh: 50, values: [0.1, 0.5, 1.2, 2.2, 4.2, 10.8, 36.2, 129] },
  { t: 15, rh: 80, values: [0.1, 0.3, 1.1, 2.4, 4.1, 8.3, 23.7, 82.8] },
];

export function runAirAbsorptionPublished(): Comparison {
  const freqs = [63, 125, 250, 500, 1000, 2000, 4000, 8000];
  let checked = 0;
  const bad: string[] = [];
  for (const row of ISO9613_2_TABLE2) {
    row.values.forEach((ref, i) => {
      const eng = attenuationCoefficient(101.325, row.t + 273.15, row.rh, freqs[i]) * 1000;
      checked++;
      if (Math.abs(eng - ref) > Math.max(0.03 * ref, 0.06)) bad.push(`${row.t} °C/${row.rh} %/${freqs[i]} Hz: ${round(eng, 2)} frente a ${ref}`);
    });
  }
  return cmp({
    id: 'air:iso9613-2_table2', title: 'Absorción atmosférica frente a los valores publicados de ISO 9613-2 (tabla 2)', criterion: '|Δ| ≤ máx(3 %, 0,06 dB/km) en 48 valores',
    expected: `${checked} de ${checked} valores dentro de tolerancia`, obtained: `${checked - bad.length} de ${checked}`, pass: bad.length === 0,
    reference: 'ISO 9613-2:1996, tabla 2 (valores publicados, redondeados)', note: bad.length ? bad.join(' | ') : undefined,
  });
}

// ---------------------------------------------------------------------------
// 5. Determinismo y rendimiento
// ---------------------------------------------------------------------------
export interface PerfRow { id: string; title: string; ms: number; resultKb: number; error?: string }

export function runPerformance(): { rows: PerfRow[]; comparisons: Comparison[] } {
  const rows: PerfRow[] = [];
  for (const s of SCENARIOS) {
    // Se descarta la primera ejecución (calentamiento) y se toma la mediana de 3.
    timedRun(s.state);
    const runs = [timedRun(s.state), timedRun(s.state), timedRun(s.state)];
    const sorted = [...runs].sort((a, b) => a.ms - b.ms);
    const med = sorted[1];
    const sized = timedRun(s.state, true);
    rows.push({ id: s.id, title: s.title, ms: round(med.ms, 0), resultKb: round(sized.resultBytes / 1024, 0), error: med.error });
  }
  const comparisons: Comparison[] = [];
  const typical = rows.filter((r) => r.id !== 'max_stress');
  const slowest = typical.reduce((a, b) => (b.ms > a.ms ? b : a));
  comparisons.push(cmp({
    id: 'perf:max_ms', title: 'Tiempo de cálculo del escenario típico más pesado', criterion: '≤ 1.000 ms en Node (en el navegador corre en un Web Worker y la interfaz sigue fluida)',
    expected: '≤ 1000', obtained: slowest.ms, unit: 'ms', pass: slowest.ms <= 1000, reference: 'objetivo de latencia del proyecto', note: `escenario: ${slowest.id}`,
  }));
  const stress = rows.find((r) => r.id === 'max_stress');
  if (stress) {
    comparisons.push(cmp({
      id: 'perf:stress_ms', title: 'Tiempo de cálculo de la configuración máxima (estrés)', criterion: '≤ 3.000 ms en Node (presupuesto del caso límite: la interfaz muestra el progreso real)',
      expected: '≤ 3000', obtained: stress.ms, unit: 'ms', pass: stress.ms <= 3000, reference: 'presupuesto del caso límite',
      note: 'El cuello de botella es utils/physics/bandHeatmap.ts (ver el perfil de CPU).',
    }));
  }
  const biggest = rows.reduce((a, b) => (b.resultKb > a.resultKb ? b : a));
  comparisons.push(cmp({
    id: 'perf:result_size', title: 'Tamaño del resultado que viaja del Web Worker a la interfaz (JSON)', criterion: '≤ 5 MB tras compactForTransfer (en bruto se mide aquí)',
    expected: '≤ 5120 kB (bruto, referencia)', obtained: biggest.resultKb, unit: 'kB', pass: null, reference: 'none', note: `mayor: ${biggest.id}. El tamaño tras compactForTransfer se mide en tests/unit/physicsTransfer.test.ts.`,
  }));
  const a = JSON.stringify(timedRun(SCENARIOS[0].state).result, (_k, v) => (typeof v === 'number' ? round(v, 9) : v));
  const b = JSON.stringify(timedRun(SCENARIOS[0].state).result, (_k, v) => (typeof v === 'number' ? round(v, 9) : v));
  const strip = (s: string) => s.replace(/"computeTimeMs":[0-9.eE+-]+,?/g, '');
  comparisons.push(cmp({ id: 'perf:determinism', title: 'El motor es determinista (dos ejecuciones iguales dan el mismo resultado)', criterion: 'resultado idéntico salvo el tiempo de cálculo', expected: true, obtained: strip(a) === strip(b), pass: strip(a) === strip(b), reference: 'contrato del motor' }));
  return { rows, comparisons };
}

// ---------------------------------------------------------------------------
// 6. Clasificación de fallos en hallazgos
// ---------------------------------------------------------------------------
/** Causa probable y corrección propuesta de los fallos ya diagnosticados (el resto queda "por diagnosticar"). */
export const DIAGNOSES: Record<string, { cls: FindingClass; cause: string; fix: string }> = {
  'meta:max_spl_monotonic': {
    cls: 'defect',
    cause: 'maxTheoreticalSPL = SPL de la caja + ganancia de acoplamiento hacia el oyente a 1 kHz (utils/physics/index.ts:371), que depende del número de cajas, del splay y del ángulo fuera de eje; con más cajas sin splay el haz vertical se estrecha y el oyente cae en un lóbulo débil (12 → 14 cajas: −5,7 dB). La tarjeta "Power Alley" de la vista de resultados deriva de este valor con +6/+12 dB sin fuente (index.ts:408-413).',
    fix: 'Definir "Power Alley" con el motor de suma (splEngine) en el eje central, o retirar la tarjeta; no es una métrica con significado físico claro. Decisión de producto pendiente; el panel de capacidad usa systemHeadroom, que sí es monótono.',
  },
  'extreme_wind:rigging_status_vs_wind': {
    cls: 'ux',
    cause: 'El aviso de viento (acousticAnalysis.structuralWarnings, umbral de 15 m/s del manual) y el estado de rigging (safetyStatus, carga de viento frente a la capacidad por punto) usan criterios distintos; la interfaz muestra a la vez "DETENER SHOW" y rigging "safe".',
    fix: 'Que un aviso crítico de viento eleve el estado de rigging al menos a "warning", o explicar en la interfaz que son criterios distintos (límite operativo frente a capacidad estructural).',
  },
};

export function toFindings(comparisons: Comparison[]): Finding[] {
  const out: Finding[] = [];
  /** Los casos de escenario llevan su id como prefijo ("festival_outdoor:…"): se muestra para distinguirlos. */
  const where = (c: Comparison) => (SCENARIOS.some((s) => c.id.startsWith(`${s.id}:`)) ? ` [${c.id.split(':')[0]}]` : '');
  for (const c of comparisons) {
    const key = Object.keys(DIAGNOSES).find((k) => c.id === k || c.id.endsWith(`:${k}`) || c.id.includes(k));
    const d = key ? DIAGNOSES[key] : undefined;
    if (c.pass === false) {
      out.push({
        id: `audit:${c.id}`, severity: d?.cls === 'ux' ? 'warning' : 'critical', class: d?.cls ?? 'defect', source: 'audit', title: `${c.title}${where(c)}`,
        detail: `${c.criterion}. Esperado ${c.expected}${c.unit ? ' ' + c.unit : ''}; obtenido ${c.obtained}${c.unit ? ' ' + c.unit : ''}.${c.note ? ' ' + c.note : ''}${d ? ' Causa probable: ' + d.cause : ' Causa por diagnosticar.'}`,
        action: d?.fix ?? 'Reproducir con el registro de la ejecución y diagnosticar.', expected: c.expected, obtained: c.obtained, reference: c.reference,
      });
    } else if (c.pass === null) {
      out.push({ id: `audit:${c.id}`, severity: 'info', class: 'engine_limit', source: 'audit', title: `No concluyente: ${c.title}${where(c)}`, detail: c.note ?? 'No existe una referencia independiente fiable para este caso.', reference: c.reference });
    }
  }
  return out;
}
