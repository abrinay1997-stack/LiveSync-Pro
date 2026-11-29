/**
 * H-02 (2026-11-29): la altura de la torre es la de su caja SUPERIOR sobre el suelo (absoluta), como ya la usaban el motor,
 * la vista 3D y el DXF. La interfaz y el manual la llamaban «relativa al PA» y el valor por defecto (0) dejaba la columna bajo
 * el suelo. Estos tests fijan el comportamiento: el motor usa la altura tal cual, y la torre por defecto cuelga de la altura del PA.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_STATE } from '../../../lib/defaultState';
import { newTower } from '../../../lib/wizard/steps';
import { buildSystemSources } from '../../../utils/physics/splEngine';
const C = 343;
import { runSystemSimulation } from '../../../utils/systemEngine';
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
