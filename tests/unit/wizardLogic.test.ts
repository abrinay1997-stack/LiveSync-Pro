import { describe, it, expect } from 'vitest';
import { runSystemSimulation } from '../../utils/systemEngine';
import { REFERENCE_STATE } from '../fixtures/referenceProject';
import { sizeMainArray, SIZING_RANGE } from '../../lib/wizard/sizing';
import { buildChangeSet, pushHistory, undoChangeSet, makeChangeSet } from '../../lib/wizard/history';
import { RunRecorder, runRecordToJson } from '../../lib/wizard/runRecord';
import { foldProgress } from '../../components/ai/ProgressTimeline';
import { progressEvent } from '../../shared/schema/progress';
import { MAX_CHANGE_SETS } from '../../shared/schema/types';
import type { AppState, CalculationResult } from '../../types';

const sim = async (s: AppState) => runSystemSimulation(s);

describe('dimensionado con el motor', () => {
  it('con una función monótona encuentra el mínimo por bisección con pocas ejecuciones', async () => {
    const fake = async (s: AppState) => ({ acousticAnalysis: { systemHeadroom: s.paBoxCount - 9.5 } }) as unknown as CalculationResult;
    const calls: number[] = [];
    const r = await sizeMainArray(REFERENCE_STATE, fake, { minHeadroomDb: 0, onRun: (_n, c) => calls.push(c) });
    expect(r.recommended).toBe(10);
    expect(r.runs).toBeLessThanOrEqual(7); // 2 extremos + ⌈log2(22)⌉ pasos de bisección
    expect(calls.length).toBe(r.runs);
    expect(r.monotonic).toBe(true);
  });
  it('si ni el máximo cumple, no recomienda', async () => {
    const r = await sizeMainArray(REFERENCE_STATE, async () => ({ acousticAnalysis: { systemHeadroom: -1 } }) as unknown as CalculationResult);
    expect(r.recommended).toBeNull();
    expect(r.runs).toBe(1);
  });
  it('con el motor real: el resultado cumple el margen y el anterior no', async () => {
    const draft = { ...REFERENCE_STATE, targetSPL: 118 } as AppState;
    const r = await sizeMainArray(draft, sim, { minHeadroomDb: 0 });
    expect(r.recommended).not.toBeNull();
    const n = r.recommended!;
    const ok = runSystemSimulation({ ...draft, paBoxCount: n, splayAngles: '' }).acousticAnalysis.systemHeadroom;
    expect(ok).toBeGreaterThanOrEqual(0);
    if (n > SIZING_RANGE.min) {
      const below = runSystemSimulation({ ...draft, paBoxCount: n - 1, splayAngles: '' }).acousticAnalysis.systemHeadroom;
      expect(below).toBeLessThan(0);
    }
  });
  it('se puede cancelar', async () => {
    const c = new AbortController();
    c.abort();
    await expect(sizeMainArray(REFERENCE_STATE, sim, { signal: c.signal })).rejects.toThrow();
  });
});

describe('historial y deshacer', () => {
  const base = { ...REFERENCE_STATE } as AppState;
  it('construye el conjunto de cambios y lo aplica con historial', () => {
    const draft = { ...base, paBoxCount: 14, targetSPL: 110 } as AppState;
    const r = buildChangeSet(base, draft, 'Asistente', (p) => (p === 'targetSPL' ? { source: 'ai', proposalId: 'p1' } : { source: 'wizard' }))!;
    expect(r.set.changes.map((c) => c.path).sort()).toEqual(['paBoxCount', 'targetSPL']);
    expect(r.set.changes.find((c) => c.path === 'targetSPL')).toMatchObject({ source: 'ai', proposalId: 'p1', before: 105, after: 110 });
    expect((r.next as AppState).paBoxCount).toBe(14);
    expect((r.next as AppState).configHistory).toHaveLength(1);
    expect(buildChangeSet(base, base, 'nada')).toBeNull();
  });
  it('deshacer restituye los valores y respeta lo cambiado después a mano', () => {
    const r = buildChangeSet(base, { ...base, paBoxCount: 14, targetSPL: 110 } as AppState, 'Asistente')!;
    const edited = { ...(r.next as AppState), targetSPL: 99 } as AppState; // el usuario cambió targetSPL después
    const u = undoChangeSet(edited, r.set.id)!;
    expect((u.next as AppState).paBoxCount).toBe(12);
    expect((u.next as AppState).targetSPL).toBe(99);
    expect(u.skipped).toEqual(['targetSPL']);
    const hist = (u.next as AppState).configHistory!;
    expect(hist.find((h) => h.id === r.set.id)!.undone).toBe(true);
    expect(undoChangeSet(u.next, r.set.id)).toBeNull(); // ya deshecho
  });
  it('conserva como máximo MAX_CHANGE_SETS', () => {
    let h: ReturnType<typeof pushHistory> = [];
    for (let i = 0; i < MAX_CHANGE_SETS + 5; i++) h = pushHistory(h, makeChangeSet(`c${i}`, []));
    expect(h).toHaveLength(MAX_CHANGE_SETS);
    expect(h[0].label).toBe(`c${MAX_CHANGE_SETS + 4}`);
  });
});

describe('registro de ejecución', () => {
  it('acumula la sesión sin historial ni claves de secretos y es serializable', () => {
    let t = 1000;
    const rec = new RunRecorder({ mode: 'wizard', projectId: 'p1', engineVersion: '1.0.0', initialConfig: { ...REFERENCE_STATE, configHistory: [{ id: 'x' }] }, request: 'x'.repeat(3000), now: () => (t += 50) });
    rec.progress(progressEvent('request', 'ok', { ms: 3 }));
    rec.rules([{ id: 'r1', severity: 'warning' }, { id: 'r2', severity: 'error' }], [{ ruleId: 'r1', severity: 'warning', paths: ['a'], message: 'm' }]);
    rec.aiResult({ proposals: [], rejected: [{ path: 'x', value: 1, reason: 'unknown_path', message: 'm' }], questions: ['¿q?'], ms: 120 });
    rec.decision({ id: 'p1' }, 'accepted');
    rec.decision({ id: 'p1' }, 'adjusted', 12);
    const out = rec.finish();
    expect(out.request).toHaveLength(2000);
    expect(out.initialConfig).not.toHaveProperty('configHistory');
    expect(out.rules).toEqual([{ id: 'r1', hit: true, severity: 'warning' }, { id: 'r2', hit: false, severity: 'error' }]);
    expect(out.decisions).toEqual([{ proposalId: 'p1', decision: 'adjusted', appliedValue: 12 }]);
    expect(out.timings.totalMs).toBeGreaterThan(0);
    expect(JSON.parse(runRecordToJson(out)).id).toBe(out.id);
    expect(JSON.stringify(out)).not.toMatch(/secret|token|password|@/i);
  });
});

describe('línea de tiempo de progreso', () => {
  it('muestra el último estado de cada paso, en el orden en que aparecieron', () => {
    const rows = foldProgress([
      progressEvent('request', 'start'),
      progressEvent('knowledge', 'start'),
      progressEvent('request', 'ok', { ms: 2 }),
      progressEvent('knowledge', 'warn', { detail: '0 fuentes', ms: 5 }),
      progressEvent('model', 'start'),
    ]);
    expect(rows.map((r) => [r.step, r.status])).toEqual([['request', 'ok'], ['knowledge', 'warn'], ['model', 'start']]);
    expect(rows[1].label).toBe('Sin documentación pertinente');
  });
});
