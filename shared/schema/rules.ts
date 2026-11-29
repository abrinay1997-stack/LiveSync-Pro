/**
 * REGLAS DETERMINISTAS DE VALIDACIÓN (inventario técnico, parte 2).
 *
 * Reúnen y amplían las comprobaciones que antes estaban dispersas (splayMismatch de ConfigurationView,
 * collectSpeakerModelWarnings de constants.ts, los avisos de utils/physics/index.ts, la advertencia de humedad de
 * EnvironmentalControls…). Se ejecutan sin el motor, en el navegador, en el Worker y en Node.
 *
 * Reglas del archivo:
 *  - Sin dependencias: solo importa tipos de ./types. Lo que necesita de los catálogos (modelos, amplificadores,
 *    procesadores) llega en `ctx.catalogs` (el inventario generado); sin catálogo, esas reglas se omiten.
 *  - NINGÚN umbral es inventado: cada uno viene del código del motor (se cita el archivo), del Manual de usuario
 *    (Manual-LiveSync-PRO/data/part2.ts) o de una norma citada en el código. Donde el motor repite una constante, aquí
 *    se duplica con su fuente; un test (tests/unit/schema/rules.test.ts) comprueba que coinciden con el motor.
 *  - Una regla nunca lanza: runRules descarta la que falle con un estado malformado.
 *  - `kind: 'engine-limit'` marca lo que el motor no puede representar con la configuración pedida.
 */
import { RIGGING_WARN_PCT, RIGGING_CRITICAL_PCT, designWindGustMs } from './limits';
import type { CatalogEntry, CatalogId, CatalogSpec, Issue, RuleSpec, Severity } from './types';

type S = Record<string, any>;

/** Contexto opcional: catálogos del inventario para las reglas que dependen de datos de equipos. */
export interface RuleContext {
  catalogs?: CatalogSpec[];
}

interface Hit {
  message: string;
  paths?: string[];
  /** Sustituye a la severidad por defecto de la regla (p. ej. aviso y error en la misma regla). */
  severity?: Severity;
  suggestion?: Issue['suggestion'];
}

export interface Rule extends RuleSpec {
  check(state: S, ctx: RuleContext): Hit[];
}

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

const FT_TO_M = 0.3048;
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const arr = <T = any>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const f1 = (n: number): string => (Math.round(n * 10) / 10).toString();
const f0 = (n: number): string => Math.round(n).toString();
const towerDistM = (t: S): number | undefined => {
  const d = num(t?.distance);
  return d === undefined ? undefined : t?.distanceUnit === 'ft' ? d * FT_TO_M : d;
};
const hasSubs = (s: S): boolean => (num(s.subBoxCount) ?? 0) > 0;
const isIndoor = (s: S): boolean => s.venueType === 'indoor';

/** Splays como los lee el motor (parseFloat, se descartan los no numéricos). */
const engineSplays = (s: S): number[] =>
  String(s.splayAngles ?? '').split(',').map((x) => parseFloat(x.trim())).filter((x) => !Number.isNaN(x));
/** Número de entradas no vacías, como cuenta la interfaz (App.tsx splayCount). */
const uiSplayCount = (s: S): number => String(s.splayAngles ?? '').split(',').filter((x) => x.trim() !== '').length;

/** Multiplicador de zonas del layout (helpers.ts getLayoutMultiplier). */
const layoutMultiplier = (layout: unknown): number =>
  layout === 'arena_360' || layout === 'circular' ? 4 : layout === 'thrust' ? 3 : layout === 'traverse' ? 2 : 1;

// --- Catálogos ---

const catalogOf = (ctx: RuleContext, id: CatalogId): CatalogSpec | undefined => ctx.catalogs?.find((c) => c.id === id);

/** Misma normalización que constants.ts normalizeSpeakerKey. */
export const normalizeModelKey = (raw: string): string =>
  raw.replace(/\s*\(SPL\s*[\d.]+\)\s*$/i, '').toLowerCase().replace(/&/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/** Alias documentados de modelos antiguos (espejo de SPEAKER_MODEL_ALIASES en constants.ts; lo verifica un test). */
export const MODEL_ALIASES: Record<string, { id: string; note: string }> = {
  'l acoustics kara': {
    id: 'l-acoustics.kara-ii',
    note: 'Kara no está en el catálogo; se usan los datos de su sucesor Kara II (mismo formato 2×8" + 3") como aproximación'
  }
};

interface ModelMatch {
  entry: CatalogEntry;
  catalog: CatalogId;
  how: 'id' | 'name' | 'normalized' | 'alias';
}

/** Resuelve un modelo guardado en el proyecto contra uno o varios catálogos (como findSpeakerModel de constants.ts). */
const resolveModel = (ctx: RuleContext, raw: unknown, catalogs: CatalogId[]): ModelMatch | null => {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const text = raw.trim();
  const lower = text.toLowerCase();
  const key = normalizeModelKey(text);
  for (const cid of catalogs) {
    const cat = catalogOf(ctx, cid);
    if (!cat) continue;
    const byId = cat.entries.find((e) => e.id.toLowerCase() === lower || String(e.specs.stableId ?? '').toLowerCase() === lower);
    if (byId) return { entry: byId, catalog: cid, how: 'id' };
    // `name` = «Marca Modelo»; el id = «Marca Modelo (SPL nnn)». El motor también acepta el modelo sin marca.
    const modelOnly = (e: CatalogEntry): string => (e.brand && e.id.startsWith(`${e.brand} `) ? e.id.slice(e.brand.length + 1) : e.id);
    const byName = cat.entries.filter((e) => e.name.toLowerCase() === lower || modelOnly(e).toLowerCase() === lower);
    if (byName.length === 1) return { entry: byName[0], catalog: cid, how: 'name' };
    const norm = cat.entries.filter((e) => normalizeModelKey(e.name) === key || normalizeModelKey(modelOnly(e)) === key);
    if (norm.length === 1) return { entry: norm[0], catalog: cid, how: 'normalized' };
  }
  const alias = MODEL_ALIASES[key];
  if (alias) {
    for (const cid of catalogs) {
      const hit = catalogOf(ctx, cid)?.entries.find((e) => e.specs.stableId === alias.id);
      if (hit) return { entry: hit, catalog: cid, how: 'alias' };
    }
  }
  return null;
};

/** Altura de cara de una caja (m): dato del catálogo o valor por defecto por tipo (helpers.ts getElementHeight). */
const elementHeightOf = (entry: CatalogEntry | undefined): number => {
  const h = num(entry?.specs.elementHeightM);
  if (h && h > 0) return h;
  switch (entry?.specs.type) {
    case 'line_array_large': return 0.38;
    case 'line_array_medium': return 0.25;
    case 'line_array_compact': return 0.17;
    default: return 0.3;
  }
};

/**
 * Desplazamiento vertical (m) del centro de la última caja respecto al de la primera en un line array colgado
 * (arrayGeometry.ts computeLineArrayChain: bisagras frontales, ángulos acumulados desde el sitio). Negativo = baja.
 */
const chainBottomDrop = (boxCount: number, splays: number[], h: number): number => {
  if (boxCount <= 0) return 0;
  const rad = Math.PI / 180;
  const tilts: number[] = [];
  let cum = 0;
  for (let i = 0; i < boxCount; i++) {
    const sp = splays[i];
    cum += Number.isFinite(sp) ? sp : 0;
    tilts.push(cum);
  }
  let hingeZ = (h / 2) * Math.cos(tilts[0] * rad); // bisagra superior de la caja 1 respecto a su centro
  let centreZ = 0;
  for (let i = 0; i < boxCount; i++) {
    const dz = -Math.cos(tilts[i] * rad);
    centreZ = hingeZ + (h / 2) * dz;
    hingeZ += h * dz;
  }
  return centreZ;
};

// ---------------------------------------------------------------------------
// Constantes del motor duplicadas (con su fuente; un test las compara con el motor)
// ---------------------------------------------------------------------------

/** index.ts: avisos de viento (m/s) y umbral acústico; Manual §5.1 D. */
export const WIND_DANGER_MS = 10;
export const WIND_CRITICAL_MS = 15;
export const WIND_ACOUSTIC_MS = 5.5;
/** alignment.ts HAAS_FUSION_WINDOW_MS. */
export const HAAS_WINDOW_MS = { min: 5, max: 30 } as const;
/** alignment.ts calculateTemporalDrift: drift crítico si algún delay se mueve más de este valor (ms). */
export const DRIFT_CRITICAL_MS = 0.5;
/** splEngine.ts SUB_SPECTRUM_RANGE_HZ: banda de trabajo supuesta de los subs. */
export const SUB_BAND_HZ = { min: 31.5, max: 100 } as const;
/** index.ts: FOH demasiado cerca si < max(15, 1.2·paHeight); demasiado lejos si > 50 m. */
export const FOH_MIN_ABS_M = 15;
export const FOH_MAX_M = 50;
/** index.ts: objetivo LEQ peligroso; longitud extrema del array. */
export const TARGET_SPL_DANGER_DB = 108;
export const PA_BOXES_EXTREME = 16;
/** index.ts: altura de oído del oyente. */
export const LISTENER_EAR_M = 1.7;
/** acoustics.ts analyzeWSTCriteria: splay máximo antes de «FALLO WST». */
export const WST_SPLAY_LIMIT_DEG = 10;
/** constants.ts: resistencia del cable (Ω/m) y supuestos eléctricos de index.ts (carga 4 Ω, DF del amp. 1000). */
export const CABLE_OHM_PER_M: Record<number, number> = { 4: 0.00082, 8: 0.00206, 10: 0.00328, 12: 0.00521, 14: 0.00828, 16: 0.01317 };
export const SPEAKER_LOAD_OHM = 4;
export const AMP_DAMPING_FACTOR = 1000;
export const DAMPING_POOR = 50;
export const DAMPING_CRITICAL = 20;
/** constants.ts SNAKE_LIMITS. */
export const SNAKE_ANALOG_MAX_M = 100;
export const SNAKE_CAT6_MAX_M = 90;
/** constants.ts DIGITAL_AUDIO y umbrales de index.ts. */
export const DANTE_OVERHEAD = 1.2;
export const AVB_OVERHEAD = 1.1;
export const LINK_100M_MAX_MBPS = 90;
export const LINK_1G_MAX_MBPS = 900;
/** constants.ts SAFETY_CONSTANTS e index.ts generateLogisticsReport (rigging). */
export const BUMPER_KG = { large: 100, medium: 45 } as const;
export const CABLE_KG_PER_M = 0.5;
export const CABLE_M_PER_BOX = 0.4;
export const RIGGING_DYNAMIC_FACTOR = 1.25;
export { RIGGING_WARN_PCT, RIGGING_CRITICAL_PCT } from './limits';
/** Manual §11.3.2: 1 motor solo para arrays ligeros (< 150 kg). */
export const ONE_MOTOR_MAX_KG = 150;
/** Cramer (1993), atmospheric.ts: validez 0–30 °C y 75–102 kPa. */
export const CRAMER_TEMP_C = { min: 0, max: 30 } as const;
export const CRAMER_MIN_KPA = 75;
/** index.ts: IEC 60364-5-52 Anexo E: a partir del 33 % de 3.er armónico manda el neutro. */
export const HARMONIC_NEUTRAL_GOVERNS_PCT = 33;

const cableDamping = (gauge: number, lengthM: number): number | undefined => {
  const r = CABLE_OHM_PER_M[gauge];
  if (r === undefined || !(lengthM > 0)) return undefined;
  const total = r * lengthM * 2;
  return SPEAKER_LOAD_OHM / (SPEAKER_LOAD_OHM / AMP_DAMPING_FACTOR + total);
};

/** Presión (kPa) a una altitud en metros, la fórmula de splEngine/index.ts. */
const pressureKPa = (altM: number): number => 101.325 * Math.pow(1 - 2.25577e-5 * altM, 5.25588);

/** Velocidad del sonido aproximada c ≈ 331.3 + 0.6·T (Manual §5.1 A), solo para estimar el drift. */
const approxC = (tC: number): number => 331.3 + 0.6 * tC;

// --- Cota superior del nivel que puede entregar el sistema (regla target-spl-unreachable) ---

/** Ponderación A (dB), IEC 61672-1:2013 Anexo E, como thirdOctave.ts aWeightingDb (lo verifica un test). */
export const aWeightDb = (f: number): number => {
  const f1_ = 20.598997, f2 = 107.65265, f3 = 737.86223, f4 = 12194.217;
  const q = f * f;
  const ra = (f4 * f4 * q * q) / ((q + f1_ * f1_) * Math.sqrt((q + f2 * f2) * (q + f3 * f3)) * (q + f4 * f4));
  return 20 * Math.log10(ra) + 2.0;
};
/** Centros exactos de 1/3 de octava (base 2, IEC 61260-1) cuyo centro nominal está en [lo, hi] (thirdOctaveBandCentres). */
export const thirdOctaveCentres = (lo: number, hi: number): number[] => {
  const out: number[] = [];
  const tol = Math.pow(2, 1 / 12);
  for (let n = -20; n <= 13; n++) {
    const f = 1000 * Math.pow(2, n / 3);
    if (f * tol >= lo && f / tol <= hi) out.push(f);
  }
  return out;
};
/** 10·log10 de la media de 10^(A/10) en las bandas del espectro de ensayo: la ponderación A del ruido rosa. */
const meanWeightDb = (lo: number, hi: number): number => {
  const c = thirdOctaveCentres(lo, hi);
  return 10 * Math.log10(c.reduce((a, f) => a + Math.pow(10, aWeightDb(f) / 10), 0) / c.length);
};
/** Espectro de cajas de rango completo 63–16 kHz y de subs 31.5–100 Hz (splEngine.ts). */
export const TOP_MEAN_A_DB = meanWeightDb(63, 16000);
export const SUB_MEAN_A_DB = meanWeightDb(31.5, 100);
/** +6.02 dB del suelo cuando el dato del sub es de campo libre (subwooferPhysics.ts HALF_SPACE_GAIN_DB). */
export const HALF_SPACE_GAIN_DB = 6.0206;
/** splEngine.ts DEFAULT_CREST_FACTOR_DB. */
export const CREST_FACTOR_DB = 12;

/**
 * Cota superior (dB(A) LEQ) del nivel que el sistema puede entregar en el punto objetivo, o null si no se puede acotar
 * (modelos que no están en el catálogo). Cada agrupación entrega como mucho
 *   L_1m + G + 20·log10(N) − 20·log10(r_min) + media_A − cresta
 * porque N cajas no pueden sumar más que N veces la presión de la más cercana, la directividad es ≤ 0 dB, el aire, el
 * público y el suelo solo restan, la suma por bandas es ≤ la coherente y la ponderación A se promedia sobre el espectro.
 * Las agrupaciones se suman en energía. La distancia mínima r_min se toma generosa (horizontal, sin altura).
 */
export const maxDeliverableLeq = (s: S, ctx: RuleContext): number | null => {
  const tgt = num(s.targetDistance);
  if (tgt === undefined || tgt <= 0) return null;
  const parts: number[] = []; // energías relativas (10^(L/10))
  const push = (levelDb: number, copies = 1) => parts.push(Math.pow(10, levelDb / 10) * copies);
  const top = (raw: unknown) => resolveModel(ctx, raw, ['speakers.top', 'speakers.sub']);
  const spl = (m: ModelMatch | null): number | null => (m && num(m.entry.specs.spl) !== undefined ? (m.entry.specs.spl as number) : null);
  const log = (x: number) => 20 * Math.log10(Math.max(x, 1e-9));

  const n = num(s.paBoxCount) ?? 0;
  if (n > 0) {
    const m = top(s.paModel); const l1 = spl(m);
    if (l1 === null) return null;
    const rMin = Math.max(0.1, tgt - n * elementHeightOf(m!.entry));
    const copies = s.stageLayout === 'proscenium' ? (s.mainPASetup === 'stereo' ? 2 : 1) : layoutMultiplier(s.stageLayout);
    push(l1 + log(n) - log(rMin) + TOP_MEAN_A_DB, copies);
  }
  const ns = num(s.subBoxCount) ?? 0;
  if (ns > 0) {
    const m = resolveModel(ctx, s.subModel, ['speakers.sub', 'speakers.top']); const l1 = spl(m);
    if (l1 === null) return null;
    const rMin = Math.max(0.1, tgt - (num(s.subDistance) ?? 0));
    push(l1 + HALF_SPACE_GAIN_DB + log(ns) - log(rMin) + SUB_MEAN_A_DB);
  }
  for (const t of arr<S>(s.towers)) {
    const nb = num(t?.boxCount) ?? 0, cnt = num(t?.count) ?? 0, d = towerDistM(t);
    if (nb <= 0 || cnt <= 0 || d === undefined) continue;
    const m = top(t?.model); const l1 = spl(m);
    if (l1 === null) return null;
    push(l1 + Math.max(0, num(t?.level) ?? 0) + log(nb) - log(Math.max(0.1, Math.abs(tgt - d))) + TOP_MEAN_A_DB, cnt);
  }
  if (s.frontFill?.enabled && (num(s.frontFill.count) ?? 0) > 0) {
    const m = top(s.frontFill.model); const l1 = spl(m);
    if (l1 === null) return null;
    push(l1 + log(s.frontFill.count) - log(Math.max(0.1, tgt - 1)) + TOP_MEAN_A_DB);
  }
  if (s.outFill?.enabled && (num(s.outFill.count) ?? 0) > 0) {
    const m = top(s.outFill.model); const l1 = spl(m); const sw = num(s.stageWidth);
    if (l1 === null || sw === undefined) return null;
    push(l1 + log(s.outFill.count) - log(Math.max(0.1, Math.hypot(tgt, sw / 2 + 2))) + TOP_MEAN_A_DB, 2);
  }
  if (parts.length === 0) return null;
  return 10 * Math.log10(parts.reduce((a, b) => a + b, 0)) - CREST_FACTOR_DB;
};

// ---------------------------------------------------------------------------
// REGLAS
// ---------------------------------------------------------------------------

export const RULES: Rule[] = [
  // ===== Datos numéricos válidos =====
  {
    id: 'invalid-number', title: 'Valor numérico vacío o inválido', kind: 'range', severity: 'error',
    description: 'Un campo numérico vacío se guarda como NaN (o null tras guardarlo en la nube) y el motor propaga NaN a casi todos los resultados, o lanza una excepción (cajas de torre).',
    paths: ['temperature', 'humidity', 'altitude', 'windSpeed', 'paHeight', 'stageWidth', 'paBoxCount', 'subBoxCount', 'subDistance', 'crossoverFreq', 'targetSPL', 'targetDistance', 'fohDistance', 'precedenceMs', 'riggingPointsPerArray', 'speakerCableGauge', 'towers[].distance', 'towers[].boxCount', 'towers[].count'],
    reference: 'Comprobado ejecutando runSystemSimulation con NaN/null en cada campo (docs/auditorias/2026-10-configurador/INVENTARIO_HALLAZGOS.md).',
    check: (s) => {
      const required = ['temperature', 'showtimeTemperature', 'humidity', 'altitude', 'windSpeed', 'windDirection', 'venueOccupancy', 'paHeight', 'stageWidth', 'paBoxCount', 'subBoxCount', 'subDistance', 'crossoverFreq', 'targetSPL', 'targetDistance', 'fohDistance', 'precedenceMs', 'riggingCapPerPoint', 'riggingPointsPerArray', 'speakerCableGauge', 'cableLengthMeters', 'powerVoltage'];
      const bad: string[] = required.filter((k) => num(s[k]) === undefined);
      for (const k of ['sampleRate', 'bitDepth', 'channelCount']) if (num(s.networkConfig?.[k]) === undefined) bad.push(`networkConfig.${k}`);
      arr<S>(s.towers).forEach((t, i) => {
        for (const k of ['distance', 'height', 'boxCount', 'count', 'width']) if (num(t?.[k]) === undefined) bad.push(`towers[${i}].${k}`);
      });
      if (bad.length === 0) return [];
      return [{ paths: bad.slice(0, 12), message: `Hay ${bad.length} campo(s) numérico(s) vacío(s) o no numérico(s): ${bad.slice(0, 6).join(', ')}${bad.length > 6 ? '…' : ''}. El motor propagaría NaN a casi todos los resultados (y con las cajas de una torre vacías lanza una excepción).` }];
    }
  },

  // ===== Splay =====
  {
    id: 'splay-count-mismatch', title: 'Ángulos de splay distintos del número de cajas', kind: 'consistency', severity: 'warning',
    description: 'Debe haber un ángulo por caja (el primero es el ángulo de sitio). Si faltan, el motor toma 0°; si sobran, los ignora.',
    paths: ['splayAngles', 'paBoxCount'],
    reference: 'ConfigurationView.tsx (splayMismatch); arrayGeometry.ts computeLineArrayChain (faltantes = 0). El texto del Manual §6.4 dice «uno menos que cajas», pero la interfaz y el motor usan uno por caja.',
    check: (s) => {
      const n = num(s.paBoxCount);
      const raw = String(s.splayAngles ?? '');
      if (n === undefined || raw.trim() === '') return [];
      const count = uiSplayCount(s);
      if (count === n) return [];
      const list = raw.split(',').map((x) => x.trim()).filter((x) => x !== '');
      const fixed = count > n ? list.slice(0, n) : [...list, ...Array(Math.max(0, n - count)).fill('0')];
      return [{
        message: `Hay ${count} ángulos de splay para ${n} cajas (debe haber uno por caja; el primero es el ángulo de sitio). El motor ${count > n ? 'ignora los sobrantes' : 'toma 0° en los que faltan'}.`,
        suggestion: n >= 1 && n <= 24 ? [{ path: 'splayAngles', value: fixed.join(', '), why: count > n ? 'Quita los ángulos sobrantes (el motor ya los ignora).' : 'Completa con 0° los que faltan (es lo que ya supone el motor).' }] : undefined
      }];
    }
  },
  {
    id: 'splay-over-wst-limit', title: 'Splay por encima del límite WST del motor', kind: 'range', severity: 'warning',
    description: 'El motor da «FALLO WST» si algún ángulo supera 10°. Cuenta también el primero (ángulo de sitio), que no abre el array.',
    paths: ['splayAngles'],
    reference: 'acoustics.ts analyzeWSTCriteria (límite 10°); Urban, Heil & Bauman, JAES 51(10), 2003.',
    check: (s) => {
      const bad = engineSplays(s).map((a, i) => ({ a, i })).filter((x) => x.a > WST_SPLAY_LIMIT_DEG);
      if (bad.length === 0) return [];
      return [{ message: `${bad.length} ángulo(s) de splay superan ${WST_SPLAY_LIMIT_DEG}° (${bad.slice(0, 4).map((b) => `caja ${b.i + 1}: ${b.a}°`).join(', ')}). El motor avisará «FALLO WST: splay excesivo».` }];
    }
  },
  {
    id: 'splay-empty', title: 'Array sin ángulos de splay', kind: 'consistency', severity: 'info',
    description: 'Con la lista vacía la geometría del array se calcula recta (0°) pero la cobertura vertical se estima con 1.5° por caja: dos supuestos distintos para el mismo caso.',
    paths: ['splayAngles', 'paBoxCount'],
    reference: 'arrayGeometry.ts (faltantes = 0) frente a acoustics.ts calculateRoomAcoustics (1.5° por caja sin splays).',
    check: (s) => ((num(s.paBoxCount) ?? 0) > 1 && String(s.splayAngles ?? '').trim() === '' ? [{ message: 'No hay ángulos de splay: el array se calcula recto (0° entre cajas). Defina un splay (p. ej. J-Shape) para una cobertura vertical realista.' }] : [])
  },

  // ===== Geometría del array y de las torres =====
  {
    id: 'pa-height-below-ear', title: 'Array colgado a la altura del oído o por debajo', kind: 'range', severity: 'error',
    description: 'El motor modela al oyente a 1.7 m. Con el array a esa altura o menos el ángulo de tiro y el efecto suelo carecen de sentido.',
    paths: ['paHeight'],
    reference: 'index.ts calculateAcousticAnalysis (hr = 1.7 m).',
    check: (s) => {
      const h = num(s.paHeight);
      return h !== undefined && h <= LISTENER_EAR_M ? [{ message: `La altura del array (${f1(h)} m) no supera la del oído del oyente que usa el motor (${LISTENER_EAR_M} m).` }] : [];
    }
  },
  {
    id: 'pa-array-below-ground', title: 'Cajas del array por debajo del suelo', kind: 'consistency', severity: 'error',
    description: 'El motor cuelga la caja superior a la «Altura Array» y las demás por debajo. Si la última caja queda por debajo del suelo, la altura es incoherente con el número de cajas.',
    paths: ['paHeight', 'paBoxCount', 'splayAngles', 'paModel'],
    reference: 'arrayGeometry.ts computeLineArrayChain (z de la caja superior = paHeight). Altura de caja del catálogo.',
    check: (s, ctx) => {
      const n = num(s.paBoxCount), top = num(s.paHeight);
      if (n === undefined || top === undefined || n < 2) return [];
      const m = resolveModel(ctx, s.paModel, ['speakers.top', 'speakers.sub']);
      const h = elementHeightOf(m?.entry);
      const bottomCentre = top + chainBottomDrop(Math.floor(n), engineSplays(s), h);
      if (bottomCentre - h / 2 >= 0) return [];
      return [{
        message: `Con la caja superior a ${f1(top)} m, ${f0(n)} cajas de ${h.toFixed(2)} m dejan la inferior en ${bottomCentre.toFixed(1)} m (por debajo del suelo). Suba la altura del array o reduzca las cajas.`,
        paths: ['paHeight', 'paBoxCount']
      }];
    }
  },
  {
    id: 'tower-nonpositive-distance', title: 'Torre sin distancia positiva', kind: 'range', severity: 'error',
    description: 'La distancia de una torre se mide desde la línea del PA hacia el público y debe ser mayor que 0.',
    paths: ['towers[].distance'],
    check: (s) => arr<S>(s.towers).flatMap((t, i) => {
      const d = towerDistM(t);
      return d !== undefined && d <= 0 ? [{ paths: [`towers[${i}].distance`], message: `La torre «${t?.id ?? i + 1}» tiene distancia ${f1(d)} m: debe ser mayor que 0.` }] : [];
    })
  },
  {
    id: 'tower-boxcount-invalid', title: 'Cajas de torre inválidas (el motor lanza una excepción)', kind: 'range', severity: 'error',
    description: 'Con las cajas de una torre vacías (NaN) o negativas, el motor lanza «Invalid array length» y no calcula nada.',
    paths: ['towers[].boxCount'],
    reference: 'splEngine.ts buildSystemSources (new Array(boxCount)); reproducido con runSystemSimulation.',
    check: (s) => arr<S>(s.towers).flatMap((t, i) => {
      const b = t?.boxCount;
      return typeof b !== 'number' || !Number.isFinite(b) || b < 0 || !Number.isInteger(b)
        ? [{ paths: [`towers[${i}].boxCount`], message: `La torre «${t?.id ?? i + 1}» tiene un número de cajas inválido (${String(b)}): el cálculo fallaría.` }] : [];
    })
  },
  {
    id: 'tower-without-boxes', title: 'Torre sin cajas o sin posiciones', kind: 'range', severity: 'warning',
    description: 'Una torre con 0 cajas o 0 posiciones no radia: el motor la marca sin nivel y con aviso de headroom.',
    paths: ['towers[].boxCount', 'towers[].count'],
    reference: 'systemEngine.ts (towerLeqAtRef === null → headroomWarning).',
    check: (s) => arr<S>(s.towers).flatMap((t, i) => {
      const b = num(t?.boxCount), c = num(t?.count);
      return (b !== undefined && b === 0) || (c !== undefined && c <= 0)
        ? [{ paths: [`towers[${i}].boxCount`, `towers[${i}].count`], message: `La torre «${t?.id ?? i + 1}» no tiene cajas o posiciones: no aporta nivel. Elimínela o complete sus datos.` }] : [];
    })
  },
  {
    id: 'tower-underground', title: 'Torre con cajas por debajo del suelo', kind: 'consistency', severity: 'warning',
    description: 'La altura de la torre es la de su caja SUPERIOR sobre el suelo (absoluta). Con una columna de N cajas, si esa altura es menor que (N − 0.5) × altura de caja, las cajas inferiores quedan bajo el suelo. Era el valor por defecto de los proyectos antiguos (0).',
    paths: ['towers[].height', 'towers[].boxCount', 'towers[].model'],
    reference: 'splEngine.ts buildSystemSources (topZ = height); comprobado con altura 0 (proyectos antiguos: z hasta −1.75 m con 8 cajas).',
    check: (s, ctx) => arr<S>(s.towers).flatMap((t, i) => {
      const n = num(t?.boxCount), top = num(t?.height) ?? 0;
      if (n === undefined || n < 1) return [];
      const m = resolveModel(ctx, t?.model, ['speakers.top']);
      const h = elementHeightOf(m?.entry);
      const minTop = (n - 0.5) * h;
      if (top >= minTop - 1e-9) return [];
      const suggested = Math.ceil(minTop * 10) / 10;
      return [{
        paths: [`towers[${i}].height`],
        message: `Torre «${t?.id ?? i + 1}»: con la caja superior a ${f1(top)} m y ${f0(n)} cajas de ${h.toFixed(2)} m, las inferiores quedan bajo el suelo (la altura es la de la caja superior sobre el suelo).`,
        suggestion: suggested <= 30 ? [{ path: `towers[${i}].height`, value: suggested, why: 'Apoya la columna en el suelo: la caja inferior queda a ras de suelo.' }] : undefined
      }];
    })
  },
  {
    id: 'tower-beyond-room', title: 'Torre más allá del fondo de la sala', kind: 'consistency', severity: 'error',
    description: 'En interior, una torre a más distancia que el largo de la sala es un error geométrico (el motor lo avisa).',
    paths: ['towers[].distance', 'roomDimensions.length'],
    reference: 'index.ts calculateAcousticAnalysis («ERROR GEOMÉTRICO: Torre … excede la longitud del recinto»).',
    check: (s) => {
      const L = num(s.roomDimensions?.length);
      if (!isIndoor(s) || L === undefined) return [];
      return arr<S>(s.towers).flatMap((t, i) => {
        const d = towerDistM(t);
        return d !== undefined && d > L ? [{ paths: [`towers[${i}].distance`, 'roomDimensions.length'], message: `La torre «${t?.id ?? i + 1}» está a ${f1(d)} m y la sala mide ${f1(L)} m de largo.` }] : [];
      });
    }
  },

  // ===== Distancias objetivo / FOH / precedencia =====
  {
    id: 'foh-beyond-target', title: 'FOH más lejos que el punto objetivo', kind: 'consistency', severity: 'warning',
    description: 'El nivel objetivo se evalúa en «targetDistance», no en el FOH. Si el FOH está más lejos, la consola recibirá menos nivel que el objetivo.',
    paths: ['fohDistance', 'targetDistance'],
    reference: 'Manual §9.5: el SPL objetivo es el de la posición FOH. index.ts calcula todo en targetDistance (la interfaz tiene su control desde el 2026-10-21).',
    check: (s) => {
      const foh = num(s.fohDistance), tgt = num(s.targetDistance);
      if (foh === undefined || tgt === undefined || tgt <= 0 || foh <= tgt) return [];
      return [{
        message: `El FOH está a ${f1(foh)} m pero el SPL objetivo se evalúa a ${f1(tgt)} m: en la consola el nivel será unos ${(20 * Math.log10(foh / tgt)).toFixed(1)} dB menor por la distancia.`,
        suggestion: foh >= 5 && foh <= 250 ? [{ path: 'targetDistance', value: foh, why: 'Evalúa el objetivo en la posición del FOH, como describe el manual.' }] : undefined
      }];
    }
  },
  {
    id: 'foh-distance-range', title: 'FOH fuera del intervalo recomendado por el motor', kind: 'range', severity: 'warning',
    description: 'El motor avisa si el FOH queda por debajo de max(15 m, 1.2 × altura del PA) (debajo del array) o por encima de 50 m (absorción de HF crítica).',
    paths: ['fohDistance', 'paHeight'],
    reference: 'index.ts calculateAcousticAnalysis; Manual §9.6 (FOH ≈ 1.5 × ancho del escenario).',
    check: (s) => {
      const foh = num(s.fohDistance), h = num(s.paHeight) ?? 0;
      if (foh === undefined) return [];
      const minSafe = Math.max(FOH_MIN_ABS_M, h * 1.2);
      if (foh < minSafe) return [{ message: `FOH a ${f1(foh)} m: demasiado cerca; el mínimo recomendado es ${f0(minSafe)} m (debajo del PA).` }];
      if (foh > FOH_MAX_M) return [{ message: `FOH a ${f1(foh)} m: demasiado lejos; por encima de ${FOH_MAX_M} m la absorción de HF es crítica.` }];
      return [];
    }
  },
  {
    id: 'precedence-outside-haas', title: 'Margen de precedencia fuera de la ventana de Haas', kind: 'range', severity: 'warning',
    description: 'Con torres, el margen debe estar entre 5 y 30 ms para que se funda con el PA (+3 dB de la torre). Fuera de esa ventana el motor deja la torre a igual nivel.',
    paths: ['precedenceMs'],
    reference: 'alignment.ts HAAS_FUSION_WINDOW_MS (5–30 ms); Haas, JAES 20(2), 1972.',
    check: (s) => {
      const p = num(s.precedenceMs);
      if (p === undefined || arr(s.towers).length === 0 || (p >= HAAS_WINDOW_MS.min && p <= HAAS_WINDOW_MS.max)) return [];
      const clamp = p < HAAS_WINDOW_MS.min ? HAAS_WINDOW_MS.min : HAAS_WINDOW_MS.max;
      return [{
        message: `Precedencia de ${f1(p)} ms: fuera de la ventana de Haas (${HAAS_WINDOW_MS.min}–${HAAS_WINDOW_MS.max} ms); ${p < HAAS_WINDOW_MS.min ? 'la imagen sonora puede ir hacia las torres' : 'riesgo de eco'}. El motor deja el trim de las torres a igual nivel.`,
        suggestion: [{ path: 'precedenceMs', value: clamp, why: 'Lleva el margen al límite más cercano de la ventana de fusión de Haas.' }]
      }];
    }
  },
  {
    id: 'thermal-drift', title: 'Drift térmico de los delays por encima de 0.5 ms', kind: 'range', severity: 'warning',
    description: 'Si la temperatura del show difiere de la de sitio, los delays de las torres se desplazan; el motor lo marca crítico por encima de 0.5 ms. Estimación con c ≈ 331.3 + 0.6·T (Manual §5.1).',
    paths: ['temperature', 'showtimeTemperature', 'towers[].distance'],
    reference: 'alignment.ts calculateTemporalDrift (critical si |drift| > 0.5 ms); Manual §5.1 A.',
    check: (s) => {
      const t0 = num(s.temperature), t1 = num(s.showtimeTemperature);
      if (t0 === undefined || t1 === undefined || t0 === t1) return [];
      let worst = 0, name = '';
      for (const t of arr<S>(s.towers)) {
        const d = towerDistM(t);
        if (d === undefined) continue;
        const slant = Math.hypot(d, num(t?.height) ?? 0);
        const drift = Math.abs(slant * (1 / approxC(t1) - 1 / approxC(t0)) * 1000);
        if (drift > worst) { worst = drift; name = String(t?.id ?? ''); }
      }
      return worst > DRIFT_CRITICAL_MS ? [{ message: `Entre ${f1(t0)} °C (prueba) y ${f1(t1)} °C (show) la torre «${name}» se desplaza ≈ ${worst.toFixed(1)} ms: hay que recalcular los delays a la hora del show.` }] : [];
    }
  },

  // ===== Subwoofers =====
  {
    id: 'sub-distance-beyond-target', title: 'Subs más allá del punto objetivo', kind: 'consistency', severity: 'error',
    description: 'El offset de los subs es hacia el público desde la línea del PA; si iguala o supera la distancia objetivo, los subs quedarían en o detrás del oyente.',
    paths: ['subDistance', 'targetDistance'],
    reference: 'Manual §9.2 y types.ts (subDistance positivo = hacia el público).',
    check: (s) => {
      const d = num(s.subDistance), t = num(s.targetDistance);
      return hasSubs(s) && d !== undefined && t !== undefined && d >= t ? [{ message: `Los subs están a ${f1(d)} m del PA, tan lejos como el punto objetivo (${f1(t)} m).` }] : [];
    }
  },
  {
    id: 'sub-distance-negative', title: 'Subs detrás de la línea del PA', kind: 'consistency', severity: 'info',
    description: 'Un offset negativo (subs detrás del escenario) es poco habitual; el motor lo resuelve retardando el main.',
    paths: ['subDistance'],
    reference: 'Manual §9.2: «Negativo: subs detrás del escenario (raro, requiere compensación de delay)».',
    check: (s) => {
      const d = num(s.subDistance);
      return hasSubs(s) && d !== undefined && d < 0 ? [{ message: `Offset de subs ${f1(d)} m: los subs están detrás de la línea del PA (caso poco habitual); el retardo se aplicará al main.` }] : [];
    }
  },
  {
    id: 'crossover-outside-sub-band', title: 'Cruce fuera de la banda de trabajo supuesta de los subs', kind: 'engine-limit', severity: 'warning',
    description: 'El motor supone que los subs trabajan entre 31.5 y 100 Hz (el catálogo no publica la banda de cada modelo). Un cruce fuera de esa banda no está bien representado.',
    paths: ['crossoverFreq', 'subModel'],
    reference: 'splEngine.ts SUB_SPECTRUM_RANGE_HZ; Manual §9.3 (80–100 Hz).',
    check: (s) => {
      const f = num(s.crossoverFreq);
      if (!hasSubs(s) || f === undefined || (f >= SUB_BAND_HZ.min && f <= SUB_BAND_HZ.max)) return [];
      return [{ message: `Cruce a ${f1(f)} Hz: el motor modela los subs solo entre ${SUB_BAND_HZ.min} y ${SUB_BAND_HZ.max} Hz, así que la energía de los subs por encima de ${SUB_BAND_HZ.max} Hz no se cuenta.` }];
    }
  },
  {
    id: 'cardioid-needs-three-subs', title: 'Cardioide con menos de 3 subs', kind: 'compatibility', severity: 'warning',
    description: 'Con 1 o 2 subs no existe la fila trasera invertida: el arreglo se comporta como omnidireccional.',
    paths: ['subArrayMode', 'subBoxCount'],
    reference: 'subArrayLayout.ts (fila frontal ⌈0.6·N⌉); index.ts (fila trasera ⌊N/3⌋).',
    check: (s) => {
      const n = num(s.subBoxCount);
      return s.subArrayMode === 'cardioid' && n !== undefined && n > 0 && n < 3
        ? [{ message: `Cardioide con ${f0(n)} sub(s): sin fila trasera no hay cancelación hacia el escenario.`, suggestion: [{ path: 'subArrayMode', value: 'omni', why: 'Es lo que el motor calcula en la práctica con menos de 3 subs.' }] }] : [];
    }
  },
  {
    id: 'end-fire-needs-two-subs', title: 'End-fire con menos de 2 subs', kind: 'compatibility', severity: 'warning',
    description: 'Un end-fire necesita al menos 2 subs en columna; con uno solo no hay rechazo trasero.',
    paths: ['subArrayMode', 'subBoxCount'],
    reference: 'index.ts (rechazo calculado solo con nSubs ≥ 2).',
    check: (s) => {
      const n = num(s.subBoxCount);
      return s.subArrayMode === 'end-fire' && n !== undefined && n > 0 && n < 2
        ? [{ message: 'End-fire con un solo sub: no hay columna ni rechazo trasero.', suggestion: [{ path: 'subArrayMode', value: 'omni', why: 'Con un sub el resultado es el mismo que en omnidireccional.' }] }] : [];
    }
  },
  {
    id: 'sub-mode-without-subs', title: 'Topología de subs sin subs', kind: 'dependency', severity: 'info',
    description: 'Sin subwoofers, la topología, el modelo y el offset de subs no describen ningún sistema real. El motor igualmente calcula retardo, polaridad y SPL máximo de subs con esos valores.',
    paths: ['subArrayMode', 'subBoxCount'],
    check: (s) => (num(s.subBoxCount) === 0 && s.subArrayMode && s.subArrayMode !== 'omni' ? [{ message: `Hay una topología ${s.subArrayMode} configurada pero 0 subs: el motor aún calcula retardo y polaridad de subs, pero esos resultados no describen ningún sistema real.` }] : [])
  },
  {
    id: 'indoor-omni-subs', title: 'Subs omnidireccionales en recinto cerrado', kind: 'compatibility', severity: 'warning',
    description: 'En interior los subs omni acumulan graves en la sala; el motor recomienda un arreglo cardioide.',
    paths: ['venueType', 'subArrayMode'],
    reference: 'index.ts («ALERTA ACÚSTICA: Subs OMNIDIRECCIONALES en recinto cerrado»).',
    check: (s) => {
      if (!isIndoor(s) || !hasSubs(s) || s.subArrayMode !== 'omni') return [];
      const n = num(s.subBoxCount) ?? 0;
      return [{
        message: 'Subs omnidireccionales en un recinto cerrado: acumulación masiva de graves. Considere un arreglo cardioide (CSA).',
        suggestion: n >= 3 ? [{ path: 'subArrayMode', value: 'cardioid', why: 'Reduce el nivel hacia el escenario y la excitación de la sala (necesita ≥ 3 subs).' }] : undefined
      }];
    }
  },

  // ===== Sala y recinto =====
  {
    id: 'indoor-without-room', title: 'Interior sin dimensiones de sala válidas', kind: 'dependency', severity: 'error',
    description: 'El modo interior necesita el largo, ancho y alto de la sala; sin ellos el RT60, los modos y las reflexiones no se pueden calcular.',
    paths: ['venueType', 'roomDimensions.length', 'roomDimensions.width', 'roomDimensions.height'],
    reference: 'acoustics.ts calculateRoomAcoustics (devuelve RT60 = 0 sin roomDimensions).',
    check: (s) => {
      if (!isIndoor(s)) return [];
      const r = s.roomDimensions;
      const ok = r && ['length', 'width', 'height'].every((k) => (num(r[k]) ?? 0) > 0);
      return ok ? [] : [{ message: 'El recinto es interior pero faltan las dimensiones de la sala (largo, ancho y alto mayores que 0).' }];
    }
  },
  {
    id: 'room-height-vs-array', title: 'Array colgado por encima del techo', kind: 'consistency', severity: 'error',
    description: 'La caja superior del array no puede estar más alta que el techo de la sala.',
    paths: ['paHeight', 'roomDimensions.height'],
    check: (s) => {
      const h = num(s.roomDimensions?.height), top = num(s.paHeight);
      return isIndoor(s) && h !== undefined && top !== undefined && top >= h ? [{ message: `El array está a ${f1(top)} m y el techo a ${f1(h)} m.` }] : [];
    }
  },
  {
    id: 'listener-beyond-room', title: 'Punto objetivo o FOH fuera de la sala', kind: 'consistency', severity: 'error',
    description: 'En interior, el punto objetivo y el FOH no pueden estar más lejos que el largo de la sala. Si coincide con la pared trasera, la reflexión llega sin retardo.',
    paths: ['targetDistance', 'fohDistance', 'roomDimensions.length'],
    reference: 'Comprobado: con targetDistance = largo de la sala, la reflexión trasera da frecuencia de peine Infinity.',
    check: (s) => {
      const L = num(s.roomDimensions?.length), tgt = num(s.targetDistance), foh = num(s.fohDistance);
      if (!isIndoor(s) || L === undefined) return [];
      const out: Hit[] = [];
      if (tgt !== undefined && tgt > L) out.push({ paths: ['targetDistance', 'roomDimensions.length'], message: `El punto objetivo (${f1(tgt)} m) queda fuera de la sala (${f1(L)} m de largo).` });
      else if (tgt !== undefined && tgt === L) out.push({ paths: ['targetDistance', 'roomDimensions.length'], severity: 'warning', message: `El punto objetivo (${f1(tgt)} m) está justo en la pared trasera: la reflexión trasera llega sin retardo y su frecuencia de peine resulta infinita.` });
      if (foh !== undefined && foh > L) out.push({ paths: ['fohDistance', 'roomDimensions.length'], message: `El FOH (${f1(foh)} m) queda fuera de la sala (${f1(L)} m de largo).` });
      return out;
    }
  },
  {
    id: 'stage-wider-than-room', title: 'Arrays L/R más separados que el ancho de la sala', kind: 'consistency', severity: 'error',
    description: 'En estéreo, los arrays están a ±ancho/2 del eje: si el escenario es más ancho que la sala, quedan fuera de ella.',
    paths: ['stageWidth', 'roomDimensions.width', 'mainPASetup'],
    check: (s) => {
      const w = num(s.roomDimensions?.width), sw = num(s.stageWidth);
      return isIndoor(s) && s.stageLayout === 'proscenium' && s.mainPASetup === 'stereo' && w !== undefined && sw !== undefined && sw > w
        ? [{ message: `Los arrays L/R están separados ${f1(sw)} m y la sala mide ${f1(w)} m de ancho.` }] : [];
    }
  },
  {
    id: 'field-rt60-ignored', title: 'RT60 medido ignorado', kind: 'dependency', severity: 'warning',
    description: 'El RT60 medido solo se usa en interior y si es mayor que 0; en otro caso el motor lo ignora en silencio.',
    paths: ['roomDimensions.useFieldMeasuredRT60', 'roomDimensions.fieldRT60', 'venueType'],
    reference: 'acoustics.ts calculateRoomAcoustics.',
    check: (s) => {
      const r = s.roomDimensions;
      if (!r?.useFieldMeasuredRT60) return [];
      if (!isIndoor(s)) return [{ message: 'Hay un RT60 medido en campo marcado pero el recinto no es interior: se ignora.' }];
      return (num(r.fieldRT60) ?? 0) > 0 ? [] : [{ message: 'Está marcado «Usar RT60 Medido en Campo» pero el RT60 es 0 o falta: el motor volverá al RT60 teórico.' }];
    }
  },
  {
    id: 'semi-outdoor-no-room-model', title: 'Carpa sin modelo acústico de sala', kind: 'engine-limit', severity: 'info',
    description: 'Para el motor, «Carpa / Cubierto» es acústicamente un exterior: no calcula reverberación, modos ni reflexiones del cubierto.',
    paths: ['venueType'],
    reference: 'acoustics.ts (los modelos de sala exigen venueType = indoor).',
    check: (s) => (s.venueType === 'semi-outdoor' ? [{ message: 'En carpa o cubierto el motor no calcula reverberación (RT60), modos ni reflexiones: trata el recinto como exterior.' }] : [])
  },

  // ===== Viento y atmósfera =====
  {
    id: 'wind-structural', title: 'Viento por encima de los límites estructurales', kind: 'range', severity: 'warning',
    description: 'De 10 a 15 m/s se considera límite de operación estructural; por encima de 15 m/s hay que bajar el sistema. Se compara la RÁFAGA de diseño (el mayor de la velocidad media y la ráfaga indicada). El motor solo emite estos avisos en exterior, no en carpa.',
    paths: ['windSpeed', 'windGustMs', 'venueType'],
    reference: 'Manual §5.1 D e index.ts calculateAcousticAnalysis.',
    check: (s) => {
      const w = designWindGustMs(s);
      if (w <= 0 || isIndoor(s)) return [];
      if (w > WIND_CRITICAL_MS) return [{ severity: 'error', message: `Viento (ráfaga de diseño) de ${f1(w)} m/s (${f0(w * 3.6)} km/h): CRÍTICO, por encima de ${WIND_CRITICAL_MS} m/s hay que bajar el PA.` }];
      if (w > WIND_DANGER_MS) return [{ message: `Viento (ráfaga de diseño) de ${f1(w)} m/s (${f0(w * 3.6)} km/h): límite de operación estructural (${WIND_DANGER_MS}–${WIND_CRITICAL_MS} m/s).` }];
      return [];
    }
  },
  {
    id: 'wind-acoustic-refraction', title: 'Viento en contra o cruzado con efecto acústico', kind: 'range', severity: 'warning',
    description: 'Por encima de 5.5 m/s, el viento en contra curva el sonido hacia arriba y el cruzado inestabiliza la fase de HF.',
    paths: ['windSpeed', 'windDirection'],
    reference: 'index.ts calculateAcousticAnalysis (umbral 5.5 m/s; en contra 135°–225°, cruzado 45°–135° y 225°–315°); Manual §5.1 D.',
    check: (s) => {
      const w = num(s.windSpeed), d = num(s.windDirection);
      if (w === undefined || d === undefined || w <= WIND_ACOUSTIC_MS || s.venueType !== 'outdoor') return [];
      if (d > 135 && d < 225) return [{ message: `Viento en contra de ${f1(w)} m/s: refracción ascendente, posibles zonas de sombra acústica.` }];
      if ((d > 45 && d < 135) || (d > 225 && d < 315)) return [{ message: `Viento cruzado de ${f1(w)} m/s: la alineación de fase en HF será inestable.` }];
      return [];
    }
  },
  {
    id: 'wind-ignored-indoor', title: 'Viento configurado en un recinto cerrado', kind: 'dependency', severity: 'info',
    description: 'En interior el motor ignora el viento y su dirección en el retardo, la velocidad del sonido y el rigging; solo reduce el índice de coherencia prevista.',
    paths: ['windSpeed', 'venueType'],
    check: (s) => {
      const w = num(s.windSpeed);
      return isIndoor(s) && w !== undefined && w > 0 ? [{ message: `Hay ${f1(w)} m/s de viento pero el recinto es interior: no entra en el retardo ni en el rigging (solo reduce el índice de coherencia prevista).`, suggestion: [{ path: 'windSpeed', value: 0, why: 'En interior el viento no se aplica.' }] }] : [];
    }
  },
  {
    id: 'wind-api-gust-at-10m', title: 'Ráfaga de diseño del viento: origen y alcance', kind: 'engine-limit', severity: 'info',
    description: 'El rigging carga el array con la RÁFAGA de diseño (windGustMs); sin ese dato usa la velocidad media como ráfaga, que subestima la presión. La ráfaga importada de la API es un valor de modelo para ahora a 10 m: un array más alto o un terreno abierto reciben más viento.',
    paths: ['windSpeed', 'windGustMs', 'windFromBearingDeg'],
    reference: 'lib/weather.ts (Open-Meteo wind_speed_10m y wind_gusts_10m); rigging.ts calculateWindForce (EN 1991-1-4: el perfil de velocidad crece con la altura).',
    check: (s) => {
      if (isIndoor(s)) return [];
      const mean = num(s.windSpeed) ?? 0, gust = num(s.windGustMs) ?? 0;
      if (mean > 0 && gust <= 0) {
        return [{ message: `Hay ${f1(mean)} m/s de viento medio y ninguna ráfaga de diseño: el rigging usa la media como ráfaga, que subestima la carga (la ráfaga suele ser 1.5–2 veces mayor). Indica la ráfaga de diseño a la altura del array.`, suggestion: [{ path: 'windGustMs', value: Math.round(mean * 2 * 10) / 10, why: 'Ráfaga ≈ 2 × la media (valor orientativo: confirma con el parte meteorológico del recinto).' }] }];
      }
      if (gust > 0 && s.windFromBearingDeg !== undefined && s.windFromBearingDeg !== null) {
        return [{ message: `La ráfaga (${f1(gust)} m/s) viene de la API de clima: valor de modelo para ahora a 10 m, no el máximo del evento. Si el array cuelga más alto o el terreno es abierto, la presión será mayor: confirma con el parte meteorológico del recinto.` }];
      }
      return [];
    }
  },
  {
    id: 'humidity-low', title: 'Humedad baja: pérdida masiva de HF', kind: 'range', severity: 'warning',
    description: 'Con menos del 30 % de humedad la absorción del aire de HF aumenta mucho; conviene torres más cercanas o un shelf de agudos.',
    paths: ['humidity'],
    reference: 'EnvironmentalControls.tsx (aviso < 30 %); Manual §5.1 B.',
    check: (s) => {
      const h = num(s.humidity);
      return h !== undefined && h < 30 ? [{ message: `Humedad del ${f0(h)} %: pérdida masiva de agudos con la distancia (aire seco).` }] : [];
    }
  },
  {
    id: 'speed-of-sound-extrapolated', title: 'Velocidad del sonido fuera del rango validado', kind: 'engine-limit', severity: 'info',
    description: 'La fórmula de Cramer está validada entre 0 y 30 °C y 75–102 kPa (≈ 2 460 m). Fuera de ese rango el motor extrapola.',
    paths: ['temperature', 'showtimeTemperature', 'altitude'],
    reference: 'atmospheric.ts (Cramer, JASA 93(5), 1993).',
    check: (s) => {
      const out: string[] = [];
      for (const k of ['temperature', 'showtimeTemperature']) {
        const t = num(s[k]);
        if (t !== undefined && (t < CRAMER_TEMP_C.min || t > CRAMER_TEMP_C.max)) out.push(`${k === 'temperature' ? 'temperatura' : 'temperatura del show'} ${f1(t)} °C`);
      }
      const alt = num(s.altitude);
      if (alt !== undefined) {
        const m = s.altitudeUnit === 'ft' ? alt * FT_TO_M : alt;
        if (pressureKPa(m) < CRAMER_MIN_KPA) out.push(`altitud ${f0(m)} m (${pressureKPa(m).toFixed(0)} kPa)`);
      }
      return out.length ? [{ message: `Fuera del rango validado de la velocidad del sonido (0–30 °C, ≥ ${CRAMER_MIN_KPA} kPa): ${out.join('; ')}. El motor extrapola.` }] : [];
    }
  },

  // ===== Objetivos y tamaño del sistema =====
  {
    id: 'target-spl-hearing-risk', title: 'Objetivo de SPL en la zona de riesgo auditivo', kind: 'range', severity: 'warning',
    description: 'El motor marca como peligroso un objetivo LEQ sostenido por encima de 108 dB(A).',
    paths: ['targetSPL'],
    reference: 'index.ts calculateAcousticAnalysis («OBJETIVO SPL PELIGROSO», > 108 dB); Manual §9.5.',
    check: (s) => {
      const t = num(s.targetSPL);
      return t !== undefined && t > TARGET_SPL_DANGER_DB ? [{ message: `Objetivo de ${f1(t)} dB(A) LEQ: por encima de ${TARGET_SPL_DANGER_DB} dB el motor lo marca como peligroso para el oído; compruebe la normativa local.` }] : [];
    }
  },
  {
    id: 'target-spl-unreachable', title: 'SPL objetivo inalcanzable con las cajas configuradas', kind: 'range', severity: 'warning',
    description: 'Cota superior con datos del catálogo: aun con todas las cajas sumando en fase y sin pérdidas, el sistema no puede dar el LEQ ponderado A pedido en el punto objetivo (pico − 12 dB de cresta).',
    paths: ['targetSPL', 'targetDistance', 'paModel', 'paBoxCount', 'subModel', 'subBoxCount'],
    reference: 'splEngine.ts (suma por bandas, ponderación A IEC 61672-1, cresta 12 dB); SPL de pico a 1 m de las hojas de datos del catálogo. Cota rigurosa: el motor nunca entrega más.',
    check: (s, ctx) => {
      const target = num(s.targetSPL);
      if (target === undefined) return [];
      const max = maxDeliverableLeq(s, ctx);
      if (max === null || target <= max) return [];
      return [{ message: `Objetivo de ${f1(target)} dB(A) LEQ a ${f0(num(s.targetDistance) ?? 0)} m: con las cajas configuradas el sistema no puede pasar de ≈ ${f1(max)} dB(A), ni siquiera con suma ideal y sin pérdidas. Añada cajas o acerque el punto objetivo.` }];
    }
  },
  {
    id: 'pa-box-count-extreme', title: 'Array principal extremadamente largo', kind: 'range', severity: 'warning',
    description: 'Por encima de 16 cajas por lado el motor avisa de longitud extrema y pide verificar el rigging.',
    paths: ['paBoxCount'],
    reference: 'index.ts («Longitud de arreglo extrema»); Manual §6.1 C.',
    check: (s) => {
      const n = num(s.paBoxCount);
      return n !== undefined && n > PA_BOXES_EXTREME ? [{ message: `${f0(n)} cajas por lado: longitud de array extrema (> ${PA_BOXES_EXTREME}). Verifique el rigging.` }] : [];
    }
  },

  // ===== Rigging =====
  {
    id: 'rigging-one-motor-heavy', title: 'Un solo motor con un array pesado', kind: 'compatibility', severity: 'warning',
    description: 'El manual reserva 1 motor para arrays ligeros (< 150 kg); con más peso todo recae en un punto.',
    paths: ['riggingPointsPerArray', 'paBoxCount', 'paModel'],
    reference: 'Manual §11.3.2.',
    check: (s, ctx) => {
      const n = num(s.paBoxCount);
      if (s.riggingPointsPerArray !== 1 || n === undefined) return [];
      const w = num(resolveModel(ctx, s.paModel, ['speakers.top', 'speakers.sub'])?.entry.specs.weightKg);
      if (w === undefined || w * n <= ONE_MOTOR_MAX_KG) return [];
      return [{ message: `Un solo motor para un array de al menos ${f0(w * n)} kg solo en cajas (${f0(n)} × ${f0(w)} kg): el manual lo reserva para menos de ${ONE_MOTOR_MAX_KG} kg.`, suggestion: [{ path: 'riggingPointsPerArray', value: 2, why: 'Dos puntos reparten la carga (estándar para line arrays).' }] }];
    }
  },
  {
    id: 'rigging-capacity-estimate', title: 'Carga por punto de rigging cerca o por encima de la capacidad', kind: 'range', severity: 'warning',
    description: `Estimación sin viento de la carga por punto (cajas + bumper + cableado, × 1.25 dinámico, entre los puntos). El motor da advertencia por encima del ${RIGGING_WARN_PCT} % de la capacidad y crítico por encima del ${RIGGING_CRITICAL_PCT} %.`,
    paths: ['riggingCapPerPoint', 'riggingPointsPerArray', 'paBoxCount', 'paModel'],
    reference: 'shared/schema/limits.ts (umbrales 60/80 %, los del Manual §11.3.1; decisión H-05, 2026-11-29); index.ts generateLogisticsReport; constants.ts SAFETY_CONSTANTS.',
    check: (s, ctx) => {
      const n = num(s.paBoxCount), pts = s.riggingPointsPerArray === 1 ? 1 : s.riggingPointsPerArray === 2 ? 2 : undefined;
      const cap = num(s.riggingCapPerPoint) || 1000;
      if (n === undefined || pts === undefined) return [];
      const m = resolveModel(ctx, s.paModel, ['speakers.top', 'speakers.sub']);
      const w = num(m?.entry.specs.weightKg);
      if (!m || w === undefined) return [];
      const bumper = m.entry.specs.type === 'line_array_large' ? BUMPER_KG.large : BUMPER_KG.medium;
      const total = w * n + bumper + n * CABLE_M_PER_BOX * CABLE_KG_PER_M;
      const perPoint = (total * RIGGING_DYNAMIC_FACTOR) / pts;
      const pct = (perPoint / cap) * 100;
      if (pct <= RIGGING_WARN_PCT) return [];
      return [{
        severity: pct > RIGGING_CRITICAL_PCT ? 'error' : 'warning',
        message: `Carga estimada por punto: ${f0(perPoint)} kg (${f0(pct)} % de ${f0(cap)} kg), sin contar el viento. ${pct > RIGGING_CRITICAL_PCT ? `CRÍTICO (> ${RIGGING_CRITICAL_PCT} %)` : `Advertencia (> ${RIGGING_WARN_PCT} %)`}. Revise motores, cajas o capacidad del punto.`
      }];
    }
  },
  {
    id: 'bumper-points-ignored', title: 'Puntos del bumper ignorados por el motor', kind: 'dependency', severity: 'warning',
    description: 'Los puntos del bumper solo se usan con 2 motores y si el punto trasero está más atrás que el delantero; en otro caso el motor supone reparto igual.',
    paths: ['bumperPickPointsM.front', 'bumperPickPointsM.rear', 'riggingPointsPerArray'],
    reference: 'index.ts generateLogisticsReport (pickPointsM solo con 2 motores y par completo); Manual §11.3.3.',
    check: (s) => {
      const b = s.bumperPickPointsM;
      if (!b) return [];
      const f = num(b.front), r = num(b.rear);
      if (s.riggingPointsPerArray !== 2) return [{ message: 'Hay puntos de bumper pero el array tiene 1 motor: se ignoran.' }];
      if (f === undefined || r === undefined) return [{ message: 'Los puntos del bumper están incompletos: el motor necesita los dos.' }];
      return r <= f ? [{ message: `Punto trasero (${f1(r)} m) no mayor que el delantero (${f1(f)} m): el motor ignora el par y supone reparto igual.` }] : [];
    }
  },
  {
    id: 'bridle-geometry', title: 'Geometría del bridle imposible o muy abierta', kind: 'range', severity: 'warning',
    description: 'La pata debe ser más larga que la mitad del span; el ángulo de apertura es advertencia por encima de 90° y crítico por encima de 120°.',
    paths: ['bridleConfig.beamSpan', 'bridleConfig.legLength'],
    reference: 'rigging.ts calculateRiggingVectors.',
    check: (s) => {
      const b = s.bridleConfig;
      if (!b?.enabled) return [];
      const span = num(b.beamSpan), leg = num(b.legLength);
      if (span === undefined || leg === undefined) return [{ severity: 'error', message: 'El bridle está activo pero faltan la separación o la longitud de pata.' }];
      if (leg <= span / 2) return [{ severity: 'error', message: `Pata de ${f1(leg)} m con un span de ${f1(span)} m: la eslinga es más corta que la mitad del span (geometría imposible).` }];
      const apex = 2 * Math.asin(span / 2 / leg) * (180 / Math.PI);
      if (apex > 120) return [{ severity: 'error', message: `Ángulo de apertura del bridle ${f0(apex)}° (> 120°): ineficiente.` }];
      if (apex > 90) return [{ message: `Ángulo de apertura del bridle ${f0(apex)}° (> 90°): abierto.` }];
      return [];
    }
  },

  // ===== Energía y cableado =====
  {
    id: 'power-ground-unverified', title: 'Tierra física sin verificar', kind: 'compatibility', severity: 'warning',
    description: 'Con la tierra sin verificar el reporte incluye una alerta de seguridad. En trifásico y con generador es especialmente importante.',
    paths: ['powerGroundCheck', 'powerPhase'],
    reference: 'Manual §11.1.7; index.ts (groundWarning).',
    check: (s) => (s.powerGroundCheck === false ? [{ message: `La tierra física no está verificada${s.powerPhase === 'three' ? ' (instalación trifásica)' : ''}: compruébela (< 5 Ω recomendado) antes de conectar.` }] : [])
  },
  {
    id: 'voltage-208-ambiguous', title: 'Tensión de 208 V: ¿entre fases o fase-neutro?', kind: 'consistency', severity: 'info',
    description: '208 V es la tensión entre fases de un sistema 208Y/120. El motor usa el valor como tensión de cada fase al repartir la corriente entre tres fases.',
    paths: ['powerVoltage', 'powerPhase'],
    reference: 'electrical.ts calculateCableSize (U0 = tensión fase-neutro); index.ts (corriente por fase = P/(V·cos φ)).',
    check: (s) => (s.powerVoltage === 208 ? [{ message: 'Con 208 V el motor calcula la corriente de cada fase con 208 V; si son 208 V entre fases (120 V fase-neutro) revise el resultado, pues la corriente por fase sale menor.' }] : [])
  },
  {
    id: 'cable-damping-factor', title: 'Factor de amortiguamiento del cable bajo', kind: 'range', severity: 'warning',
    description: 'Con la carga de 4 Ω que supone el motor, un factor de amortiguamiento menor que 50 degrada la definición de graves y menor que 20 es crítico. Depende del calibre y de la longitud.',
    paths: ['speakerCableGauge', 'cableLengthMeters'],
    reference: 'index.ts generateLogisticsReport (DF = 4/(4/1000 + 2·R·L); < 50 «poor», < 20 «critical»); constants.ts CABLE_RESISTANCE_OHMS_PER_M.',
    check: (s) => {
      const g = num(s.speakerCableGauge), L = num(s.cableLengthMeters) || 25;
      if (g === undefined) return [];
      const df = cableDamping(g, L);
      if (df === undefined || df >= DAMPING_POOR) return [];
      // Calibre más fino (de la lista de la interfaz) que ya sea más grueso que el actual y llegue a DF ≥ 50.
      const better = [16, 14, 12, 10, 8, 4].filter((x) => x < g).find((x) => (cableDamping(x, L) ?? 0) >= DAMPING_POOR);
      return [{
        severity: df < DAMPING_CRITICAL ? 'error' : 'warning',
        message: `Cable de ${g} AWG y ${f0(L)} m: factor de amortiguamiento ${df.toFixed(0)} (${df < DAMPING_CRITICAL ? 'CRÍTICO, < 20' : 'bajo, < 50'}); graves menos definidos.`,
        suggestion: better !== undefined ? [{ path: 'speakerCableGauge', value: better, why: `Con ${better} AWG el factor de amortiguamiento sube a ${(cableDamping(better, L) ?? 0).toFixed(0)}.` }] : undefined
      }];
    }
  },
  {
    id: 'third-harmonic-ignored-single', title: '3.er armónico medido sin efecto en monofásico', kind: 'dependency', severity: 'info',
    description: 'En monofásico el neutro lleva toda la corriente de fase: el 3.er armónico indicado solo se muestra en el análisis y no cambia el neutro ni la sección del cable.',
    paths: ['thirdHarmonicPct', 'powerPhase'],
    reference: 'index.ts / electrical.ts harmonicCableSizing (solo trifásico).',
    check: (s) => (num(s.thirdHarmonicPct) !== undefined && s.powerPhase === 'single' ? [{ message: 'Hay un 3.er armónico indicado pero la alimentación es monofásica: no cambia el neutro ni el cable (solo se muestra en el análisis).' }] : [])
  },
  {
    id: 'third-harmonic-neutral-governs', title: 'El neutro fija la sección del cable principal', kind: 'range', severity: 'info',
    description: 'Con más del 33 % de 3.er armónico el neutro lleva más corriente que las fases y es él quien dimensiona el cable (IEC 60364-5-52).',
    paths: ['thirdHarmonicPct'],
    reference: 'IEC 60364-5-52:2009 Anexo E, Tabla E.52.1 (electrical.ts harmonicCableSizing).',
    check: (s) => {
      const h = num(s.thirdHarmonicPct);
      return h !== undefined && s.powerPhase === 'three' && h > HARMONIC_NEUTRAL_GOVERNS_PCT ? [{ message: `3.er armónico del ${f0(h)} %: la corriente de neutro supera la de fase y fija la sección del cable principal.` }] : [];
    }
  },
  {
    id: 'amp-model-brand-mismatch', title: 'Modelo de amplificador que no corresponde a la marca', kind: 'compatibility', severity: 'warning',
    description: 'Si el modelo no pertenece a la marca elegida, o falta la marca, el motor cae en silencio a la estimación genérica de consumo.',
    paths: ['amplifierBrand', 'amplifierModel'],
    reference: 'index.ts generateLogisticsReport (AMPLIFIER_MODELS[brand].find(name)).',
    check: (s, ctx) => {
      const model = s.amplifierModel;
      if (typeof model !== 'string' || !model) return [];
      if (!s.amplifierBrand) return [{ message: `Hay un modelo de amplificador («${model}») pero no marca: el motor usa la estimación genérica.` }];
      const cat = catalogOf(ctx, 'amplifiers');
      if (!cat) return [];
      return cat.entries.some((e) => e.id === model && e.brand === s.amplifierBrand)
        ? [] : [{ message: `El modelo «${model}» no figura en la marca «${s.amplifierBrand}»: el motor usa la estimación genérica de consumo.` }];
    }
  },
  {
    id: 'amp-duty-without-model', title: 'Perfil de carga sin modelo de amplificador', kind: 'dependency', severity: 'info',
    description: 'El perfil de carga (música / programa pesado) solo se aplica cuando hay un modelo de amplificador elegido.',
    paths: ['ampDutyProfile', 'amplifierModel'],
    check: (s) => (s.ampDutyProfile === 'heavy' && !(s.amplifierBrand && s.amplifierModel) ? [{ message: 'El perfil «programa pesado» no tiene efecto sin marca y modelo de amplificador.' }] : [])
  },
  {
    id: 'generic-amp-estimate', title: 'Consumo estimado con un amplificador genérico', kind: 'engine-limit', severity: 'info',
    description: 'Sin marca y modelo, el motor supone 3500 W de red por amplificador, un factor de potencia pesimista de 0.70 (cualquiera que sea la topología guardada), un 3.er armónico de hasta 57.7 % (tope 1/√3) y un inrush ×4: el neutro, los amperios y el generador salen sobredimensionados. El dimensionado eléctrico es solo orientativo hasta elegir la marca real.',
    paths: ['amplifierBrand', 'amplifierModel'],
    reference: 'index.ts generateLogisticsReport (avgWattsPerAmp = 3500).',
    check: (s) => (!(s.amplifierBrand && s.amplifierModel) ? [{ message: 'Sin marca y modelo de amplificador el consumo eléctrico usa una estimación genérica (3500 W por equipo, factor de potencia 0.70): las corrientes y el neutro salen mayores que con un modelo real, por prudencia. Elige la marca y el modelo para afinarlo.' }] : [])
  },

  // ===== Red, FOH y procesador =====
  {
    id: 'network-bandwidth', title: 'Ancho de banda de la red de audio', kind: 'range', severity: 'info',
    description: 'Hasta 90 Mbps sirve una red de 100 Mbps; hasta 900 Mbps hace falta gigabit; por encima es crítico.',
    paths: ['networkConfig.sampleRate', 'networkConfig.bitDepth', 'networkConfig.channelCount', 'networkConfig.protocol'],
    reference: 'index.ts generateLogisticsReport (umbrales 90 y 900 Mbps); constants.ts DIGITAL_AUDIO (Dante ×1.2, AVB ×1.1).',
    check: (s) => {
      const n = s.networkConfig;
      const sr = num(n?.sampleRate), bd = num(n?.bitDepth), ch = num(n?.channelCount);
      if (sr === undefined || bd === undefined || ch === undefined) return [];
      const mbps = ((sr * bd * ch) / 1e6) * (n.protocol === 'dante' ? DANTE_OVERHEAD : AVB_OVERHEAD);
      if (mbps > LINK_1G_MAX_MBPS) return [{ severity: 'error', message: `Red de audio: ${f0(mbps)} Mbps, por encima de ${LINK_1G_MAX_MBPS} Mbps (CRÍTICO): reduzca canales, muestreo o bits.` }];
      if (mbps > LINK_100M_MAX_MBPS) return [{ message: `Red de audio: ${f0(mbps)} Mbps: requiere gigabit (más de ${LINK_100M_MAX_MBPS} Mbps).` }];
      return [];
    }
  },
  {
    id: 'snake-length', title: 'Distancia FOH superior al límite del transporte', kind: 'range', severity: 'warning',
    description: 'Cobre analógico: pérdida de HF a más de 100 m. CAT6 digital: por encima de 90 m excede el límite de Ethernet (crítico).',
    paths: ['fohConfig.snakeType', 'fohDistance'],
    reference: 'constants.ts SNAKE_LIMITS; index.ts generateLogisticsReport.',
    check: (s) => {
      const d = num(s.fohDistance);
      if (d === undefined) return [];
      if (s.fohConfig?.snakeType === 'analog_copper' && d > SNAKE_ANALOG_MAX_M) return [{ message: `Manguera analógica de ${f0(d)} m: pérdida de HF (límite ${SNAKE_ANALOG_MAX_M} m).` }];
      if (s.fohConfig?.snakeType === 'digital_cat6' && d > SNAKE_CAT6_MAX_M) return [{ severity: 'error', message: `CAT6 de ${f0(d)} m: excede el límite de ${SNAKE_CAT6_MAX_M} m de Ethernet.` }];
      return [];
    }
  },
  {
    id: 'processor-outputs', title: 'Salidas del procesador insuficientes', kind: 'compatibility', severity: 'error',
    description: 'El motor cuenta las salidas necesarias (PA, subs, torres y fills) y las compara con las del procesador elegido; si el modelo no está en su tabla supone 4 entradas y 4 salidas.',
    paths: ['fohConfig.driveProcessor', 'towers[].count', 'frontFill.enabled', 'outFill.enabled', 'stageLayout'],
    reference: 'index.ts generateLogisticsReport (matrixOutputsNeeded); DRIVE_PROCESSOR_CAPS en constants.ts.',
    check: (s, ctx) => {
      const cat = catalogOf(ctx, 'processors');
      if (!cat) return [];
      const name = s.fohConfig?.driveProcessor || 'Lake LM44';
      const entry = cat.entries.find((e) => e.id === name);
      const outputs = num(entry?.specs.outputs) ?? 4;
      let needed = (s.stageLayout === 'proscenium' ? (s.mainPASetup === 'stereo' ? 2 : 1) : layoutMultiplier(s.stageLayout)) + 1 + arr(s.towers).length;
      if (s.frontFill?.enabled) needed += 1;
      if (s.outFill?.enabled) needed += 2;
      const out: Hit[] = [];
      if (!entry) out.push({ severity: 'warning', message: `El procesador «${name}» no está en la tabla del motor: se suponen 4 entradas y 4 salidas.` });
      if (needed > outputs) out.push({ message: `Se necesitan ${needed} salidas de matriz y ${name} tiene ${outputs}.` });
      return out;
    }
  },
  {
    id: 'console-redundancy-ignored', title: 'Redundancia de consola o de red no modelada', kind: 'engine-limit', severity: 'info',
    description: 'El motor no incorpora una segunda consola ni una red redundante: la lista de materiales cuenta 1 consola y la red no duplica equipos ni ancho de banda.',
    paths: ['fohConfig.consoleQuantity', 'fohConfig.consoleMode', 'networkConfig.redundancy'],
    reference: 'index.ts generateBillOfMaterials (consola: cantidad 1); networkConfig.redundancy no se lee.',
    check: (s) => {
      const out: string[] = [];
      if ((num(s.fohConfig?.consoleQuantity) ?? 1) > 1) out.push(`${s.fohConfig.consoleQuantity} consolas`);
      if (s.fohConfig?.consoleMode === 'Main + Backup') out.push('modo Main + Backup');
      if (s.networkConfig?.redundancy === true) out.push('red redundante');
      return out.length ? [{ message: `Configuración redundante (${out.join(', ')}) que el motor no refleja en materiales ni consumo: solo aparece en el PDF.` }] : [];
    }
  },

  // ===== Equipos y catálogo =====
  {
    id: 'speaker-model-not-found', title: 'Modelo de equipo que no está en el catálogo', kind: 'compatibility', severity: 'error',
    description: 'Si un modelo no existe en el catálogo, el motor usa valores genéricos (140/135/130/138 dB y pesos inventados) y los resultados no son fiables. Si el nombre corresponde a otra categoría (un subwoofer como PA) se usa igualmente.',
    paths: ['paModel', 'subModel', 'frontFill.model', 'outFill.model', 'towers[].model', 'monitorConfig.wedges.model', 'monitorConfig.sidefills.model'],
    reference: 'constants.ts collectSpeakerModelWarnings y findSpeakerModel.',
    check: (s, ctx) => {
      if (!catalogOf(ctx, 'speakers.top')) return [];
      const out: Hit[] = [];
      const check = (label: string, path: string, raw: unknown, want: 'top' | 'sub' | 'monitor', fallback: string) => {
        const ids: CatalogId[] = want === 'monitor' ? ['monitors.wedge'] : want === 'sub' ? ['speakers.sub', 'speakers.top'] : ['speakers.top', 'speakers.sub'];
        const m = resolveModel(ctx, raw, ids);
        if (!m) { out.push({ paths: [path], message: `${label} «${String(raw ?? '')}» no está en el catálogo: ${fallback}. Elija un modelo de la lista.` }); return; }
        if (want === 'top' && m.catalog === 'speakers.sub') out.push({ paths: [path], severity: 'warning', message: `${label} «${m.entry.name}» es un subwoofer; el motor lo usaría como altavoz de línea.` });
        if (want === 'sub' && m.catalog === 'speakers.top') out.push({ paths: [path], severity: 'warning', message: `${label} «${m.entry.name}» no es un subwoofer; el motor lo usaría como sub.` });
        if (m.how === 'alias') out.push({ paths: [path], severity: 'warning', message: `${label} «${String(raw)}» se calcula como ${m.entry.id} por alias (datos aproximados).` });
      };
      check('PA principal', 'paModel', s.paModel, 'top', 'se usa un genérico de 140 dB y 50 kg por caja');
      if (hasSubs(s)) check('Subwoofer', 'subModel', s.subModel, 'sub', 'se usa un genérico de 135 dB y 60 kg por caja');
      if (s.frontFill?.enabled) check('Frontfill', 'frontFill.model', s.frontFill.model, 'top', 'se usan valores genéricos (130 dB, 20 kg)');
      if (s.outFill?.enabled) check('Outfill', 'outFill.model', s.outFill.model, 'top', 'se usan valores genéricos (138 dB, 30 kg)');
      arr<S>(s.towers).forEach((t, i) => check(`Torre «${t?.id ?? i + 1}»`, `towers[${i}].model`, t?.model, 'top', 'se usan valores genéricos y la torre queda fuera del mapa de cobertura'));
      if (s.monitorConfig?.wedges?.enabled) check('Monitores de piso', 'monitorConfig.wedges.model', s.monitorConfig.wedges.model, 'monitor', 'se usa un peso genérico de 25 kg');
      if (s.monitorConfig?.sidefills?.enabled) check('Sidefills', 'monitorConfig.sidefills.model', s.monitorConfig.sidefills.model, 'monitor', 'se usa un peso genérico de 30 kg');
      return out;
    }
  },

  // ===== Datos del proyecto que no se pueden representar =====
  {
    id: 'units-feet-in-project', title: 'Unidades en pies en el proyecto', kind: 'consistency', severity: 'warning',
    description: 'La interfaz etiqueta las distancias de las torres en metros. Si el proyecto guarda alguna en pies, el número mostrado no coincide con la unidad real (el motor sí convierte).',
    paths: ['distanceUnit', 'towers[].distanceUnit'],
    reference: 'units.ts normalizeTowerDistances; ConfigurationView.tsx («Dist. (m)»).',
    check: (s) => {
      const ft = arr<S>(s.towers).map((t, i) => ({ t, i })).filter((x) => x.t?.distanceUnit === 'ft');
      const out: Hit[] = [];
      if (ft.length) out.push({ paths: ft.map((x) => `towers[${x.i}].distanceUnit`), message: `${ft.length} torre(s) con la distancia en pies mientras la pantalla las rotula en metros. Conviértalas a metros.` });
      if (s.distanceUnit === 'ft') out.push({ severity: 'info', paths: ['distanceUnit'], message: 'La unidad de distancia global del proyecto es «ft»; la interfaz trabaja siempre en metros.' });
      return out;
    }
  },
  {
    id: 'layout-ignores-mainpa-setup', title: 'Estéreo/mono ignorado por el layout', kind: 'dependency', severity: 'info',
    description: 'Solo el layout «Proscenium» usa «Configuración» (estéreo/mono) en la simulación; los demás fijan por sí mismos el número de arrays (la lista de materiales sí lee el valor).',
    paths: ['stageLayout', 'mainPASetup'],
    reference: 'systemEngine.ts (mainArraysCount).',
    check: (s) => (s.stageLayout && s.stageLayout !== 'proscenium' ? [{ message: `Con el layout «${s.stageLayout}» el motor usa ${layoutMultiplier(s.stageLayout)} arrays y la «Configuración» estéreo/mono solo cambia la lista de materiales, no la simulación.` }] : [])
  },
  {
    id: 'multizone-orientation', title: 'Layouts multizona sin orientación por zona', kind: 'engine-limit', severity: 'info',
    description: 'En arena 360°, circular, thrust y traverse el motor calcula todos los arrays mirando hacia +y; la cobertura por zona no es representativa.',
    paths: ['stageLayout'],
    reference: 'splEngine.ts (cabecera: «los hangs multizona miran todos hacia +y»).',
    check: (s) => (s.stageLayout && s.stageLayout !== 'proscenium' ? [{ message: 'En este layout los arrays se calculan todos hacia el mismo lado (+y): el mapa y el nivel por zona no representan la cobertura real en 360°.' }] : [])
  },
  {
    id: 'fixed-geometry-assumptions', title: 'Geometría supuesta por el motor para fills, torres y subs', kind: 'engine-limit', severity: 'info',
    description: 'El proyecto no guarda la posición real de frontfills, outfills, torres (inclinación) ni subs: el motor aplica geometrías fijas.',
    paths: ['frontFill.enabled', 'outFill.enabled', 'towers[].boxCount', 'subBoxCount'],
    reference: 'splEngine.ts buildSystemSources; subArrayLayout.ts (paso 1.5 m); systemEngine.ts (outfills).',
    check: (s) => {
      const out: string[] = [];
      if (s.frontFill?.enabled) out.push('frontfills en línea a 1 m del escenario y 0.5 m de altura');
      if (s.outFill?.enabled) out.push('outfills a ±(ancho/2 + 2 m) y 0.8 × la altura del PA, sin retardo ni trim propios');
      if (arr(s.towers).length) out.push('torres como columnas rectas sin inclinación');
      if (hasSubs(s)) out.push('subs en un bloque centrado con paso fijo de 1.5 m');
      return out.length ? [{ message: `Suposiciones del motor: ${out.join('; ')}.` }] : [];
    }
  },
  {
    id: 'monitors-not-in-acoustics', title: 'Monitores fuera del cálculo acústico', kind: 'engine-limit', severity: 'info',
    description: 'Pisos, sidefills e IEMs solo cuentan en peso, amplificadores, patch, lista de materiales y PDF; no entran en ningún nivel, cobertura ni STI.',
    paths: ['monitorConfig.wedges.enabled', 'monitorConfig.sidefills.enabled', 'monitorConfig.iems.enabled'],
    check: (s) => {
      const m = s.monitorConfig;
      return m?.wedges?.enabled || m?.sidefills?.enabled || m?.iems?.enabled ? [{ message: 'Los monitores configurados no influyen en el nivel, la cobertura ni la inteligibilidad calculados.' }] : [];
    }
  },
  {
    id: 'sidefill-odd-count', title: 'Sidefills con número impar de cajas', kind: 'consistency', severity: 'warning',
    description: 'Las cajas totales se reparten entre izquierda y derecha; con un número impar el patch deja una caja sin asignar.',
    paths: ['monitorConfig.sidefills.count'],
    reference: 'index.ts generatePatchList (count / 2).',
    check: (s) => {
      const c = num(s.monitorConfig?.sidefills?.count);
      return s.monitorConfig?.sidefills?.enabled && c !== undefined && c % 2 !== 0 ? [{ message: `Sidefills: ${f0(c)} cajas no se pueden repartir por igual entre izquierda y derecha; el patch dejaría ${f0(c % 2 === 0 ? 0 : 1)} caja sin asignar.` }] : [];
    }
  }
];

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

/** Descripción de las reglas sin la función `check` (la que va al inventario). */
export const ruleSpecs = (): RuleSpec[] =>
  RULES.map(({ id, title, description, severity, kind, paths, reference }) => ({ id, title, description, severity, kind, paths, ...(reference ? { reference } : {}) }));

/** Ejecuta todas las reglas sobre un estado. Una regla que falle con datos malformados se omite. */
export const runRules = (state: S, ctx: RuleContext = {}): Issue[] => {
  const out: Issue[] = [];
  for (const rule of RULES) {
    let hits: Hit[] = [];
    try {
      hits = rule.check(state ?? {}, ctx);
    } catch {
      continue;
    }
    for (const h of hits) {
      out.push({
        ruleId: rule.id,
        severity: h.severity ?? rule.severity,
        paths: h.paths ?? rule.paths,
        message: h.message,
        ...(h.suggestion ? { suggestion: h.suggestion } : {})
      });
    }
  }
  return out;
};
