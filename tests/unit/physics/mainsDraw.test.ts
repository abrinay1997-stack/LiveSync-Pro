import { describe, it, expect } from 'vitest';
import {
  amplifierMainsPower,
  amplifierEfficiency,
  AMP_DUTY_CYCLE,
  DEFAULT_AMP_IDLE_WATTS
} from '../../../utils/physics/electrical';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';

/**
 * Auditoría física 2026-10, hallazgo HIGH (index.ts ~1050, electrical.ts ~161):
 * el consumo de red se calculaba como potencia nominal de SALIDA × 1.15 en
 * régimen continuo → 16 × PLM 20000Q = 368 kW / 641 A por fase / 460 kVA.
 *
 * Modelo correcto: P_in = P_out,nom · d / η + P_idle, I = P_in/(U0·cos φ),
 * S = P/cos φ, con d = 1/8 (IEC 60065:2014 §4.2.4, IEC 62368-1 Anexo E:
 * 1/8 de la potencia no recortada con ruido rosa) o 1/3 (programa pesado), η ≈ 0.8.
 */
describe('Consumo de red de amplificadores (1/8 de potencia, η, reposo)', () => {
  it('ciclo de trabajo: 1/8 (música, por defecto) y 1/3 (pesado)', () => {
    expect(AMP_DUTY_CYCLE.music).toBeCloseTo(0.125, 6);
    expect(AMP_DUTY_CYCLE.heavy).toBeCloseTo(1 / 3, 6);
  });

  it('PLM 20000Q (20 kW nominales) a 1/8: 20000/8/0.8 + 200 = 3325 W', () => {
    const d = amplifierMainsPower(20000, { topology: 'modern_d' });
    expect(d.dutyCycle).toBeCloseTo(0.125, 6);
    expect(d.efficiency).toBeCloseTo(0.8, 6);
    expect(d.inputWatts).toBeCloseTo(20000 / 8 / 0.8 + DEFAULT_AMP_IDLE_WATTS, 6);
  });

  it('Class-AB: η = (π/4)·√d (Class-B teórico) → 0.278 a 1/8', () => {
    expect(amplifierEfficiency('legacy_ab', 1 / 8)).toBeCloseTo(0.2777, 3);
    expect(amplifierEfficiency('modern_d', 1 / 8)).toBe(0.8);
  });

  it('16 × PLM 20000Q: total 45–55 kW (antes ≈368 kW)', () => {
    const st = { ...REFERENCE_STATE, amplifierBrand: 'Lab.gruppen', amplifierModel: 'PLM 20000Q' } as any;
    const res = runSystemSimulation(st);
    const pa = res.logistics.powerAnalysis;
    expect(res.logistics.amplifiers).toBe(16);
    const kW = pa.totalWatts / 1000;
    expect(kW).toBeGreaterThanOrEqual(45);
    expect(kW).toBeLessThanOrEqual(55);
    expect(kW).toBeLessThan(368 / 5); // ~8× menos que el valor erróneo
    // S = P / cos φ (PF 0.98 del modelo)
    expect(pa.apparentPowerKVA).toBeCloseTo(kW / 0.98, 1);
    // Corriente por fase coherente: 6 amps en L1 a 220 V, PF 0.98
    expect(pa.phaseLoad.l1).toBe(Math.ceil((6 * pa.totalWatts / 16) / (220 * 0.98)));
    // Ya no se genera un breaker de 1000 A ni error de feeder
    expect(res.logistics.electricalDistribution.errors).toEqual([]);
  });

  it('perfil pesado (1/3) consume más que música (1/8) y queda por debajo del valor nominal continuo', () => {
    const base = { ...REFERENCE_STATE, amplifierBrand: 'Lab.gruppen', amplifierModel: 'PLM 20000Q' } as any;
    const music = runSystemSimulation(base).logistics.powerAnalysis.totalWatts;
    const heavy = runSystemSimulation({ ...base, ampDutyProfile: 'heavy' }).logistics.powerAnalysis.totalWatts;
    expect(heavy).toBeGreaterThan(music);
    // 16 × (20000/3/0.8 + 200) = 136.5 kW
    expect(heavy / 1000).toBeCloseTo(16 * (20000 / 3 / 0.8 + 200) / 1000, 1);
    expect(heavy).toBeLessThan(16 * 20000);
  });
});
