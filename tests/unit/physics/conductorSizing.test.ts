import { describe, it, expect } from 'vitest';
import {
  calculateCableSize,
  calculateBreakerSize,
  protectiveConductorSize,
  ambientTemperatureFactor,
  CONDUCTOR_TABLE,
  generateElectricalDistribution
} from '../../../utils/physics/electrical';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';

/**
 * Auditoría física 2026-10, hallazgo CRÍTICO (electrical.ts): los conductores
 * se elegían solo por caída de tensión, el PE por caída de tensión y el breaker
 * se recortaba en silencio a 250 A.
 *
 * Referencias:
 *  - IEC 60364-5-52:2009 Tabla B.52.4 (PVC, Cu, 3 conductores cargados,
 *    método de referencia C) — ampacidad I_z a 30 °C.
 *  - IEC 60364-5-52 Tabla B.52.14 — factor de corrección por temperatura.
 *  - IEC 60364-5-52 Anexo G, ec. G.1 — caída de tensión.
 *  - IEC 60364-4-43 §433.1 — coordinación I_B ≤ I_n ≤ I_z.
 *  - IEC 60364-5-54 Tabla 54.2 — sección mínima del conductor de protección.
 */
describe('Dimensionamiento de conductores (IEC 60364-5-52 / -5-54)', () => {
  it('tabla de ampacidad = IEC 60364-5-52 Tabla B.52.4, método C (valores de referencia)', () => {
    const iz = (mm2: number) => CONDUCTOR_TABLE.find(c => c.mm2 === mm2)!.izPVC;
    expect(iz(1.5)).toBe(17.5);
    expect(iz(2.5)).toBe(24);
    expect(iz(6)).toBe(41);
    expect(iz(16)).toBe(76);
    expect(iz(50)).toBe(144);
    expect(iz(240)).toBe(403);
    // La tabla cubre 1.5 … 240 mm²
    expect(CONDUCTOR_TABLE[0].mm2).toBe(1.5);
    expect(CONDUCTOR_TABLE[CONDUCTOR_TABLE.length - 1].mm2).toBe(240);
  });

  it('125 A sobre 5 m NO da 6 mm² (antes: 6 mm², I_z = 41 A) → 50 mm² (I_z = 144 A)', () => {
    const r = calculateCableSize(125, 5, 2.0, 230);
    expect(r.mm2).not.toBe('6');
    expect(r.sizeMm2).toBe(50);
    expect(r.ampacityA).toBeGreaterThanOrEqual(125);
    expect(r.governedBy).toBe('ampacity');
  });

  it('coordinación I_z ≥ I_n: 125 A protegidos por 160 A → 70 mm² (I_z = 184 A)', () => {
    const In = calculateBreakerSize(125); // 1.25 × 125 = 156 → 160 A
    expect(In).toBe(160);
    const r = calculateCableSize(125, 5, 2.0, 230, { protectiveDeviceRating: In });
    expect(r.sizeMm2).toBe(70);
    expect(r.ampacityA).toBeGreaterThanOrEqual(160);
  });

  it('circuito largo: la caída de tensión gobierna (32 A, 100 m, 230 V, ΔU ≤ 3 %) → 25 mm²', () => {
    // Anexo G: u = 2·(1.25·R20·L·cosφ + λ·L·sinφ)·I, cosφ 0.8, λ 0.08 mΩ/m
    // 16 mm²: 3.50 %  (no cumple) ; 25 mm²: 2.30 % (cumple)
    const r = calculateCableSize(32, 100, 3.0, 230);
    expect(r.sizeMm2).toBe(25);
    expect(r.governedBy).toBe('voltageDrop');
    expect(r.voltageDropPct).toBeCloseTo(2.30, 1);
  });

  it('corrección por temperatura ambiente (Tabla B.52.14): PVC 40 °C → 0.87, XLPE 40 °C → 0.91', () => {
    expect(ambientTemperatureFactor(40, 'PVC')).toBeCloseTo(0.87, 2);
    expect(ambientTemperatureFactor(40, 'XLPE')).toBeCloseTo(0.91, 2);
    expect(ambientTemperatureFactor(20, 'PVC')).toBe(1); // no se sobre-acredita el frío
  });

  it('PE según IEC 60364-5-54 Tabla 54.2', () => {
    expect(protectiveConductorSize(10)).toBe(10);   // S ≤ 16 → S
    expect(protectiveConductorSize(16)).toBe(16);
    expect(protectiveConductorSize(25)).toBe(16);   // 16 < S ≤ 35 → 16
    expect(protectiveConductorSize(35)).toBe(16);
    expect(protectiveConductorSize(50)).toBe(25);   // S > 35 → S/2
    expect(protectiveConductorSize(95)).toBe(50);   // 47.5 → siguiente normalizado
    expect(protectiveConductorSize(240)).toBe(120);
  });

  it('ningún conductor único cumple → error explícito, no un valor por defecto', () => {
    const r = calculateCableSize(641, 10, 2.0, 220, { protectiveDeviceRating: 1000, phases: 3 });
    expect(r.sizeMm2).toBeNull();
    expect(r.error).toMatch(/paralelo/);
  });
});

describe('Breaker: sin recorte silencioso a 250 A', () => {
  it('641 A → 1000 A (1.25 × 641 = 801 A), no 250 A', () => {
    expect(calculateBreakerSize(641)).toBe(1000);
    expect(calculateBreakerSize(641)).not.toBe(250);
  });

  it('si 1.25·I_B supera el mayor calibre normalizado → null (no se inventa un valor)', () => {
    expect(calculateBreakerSize(1400)).toBeNull();
  });

  it('distribución con 641 A/fase: advertencia explícita, sin breaker de 250 A', () => {
    const dist = generateElectricalDistribution(
      { ...REFERENCE_STATE, powerPhase: 'three' } as any,
      [], 16, 23000, { l1: 641, l2: 534, l3: 534 }, 0.98, 4
    );
    expect(dist.mainBreaker.rating).not.toBe(250);
    expect(dist.mainBreaker.rating).toBe(1000);
    expect(dist.cableSpecs.mainFeeder.sizeMm2).toBeNull();
    expect(dist.earthing.earthCableSizeMm2).toBeNull();
    expect(dist.errors.length).toBeGreaterThan(0);
    expect(dist.errors.some(e => e.startsWith('Feeder principal'))).toBe(true);
  });

  it('distribución con 1400 A/fase: breaker principal null + error', () => {
    const dist = generateElectricalDistribution(
      { ...REFERENCE_STATE, powerPhase: 'three' } as any,
      [], 16, 50000, { l1: 1400, l2: 1400, l3: 1400 }, 0.98, 4
    );
    expect(dist.mainBreaker.rating).toBeNull();
    expect(dist.mainBreaker.busbarRating).toBeNull();
    expect(dist.errors.some(e => e.startsWith('Breaker principal'))).toBe(true);
  });

  it('distribución con 125 A/fase SIN armónicos (h3 = 0): breaker 160 A, feeder 70 mm², PE 35 mm², sin errores', () => {
    const dist = generateElectricalDistribution(
      { ...REFERENCE_STATE, powerPhase: 'three' } as any,
      [], 6, 4500, { l1: 125, l2: 125, l3: 125 }, 0.95, 4, 0
    );
    expect(dist.mainBreaker.rating).toBe(160);
    expect(dist.cableSpecs.mainFeeder.sizeMm2).toBe(70);
    expect(dist.cableSpecs.mainFeeder.ampacityA).toBeGreaterThanOrEqual(160);
    expect(dist.earthing.earthCableSizeMm2).toBe(35);
    expect(dist.errors).toEqual([]);
  });

  it('125 A/fase con PF 0.95 y sin dato de armónicos: feeder 95 mm² (antes 70 mm²)', () => {
    // Auditoría física 2026-10 (MED): sin medida, h3 ≤ √(1 − 0.95²) = 31.2 % → banda 15–33 %
    // de IEC 60364-5-52 Anexo E Tabla E.52.1 → factor 0.86 → I_z ≥ 160/0.86 = 186 A.
    // 70 mm² PVC método C da 184 A (< 186) → 95 mm² (223 A); PE = 95/2 → 50 mm² (Tabla 54.2).
    // Este caso pedía 70 mm² porque ignoraba los armónicos; se conserva arriba con h3 = 0.
    const dist = generateElectricalDistribution(
      { ...REFERENCE_STATE, powerPhase: 'three' } as any,
      [], 6, 4500, { l1: 125, l2: 125, l3: 125 }, 0.95, 4
    );
    expect(dist.cableSpecs.mainFeeder.harmonics?.band).toBe('15-33');
    expect(dist.cableSpecs.mainFeeder.harmonics?.reductionFactor).toBe(0.86);
    expect(dist.cableSpecs.mainFeeder.sizeMm2).toBe(95);
    expect(dist.cableSpecs.mainFeeder.neutralSizeMm2).toBe(95);
    expect(dist.earthing.earthCableSizeMm2).toBe(50);
    expect(dist.errors).toEqual([]);
  });
});
