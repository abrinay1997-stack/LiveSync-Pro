/**
 * El registro declara qué parámetros no tienen efecto en el motor y cuándo dejan de tenerlo (`usedBy`, `appliesWhen`).
 * Estas pruebas lo comprueban EJECUTANDO el motor: si alguien conecta un parámetro "inerte" al motor, o deja de leer uno
 * condicionado, la prueba falla y obliga a actualizar shared/schema/params.ts (y con él el inventario que lee la IA).
 */
import { describe, it, expect } from 'vitest';
import { PARAMS } from '../../../shared/schema/params';
import { buildInventory } from '../../../shared/schema/inventory';
import { setByPath } from '../../../shared/schema/validate';
import type { ParamSpec } from '../../../shared/schema/types';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { DEFAULT_STATE } from '../../../lib/defaultState';
import type { AppState } from '../../../types';

type S = Record<string, any>;
const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const inv = buildInventory();

/** Proyecto base: exterior, mapa de cobertura desactivado (no interviene en estas comprobaciones y acelera la prueba). */
const BASE: S = (() => {
  const s: S = clone(DEFAULT_STATE);
  s.beamformingConfig.enabled = false;
  return s;
})();

const fingerprint = (state: S): string =>
  JSON.stringify(runSystemSimulation(state as AppState), (k, v) => (k === 'computeTimeMs' ? 0 : typeof v === 'number' && !Number.isFinite(v) ? String(v) : v));

/** Cambia `path` en una copia del estado `base`. Las rutas con '[0]' se escriben tal cual. */
const withValue = (base: S, path: string, value: unknown): S => setByPath(clone(base), path, value);

const changes = (base: S, path: string, value: unknown): boolean => fingerprint(base) !== fingerprint(withValue(base, path, value));

/** Otro valor válido para un parámetro (para comprobar que cambiarlo no altera el resultado). */
const alternative = (p: ParamSpec): unknown => {
  const cur = p.default;
  switch (p.kind) {
    case 'boolean': return !cur;
    case 'enum': return (p.options ?? []).map((o) => o.value).find((v) => v !== cur);
    case 'string': return 'texto distinto';
    case 'number': case 'integer': return typeof cur === 'number' ? cur + (p.step ?? 1) * 2 : (p.min ?? 0) + 1;
    default: return undefined;
  }
};

/** Módulos que no son del motor: un parámetro que solo lo usan ellos no puede alterar CalculationResult. */
const NON_ENGINE = new Set(['pdfReport', 'dxfExport', 'visualizer3d', 'resultsView', 'configurationView', 'projectHub', 'assistantPanel']);

describe('Parámetros declarados sin efecto en el motor', () => {
  const inert = inv.params.filter((p) => p.kind !== 'object' && p.usedBy.every((m) => NON_ENGINE.has(m)) && !p.path.includes('[]'));

  it('hay una lista razonable de parámetros inertes en el registro', () => {
    const paths = inert.map((p) => p.path);
    for (const expected of ['tempAtAltitude', 'amplifierMode', 'networkConfig.redundancy', 'beamformingConfig.includeGratingLobes', 'beamformingConfig.useWebWorker', 'fohConfig.notes', 'stageAzimuthDeg', 'windFromBearingDeg', 'fohConfig.consoleMode', 'fohConfig.consoleQuantity', 'fohConfig.fohInfrastructure', 'monitorConfig.wedges.mixes', 'monitorConfig.iems.count']) {
      expect(paths, expected).toContain(expected);
    }
  });

  it.each(inert.map((p) => [p.path, p] as const))('%s no cambia ningún resultado', (path, p) => {
    const value = alternative(p) ?? (p.kind === 'number' ? 45 : undefined);
    expect(value, `sin valor alternativo para ${path}`).not.toBeUndefined();
    const base = withValue(BASE, 'monitorConfig.iems.enabled', false);
    expect(changes(base, path, value), `${path} cambia el resultado: el registro dice que no lo usa ningún módulo del motor`).toBe(false);
  }, 30000);

  it('control: un parámetro con efecto sí cambia el resultado', () => {
    expect(changes(BASE, 'paBoxCount', 8)).toBe(true);
    expect(changes(BASE, 'expectedAttendees', 5000)).toBe(true);
  });
});

describe('Parámetros que dejan de tener efecto según appliesWhen', () => {
  const indoor = withValue(BASE, 'venueType', 'indoor');
  const windy = withValue(BASE, 'windSpeed', 6);
  const withAmp = withValue(withValue(BASE, 'amplifierBrand', 'Powersoft'), 'amplifierModel', 'X8');
  const bridle = { enabled: false, beamSpan: 2, legLength: 3, safetyFactor: 5, dynamicFactor: 1.25 };

  // [parámetro, nuevo valor, estado donde NO debe aplicar, estado donde SÍ aplica (control)]
  const CASES: [string, unknown, S, S][] = [
    ['roomDimensions.length', 80, BASE, indoor],
    ['roomDimensions.width', 50, BASE, indoor],
    ['roomDimensions.height', 20, BASE, indoor],
    ['roomDimensions.wallMaterial', 'curtain', BASE, indoor],
    ['roomDimensions.ceilingMaterial', 'acoustic_tile', BASE, indoor],
    ['roomDimensions.floorMaterial', 'carpet', BASE, indoor],
    // El flag solo tiene efecto si hay un RT60 medido en campo (> 0): sin él, el motor usa el calculado.
    ['roomDimensions.useFieldMeasuredRT60', true, withValue(BASE, 'roomDimensions.fieldRT60', 1.4), withValue(indoor, 'roomDimensions.fieldRT60', 1.4)],
    ['windDirection', 180, BASE, windy],
    ['frontFill.count', 12, BASE, withValue(BASE, 'frontFill.enabled', true)],
    ['frontFill.spacing', 4, BASE, withValue(BASE, 'frontFill.enabled', true)],
    ['frontFill.model', 'RCF HDL 30-A (SPL 137)', BASE, withValue(BASE, 'frontFill.enabled', true)],
    ['outFill.count', 12, BASE, withValue(BASE, 'outFill.enabled', true)],
    ['outFill.model', 'RCF HDL 30-A (SPL 137)', BASE, withValue(BASE, 'outFill.enabled', true)],
    ['monitorConfig.wedges.count', 12, BASE, withValue(BASE, 'monitorConfig.wedges.enabled', true)],
    ['monitorConfig.wedges.model', 'Yamaha DHR12M (SPL 129)', BASE, withValue(BASE, 'monitorConfig.wedges.enabled', true)],
    ['monitorConfig.sidefills.count', 4, BASE, withValue(BASE, 'monitorConfig.sidefills.enabled', true)],
    ['monitorConfig.sidefills.model', 'Yamaha DHR12M (SPL 129)', BASE, withValue(BASE, 'monitorConfig.sidefills.enabled', true)],
    ['ampDutyProfile', 'heavy', BASE, withAmp],
    ['bumperPickPointsM', { front: 0.2, rear: 0.7 }, withValue(BASE, 'riggingPointsPerArray', 1), BASE],
    ['bridleConfig.beamSpan', 3, withValue(BASE, 'bridleConfig', bridle), withValue(BASE, 'bridleConfig', { ...bridle, enabled: true })],
    ['bridleConfig.legLength', 4, withValue(BASE, 'bridleConfig', bridle), withValue(BASE, 'bridleConfig', { ...bridle, enabled: true })],
    ['bridleConfig.safetyFactor', 10, withValue(BASE, 'bridleConfig', bridle), withValue(BASE, 'bridleConfig', { ...bridle, enabled: true })],
    ['towers[0].width', 30, withValue(BASE, 'towers[0].count', 1), BASE],
    ['beamformingConfig.gridResolution', 'high', BASE, withValue(BASE, 'beamformingConfig.enabled', true)],
    ['beamformingConfig.frequencies', [500, 1000], BASE, withValue(BASE, 'beamformingConfig.enabled', true)]
  ];

  it.each(CASES.map((c) => [c[0], c] as const))('%s: sin efecto cuando no aplica y con efecto cuando aplica', (path, [, value, off, on]) => {
    expect(changes(off, path, value), `${path} cambia el resultado aunque su condición no se cumple`).toBe(false);
    expect(changes(on, path, value), `${path} no cambia el resultado ni cuando aplica (la prueba sería vacía)`).toBe(true);
  }, 30000);

  it('cada caso corresponde a un parámetro del registro con appliesWhen', () => {
    for (const [path] of CASES) {
      // El objeto `bumperPickPointsM` se registra por hoja (`.front` / `.rear`).
      const registryPath = path === 'bumperPickPointsM' ? 'bumperPickPointsM.front' : path.replace(/\[\d+\]/g, '[]');
      const spec = PARAMS.find((p) => p.path === registryPath);
      expect(spec, path).toBeTruthy();
      if (path !== 'towers[0].width') expect(spec!.appliesWhen?.length, path).toBeGreaterThan(0);
    }
  });
});

describe('Comportamientos del motor documentados en el registro', () => {
  it('semi-outdoor: el viento se aplica pero sin avisos y sin acústica de sala', () => {
    const outdoor = runSystemSimulation(withValue(withValue(BASE, 'windSpeed', 12), 'venueType', 'outdoor') as AppState);
    const semi = runSystemSimulation(withValue(withValue(BASE, 'windSpeed', 12), 'venueType', 'semi-outdoor') as AppState);
    const windWarnings = (r: typeof outdoor) => r.acousticAnalysis.structuralWarnings.filter((w) => /PELIGRO ESTRUCTURAL|DETENER SHOW/.test(w)).length;
    expect(windWarnings(outdoor)).toBe(1);
    expect(windWarnings(semi)).toBe(0);
    expect(semi.logistics.riggingAnalysis.windLoadKg).toBe(outdoor.logistics.riggingAnalysis.windLoadKg);
    expect(semi.acousticAnalysis.rt60).toBe(0);
  });

  it('el viento cambia predictedCoherence incluso en interior (el resto del viento se ignora)', () => {
    const calm = runSystemSimulation(withValue(withValue(BASE, 'venueType', 'indoor'), 'windSpeed', 0) as AppState);
    const gale = runSystemSimulation(withValue(withValue(BASE, 'venueType', 'indoor'), 'windSpeed', 12) as AppState);
    expect(gale.acousticAnalysis.predictedCoherence).toBeLessThan(calm.acousticAnalysis.predictedCoherence);
    expect(gale.soundSpeed).toBe(calm.soundSpeed);
    expect(gale.logistics.riggingAnalysis.windLoadKg).toBe(0);
  });

  it('en monofásico el 3.er armónico solo cambia campos informativos, no el neutro ni el cable', () => {
    const single = withValue(BASE, 'powerPhase', 'single');
    const a = runSystemSimulation(single as AppState).logistics;
    const b = runSystemSimulation(withValue(single, 'thirdHarmonicPct', 40) as AppState).logistics;
    expect(b.powerAnalysis.phaseLoad.neutral).toBe(a.powerAnalysis.phaseLoad.neutral);
    expect(b.electricalDistribution.cableSpecs.mainFeeder.size).toBe(a.electricalDistribution.cableSpecs.mainFeeder.size);
    expect(b.powerAnalysis.thirdHarmonicSource).toBe('measured');
  });

  it('con 0 subs el motor sigue calculando retardo y polaridad de subs', () => {
    const none = withValue(BASE, 'subBoxCount', 0);
    expect(changes(none, 'subDistance', 5)).toBe(true);
    expect(changes(none, 'crossoverFilterType', 'BW12')).toBe(true);
  });

  it('fuera de proscenio, mainPASetup solo cambia la lista de materiales', () => {
    const thrust = withValue(BASE, 'stageLayout', 'thrust');
    const a = runSystemSimulation(thrust as AppState), b = runSystemSimulation(withValue(thrust, 'mainPASetup', 'mono') as AppState);
    expect(b.acousticAnalysis.systemHeadroom).toBe(a.acousticAnalysis.systemHeadroom);
    expect(b.logistics.amplifiers).toBe(a.logistics.amplifiers);
    expect(JSON.stringify(b.logistics.billOfMaterials)).not.toBe(JSON.stringify(a.logistics.billOfMaterials));
  });

  it('el BOM de rigging cuenta los arreglos del layout como la logística: 360° tiene el doble de motores que proscenio estéreo', () => {
    // H-07 (auditoría del inventario): antes el BOM usaba «estéreo ? 2 : 1» y 360° salía igual que proscenio.
    const motors = (layout: string) => runSystemSimulation(withValue(BASE, 'stageLayout', layout) as AppState).logistics.billOfMaterials!.rigging.find((x) => x.item === 'Motor 1 ton')!.quantity;
    expect(motors('arena_360')).toBeGreaterThan(motors('proscenium'));
  });
});
