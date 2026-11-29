/**
 * Reglas deterministas: cada una se dispara con un estado malo y no con uno bueno; el estado por defecto no dispara
 * errores; las constantes duplicadas coinciden con el motor y las estimaciones concuerdan con los resultados del motor.
 */
import { describe, it, expect } from 'vitest';
import { RULES, runRules, ruleSpecs, normalizeModelKey, MODEL_ALIASES } from '../../../shared/schema/rules';
import * as R from '../../../shared/schema/rules';
import { buildInventory } from '../../../shared/schema/inventory';
import { getParamSpec, validateValue, setByPath } from '../../../shared/schema/validate';
import type { Issue } from '../../../shared/schema/types';
import type { AppState } from '../../../types';
import { DEFAULT_STATE } from '../../../lib/defaultState';
import { SPEAKER_MODEL_ALIASES, SNAKE_LIMITS, DIGITAL_AUDIO, CABLE_RESISTANCE_OHMS_PER_M, AMP_DAMPING_FACTOR, SAFETY_CONSTANTS, normalizeSpeakerKey } from '../../../constants';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { HAAS_FUSION_WINDOW_MS } from '../../../utils/physics/alignment';
import { SUB_SPECTRUM_RANGE_HZ, DEFAULT_CREST_FACTOR_DB } from '../../../utils/physics/splEngine';
import { computeLineArrayChain } from '../../../utils/physics/arrayGeometry';
import { aWeightingDb, thirdOctaveBandCentres } from '../../../utils/physics/thirdOctave';
import { HALF_SPACE_GAIN_DB } from '../../../utils/physics/subwoofer/subwooferPhysics';
import { TOP_SPECTRUM_RANGE_HZ } from '../../../utils/physics/splEngine';

const inv = buildInventory();
const ctx = { catalogs: inv.catalogs };
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));

type S = Record<string, any>;

/** Proyecto razonable: sin avisos ni errores (solo quedan las notas informativas de límites del motor). */
const GOOD = ((): S => {
  const s: S = clone(DEFAULT_STATE);
  s.targetDistance = 40;
  s.towers[0].height = 3;
  s.powerGroundCheck = true;
  s.speakerCableGauge = 4;
  s.amplifierBrand = 'd&b audiotechnik';
  s.amplifierModel = 'D80';
  s.splayAngles = '1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 7';
  s.networkConfig.redundancy = false;
  return s;
})();

const ids = (issues: Issue[]) => new Set(issues.map((i) => i.ruleId));
const fires = (state: S, ruleId: string) => runRules(state, ctx).filter((i) => i.ruleId === ruleId);
const mutate = (fn: (s: S) => void, base: S = GOOD): S => { const s = clone(base); fn(s); return s; };

/** Un caso por regla: `bad` debe dispararla; `good` (opcional) deja un estado en el que no se dispara. */
interface Case { bad: (s: S) => void; good?: (s: S) => void; contains?: string }

const CASES: Record<string, Case> = {
  'invalid-number': { bad: (s) => { s.paHeight = NaN; }, contains: 'paHeight' },
  'splay-count-mismatch': { bad: (s) => { s.splayAngles = '1, 2, 3'; }, contains: '3 ángulos' },
  'splay-over-wst-limit': { bad: (s) => { s.splayAngles = '1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 12'; }, contains: '12°' },
  'splay-empty': { bad: (s) => { s.splayAngles = ''; } },
  'pa-height-below-ear': { bad: (s) => { s.paHeight = 1.5; } },
  'pa-array-below-ground': { bad: (s) => { s.paHeight = 2; s.paBoxCount = 24; s.splayAngles = ''; } },
  'tower-nonpositive-distance': { bad: (s) => { s.towers[0].distance = 0; } },
  'tower-boxcount-invalid': { bad: (s) => { s.towers[0].boxCount = NaN; } },
  'tower-without-boxes': { bad: (s) => { s.towers[0].boxCount = 0; } },
  'tower-underground': { bad: (s) => { s.towers[0].height = 0; }, contains: 'bajo el suelo' },
  'tower-beyond-room': { bad: (s) => { s.venueType = 'indoor'; s.towers[0].distance = 50; }, good: (s) => { s.venueType = 'indoor'; s.towers[0].distance = 20; } },
  'foh-beyond-target': { bad: (s) => { s.fohDistance = 40; s.targetDistance = 30; }, good: (s) => { s.fohDistance = 30; s.targetDistance = 30; } },
  'foh-distance-range': { bad: (s) => { s.fohDistance = 10; }, contains: 'demasiado cerca' },
  'precedence-outside-haas': { bad: (s) => { s.precedenceMs = 2; }, good: (s) => { s.precedenceMs = 5; } },
  'thermal-drift': { bad: (s) => { s.temperature = 20; s.showtimeTemperature = 30; }, good: (s) => { s.temperature = 20; s.showtimeTemperature = 20.1; } },
  'sub-distance-beyond-target': { bad: (s) => { s.subDistance = 45; } },
  'sub-distance-negative': { bad: (s) => { s.subDistance = -3; } },
  'crossover-outside-sub-band': { bad: (s) => { s.crossoverFreq = 150; }, good: (s) => { s.crossoverFreq = 100; } },
  'cardioid-needs-three-subs': { bad: (s) => { s.subArrayMode = 'cardioid'; s.subBoxCount = 2; }, good: (s) => { s.subArrayMode = 'cardioid'; s.subBoxCount = 3; } },
  'end-fire-needs-two-subs': { bad: (s) => { s.subArrayMode = 'end-fire'; s.subBoxCount = 1; }, good: (s) => { s.subArrayMode = 'end-fire'; s.subBoxCount = 2; } },
  'sub-mode-without-subs': { bad: (s) => { s.subArrayMode = 'cardioid'; s.subBoxCount = 0; } },
  'indoor-omni-subs': { bad: (s) => { s.venueType = 'indoor'; s.subArrayMode = 'omni'; }, good: (s) => { s.venueType = 'indoor'; s.subArrayMode = 'cardioid'; } },
  'indoor-without-room': { bad: (s) => { s.venueType = 'indoor'; delete s.roomDimensions; }, good: (s) => { s.venueType = 'indoor'; } },
  'room-height-vs-array': { bad: (s) => { s.venueType = 'indoor'; s.roomDimensions.height = 5; }, good: (s) => { s.venueType = 'indoor'; s.roomDimensions.height = 10; } },
  'listener-beyond-room': { bad: (s) => { s.venueType = 'indoor'; s.targetDistance = 45; }, good: (s) => { s.venueType = 'indoor'; s.targetDistance = 25; s.fohDistance = 25; } },
  'stage-wider-than-room': { bad: (s) => { s.venueType = 'indoor'; s.roomDimensions.width = 8; }, good: (s) => { s.venueType = 'indoor'; } },
  'field-rt60-ignored': { bad: (s) => { s.venueType = 'indoor'; s.roomDimensions.useFieldMeasuredRT60 = true; s.roomDimensions.fieldRT60 = 0; }, good: (s) => { s.venueType = 'indoor'; s.roomDimensions.useFieldMeasuredRT60 = true; s.roomDimensions.fieldRT60 = 1.4; } },
  'semi-outdoor-no-room-model': { bad: (s) => { s.venueType = 'semi-outdoor'; } },
  'wind-structural': { bad: (s) => { s.windSpeed = 12; }, good: (s) => { s.windSpeed = 8; } },
  'wind-acoustic-refraction': { bad: (s) => { s.windSpeed = 7; s.windDirection = 180; }, good: (s) => { s.windSpeed = 7; s.windDirection = 0; } },
  'wind-ignored-indoor': { bad: (s) => { s.venueType = 'indoor'; s.windSpeed = 5; }, good: (s) => { s.venueType = 'indoor'; s.windSpeed = 0; } },
  'wind-api-gust-at-10m': { bad: (s) => { s.windSpeed = 4; s.windGustMs = 0; } },
  'humidity-low': { bad: (s) => { s.humidity = 20; }, good: (s) => { s.humidity = 30; } },
  'speed-of-sound-extrapolated': { bad: (s) => { s.temperature = 40; s.showtimeTemperature = 40; }, good: (s) => { s.temperature = 30; s.showtimeTemperature = 30; } },
  'target-spl-hearing-risk': { bad: (s) => { s.targetSPL = 110; }, good: (s) => { s.targetSPL = 108; } },
  'target-spl-unreachable': { bad: (s) => { s.paModel = 'L-Acoustics Kiva II (SPL 138)'; s.paBoxCount = 2; s.splayAngles = ''; s.towers = []; s.subBoxCount = 0; s.targetSPL = 120; } },
  'pa-box-count-extreme': { bad: (s) => { s.paBoxCount = 20; s.splayAngles = ''; }, good: (s) => { s.paBoxCount = 16; s.splayAngles = ''; } },
  'rigging-one-motor-heavy': { bad: (s) => { s.riggingPointsPerArray = 1; s.riggingCapPerPoint = 5000; } },
  'rigging-capacity-estimate': { bad: (s) => { s.riggingCapPerPoint = 400; }, good: (s) => { s.riggingCapPerPoint = 2000; } },
  'bumper-points-ignored': { bad: (s) => { s.bumperPickPointsM = { front: 0.5, rear: 0.2 }; }, good: (s) => { s.bumperPickPointsM = { front: 0.2, rear: 0.6 }; } },
  'bridle-geometry': { bad: (s) => { s.bridleConfig = { enabled: true, beamSpan: 4, legLength: 1, safetyFactor: 5, dynamicFactor: 1.25 }; }, good: (s) => { s.bridleConfig = { enabled: true, beamSpan: 2, legLength: 3, safetyFactor: 5, dynamicFactor: 1.25 }; } },
  'power-ground-unverified': { bad: (s) => { s.powerGroundCheck = false; } },
  'voltage-208-ambiguous': { bad: (s) => { s.powerVoltage = 208; } },
  'cable-damping-factor': { bad: (s) => { s.speakerCableGauge = 12; s.cableLengthMeters = 20; }, good: (s) => { s.speakerCableGauge = 8; s.cableLengthMeters = 10; } },
  'third-harmonic-ignored-single': { bad: (s) => { s.powerPhase = 'single'; s.thirdHarmonicPct = 20; }, good: (s) => { s.powerPhase = 'single'; delete s.thirdHarmonicPct; } },
  'third-harmonic-neutral-governs': { bad: (s) => { s.thirdHarmonicPct = 40; }, good: (s) => { s.thirdHarmonicPct = 33; } },
  'amp-model-brand-mismatch': { bad: (s) => { s.amplifierBrand = 'Crown'; s.amplifierModel = 'D80'; } },
  'amp-duty-without-model': { bad: (s) => { s.amplifierBrand = null; s.amplifierModel = null; s.ampDutyProfile = 'heavy'; }, good: (s) => { s.ampDutyProfile = 'heavy'; } },
  'generic-amp-estimate': { bad: (s) => { s.amplifierBrand = null; s.amplifierModel = null; } },
  'network-bandwidth': { bad: (s) => { s.networkConfig.channelCount = 1000; }, good: (s) => { s.networkConfig.channelCount = 64; } },
  'snake-length': { bad: (s) => { s.fohConfig.snakeType = 'analog_copper'; s.fohDistance = 120; s.targetDistance = 120; }, good: (s) => { s.fohConfig.snakeType = 'digital_fiber'; s.fohDistance = 120; s.targetDistance = 120; } },
  'processor-outputs': { bad: (s) => { s.towers.push({ ...s.towers[0], id: 'Delay 2' }, { ...s.towers[0], id: 'Delay 3' }); }, good: (s) => { s.fohConfig.driveProcessor = 'Lake LM26'; } },
  'console-redundancy-ignored': { bad: (s) => { s.fohConfig.consoleQuantity = 2; } },
  'speaker-model-not-found': { bad: (s) => { s.paModel = 'Inexistente X1'; }, contains: 'Inexistente X1' },
  'units-feet-in-project': { bad: (s) => { s.towers[0].distanceUnit = 'ft'; } },
  'layout-ignores-mainpa-setup': { bad: (s) => { s.stageLayout = 'thrust'; } },
  'multizone-orientation': { bad: (s) => { s.stageLayout = 'arena_360'; } },
  'fixed-geometry-assumptions': { bad: (s) => { s.frontFill.enabled = true; }, good: (s) => { s.towers = []; s.subBoxCount = 0; } },
  'monitors-not-in-acoustics': { bad: (s) => { s.monitorConfig.wedges.enabled = true; } },
  'sidefill-odd-count': { bad: (s) => { s.monitorConfig.sidefills.enabled = true; s.monitorConfig.sidefills.count = 5; }, good: (s) => { s.monitorConfig.sidefills.enabled = true; s.monitorConfig.sidefills.count = 6; } }
};

describe('Reglas deterministas', () => {
  it('hay al menos 25 reglas con ids únicos y descripción completa', () => {
    expect(RULES.length).toBeGreaterThanOrEqual(25);
    expect(new Set(RULES.map((r) => r.id)).size).toBe(RULES.length);
    for (const r of RULES) {
      expect(r.title.length, r.id).toBeGreaterThan(5);
      expect(r.description.length, r.id).toBeGreaterThan(20);
      expect(r.paths.length, r.id).toBeGreaterThan(0);
      expect(['error', 'warning', 'info']).toContain(r.severity);
      expect(['range', 'dependency', 'compatibility', 'consistency', 'engine-limit']).toContain(r.kind);
    }
    expect(RULES.filter((r) => r.kind === 'engine-limit').length).toBeGreaterThanOrEqual(6);
  });

  it('ruleSpecs() no incluye la función check y coincide con el inventario', () => {
    const specs = ruleSpecs();
    expect(specs).toHaveLength(RULES.length);
    expect(specs.every((s) => !('check' in s))).toBe(true);
    expect(inv.rules).toEqual(specs);
  });

  it('las rutas de cada regla existen en el registro de parámetros', () => {
    const paths = new Set(inv.params.map((p) => p.path));
    const bad: string[] = [];
    for (const r of RULES) for (const p of r.paths) if (!paths.has(p)) bad.push(`${r.id}: ${p}`);
    expect(bad).toEqual([]);
  });

  it('(d) el estado por defecto completo no dispara reglas de severidad error', () => {
    const errors = runRules(DEFAULT_STATE as any, ctx).filter((i) => i.severity === 'error');
    expect(errors, errors.map((e) => e.message).join('\n')).toEqual([]);
  });

  it('el estado por defecto sí avisa de sus incoherencias reales (FOH, cable, tierra)', () => {
    const got = ids(runRules(DEFAULT_STATE as any, ctx));
    for (const id of ['foh-beyond-target', 'cable-damping-factor', 'power-ground-unverified']) expect(got.has(id), id).toBe(true);
  });

  it('H-02 (2026-11-29): la torre por defecto ya no queda bajo el suelo, pero un proyecto antiguo con altura 0 sigue avisándolo', () => {
    expect(ids(runRules(DEFAULT_STATE as any, ctx)).has('tower-underground')).toBe(false);
    expect(DEFAULT_STATE.towers[0].height).toBe(DEFAULT_STATE.paHeight);
    const legacy = { ...DEFAULT_STATE, towers: [{ ...DEFAULT_STATE.towers[0], height: 0 }] };
    expect(ids(runRules(legacy as any, ctx)).has('tower-underground')).toBe(true);
  });

  it('el proyecto de referencia GOOD no dispara avisos ni errores (solo notas informativas)', () => {
    const noisy = runRules(GOOD, ctx).filter((i) => i.severity !== 'info');
    expect(noisy, noisy.map((i) => `${i.ruleId}: ${i.message}`).join('\n')).toEqual([]);
  });

  it('(e) hay un caso de prueba para cada regla', () => {
    expect(Object.keys(CASES).sort()).toEqual(RULES.map((r) => r.id).sort());
  });

  describe.each(Object.entries(CASES))('regla %s', (id, c) => {
    it('se dispara con un estado malo', () => {
      const hits = fires(mutate(c.bad), id);
      expect(hits.length, `la regla ${id} no se disparó`).toBeGreaterThan(0);
      if (c.contains) expect(hits.some((h) => h.message.includes(c.contains!)), `${c.contains} en ${hits.map((h) => h.message).join(' | ')}`).toBe(true);
      for (const h of hits) {
        expect(h.message.length).toBeGreaterThan(15);
        expect(h.paths.length).toBeGreaterThan(0);
      }
    });

    it('no se dispara con un estado bueno', () => {
      const good = c.good ? mutate(c.good) : GOOD;
      expect(fires(good, id), `la regla ${id} se disparó con un estado bueno`).toEqual([]);
    });

    it('sus sugerencias son valores válidos del registro', () => {
      for (const h of fires(mutate(c.bad), id)) {
        for (const sug of h.suggestion ?? []) {
          const spec = getParamSpec(inv, sug.path);
          expect(spec, `${id}: ${sug.path} no existe en el registro`).toBeTruthy();
          const check = validateValue(spec!, sug.value, inv);
          expect(check.ok, `${id}: ${sug.path} = ${JSON.stringify(sug.value)} no valida`).toBe(true);
          expect(sug.why.length).toBeGreaterThan(10);
        }
      }
    });
  });

  it('aplicar la sugerencia de una regla la hace desaparecer', () => {
    for (const [id, c] of Object.entries(CASES)) {
      for (const h of fires(mutate(c.bad), id)) {
        if (!h.suggestion?.length) continue;
        let s = mutate(c.bad);
        for (const sug of h.suggestion) s = setByPath(s, sug.path, sug.value);
        expect(fires(s, id).filter((x) => x.message === h.message), `${id}: la sugerencia no resuelve el aviso`).toEqual([]);
      }
    }
  });

  it('una regla no lanza con estados malformados', () => {
    for (const bad of [{}, { towers: 'x', roomDimensions: 5 }, { monitorConfig: null, fohConfig: [], networkConfig: 3 }, { splayAngles: 7, paBoxCount: 'a' }]) {
      expect(() => runRules(bad as any, ctx)).not.toThrow();
      expect(() => runRules(bad as any)).not.toThrow();
    }
  });

  it('sin catálogos, las reglas que los necesitan se omiten sin fallar', () => {
    const sin = runRules(mutate((s) => { s.paModel = 'Inexistente X1'; }));
    expect(ids(sin).has('speaker-model-not-found')).toBe(false);
  });
});

describe('Resolución de modelos de las reglas frente a constants.ts', () => {
  it('normalizeModelKey coincide con normalizeSpeakerKey', () => {
    for (const t of ['L-Acoustics K2 (SPL 147)', 'd&b audiotechnik GSL8', 'Meyer Sound LEO-M', 'JBL Professional VTX A12 (SPL 146)', 'K-array Mugello-KH2']) {
      expect(normalizeModelKey(t)).toBe(normalizeSpeakerKey(t));
    }
  });

  it('los alias duplicados coinciden con SPEAKER_MODEL_ALIASES', () => {
    expect(MODEL_ALIASES).toEqual(SPEAKER_MODEL_ALIASES);
  });

  it('un modelo antiguo por alias genera aviso y uno de sub usado como PA también', () => {
    const alias = fires(mutate((s) => { s.paModel = 'L-Acoustics Kara'; }), 'speaker-model-not-found');
    expect(alias.some((a) => a.severity === 'warning' && a.message.includes('alias'))).toBe(true);
    const sub = fires(mutate((s) => { s.paModel = inv.catalogs.find((c) => c.id === 'speakers.sub')!.entries[0].id; }), 'speaker-model-not-found');
    expect(sub.some((a) => a.message.includes('subwoofer'))).toBe(true);
  });
});

describe('Constantes duplicadas y estimaciones frente al motor', () => {
  it('umbrales y constantes coinciden con el código del motor', () => {
    expect(R.HAAS_WINDOW_MS).toEqual(HAAS_FUSION_WINDOW_MS);
    expect(R.SUB_BAND_HZ).toEqual({ min: SUB_SPECTRUM_RANGE_HZ[0], max: SUB_SPECTRUM_RANGE_HZ[1] });
    expect(R.SNAKE_ANALOG_MAX_M).toBe(SNAKE_LIMITS.ANALOG_COPPER_MAX_M);
    expect(R.SNAKE_CAT6_MAX_M).toBe(SNAKE_LIMITS.DIGITAL_CAT6_MAX_M);
    expect(R.DANTE_OVERHEAD).toBe(DIGITAL_AUDIO.DANTE_OVERHEAD);
    expect(R.AVB_OVERHEAD).toBe(DIGITAL_AUDIO.AVB_OVERHEAD);
    expect(R.CABLE_OHM_PER_M).toEqual(CABLE_RESISTANCE_OHMS_PER_M);
    expect(R.AMP_DAMPING_FACTOR).toBe(AMP_DAMPING_FACTOR);
    expect(R.BUMPER_KG.large).toBe(SAFETY_CONSTANTS.BUMPER_WEIGHT_LARGE);
    expect(R.BUMPER_KG.medium).toBe(SAFETY_CONSTANTS.BUMPER_WEIGHT_MEDIUM);
    expect(R.CABLE_KG_PER_M).toBe(SAFETY_CONSTANTS.CABLE_WEIGHT_PER_M);
    expect(DEFAULT_CREST_FACTOR_DB).toBe(12); // la regla de objetivos asume el factor de cresta del motor
  });

  it('el factor de amortiguamiento de la regla es el del motor', () => {
    for (const [gauge, len] of [[10, 20], [12, 20], [8, 50], [16, 5], [4, 100]] as const) {
      const s = clone(DEFAULT_STATE) as AppState;
      s.speakerCableGauge = gauge as AppState['speakerCableGauge'];
      s.cableLengthMeters = len;
      const engine = runSystemSimulation(s).logistics.electricalAnalysis.effectiveDampingFactor;
      const msg = runRules(s as any, ctx).find((i) => i.ruleId === 'cable-damping-factor');
      if (engine < 50) {
        expect(msg, `DF motor ${engine.toFixed(1)}`).toBeTruthy();
        expect(msg!.message).toContain(`factor de amortiguamiento ${engine.toFixed(0)}`);
        expect(msg!.severity).toBe(engine < 20 ? 'error' : 'warning');
      } else {
        expect(msg, `DF motor ${engine.toFixed(1)}`).toBeUndefined();
      }
    }
  });

  it('el ancho de banda de la regla es el del motor', () => {
    for (const [protocol, rate, bits, ch] of [['dante', 48000, 24, 64], ['avb', 96000, 32, 200], ['dante', 96000, 24, 400], ['dante', 48000, 32, 900]] as const) {
      const s = clone(DEFAULT_STATE) as AppState;
      s.networkConfig = { ...s.networkConfig, protocol, sampleRate: rate, bitDepth: bits, channelCount: ch };
      const mbps = runSystemSimulation(s).logistics.networkAnalysis.bandwidthMbps;
      const hit = runRules(s as any, ctx).find((i) => i.ruleId === 'network-bandwidth');
      if (mbps > 900) expect(hit?.severity).toBe('error');
      else if (mbps > 90) expect(hit?.severity).toBe('info');
      else expect(hit).toBeUndefined();
    }
  });

  it('las salidas de matriz que cuenta la regla son las del motor', () => {
    const cases: Partial<AppState>[] = [
      {}, { stageLayout: 'arena_360' }, { stageLayout: 'thrust', mainPASetup: 'mono' }, { mainPASetup: 'mono' },
      { frontFill: { ...DEFAULT_STATE.frontFill, enabled: true }, outFill: { ...DEFAULT_STATE.outFill, enabled: true } }
    ];
    for (const patch of cases) {
      const s = { ...clone(DEFAULT_STATE), ...patch } as AppState;
      s.fohConfig = { ...s.fohConfig, driveProcessor: 'Lake LM44' };
      const engine = runSystemSimulation(s).logistics.fohValidation;
      const hit = runRules(s as any, ctx).find((i) => i.ruleId === 'processor-outputs' && i.message.includes('salidas'));
      expect(!!hit, JSON.stringify(patch)).toBe(engine.matrixOutputsNeeded > engine.matrixOutputsAvailable);
      if (hit) expect(hit.message).toContain(`Se necesitan ${engine.matrixOutputsNeeded} salidas`);
    }
  });

  it('la carga por punto estimada concuerda con el motor sin viento', () => {
    const k2 = clone(DEFAULT_STATE) as AppState;
    const engine = runSystemSimulation(k2).logistics.riggingAnalysis;
    const cap = engine.capacityPerPoint;
    for (const factor of [0.5, 0.8, 0.95, 1.2]) {
      const s = clone(DEFAULT_STATE) as AppState;
      s.riggingCapPerPoint = Math.round(engine.loadPerPoint / factor);
      const e = runSystemSimulation(s).logistics.riggingAnalysis;
      const hit = runRules(s as any, ctx).find((i) => i.ruleId === 'rigging-capacity-estimate');
      const pct = e.safetyMargin;
      if (pct > 90) expect(hit?.severity, `${pct}%`).toBe('error');
      else if (pct > 75) expect(hit?.severity, `${pct}%`).toBe('warning');
      else expect(hit, `${pct}%`).toBeUndefined();
    }
    expect(cap).toBe(1000);
  });

  it('la cadena del array de la regla coincide con arrayGeometry y la altura de la torre con splEngine', () => {
    // pa-array-below-ground: 24 cajas K2 con la caja superior a 2 m dejan la inferior a < 0 en el motor también.
    const chain = computeLineArrayChain(24, [], 0.35, { y: 0, z: 2 });
    expect(chain.centres[23].z).toBeLessThan(0);
    const bad = mutate((s) => { s.paHeight = 2; s.paBoxCount = 24; s.splayAngles = ''; });
    expect(fires(bad, 'pa-array-below-ground').length).toBe(1);
    // Con splays fuertes la cadena es más corta en vertical: la regla debe seguir a computeLineArrayChain.
    for (const [top, n, splays] of [[4, 12, '10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10, 10'], [3, 10, '0, 0, 0, 0, 0, 0, 0, 0, 0, 0'], [5, 12, '0, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3']] as const) {
      const sp = splays.split(',').map(Number);
      const c = computeLineArrayChain(n, sp, 0.35, { y: 0, z: top });
      const engineBelow = c.centres[n - 1].z - 0.35 / 2 < 0;
      const s = mutate((st) => { st.paHeight = top; st.paBoxCount = n; st.splayAngles = splays; });
      expect(fires(s, 'pa-array-below-ground').length > 0, `top ${top} n ${n}`).toBe(engineBelow);
    }
  });
});

describe('Cota de nivel de la regla target-spl-unreachable', () => {
  it('la ponderación A y las bandas duplicadas coinciden con el motor', () => {
    for (const f of [31.5, 50, 63, 100, 250, 1000, 4000, 8000, 12500, 16000]) expect(R.aWeightDb(f)).toBeCloseTo(aWeightingDb(f), 9);
    expect(R.thirdOctaveCentres(63, 16000)).toEqual(thirdOctaveBandCentres(63, 16000));
    expect(R.thirdOctaveCentres(31.5, 100)).toEqual(thirdOctaveBandCentres(31.5, 100));
    expect(TOP_SPECTRUM_RANGE_HZ).toEqual([63, 16000]);
    expect(R.HALF_SPACE_GAIN_DB).toBeCloseTo(HALF_SPACE_GAIN_DB, 4);
    // La ponderación A media del espectro rosa de 25 bandas: 10·log10(Σ10^(A/10)) = 11.88 dB (documentado en bandHeatmap)
    expect(R.TOP_MEAN_A_DB + 10 * Math.log10(25)).toBeCloseTo(11.88, 1);
  });

  it('nunca es menor que el LEQ que entrega el motor (configuraciones aleatorias reproducibles)', () => {
    // Generador pseudoaleatorio fijo para que la prueba sea determinista.
    let seed = 20261021;
    const rnd = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const pick = <T,>(a: T[]): T => a[Math.floor(rnd() * a.length)];
    const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
    const tops = inv.catalogs.find((c) => c.id === 'speakers.top')!.entries;
    const subs = inv.catalogs.find((c) => c.id === 'speakers.sub')!.entries;
    let minSlack = Infinity, fired = 0;
    for (let k = 0; k < 40; k++) {
      const st: S = clone(GOOD);
      st.beamformingConfig.enabled = false; // acelera: no interviene en el nivel
      st.stageLayout = pick(['proscenium', 'proscenium', 'arena_360', 'thrust', 'traverse']);
      st.mainPASetup = pick(['stereo', 'mono']);
      st.paModel = pick(tops).id;
      st.paBoxCount = int(1, 24);
      st.paHeight = int(5, 15);
      st.splayAngles = rnd() < 0.3 ? '' : Array.from({ length: st.paBoxCount }, () => int(0, 6)).join(', ');
      st.subBoxCount = rnd() < 0.2 ? 0 : int(1, 32);
      st.subModel = pick(subs).id;
      st.subArrayMode = pick(['omni', 'cardioid', 'end-fire']);
      st.subDistance = int(-5, 10);
      st.targetDistance = int(8, 120);
      st.fohDistance = int(15, 60);
      st.towers = Array.from({ length: int(0, 2) }, (_, i) => ({ ...clone(GOOD.towers[0]), id: `T${i}`, model: pick(tops).id, distance: int(10, 90), boxCount: int(1, 12), count: int(1, 3), height: int(0, 8), level: pick([0, 0, 3, -3]) }));
      st.frontFill.enabled = rnd() < 0.3; st.frontFill.model = pick(tops).id; st.frontFill.count = int(2, 12);
      st.outFill.enabled = rnd() < 0.3; st.outFill.model = pick(tops).id; st.outFill.count = int(2, 12);
      st.targetSPL = 100;
      const e = runSystemSimulation(st as AppState);
      const delivered = e.acousticAnalysis.systemHeadroom + st.targetSPL;
      const bound = R.maxDeliverableLeq(st, ctx);
      expect(bound, `caso ${k}`).not.toBeNull();
      const slack = bound! - delivered;
      minSlack = Math.min(minSlack, slack);
      expect(slack, `caso ${k}: cota ${bound!.toFixed(1)} < motor ${delivered.toFixed(1)}`).toBeGreaterThan(-1e-6);
      // Si el objetivo supera la cota, el motor debe dar headroom negativo.
      const above = mutate((x) => { x.targetSPL = Math.ceil(bound! + 1); }, st);
      if (fires(above, 'target-spl-unreachable').length) { fired++; expect(delivered - above.targetSPL).toBeLessThan(0); }
    }
    expect(fired).toBe(40);
    expect(minSlack).toBeGreaterThan(0);
  }, 180000);

  it('si un modelo no está en el catálogo no se emite (no se puede acotar)', () => {
    const st = mutate((x) => { x.paModel = 'Inexistente X1'; x.targetSPL = 125; });
    expect(R.maxDeliverableLeq(st, ctx)).toBeNull();
    expect(fires(st, 'target-spl-unreachable')).toEqual([]);
  });
});


describe('viento: media para la acústica, ráfaga para el rigging (auditoría 29-nov, F2)', () => {
  const outdoor = (over: S) => { const s = clone(GOOD); s.venueType = 'outdoor'; Object.assign(s, over); return s as AppState; };

  it('wind-structural compara la RÁFAGA de diseño: media 5 m/s + ráfaga 16 m/s → error; media 5 m/s sola → nada', () => {
    const hit = fires(outdoor({ windSpeed: 5, windGustMs: 16 }), 'wind-structural');
    expect(hit).toHaveLength(1);
    expect(hit[0].severity).toBe('error');
    expect(fires(outdoor({ windSpeed: 5, windGustMs: 0 }), 'wind-structural')).toHaveLength(0);
  });

  it('wind-api-gust-at-10m: media sin ráfaga → avisa y propone ≈ 2 × la media; con ráfaga indicada y sin API → calla', () => {
    const noGust = fires(outdoor({ windSpeed: 6, windGustMs: 0 }), 'wind-api-gust-at-10m');
    expect(noGust).toHaveLength(1);
    expect(noGust[0].message).toMatch(/ninguna ráfaga de diseño/);
    expect(JSON.stringify(noGust[0].suggestion)).toContain('12');
    expect(fires(outdoor({ windSpeed: 6, windGustMs: 12, windFromBearingDeg: undefined }), 'wind-api-gust-at-10m')).toHaveLength(0);
  });

  it('wind-api-gust-at-10m: ráfaga importada de la API → aclara que es un valor de modelo a 10 m, no el máximo del evento', () => {
    const imported = fires(outdoor({ windSpeed: 6, windGustMs: 12, windFromBearingDeg: 270 }), 'wind-api-gust-at-10m');
    expect(imported).toHaveLength(1);
    expect(imported[0].message).toMatch(/valor de modelo/);
  });

  it('en interior ninguna de las dos se usa y las reglas de ráfaga callan', () => {
    const indoor = clone(GOOD) as S;
    indoor.venueType = 'indoor';
    Object.assign(indoor, { windSpeed: 6, windGustMs: 0 });
    expect(fires(indoor as AppState, 'wind-api-gust-at-10m')).toHaveLength(0);
    expect(fires(indoor as AppState, 'wind-structural')).toHaveLength(0);
  });
});
