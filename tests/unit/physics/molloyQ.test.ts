import { describe, it, expect } from 'vitest';
import { molloyDirectivityFactor, calculateRoomAcoustics } from '../../../utils/physics/acoustics';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import type { AppState } from '../../../types';

/**
 * FACTOR DE DIRECTIVIDAD Q POR MOLLOY (auditoría física 2026-10, LOW acoustics.ts:297; ronda 4)
 *
 *   Q = 180° / arcsin( sin(θ/2) · sin(φ/2) )
 *   C. T. Molloy, JASA 20(4):387–405 (1948); Davis & Patronis, "Sound System Engineering", 3.ª ed.
 *
 * Antes: Q = 36000/(H·V), que da 8.0 para 90° × 50° (Molloy: 10.35, valor de control del INFORME)
 * y H = 90° fijo para cualquier modelo. Q alimenta la distancia crítica y el término de campo
 * directo del STI (IEC 60268-16, q = Q·A/(16πr²)).
 */

describe('Q de Molloy', () => {
    it('90° × 50° → 10.35 (36000/(H·V) daba 8.0)', () => {
        expect(molloyDirectivityFactor(90, 50)).toBeCloseTo(10.35, 2);
        expect(36000 / (90 * 50)).toBeCloseTo(8.0, 6);
    });

    it('semiespacio 180° × 180° → Q = 2 exacto (arcsin 1 = 90°)', () => {
        expect(molloyDirectivityFactor(180, 180)).toBeCloseTo(2, 10);
        // coberturas mayores de 180° se recortan (la fórmula no las cubre)
        expect(molloyDirectivityFactor(360, 360)).toBeCloseTo(2, 10);
    });

    it('simétrica en θ ↔ φ y decreciente con la cobertura', () => {
        expect(molloyDirectivityFactor(60, 40)).toBeCloseTo(molloyDirectivityFactor(40, 60), 12);
        expect(molloyDirectivityFactor(60, 40)).toBeGreaterThan(molloyDirectivityFactor(90, 40));
    });

    it('sala de referencia (100 % de ocupación): K2 a 70° × (10° + 35°) → Q 14.20 y Dc 14.64 m (ronda 4: 13.90 y 14.49 m; antes 8.70 y 11.46 m)', () => {
        // Cobertura horizontal publicada del K2 (Panflex 70°, elementDirectivity) y vertical = guía 10° +
        // Σ_{i≥1} s_i = 35° (splays 1,1,2,2,3,3,4,4,5,5,6). Ronda 4B (LOW-2): splays[0] = 1° es el ángulo de
        // SITIO (bumper → caja 1): gira el arreglo pero no lo abre. La ronda 4 lo sumaba (φ = 46°, Q = 13.90).
        const indoor: AppState = { ...REFERENCE_STATE, venueType: 'indoor', venueOccupancy: 100 };
        const ra = calculateRoomAcoustics(indoor, indoor.paBoxCount, indoor.splayAngles);
        const q = 180 / (Math.asin(Math.sin(35 * Math.PI / 180) * Math.sin(22.5 * Math.PI / 180)) * 180 / Math.PI);
        expect(ra.directivityQ).toBeCloseTo(q, 10);
        expect(ra.directivityQ).toBeCloseTo(14.20, 2);
        // Dc = 0.057·√(Q·V/T) (Kuttruff, ec. 5.40)
        expect(ra.criticalDistance).toBeCloseTo(0.057 * Math.sqrt(q * ra.volume! / ra.rt60), 10);
        expect(ra.criticalDistance).toBeCloseTo(14.64, 2);
    });

    it('el ángulo de sitio no cambia Q (−3°, 1° o 5° de sitio → 14.20) y φ nunca baja de la guía de la caja', () => {
        const indoor: AppState = { ...REFERENCE_STATE, venueType: 'indoor', venueOccupancy: 100 };
        for (const site of [-3, 1, 5]) {
            const sp = `${site},1,2,2,3,3,4,4,5,5,6`;
            expect(calculateRoomAcoustics({ ...indoor, splayAngles: sp }, 12, sp).directivityQ).toBeCloseTo(14.20, 2);
        }
        // Splays entre cajas negativos (J invertida, sin sentido físico): φ se limita a V_el = 10° → Q = Molloy(70, 10)
        expect(calculateRoomAcoustics({ ...indoor, splayAngles: '0,-2,-2' }, 3, '0,-2,-2').directivityQ)
            .toBeCloseTo(molloyDirectivityFactor(70, 10), 10);
    });
});
