/**
 * H-02 (2026-11-29): la altura de la torre es la de su caja SUPERIOR sobre el suelo (absoluta). El motor ya la usaba así; la vista 3D
 * y el DXF dibujaban la caja superior en `height + 5` (auditoría independiente del 29-nov, F1) y se corrigieron para coincidir.
 * La interfaz y el manual la llamaban «relativa al PA» y el valor por defecto (0) dejaba la columna bajo el suelo.
 * Estos tests fijan el comportamiento: el motor usa la altura tal cual, la torre por defecto cuelga de la altura del PA y el DXF
 * dibuja la caja superior a la misma cota que el motor.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_STATE } from '../../../lib/defaultState';
import { newTower } from '../../../lib/wizard/steps';
import { buildSystemSources } from '../../../utils/physics/splEngine';
const C = 343;
import { runSystemSimulation } from '../../../utils/systemEngine';
import { generateSystemDXF } from '../../../utils/dxfGenerator';
import type { AppState } from '../../../types';

const withHeight = (h: number) => ({ ...DEFAULT_STATE, towers: [{ ...DEFAULT_STATE.towers[0], height: h }] }) as AppState;

describe('altura de la torre = caja superior sobre el suelo', () => {
  it('la torre por defecto cuelga de la altura del PA (6 m), no del suelo', () => {
    expect(DEFAULT_STATE.towers[0].height).toBe(6);
    expect(newTower({ ...DEFAULT_STATE, paHeight: 8 } as AppState).height).toBe(8);
    expect(newTower({ ...DEFAULT_STATE, paHeight: 0 } as AppState).height).toBe(6);
  });

  it('el motor coloca la caja superior exactamente a esa altura y las demás por debajo', () => {
    const els = (buildSystemSources(withHeight(7), C) as any[]).filter((s) => s.id?.startsWith('tower-0-')).flatMap((s) => s.elements as { position: { z: number } }[]);
    expect(els.length).toBeGreaterThan(0);
    const z = els.map((e) => e.position.z);
    expect(Math.max(...z)).toBeCloseTo(7, 6);
    expect(Math.min(...z)).toBeGreaterThan(0); // 8 cajas de 0.25 m: la inferior queda a 5.25 m, sobre el suelo
  });

  it('con 0 (proyectos antiguos) las cajas quedan bajo el suelo: lo que avisa la regla tower-underground', () => {
    const z = (buildSystemSources(withHeight(0), C) as any[]).filter((s) => s.id?.startsWith('tower-0-')).flatMap((s) => s.elements as { position: { z: number } }[]).map((e) => e.position.z);
    expect(Math.min(...z)).toBeLessThan(0);
  });

  it('subir la torre desde 0 m (bajo el suelo) hasta la altura del PA cambia su retardo: el motor usa la altura tal cual', () => {
    const delay = (h: number) => (buildSystemSources(withHeight(h), C) as any[]).find((s) => s.id === 'tower-0-0').delayMs as number;
    expect(Math.abs(delay(6) - delay(0))).toBeGreaterThan(0.5); // ms: ≈ 3 ms de diferencia en el proyecto por defecto
    expect(delay(6)).toBeLessThan(delay(0));
  });
});


describe('el DXF dibuja la torre a la misma cota que el motor (auditoría F1)', () => {
  let captured = '';
  const original = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  beforeEach(() => {
    captured = '';
    // jsdom no implementa createObjectURL: se captura el Blob que el generador descargaría.
    URL.createObjectURL = ((b: Blob) => {
      const reader = new FileReader(); // el Blob de jsdom no tiene .text()
      reader.onload = () => (captured = String(reader.result));
      reader.readAsText(b);
      return 'blob:test';
    }) as typeof URL.createObjectURL;
    URL.revokeObjectURL = () => {};
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  });
  afterEach(() => {
    URL.createObjectURL = original.create;
    URL.revokeObjectURL = original.revoke;
    vi.restoreAllMocks();
  });

  /** Cotas (grupo 30–33, «altura» tras el intercambio y/z del generador) de las caras 3D de la capa DELAYS. */
  async function delayHeights(height: number): Promise<number[]> {
    const st = { ...DEFAULT_STATE, stageLayout: 'proscenium', towers: [{ ...DEFAULT_STATE.towers[0], height, count: 1 }] } as AppState;
    generateSystemDXF(st, 'prueba');
    await vi.waitFor(() => expect(captured.length).toBeGreaterThan(0));
    const lines = captured.split('\n');
    const out: number[] = [];
    for (let i = 0; i < lines.length - 1; i++) {
      if (lines[i] === '3DFACE' && lines[i + 2] === 'DELAYS') {
        for (let j = i; j < i + 30; j++) if (['30', '31', '32', '33'].includes(lines[j])) out.push(parseFloat(lines[j + 1]));
      }
    }
    return out;
  }

  it.each([6, 12])('con height=%i m el mástil sobresale 0,5 m de la caja superior y esa caja arranca en la cota del motor', async (h) => {
    const zs = (buildSystemSources(withHeight(h), C) as any[]).filter((s) => s.id?.startsWith('tower-0-')).flatMap((s) => s.elements as { position: { z: number } }[]).map((e) => e.position.z);
    const motorTop = Math.max(...zs);
    const dxf = await delayHeights(h);
    expect(dxf.length).toBeGreaterThan(0);
    expect(Math.max(...dxf)).toBeCloseTo(motorTop + 0.5, 6); // coronación del mástil
    expect(dxf.some((v) => Math.abs(v - motorTop) < 1e-6)).toBe(true); // arista inferior de la caja superior (misma convención que el PA con paHeight)
    expect(Math.max(...dxf)).toBeLessThan(motorTop + 1); // ya no queda 5 m por encima de lo que calcula el motor
  });
});
