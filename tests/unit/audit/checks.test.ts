import { describe, it, expect } from 'vitest';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { runCoherenceChecks } from '../../../lib/audit/checks';
import { collectFindings, countBySeverity, engineSummary } from '../../../lib/audit/findings';
import type { AppState } from '../../../types';

describe('pruebas de coherencia del motor (proyecto de referencia)', () => {
  const result = runSystemSimulation(REFERENCE_STATE);
  const checks = runCoherenceChecks(REFERENCE_STATE, result);

  it('todas superan su criterio con el motor actual', () => {
    expect(checks.length).toBeGreaterThanOrEqual(6);
    for (const c of checks) expect(c.pass, `${c.id}: esperado ${c.expected}, obtenido ${c.obtained}`).toBe(true);
  });

  it('detectan una salida incoherente (poder de detección)', () => {
    const broken = {
      ...result,
      soundSpeed: result.soundSpeed + 10,
      towers: result.towers.map((t, i) => (i === 1 ? { ...t, slantDistanceMeters: t.slantDistanceMeters * 1.1 } : t)),
      logistics: { ...result.logistics, riggingAnalysis: { ...result.logistics.riggingAnalysis, loadPerPoint: result.logistics.riggingAnalysis.loadPerPoint + 50 } },
    };
    const failed = runCoherenceChecks(REFERENCE_STATE, broken).filter((c) => c.pass === false).map((c) => c.id);
    expect(failed).toContain('sound_speed');
    expect(failed.some((id) => id.startsWith('tower_slant'))).toBe(true);
    expect(failed).toContain('rigging_load');
  });

  it('velocidad del sonido: la humedad no genera un falso fallo (40 °C y 95 % de humedad, +4 m/s sobre el aire seco)', () => {
    const hot = { ...REFERENCE_STATE, temperature: 40, showtimeTemperature: 40, humidity: 95 } as AppState;
    const c = runCoherenceChecks(hot, runSystemSimulation(hot)).find((x) => x.id === 'sound_speed')!;
    expect(c.pass, `esperado ${c.expected}, obtenido ${c.obtained}`).toBe(true);
    // Una referencia de aire seco habría fallado aquí: demuestra que la comprobación vieja era el error.
    const dry = 331.3 * Math.sqrt(1 + 40 / 273.15);
    expect(Math.abs(Number(c.obtained) - dry)).toBeGreaterThan(3);
  });

  it('velocidad del sonido a gran altitud (3.500 m, −5 °C) coherente con la mezcla de gases ideales', () => {
    const alt = { ...REFERENCE_STATE, altitude: 3500, temperature: -5, showtimeTemperature: -5, humidity: 30 } as AppState;
    const c = runCoherenceChecks(alt, runSystemSimulation(alt)).find((x) => x.id === 'sound_speed')!;
    expect(c.pass, `esperado ${c.expected}, obtenido ${c.obtained}`).toBe(true);
  });

  it('torres en pies: la distancia oblicua usa metros', () => {
    const st = { ...REFERENCE_STATE, towers: [{ ...REFERENCE_STATE.towers[0], distance: 100, distanceUnit: 'ft' as const }] } as AppState;
    const r = runSystemSimulation(st);
    const c = runCoherenceChecks(st, r).find((x) => x.id.startsWith('tower_slant'))!;
    expect(c.pass).toBe(true);
  });

  it('con viento y exterior la llegada sub↔main es no concluyente, no aprobada', () => {
    const st = { ...REFERENCE_STATE, windSpeed: 6, venueType: 'outdoor' } as AppState;
    const c = runCoherenceChecks(st, runSystemSimulation(st)).find((x) => x.id === 'sub_main_arrival')!;
    expect(c.pass).toBeNull();
    expect(c.reference).toBe('none');
  });
});

describe('recopilación de hallazgos', () => {
  it('ordena por gravedad y traduce lo que ya detecta el motor', () => {
    const st = { ...REFERENCE_STATE, riggingCapPerPoint: 300 } as AppState;
    const result = runSystemSimulation(st);
    const list = collectFindings({ result, issues: [{ ruleId: 'x', severity: 'warning', paths: ['paBoxCount'], message: 'Aviso de prueba' }] });
    const sev = list.map((f) => f.severity);
    expect(sev).toEqual([...sev].sort((a, b) => ['critical', 'warning', 'recommendation', 'info'].indexOf(a) - ['critical', 'warning', 'recommendation', 'info'].indexOf(b)));
    expect(list.some((f) => f.severity === 'critical' && /Rigging/.test(f.title))).toBe(true);
    expect(countBySeverity(list).critical).toBeGreaterThan(0);
  });

  it('un fallo de coherencia es un posible defecto; sin referencia es no concluyente', () => {
    const list = collectFindings({
      checks: [
        { id: 'a', title: 'A', criterion: 'c', expected: 1, obtained: 2, pass: false, reference: 'r' },
        { id: 'b', title: 'B', criterion: 'c', expected: 1, obtained: 1, pass: null, reference: 'none' },
        { id: 'c', title: 'C', criterion: 'c', expected: 1, obtained: 1, pass: true, reference: 'r' },
      ],
    });
    expect(list.map((f) => [f.class, f.severity])).toEqual([['defect', 'critical'], ['engine_limit', 'info']]);
  });

  it('el resumen del motor es escalar y estable', () => {
    const s = engineSummary(runSystemSimulation(REFERENCE_STATE));
    for (const v of Object.values(s)) expect(['number', 'string', 'boolean', 'object']).toContain(typeof v);
    expect(s.riggingLoadPerPointKg).toBe(484);
    expect(engineSummary(null)).toEqual({});
  });

  it('el mismo aviso recibido por dos vías se muestra una vez, con su mayor gravedad', () => {
    const result = runSystemSimulation(REFERENCE_STATE);
    const w = 'VARIACIÓN EXCESIVA @ 16000Hz: 33.0dB de diferencia';
    const f = collectFindings({
      result: { ...result, acousticAnalysis: { ...result.acousticAnalysis, structuralWarnings: [w] } } as typeof result,
      unified: { warnings: [{ severity: 'critical', message: w }], recommendations: [] } as never,
    });
    const same = f.filter((x) => x.title === w);
    expect(same).toHaveLength(1);
    expect(same[0].severity).toBe('critical');
  });
});
