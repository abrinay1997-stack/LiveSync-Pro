import { describe, it, expect } from 'vitest';
import {
    calculateRiggingVectors,
    calculateWindForce,
    speakerFrontAreaM2,
    FALLBACK_FRONT_AREA_M2,
    STANDARD_GRAVITY
} from '../../../utils/physics';
import { findSpeakerModel, SAFETY_CONSTANTS } from '../../../constants';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { AppState, BridleConfig } from '../../../types';

/**
 * VIENTO SOBRE EL ARRAY Y ESTÁTICA DEL BRIDLE (auditoría física 2026-10, HIGH)
 *
 * Antes: 0.15 m² por caja, q = 0.613·v², c_f = 1.4 sin fuente, y la tensión de la
 * pata era √(T_g² + (F/2)²). 12 × K2 a 15 m/s → 35 kg de viento; con 1000 kg y
 * θ = 30°, 580 kg por pata.
 *
 * Ahora:
 *  - A_ref = N × ancho × alto frontal (hoja técnica). K2: 1338 × 354 mm (L-Acoustics).
 *  - F = c_f · ½ρv² · A_ref (EN 1991-1-4:2005 ec. 5.3 y 4.10), ρ = 1.25 kg/m³ (§4.5),
 *    c_f = 1.80 (§7.4.3 ec. 7.7, cuerpo plano elevado).
 *  - Estática plana del nudo: T₁ = W/(2cosθ) + H/(2sinθ), T₂ = W/(2cosθ) − H/(2sinθ).
 *  - Factor de seguridad del bridle: MBS ≥ T₁ × SF.
 *
 * Cálculo independiente de referencia (a mano):
 *  q(15 m/s) = 0.5 × 1.25 × 15² = 140.625 Pa
 *  A(12 × K2) = 12 × 1.338 × 0.354 = 5.683824 m²
 *  F = 1.80 × 140.625 × 5.683824 = 1438.718 N = 146.709 kg (g_n = 9.80665)
 *  Con las hipótesis de la auditoría (c_f = 1.4, q = 0.613·v², A = 12 × 0.47 m²):
 *  F = 1.4 × 137.925 × 5.64 = 1089.06 N = 111.05 kg → T₁(1000 kg, 30°) = 577.35 + 111.05 = 688.4 kg
 */

const bridle30: BridleConfig = { enabled: true, beamSpan: 2, legLength: 2, safetyFactor: 5, dynamicFactor: 1.25 };
// dynamicFactor 1.0 no está en el tipo (1.25 | 1.5); se fuerza para aislar la estática.
const bridle30Static = { ...bridle30, dynamicFactor: 1.0 } as unknown as BridleConfig;

describe('Fuerza de viento (EN 1991-1-4)', () => {
    it('q = ½ρv² con ρ = 1.25 kg/m³ y F = c_f·q·A con c_f = 1.80 por defecto', () => {
        const w = calculateWindForce(15, 1);
        expect(w.pressurePa).toBeCloseTo(140.625, 6);
        expect(w.forceCoefficient).toBe(1.8);
        expect(w.airDensity).toBe(1.25);
        expect(w.forceN).toBeCloseTo(253.125, 6);
        expect(w.forceKg).toBeCloseTo(253.125 / 9.80665, 6);
        expect(STANDARD_GRAVITY).toBe(9.80665);
    });

    it('sin viento o sin área no hay fuerza', () => {
        expect(calculateWindForce(0, 5).forceN).toBe(0);
        expect(calculateWindForce(20, 0).forceN).toBe(0);
    });
});

describe('Área frontal por modelo (hoja técnica)', () => {
    it('K2: 1.338 m × 0.354 m = 0.4737 m² (antes 0.15 m²)', () => {
        const k2 = findSpeakerModel('l-acoustics.k2')!.model;
        const a = speakerFrontAreaM2(k2);
        expect(a.source).toBe('datasheet');
        expect(a.areaM2).toBeCloseTo(0.473652, 6);
        expect(a.note).toMatch(/L-Acoustics/);
    });

    it('K1: 1.342 m × 0.438 m = 0.5878 m²; J8 (d&b): 1.100 × 0.360 = 0.396 m²', () => {
        expect(speakerFrontAreaM2(findSpeakerModel('l-acoustics.k1')!.model).areaM2).toBeCloseTo(0.587796, 6);
        expect(speakerFrontAreaM2(findSpeakerModel('db-audiotechnik.j8')!.model).areaM2).toBeCloseTo(0.396, 6);
    });

    it('modelo sin dimensiones: respaldo conservador del tipo y nota explícita (nunca 0.15 en silencio)', () => {
        const kara = findSpeakerModel('l-acoustics.kara-ii')!.model;
        const a = speakerFrontAreaM2(kara);
        expect(a.source).toBe('fallback');
        expect(a.areaM2).toBe(FALLBACK_FRONT_AREA_M2.line_array_medium);
        expect(a.note).toMatch(/estimación conservadora/);
        // El respaldo del tipo grande cubre la mayor cara documentada (K1, 0.588 m²)
        expect(FALLBACK_FRONT_AREA_M2.line_array_large).toBeGreaterThanOrEqual(0.587796);
        // Modelo no resuelto → respaldo de line array grande
        expect(speakerFrontAreaM2(null).areaM2).toBe(FALLBACK_FRONT_AREA_M2.line_array_large);
    });
});

describe('12 × K2 a 15 m/s', () => {
    const area = 12 * speakerFrontAreaM2(findSpeakerModel('l-acoustics.k2')!.model).areaM2;

    it('viento ≈ 146.7 kg con c_f = 1.80 documentado (antes 35 kg con 0.15 m²/caja)', () => {
        expect(area).toBeCloseTo(5.683824, 6);
        expect(calculateWindForce(15, area).forceKg).toBeCloseTo(146.709, 2);
        // Valor antiguo: 0.613 × 15² × (12 × 0.15) × 1.4 / 9.81 = 35.4 kg
        expect(0.613 * 225 * 12 * 0.15 * 1.4 / 9.81).toBeCloseTo(35.4, 1);
    });

    it('reproduce los 111 kg de la auditoría con sus hipótesis (c_f = 1.4, q = 0.613·v², 0.47 m²/caja)', () => {
        const audit = calculateWindForce(15, 12 * 0.47, { forceCoefficient: 1.4, airDensity: 1.226 });
        expect(audit.forceKg).toBeCloseTo(111.05, 1);
        // Con el área real de K2 y las mismas hipótesis: 111.9 kg
        expect(calculateWindForce(15, area, { forceCoefficient: 1.4, airDensity: 1.226 }).forceKg).toBeCloseTo(111.9, 1);
    });
});

describe('Estática plana del bridle', () => {
    it('auditoría: 1000 kg, θ = 30°, H = 111 kg → T₁ = 688 kg (antes 580 kg en cuadratura)', () => {
        const r = calculateRiggingVectors(1000, bridle30Static, 15, 12 * 0.47, { forceCoefficient: 1.4, airDensity: 1.226 })!;
        expect(r.bridleAngle).toBeCloseTo(60, 1);
        expect(r.windLoadKg).toBeCloseTo(111.0, 0);
        // T₁ = 1000/(2·cos30°) + 111.05/(2·sin30°) = 577.35 + 111.05
        expect(r.legTension).toBeCloseTo(688.4, 0);
        expect(r.leewardLegTension).toBeCloseTo(466.3, 0);
        // Antes: √(577.35² + 55.5²) = 580.0 kg (lado inseguro)
        expect(Math.sqrt(577.35 ** 2 + 55.5 ** 2)).toBeCloseTo(580.0, 0);
        expect(r.legTension - 580).toBeGreaterThan(100);
    });

    it('12 × K2 por defecto (c_f = 1.80): T₁ = 577.35 + 146.71 = 724.1 kg, T₂ = 430.6 kg', () => {
        const area = 12 * 1.338 * 0.354;
        const r = calculateRiggingVectors(1000, bridle30Static, 15, area)!;
        expect(r.windLoadKg).toBeCloseTo(146.7, 1);
        expect(r.windPressurePa).toBeCloseTo(140.63, 2);
        expect(r.windForceCoefficient).toBe(1.8);
        expect(r.legTension).toBeCloseTo(724.1, 0);
        expect(r.leewardLegTension).toBeCloseTo(430.6, 0);
        // Resultante en el nudo = √(1000² + 146.7²)
        expect(r.dynamicTotalLoad).toBeCloseTo(1010.7, 0);
        // Componente horizontal de la pata de barlovento = T₁·sin30°
        expect(r.horizontalLoad).toBeCloseTo(362.0, 0);
    });

    it('sin viento coincide con T = W·f_d/(2·cos θ)', () => {
        const r = calculateRiggingVectors(1000, bridle30, 0, 0)!;
        expect(r.legTension).toBeCloseTo((1000 * 1.25) / (2 * Math.cos(Math.PI / 6)), 0); // 721.7 kg
        expect(r.leewardLegTension).toBeCloseTo(r.legTension, 1);
    });

    it('pata floja: viento fuerte sobre un array ligero → crítico', () => {
        // W = 100 kg, θ = 30°: T₂ = 57.7 − F/(2·0.5) < 0 en cuanto F > 57.7 kg
        const r = calculateRiggingVectors(100, bridle30Static, 25, 12 * 1.338 * 0.354)!;
        // F = 1.8 × 390.625 × 5.6838 / 9.80665 = 407.5 kg
        expect(r.windLoadKg).toBeCloseTo(407.5, 0);
        expect(r.leewardLegTension!).toBeLessThan(0);
        expect(r.safetyStatus).toBe('critical');
        expect(r.alerts.some(a => a.includes('PATA FLOJA'))).toBe(true);
        // T₁ = max(57.7 + 407.5, √(100² + 407.5²)) = 465.2 kg
        expect(r.legTension).toBeCloseTo(465.2, 0);
    });
});

describe('Factor de seguridad del bridle (antes no se usaba)', () => {
    // T = 1500 kg por pata: W = 1500 × 2 × cos30° = 2598.08 kg, sin viento, f_d = 1
    const W = 1500 * 2 * Math.cos(Math.PI / 6);

    it('SF 5:1 → MBS ≥ 7500 kg: la 2T (WLL 2000) cumpliría MBS pero queda al 75 % > 60 %, así que se recomienda la 4T (37.5 %)', () => {
        const r = calculateRiggingVectors(W, { ...bridle30Static, safetyFactor: 5 }, 0, 0)!;
        expect(r.legTension).toBeCloseTo(1500, 1);
        expect(r.requiredBreakingStrength).toBeCloseTo(7500, 0);
        // H-05 (umbrales 60/80 en el bridle): antes WLL ≥ T/0.8 → 2T al 75 %; ahora se prefiere una eslinga en el verde (≤ 60 %).
        expect(r.recommendedComponent).toBe('Polyester Round Sling 4T');
        expect(r.achievedSafetyFactor).toBeCloseTo(28000 / 1500, 2);
        expect(r.alerts.some(a => a.includes('ALTA CARGA'))).toBe(false);
    });

    it('si ninguna eslinga queda ≤ 60 % pero una sí ≤ 80 %: se recomienda esa con aviso ALTA CARGA (estado «warning»)', () => {
        // T = 7500 kg por pata: la 10T (WLL 10000) queda al 75 %; no hay eslinga mayor.
        const Wbig = 7500 * 2 * Math.cos(Math.PI / 6);
        const r = calculateRiggingVectors(Wbig, { ...bridle30Static, safetyFactor: 5 }, 0, 0)!;
        expect(r.legTension).toBeCloseTo(7500, 0);
        expect(r.recommendedComponent).toBe('Dyneema Sling 10T (Heavy Duty)');
        expect(r.safetyStatus).toBe('warning');
        expect(r.alerts.some(a => a.includes('ALTA CARGA: 75%'))).toBe(true);
    });

    it('si la mejor eslinga supera el 80 %: sobrecarga crítica (el aviso ya no es inalcanzable)', () => {
        const Wbig = 9000 * 2 * Math.cos(Math.PI / 6); // 9000/10000 = 90 % en la mayor
        const r = calculateRiggingVectors(Wbig, { ...bridle30Static, safetyFactor: 5 }, 0, 0)!;
        expect(r.recommendedComponent).toBeUndefined();
        expect(r.safetyStatus).toBe('critical');
        expect(r.alerts.some(a => a.includes('SOBRECARGA COMPONENTE'))).toBe(true);
    });

    it('SF 10:1 → MBS ≥ 15000 kg: hace falta la 4T (MBS 28000 kg)', () => {
        const r = calculateRiggingVectors(W, { ...bridle30Static, safetyFactor: 10 }, 0, 0)!;
        expect(r.requiredBreakingStrength).toBeCloseTo(15000, 0);
        expect(r.recommendedComponent).toBe('Polyester Round Sling 4T');
        expect(r.achievedSafetyFactor).toBeCloseTo(28000 / 1500, 2);
    });
});

describe('Integración en la logística (12 × K2 estéreo)', () => {
    const windy = (over: Partial<AppState> = {}): AppState =>
        ({ ...REFERENCE_STATE, venueType: 'outdoor', windSpeed: 15, ...over } as AppState);

    it('área de la hoja técnica y viento por array; carga por punto con la resultante', () => {
        const rig = runSystemSimulation(windy()).logistics.riggingAnalysis;
        expect(rig.windAreaSource).toBe('datasheet');
        expect(rig.windAreaM2).toBeCloseTo(5.684, 3);
        expect(rig.windLoadKg).toBeCloseTo(146.7, 1);
        expect(rig.warnings!.some(w => w.includes('VIENTO EN EL PA'))).toBe(true);
        // Peso de un array = 12 × 56 + bumper 100 + 12 × 0.4 m × 0.5 kg/m = 774.4 kg
        const W = 12 * 56 + SAFETY_CONSTANTS.BUMPER_WEIGHT_LARGE + 12 * 0.4 * SAFETY_CONSTANTS.CABLE_WEIGHT_PER_M;
        expect(W).toBeCloseTo(774.4, 6);
        // |R| = √((774.4 × 1.25)² + 146.71²) / 2 = 489.5 → 490 kg (484 sin viento)
        expect(rig.loadPerPoint).toBe(Math.ceil(Math.hypot(W * 1.25, 146.709) / 2));
        expect(rig.loadPerPoint).toBe(490);
    });

    it('modelo sin dimensiones: respaldo con aviso explícito', () => {
        const rig = runSystemSimulation(windy({ paModel: 'L-Acoustics Kara II (SPL 142)' })).logistics.riggingAnalysis;
        expect(rig.windAreaSource).toBe('fallback');
        expect(rig.windAreaM2).toBeCloseTo(12 * 0.40, 6);
        expect(rig.warnings!.some(w => w.includes('ÁREA DE VIENTO ESTIMADA'))).toBe(true);
    });

    it('en interior no hay carga de viento', () => {
        const rig = runSystemSimulation(windy({ venueType: 'indoor' })).logistics.riggingAnalysis;
        expect(rig.windLoadKg).toBe(0);
        expect(rig.warnings).toHaveLength(0);
    });
});
