import { describe, it, expect } from 'vitest';
import {
    NORD2000_CLASS_FLOW_RESISTIVITY_KPA, GROUND_FLOW_RESISTIVITY, groundExcessAttenuationDb,
    crowdEffectiveFlowResistivity
} from '../../../utils/physics/groundReflection';

/**
 * RONDA 5B (2026-10-20): resistividades de las clases de suelo de Nord2000.
 * Detalle: docs/auditorias/2026-10-fisica/RONDA5B_STI_SUELO_RIGGING.md §2.
 *
 * Referencias:
 *  - Plovsing & Kragh, Nord2000 Part 1, DELTA AV 1849/00 (2000, rev. 2006): clases A–H.
 *  - CNOSSOS-EU, Directiva (UE) 2015/996, Anexo II, Tabla 2.5.a: mismas clases y valores
 *    (12.5, 31.5, 80, 200, 500, 2000, 20 000, 200 000 kPa·s/m²), con G = 1/1/1/1/0.7/0.3/0/0.
 *  - Embleton, Piercy & Daigle, JASA 74(4):1239, 1983: hierba 150–300; asfalto maduro 30 000;
 *    superficies duras e impermeables 10⁵–10⁶ (rayl cgs = kPa·s/m²).
 */

describe('Clases de impedancia de Nord2000 / CNOSSOS-EU', () => {
    it('A–H = 12.5, 31.5, 80, 200, 500, 2000, 20 000, 200 000 kPa·s/m²', () => {
        expect(Object.values(NORD2000_CLASS_FLOW_RESISTIVITY_KPA)).toEqual([12.5, 31.5, 80, 200, 500, 2000, 20000, 200000]);
        expect(Object.keys(NORD2000_CLASS_FLOW_RESISTIVITY_KPA)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
    });

    it('cada tipo de suelo usa exactamente el valor de su clase (una sola fuente de verdad)', () => {
        for (const spec of Object.values(GROUND_FLOW_RESISTIVITY)) {
            const cls = spec.nord2000Class as keyof typeof NORD2000_CLASS_FLOW_RESISTIVITY_KPA;
            expect(spec.flowResistivityKPa).toBe(NORD2000_CLASS_FLOW_RESISTIVITY_KPA[cls]);
        }
    });

    it('asignaciones con respaldo medido (Embleton 1983) y estimaciones declaradas', () => {
        const g = GROUND_FLOW_RESISTIVITY;
        // Hierba medida 150–300 → clase D (200)
        expect(g.grass.flowResistivityKPa).toBeGreaterThanOrEqual(150);
        expect(g.grass.flowResistivityKPa).toBeLessThanOrEqual(300);
        // Superficies duras e impermeables 10⁵–10⁶ → clase H
        expect(g.concrete.flowResistivityKPa).toBeGreaterThanOrEqual(1e5);
        expect(g.concrete.flowResistivityKPa).toBeLessThanOrEqual(1e6);
        expect(g['grass-compacted'].nord2000Class).toBe('E');
        for (const t of ['grass', 'grass-compacted', 'concrete']) expect(g[t].estimated).toBe(false);
        for (const t of ['sand', 'wood', 'carpet', 'crowd']) expect(g[t].estimated).toBe(true);
    });

    it('público: el suelo de debajo en graves (≤ 177 Hz) y clase A desde 354 Hz (estimación de la ronda 4B)', () => {
        expect(crowdEffectiveFlowResistivity(150, 200)).toBe(200);
        expect(crowdEffectiveFlowResistivity(500, 200)).toBe(NORD2000_CLASS_FLOW_RESISTIVITY_KPA.A);
    });
});

describe('Sensibilidad del primer nulo a la clase (fuente 6 m, oyente 1.7 m, 30 m)', () => {
    // Primer mínimo local del exceso de atenuación, barrido en 1/96 de octava desde 20 Hz
    // (mismo procedimiento que docs/auditorias/2026-10-fisica/scripts/ronda5b_ground_classes.ts).
    const firstNull = (sigma: number | null) => {
        let prev = Infinity, prevF = 0, falling = false;
        for (let f = 20; f <= 4000; f *= Math.pow(2, 1 / 96)) {
            const db = groundExcessAttenuationDb(6, 1.7, 30, f, sigma, 343);
            if (db < prev) falling = true;
            else if (falling) return { f: prevF, db: prev };
            prev = db; prevF = f;
        }
        return { f: NaN, db: NaN };
    };

    it('hormigón H −32.4 dB frente a G −29.6 dB (asfalto envejecido ~30 000 está entre ambas)', () => {
        expect(firstNull(200000).db).toBeCloseTo(-32.37, 1);
        expect(firstNull(20000).db).toBeCloseTo(-29.57, 1);
    });

    it('hierba D −11.3 dB a 218 Hz frente a C −8.0 dB a 189 Hz', () => {
        const d = firstNull(200), cc = firstNull(80);
        expect(d.db).toBeCloseTo(-11.34, 1);
        expect(d.f).toBeCloseTo(218, -1);
        expect(cc.db).toBeCloseTo(-7.97, 1);
        expect(cc.f).toBeCloseTo(189, -1);
    });
});
