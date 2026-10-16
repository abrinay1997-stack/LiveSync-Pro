import { describe, it, expect } from 'vitest';
import { coherentSummationGainDb, SUMMATION_FLOOR_DB } from '../../../utils/physics/helpers';
import { calculateSummationGain } from '../../../utils/physics/crossoverIntegration/coherenceCalculator';
import { analyzeCrossoverRegion } from '../../../utils/physics/subwoofer/crossoverAnalysis';
import { SubwooferElement, BoundaryCoupling } from '../../../utils/physics/subwoofer/types';
import { ArrayElement } from '../../../types';

/**
 * Auditoría física 2026-10, hallazgo HIGH (coherenceCalculator.ts ~214-222,
 * subwoofer/crossoverAnalysis.ts ~115): la ganancia de suma de dos fuentes
 * iguales se calculaba como 20·log10(1 + cos φ).
 *
 * Correcto: |1 + e^{jφ}|² = 2 + 2·cos φ → G = 10·log10(2 + 2·cos φ)
 * (= 20·log10|2·cos(φ/2)|; superposición de dos armónicos de igual frecuencia,
 * Kinsler et al., Fundamentals of Acoustics, §1.10).
 */
const deg = (d: number) => Math.cos((d * Math.PI) / 180);
const exact = (d: number) => 20 * Math.log10(Math.abs(2 * Math.cos((d * Math.PI) / 360)));

describe('Ganancia de suma coherente de dos fuentes iguales', () => {
  const cases: [number, number][] = [
    [0, 6.02],
    [90, 3.01],
    [120, 0.0],
    [150, -5.72]
  ];

  for (const [phase, expected] of cases) {
    it(`${phase}° → ${expected >= 0 ? '+' : ''}${expected} dB`, () => {
      expect(coherentSummationGainDb(deg(phase))).toBeCloseTo(expected, 2);
      expect(calculateSummationGain(deg(phase))).toBeCloseTo(expected, 2);
      expect(calculateSummationGain(deg(phase))).toBeCloseTo(exact(phase), 6);
    });
  }

  it('180° → suelo documentado (−40 dB), nunca −∞ ni NaN', () => {
    expect(SUMMATION_FLOOR_DB).toBe(-40);
    expect(calculateSummationGain(deg(180))).toBe(SUMMATION_FLOOR_DB);
    expect(calculateSummationGain(-1.0000001)).toBe(SUMMATION_FLOOR_DB);
  });

  it('error de la fórmula anterior 20·log10(1+cos φ): 3 dB a 90°, 6 dB a 120°, 11.7 dB a 150°', () => {
    const old = (d: number) => 20 * Math.log10(Math.max(0.01, 1 + deg(d)));
    expect(calculateSummationGain(deg(90)) - old(90)).toBeCloseTo(3.01, 1);
    expect(calculateSummationGain(deg(120)) - old(120)).toBeCloseTo(6.02, 1);
    expect(calculateSummationGain(deg(150)) - old(150)).toBeCloseTo(11.7, 1);
  });

  it('subwoofer/crossoverAnalysis usa la misma fórmula (120° → 0 dB)', () => {
    const NO_COUPLING: BoundaryCoupling = {
      groundDistance: 0, wallDistance: null, sideWallDistance: null,
      couplingGain: 0, couplingType: 'full-space', effectiveMaxFrequency: 500
    };
    const fc = 100; // período 10 ms → 120° = 3.333 ms
    const sub: SubwooferElement = {
      id: 'sub', position: { x: 0, y: 0, z: 0 }, orientation: 0, model: 't',
      nominalSPL: 135, delay: 10 / 3, polarity: 'normal', gain: 0,
      boundaryCoupling: NO_COUPLING, mutualCouplingFactor: 1, role: 'single', groupIndex: 0
    };
    const pa: ArrayElement = {
      index: 0, position: { x: 0, y: 0, z: 0 }, splayAngle: 0, delay: 0,
      gain: 0, model: 't', verticalDispersion: 10, horizontalDispersion: 80, nominalSPL: 145
    };
    const r = analyzeCrossoverRegion([sub], [pa], fc, 'FIR', { x: 0, y: 20, z: 0 });
    expect(r.summedResponseAtXover).toBeCloseTo(0, 2);
  });
});
