import { describe, it, expect } from 'vitest';
import { calculateFrequencyDependentCoupling } from '../../../utils/physics/coupling';
import { computeLineArrayChain } from '../../../utils/physics/arrayGeometry';

/**
 * COUPLING FRECUENCIA-DEPENDIENTE CON SPLAY REAL (F4.4; ronda 4 de la auditoría 2026-10)
 *
 * F4.4: el sinc de línea RECTA ignoraba splayAngles. Desde la ronda 4 la ganancia es
 * la de campo lejano hacia el oyente (dB re una caja en su eje), con la cadena de
 * arrayGeometry.computeLineArrayChain (centros de cara, pivote frontal; Ureda, JAES
 * 52(5), 2004), la directividad vertical del elemento (elementDirectivity.ts; Olson
 * 1957; Urban, Heil & Bauman, JAES 51(10), 2003) y el promedio en POTENCIA en 5
 * subfrecuencias de la banda de 1/3 de octava (IEC 61260-1). θ > 0 = oyente por
 * debajo (convención de index.ts).
 */

const C = 343;

/** Lóbulo P(x) de elementDirectivity (sinc hasta π/2 y 1/|x| fuera), reescrito aquí. */
const lobe = (x: number) => {
    const ax = Math.abs(x);
    if (ax < 1e-9) return 1;
    return ax <= Math.PI / 2 ? Math.sin(ax) / ax : 1 / ax;
};
const subFreqs = (fc: number) => [0, 1, 2, 3, 4].map(j => fc * Math.pow(2, (j + 0.5) / 15 - 1 / 6));

describe('calculateFrequencyDependentCoupling', () => {

    it('LF: array recto = factor de array discreto |sin(N·x)/sin x| (forma cerrada)', () => {
        // Antes: con λ > 4h devolvía 20·log10(N) = 21.58 dB sin calcular (heurística).
        // A 63 Hz y 8° bajo el eje, un array recto de 12 × 0.35 m (L = 4.2 m) ya pierde
        // 0.16 dB: x = k·h·sin θ/2, |AF|² = (sin(N x)/sin x)², promediado en potencia en
        // la banda; la caja (h = 0.35 m) es casi omnidireccional a 63 Hz: D = P(k·h/2·sin 8°).
        let pw = 0;
        for (const f of subFreqs(63)) {
            const x = (2 * Math.PI * f / C) * 0.35 * Math.sin(8 * Math.PI / 180) / 2;
            pw += (Math.sin(12 * x) / Math.sin(x)) ** 2;
        }
        const k63 = 2 * Math.PI * 63 / C;
        const d = lobe(k63 * 0.35 / 2 * Math.sin(8 * Math.PI / 180));
        const expected = 10 * Math.log10((pw / 5) * d * d);
        expect(expected).toBeCloseTo(21.42, 2);
        expect(calculateFrequencyDependentCoupling(12, '', 0.35, 8, 63, C)).toBeCloseTo(expected, 6);
    });

    it('on-axis de un array RECTO → 20·log10(N) exacto (coherente, D = 1)', () => {
        const straight = '0,0,0,0,0,0,0,0,0,0,0';
        const g = calculateFrequencyDependentCoupling(12, straight, 0.35, 0, 8000, C);
        expect(g).toBeCloseTo(20 * Math.log10(12), 6);
    });

    it('CRITERIO: el splay CAMBIA el resultado (antes se ignoraba)', () => {
        const straight = calculateFrequencyDependentCoupling(12, '0,0,0,0,0,0,0,0,0,0,0', 0.35, 8, 8000, C);
        const splayed = calculateFrequencyDependentCoupling(12, '1,1,2,2,3,3,4,4,5,5,6', 0.35, 8, 8000, C);
        expect(straight).not.toBeCloseTo(splayed, 1);
    });

    it('ESTABILIDAD: sin nulos de −∞; el barrido de ángulo se mantiene acotado', () => {
        const splay = '1,1,2,2,3,3,4,4,5,5,6';
        let min = Infinity, max = -Infinity;
        for (let d = 0; d <= 30; d += 0.5) {
            const g = calculateFrequencyDependentCoupling(12, splay, 0.35, d, 8000, C);
            expect(g).toBeGreaterThan(-20); // nunca el −∞ del sinc puro
            min = Math.min(min, g);
            max = Math.max(max, g);
        }
        // Rango acotado (antes el sinc caía a valores enormes en los nulos)
        expect(max - min).toBeLessThan(25);
    });

    it('el coupling nunca supera el techo coherente 20·log10(N)', () => {
        const splay = '2,2,3,3,4,4';
        for (let d = 0; d <= 20; d += 2) {
            const g = calculateFrequencyDependentCoupling(8, splay, 0.3, d, 4000, C);
            expect(g).toBeLessThanOrEqual(20 * Math.log10(8) + 0.01);
        }
    });

    it('SIGNO (ronda 4): θ > 0 = oyente ABAJO; un J-array radia hacia abajo', () => {
        // Splay constante de 5° (cajas a 0…55° bajo la horizontal), 8 kHz, ±20°.
        // Referencia independiente (scripts/ronda4_coupling_ref.py, c = 343.99):
        // +20° (abajo) 2.21 dB; −20° (arriba) −13.44 dB. La diferencia se debe a la
        // directividad del elemento: ninguna caja apunta hacia arriba.
        const splay = [0, ...new Array(11).fill(5)].join(',');
        const down = calculateFrequencyDependentCoupling(12, splay, 0.35, 20, 8000, 343.99, { nominalVerticalDeg: 10 });
        const up = calculateFrequencyDependentCoupling(12, splay, 0.35, -20, 8000, 343.99, { nominalVerticalDeg: 10 });
        expect(down).toBeCloseTo(2.207, 2);
        expect(up).toBeCloseTo(-13.437, 2);
        expect(down - up).toBeGreaterThan(10);
    });

    it('DEMOSTRACIÓN del signo anterior: dos inversiones compensadas (Δ < 1e-9 dB)', () => {
        // La fórmula anterior usaba û = (cos θ, +sin θ) (θ > 0 ARRIBA) con la J curvada hacia
        // el público. Con cajas omnidireccionales equivale EXACTAMENTE a la cadena real
        // (retroceso, arrayGeometry) con el oyente ABAJO: φ_antiguo = −φ_real.
        const splays = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6];
        const theta = Math.atan(4.3 / 30);
        const f = 8000, k = 2 * Math.PI * f / C;
        // Antigua: bisagras con y hacia delante, û hacia arriba
        let reO = 0, imO = 0, z = 0, y = 0, cum = 0;
        for (let i = 0; i < 12; i++) {
            const ph = k * (z * Math.sin(theta) + y * Math.cos(theta));
            reO += Math.cos(ph); imO += Math.sin(ph);
            cum += splays[i] || 0;
            z -= 0.35 * Math.cos(cum * Math.PI / 180);
            y += 0.35 * Math.sin(cum * Math.PI / 180);
        }
        // Real: bisagras de computeLineArrayChain, û hacia abajo
        const { hinges } = computeLineArrayChain(12, splays, 0.35);
        let reR = 0, imR = 0;
        for (const p of hinges) {
            const ph = k * (p.y * Math.cos(theta) - p.z * Math.sin(theta));
            reR += Math.cos(ph); imR += Math.sin(ph);
        }
        expect(20 * Math.log10(Math.hypot(reO, imO))).toBeCloseTo(20 * Math.log10(Math.hypot(reR, imR)), 9);
    });

    it('proyecto de referencia (12 × K2, θ = 8.16°): 1 kHz 14.60 dB, 8 kHz 5.86 dB', () => {
        // Referencia independiente (scripts/ronda4_coupling_ref.py, c = 343.99 m/s, K2:
        // h = 0.35 m, guía 10°): 14.6007 y 5.8632 dB. Antes (omnidireccional, bisagras,
        // promedio de |AF| en 3 frecuencias): 14.36 y 12.01 dB.
        const theta = Math.atan(4.3 / 30) * 180 / Math.PI;
        const splay = '1,1,2,2,3,3,4,4,5,5,6';
        expect(calculateFrequencyDependentCoupling(12, splay, 0.35, theta, 1000, 343.99, { nominalVerticalDeg: 10 })).toBeCloseTo(14.6007, 3);
        expect(calculateFrequencyDependentCoupling(12, splay, 0.35, theta, 8000, 343.99, { nominalVerticalDeg: 10 })).toBeCloseTo(5.8632, 3);
    });
});
