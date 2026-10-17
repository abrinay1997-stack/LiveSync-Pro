import { describe, it, expect } from 'vitest';
import { computeLineArrayChain, calculateBeamformingAnalysis } from '../../../utils/physics';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { findSpeakerModel } from '../../../constants';
import { AppState, SpeakerModel } from '../../../types';

/**
 * GEOMETRÍA DE LA CADENA DEL LINE ARRAY (auditoría física 2026-10, MED index.ts:229-275)
 *
 * Antes: z_i = top − i·h·cos(θ_i), y_i = 0 (cada caja proyectada con su propio
 * ángulo sobre toda la altura acumulada y sin retroceso en profundidad).
 * Ahora (utils/physics/arrayGeometry.ts): cuerpo rígido con pivote frontal,
 *   H_{i+1} = H_i + h·u(θ_i),  C_i = H_i + (h/2)·u(θ_i),  u(θ) = (−sin θ, −cos θ),
 * θ_i = Σ_{k≤i} s_k (Ureda, JAES 52(5), 2004: elementos girados por su ángulo
 * acumulado sobre una cadena de segmentos de longitud h).
 *
 * Valores de referencia calculados de forma independiente (sumas cerradas en
 * docs/auditorias/2026-10-fisica/RONDA3B_DIRECTIVIDAD_HEATMAP.md) para el arreglo de la
 * auditoría: 12 × K2, h = 0.35 m, splays 1,1,2,2,3,3,4,4,5,5,6 (θ_11 = 36°).
 */

const H = 0.35;
const REF_SPLAYS = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6];
const rad = Math.PI / 180;

const circumcentre = (a: { y: number; z: number }, b: { y: number; z: number }, c: { y: number; z: number }) => {
    const d = 2 * (a.y * (b.z - c.z) + b.y * (c.z - a.z) + c.y * (a.z - b.z));
    const a2 = a.y * a.y + a.z * a.z, b2 = b.y * b.y + b.z * b.z, c2 = c.y * c.y + c.z * c.z;
    return {
        y: (a2 * (b.z - c.z) + b2 * (c.z - a.z) + c2 * (a.z - b.z)) / d,
        z: (a2 * (c.y - b.y) + b2 * (a.y - c.y) + c2 * (b.y - a.y)) / d
    };
};

describe('computeLineArrayChain: geometría de cuerpo rígido con pivote frontal', () => {

    it('array recto (splay 0): z_i = top − i·h, y_i = 0', () => {
        const chain = computeLineArrayChain(8, [], H, { y: 0, z: 10 });
        chain.centres.forEach((c, i) => {
            expect(c.z).toBeCloseTo(10 - i * H, 12);
            expect(c.y).toBeCloseTo(0, 12);
        });
    });

    it('splay constante δ: bisagras sobre un círculo R = h/(2·sin(δ/2)) y centros sobre R·cos(δ/2)', () => {
        const delta = 5;
        const chain = computeLineArrayChain(10, new Array(10).fill(delta), H, { y: 0, z: 10 });
        const O = circumcentre(chain.hinges[0], chain.hinges[1], chain.hinges[2]);
        const R = H / (2 * Math.sin(delta / 2 * rad)); // 4.0120 m para h = 0.35 m, δ = 5°
        expect(R).toBeCloseTo(4.0120, 3);
        for (const p of chain.hinges) expect(Math.hypot(p.y - O.y, p.z - O.z)).toBeCloseTo(R, 9);
        for (const p of chain.centres) expect(Math.hypot(p.y - O.y, p.z - O.z)).toBeCloseTo(R * Math.cos(delta / 2 * rad), 9);
        // El centro de curvatura queda DETRÁS del array (y < 0): array convexo hacia el público.
        expect(O.y).toBeLessThan(0);
    });

    it('arreglo de referencia de la auditoría: bisagra inferior 0.54 m más baja y 0.95 m más atrás que el modelo antiguo', () => {
        const top = 6;
        const chain = computeLineArrayChain(12, REF_SPLAYS, H, { y: 0, z: top });
        expect(chain.tilts[11]).toBe(36);
        // Modelo antiguo: z_11 = top − 11·h·cos(36°) = top − 3.1147 m, y = 0.
        const oldDrop = 11 * H * Math.cos(36 * rad);
        expect(oldDrop).toBeCloseTo(3.1147, 4);
        // Bisagras (puntos de rigging): Σ_{i=0..10} h·(cos θ_i, sin θ_i) = (3.6538, 0.9517) m.
        const hingeDrop = chain.hinges[0].z - chain.hinges[11].z;
        const hingeBack = chain.hinges[0].y - chain.hinges[11].y;
        expect(hingeDrop).toBeCloseTo(3.6538, 3);
        expect(hingeBack).toBeCloseTo(0.9517, 3);
        expect(hingeDrop - oldDrop).toBeCloseTo(0.539, 3); // "0.54 m demasiado alta" (informe)
        // Centros acústicos (cara frontal): (h/2)·Σ[u(θ_i)+u(θ_{i+1})] = (3.6204, 1.0515) m.
        // La diferencia con las bisagras es (h/2)·[u(θ_11) − u(θ_0)].
        const centreDrop = chain.centres[0].z - chain.centres[11].z;
        const centreBack = chain.centres[0].y - chain.centres[11].y;
        expect(centreDrop).toBeCloseTo(3.6204, 3);
        expect(centreBack).toBeCloseTo(1.0515, 3);
        expect(centreDrop - oldDrop).toBeCloseTo(0.506, 3);
    });

    it('paso entre centros = h·cos(Δθ/2) en la dirección del ángulo medio', () => {
        const chain = computeLineArrayChain(12, REF_SPLAYS, H, { y: 0, z: 6 });
        for (let i = 0; i < 11; i++) {
            const dTheta = chain.tilts[i + 1] - chain.tilts[i];
            const step = Math.hypot(chain.centres[i + 1].y - chain.centres[i].y, chain.centres[i + 1].z - chain.centres[i].z);
            expect(step).toBeCloseTo(H * Math.cos(dTheta / 2 * rad), 12);
            const mid = (chain.tilts[i] + chain.tilts[i + 1]) / 2;
            const dirAngle = Math.atan2(-(chain.centres[i + 1].y - chain.centres[i].y), -(chain.centres[i + 1].z - chain.centres[i].z)) / rad;
            expect(dirAngle).toBeCloseTo(mid, 9);
        }
    });
});

describe('buildArrayElements usa la geometría de cadena (beamforming)', () => {
    it('proyecto de referencia (12×K2 a 6 m): caja inferior en z = 2.380 m, y = −1.051 m', () => {
        const pa = findSpeakerModel(REFERENCE_STATE.paModel, { category: 'top' })!.model as SpeakerModel;
        const state: AppState = { ...REFERENCE_STATE, mainPASetup: 'mono', towers: [], beamformingConfig: { ...REFERENCE_STATE.beamformingConfig!, frequencies: [1000], gridResolution: 'low' } };
        const bf = calculateBeamformingAnalysis(state, pa, 343)!;
        const pas = bf.elements.filter(e => e.delay === 0);
        expect(pas).toHaveLength(12);
        expect(pas[0].position.z).toBeCloseTo(6, 9);
        expect(pas[0].position.y).toBeCloseTo(0, 9);
        // Antes: z = 6 − 3.115 = 2.885 m, y = 0.
        expect(pas[11].position.z).toBeCloseTo(6 - 3.6204, 3);
        expect(pas[11].position.y).toBeCloseTo(-1.0515, 3);
        expect(pas[11].splayAngle).toBe(36);
    });
});
