import { describe, it, expect } from 'vitest';
import {
    buildSystemSources,
    buildSubwooferSource,
    sourceBandPowerAtPoint,
    sourceLevelAtPoint,
    SplEnv,
    SystemSource
} from '../../../utils/physics/splEngine';
import { buildConfiguredSubArray, SUB_ARRAY_SPACING_M } from '../../../utils/physics/subwoofer/subArrayLayout';
import { calculateSubwooferAnalysis } from '../../../utils/physics/subwoofer';
import { axialRejectionDb, PointSourceDrive } from '../../../utils/physics/subwoofer/arrayModes';
import { attenuationCoefficient } from '../../../utils/physics/atmospheric';
import { aWeightingDb } from '../../../utils/physics/thirdOctave';
import { findSpeakerModel } from '../../../constants';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { systemMetricsEnv } from '../../../utils/physics/systemLevelMetrics';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { AppState, SpeakerModel } from '../../../types';

/**
 * SUBGRAVES CARDIOIDE Y END-FIRE EN LA SUMA DEL SISTEMA (ronda 5A de la auditoría física 2026-10)
 *
 * Antes: splEngine sumaba los subs como una línea omnidireccional (paso 1.5 m, sin retardos ni
 * polaridades) aunque el proyecto fuera cardioide o end-fire; el panel, el mapa 3D y el PDF no
 * veían ni el rechazo trasero ni la pérdida frontal del arreglo.
 * Ahora: la agrupación 'subs' usa la geometría y el procesado del arreglo CONFIGURADO, de la fuente
 * única subwoofer/subArrayLayout (la del motor de subgraves): CSA = ⌈0.6·N⌉ cajas frontales y el
 * resto 1.5 m detrás, invertidas y retardadas d/c; end-fire = columna con retardos i·d/c.
 * Referencias de los valores: factor de array de monopolos en campo lejano (Kinsler et al.,
 * Fundamentals of Acoustics, 4.ª ed., §7.3–7.4; Olson, Acoustical Engineering, §1.8), los mismos de
 * fabricatedOutputs.test.ts (ronda 3A): CSA 2+1 a λ/4 → 20·log10(3) = 9.54 dB; end-fire 4 a λ/6 →
 * 20·log10(4) = 12.04 dB; end-fire 4 a λ/4 → null trasero.
 */

const C = 343;
const ENV: SplEnv = { temperature: 20, humidity: 50, altitude: 0, speedOfSound: C };
const KS28 = findSpeakerModel(REFERENCE_STATE.subModel)!.model as SpeakerModel;
const F = 62.5; // centro exacto de la banda de 63 Hz (IEC 61260-1, base 2)

type SubState = Pick<AppState, 'subBoxCount' | 'subArrayMode' | 'crossoverFreq' | 'subDistance'>;
const sub = (n: number, mode: AppState['subArrayMode'], spacingM?: number, subDistance = 0): SystemSource =>
    buildSubwooferSource({ subBoxCount: n, subArrayMode: mode, crossoverFreq: 80, subDistance } as SubState, KS28, C, { spacingM });

/** Potencia relativa en la banda de 62.5 Hz evaluada a UNA sola frecuencia (f = 62.5 Hz). */
const p2At62 = (s: SystemSource, p: { x: number; y: number; z: number }): number => {
    const b = s.bandCentresHz.findIndex(f => Math.abs(f - F) < 1e-9);
    return sourceBandPowerAtPoint(s, p, ENV, 'program', { subFrequencies: 1 })[b];
};
const db = (ratio: number) => 10 * Math.log10(ratio);

describe('Geometría: la del motor de subgraves (fuente única, sin duplicar)', () => {
    it('cardioide 12 (8 + 4) y end-fire 12: posiciones, retardos y polaridades = configuración del motor de subgraves', () => {
        for (const mode of ['cardioid', 'end-fire'] as const) {
            const state = { ...REFERENCE_STATE, subArrayMode: mode, subDistance: 2 } as AppState;
            const s = buildSystemSources(state, C).find(x => x.kind === 'sub')!;
            const cfg = calculateSubwooferAnalysis(state, KS28, [], { speedOfSound: C, includeCrossoverAnalysis: false }).configuration;
            expect(s.elements).toHaveLength(12);
            cfg.elements.forEach((e, i) => {
                const k = cfg.delayMatrix.elementIds.indexOf(e.id);
                expect(s.elements[i].position.x).toBeCloseTo(e.position.x, 12);
                expect(s.elements[i].position.y).toBeCloseTo(e.position.y + 2, 12); // fila frontal en y = subDistance
                expect(s.elements[i].delayMs).toBeCloseTo(cfg.delayMatrix.delays[k], 12);
                expect(s.elements[i].polarity).toBe(cfg.delayMatrix.polarities[k] === 'inverted' ? -1 : 1);
            });
        }
    });

    it('valores explícitos: CSA 8 + 4 (traseras 1.5 m detrás, invertidas, 1.5/c = 4.373 ms); end-fire i·1.5/c', () => {
        const csa = sub(12, 'cardioid', undefined, 2).elements;
        const front = csa.filter(e => e.polarity === 1), rear = csa.filter(e => e.polarity === -1);
        expect(front).toHaveLength(8);
        expect(rear).toHaveLength(4);
        front.forEach((e, i) => { expect(e.position).toEqual({ x: (i - 3.5) * 1.5, y: 2, z: 0 }); expect(e.delayMs).toBe(0); });
        rear.forEach((e, i) => {
            expect(e.position.x).toBeCloseTo((i - 1.5) * 1.5, 12);
            expect(e.position.y).toBeCloseTo(2 - SUB_ARRAY_SPACING_M, 12);
            expect(e.delayMs).toBeCloseTo((1.5 / C) * 1000, 9); // 4.373 ms
        });
        const ef = sub(4, 'end-fire').elements;
        ef.forEach((e, i) => {
            expect(e.position.y).toBeCloseTo(-(3 - i) * 1.5, 12); // i = 0 la más trasera
            expect(e.delayMs).toBeCloseTo((i * 1.5 / C) * 1000, 9);
            expect(e.polarity).toBe(1);
        });
    });

    it('omni SIN CAMBIOS: misma línea que antes (paso 1.5 m en y = subDistance, sin procesado) y mismo nivel', () => {
        const s = sub(12, 'omni', undefined, 3);
        s.elements.forEach((e, i) => {
            expect(e.position).toEqual({ x: (i - 5.5) * 1.5, y: 3, z: 0 });
            expect(e.delayMs).toBe(0);
            expect(e.polarity).toBe(1);
        });
        const old: SystemSource = { ...s, elements: s.elements.map(e => ({ position: e.position, tiltDeg: 0, directivity: null })) };
        for (const p of [{ x: 0, y: 30, z: 1.7 }, { x: 7, y: -12, z: 1.7 }]) {
            expect(sourceLevelAtPoint(s, p, ENV, 'program', 'A')).toBe(sourceLevelAtPoint(old, p, ENV, 'program', 'A'));
        }
    });
});

describe('Campo lejano a una frecuencia: los valores verificados de la ronda 3A', () => {
    const R = 20000; // a 2 km el residuo 1/r de campo cercano aún es ~0.01 dB
    // Puntos a R del centro del arreglo, delante (+y) y detrás (−y)
    const at = (s: SystemSource) => {
        const ys = s.elements.map(e => e.position.y);
        const yc = (Math.max(...ys) + Math.min(...ys)) / 2;
        return { front: { x: 0, y: yc + R, z: 0 }, rear: { x: 0, y: yc - R, z: 0 } };
    };

    it('CSA 2 + 1 a λ/4: rechazo 20·log10(3) = 9.54 dB y frontal +9.54 dB sobre una caja (= 3 cajas en fase)', () => {
        const s = sub(3, 'cardioid', C / F / 4);
        const { front, rear } = at(s);
        expect(db(p2At62(s, front) / p2At62(s, rear))).toBeCloseTo(20 * Math.log10(3), 2);
        // Frontal: en la frecuencia de diseño la caja trasera suma EN FASE (CSA a λ/4)
        const one = sub(1, 'omni');
        expect(db(p2At62(s, front) / p2At62(one, front))).toBeCloseTo(20 * Math.log10(3), 2);
    });

    it('end-fire 4 a λ/4: frontal +12.04 dB (4 en fase) y null trasero (> 40 dB de rechazo)', () => {
        const s = sub(4, 'end-fire', C / F / 4);
        const { front, rear } = at(s);
        const one = sub(1, 'omni');
        expect(db(p2At62(s, front) / p2At62(one, front))).toBeCloseTo(20 * Math.log10(4), 2);
        expect(db(p2At62(s, front) / p2At62(s, rear))).toBeGreaterThan(40);
    });

    it('end-fire 4 a λ/6: |AF(180°)| = |sin(4π/3)/sin(π/3)| = 1 → rechazo 20·log10(4) = 12.04 dB', () => {
        const s = sub(4, 'end-fire', C / F / 6);
        const { front, rear } = at(s);
        expect(db(p2At62(s, front) / p2At62(s, rear))).toBeCloseTo(12.04, 2);
    });

    it('misma convención de fase que arrayModes: rechazo del CSA 8 + 4 del proyecto = axialRejectionDb a 62.5 Hz', () => {
        const state = { ...REFERENCE_STATE, subArrayMode: 'cardioid' } as AppState;
        const s = buildSystemSources(state, C).find(x => x.kind === 'sub')!;
        const layout = buildConfiguredSubArray(state, KS28, C);
        const drives: PointSourceDrive[] = layout.elements.map(e => ({ x: e.position.x, y: e.position.y, delayMs: e.delayMs, gainDb: e.gainDb, polarity: e.polarity }));
        const { front, rear } = at(s);
        // A 20 km el ancho de 10.5 m de la fila frontal es despreciable
        expect(db(p2At62(s, front) / p2At62(s, rear))).toBeCloseTo(axialRejectionDb(drives, F, C), 2);
    });
});

describe('Suma exacta a distancia finita (reimplementación independiente en el test)', () => {
    // Proyecto de referencia con la c y el entorno del motor (Cramer 1993, 20 °C, 50 % HR: 343.99 m/s)
    const cRef = runSystemSimulation(REFERENCE_STATE).soundSpeed;
    const envRef = systemMetricsEnv(REFERENCE_STATE, cRef);
    // |p_b|² = (1/5)·Σ_j |Σ_i s_i·e^{−j(k_j·r_i + ω_j·τ_i)}·e^{−a_j·r_i}/r_i|², L = L_1m + 10·log10((1/6)·Σ_b W_b·|p_b|²)
    const bands = [-15, -14, -13, -12, -11, -10].map(n => 1000 * Math.pow(2, n / 3)); // 31.25 … 99.21 Hz
    const exactLevel = (
        boxes: Array<{ x: number; y: number; tau: number; s: number }>,
        p: { x: number; y: number; z: number },
        weighting: 'A' | 'Z'
    ): number => {
        let sum = 0;
        for (const fc of bands) {
            let p2 = 0;
            for (let j = 0; j < 5; j++) {
                const f = fc * Math.pow(2, (j + 0.5) / 15 - 1 / 6);
                const k = (2 * Math.PI * f) / cRef;
                const aNp = attenuationCoefficient(101.325, 293.15, 50, f) * Math.LN10 / 20;
                let re = 0, im = 0;
                for (const b of boxes) {
                    const r = Math.hypot(p.x - b.x, p.y - b.y, p.z);
                    const amp = (b.s * Math.exp(-aNp * r)) / r;
                    const ph = k * r + 2 * Math.PI * f * b.tau;
                    re += amp * Math.cos(ph);
                    im -= amp * Math.sin(ph);
                }
                p2 += (re * re + im * im) / 5;
            }
            sum += p2 * (weighting === 'A' ? Math.pow(10, aWeightingDb(fc) / 10) : 1);
        }
        return 145 + 10 * Math.log10(sum / bands.length); // KS28: 145 dB, dato de semiespacio (sin +6 dB)
    };
    const d = 1.5, tau = d / cRef;
    const csaBoxes = [
        ...Array.from({ length: 8 }, (_, i) => ({ x: (i - 3.5) * d, y: 0, tau: 0, s: 1 })),
        ...Array.from({ length: 4 }, (_, i) => ({ x: (i - 1.5) * d, y: -d, tau, s: -1 }))
    ];
    const efBoxes = Array.from({ length: 12 }, (_, i) => ({ x: 0, y: -(11 - i) * d, tau: i * tau, s: 1 }));
    const front = { x: 0, y: 30, z: 1.7 }, rear = { x: 0, y: -30, z: 1.7 };

    it('proyecto de referencia en CSA (8 + 4): igual a la suma exacta a 1e-9 dB, delante y detrás', () => {
        const s = buildSystemSources({ ...REFERENCE_STATE, subArrayMode: 'cardioid' } as AppState, cRef).find(x => x.kind === 'sub')!;
        for (const p of [front, rear]) {
            for (const w of ['A', 'Z'] as const) {
                expect(sourceLevelAtPoint(s, p, envRef, 'program', w)).toBeCloseTo(exactLevel(csaBoxes, p, w), 9);
            }
        }
        // Antes (línea omni, simétrica): 110.63 dB(A) delante y detrás. Ahora 109.73 delante (la fila
        // trasera cuesta 0.9 dB(A) por debajo de la frecuencia de diseño) y 102.22 detrás (−8.4 dB(A)).
        expect(sourceLevelAtPoint(s, front, envRef, 'program', 'A')).toBeCloseTo(109.73, 2);
        expect(sourceLevelAtPoint(s, rear, envRef, 'program', 'A')).toBeCloseTo(102.22, 2);
    });

    it('proyecto de referencia en end-fire (columna de 12, 16.5 m): igual a la suma exacta; rechazo 18.3 dB en 63 Hz a 30 m', () => {
        const s = buildSystemSources({ ...REFERENCE_STATE, subArrayMode: 'end-fire' } as AppState, cRef).find(x => x.kind === 'sub')!;
        for (const p of [front, rear]) {
            expect(sourceLevelAtPoint(s, p, envRef, 'program', 'A')).toBeCloseTo(exactLevel(efBoxes, p, 'A'), 9);
        }
        const b = s.bandCentresHz.findIndex(f => Math.abs(f - F) < 1e-9);
        const rej = db(sourceBandPowerAtPoint(s, front, ENV)[b] / sourceBandPowerAtPoint(s, rear, ENV)[b]);
        expect(rej).toBeCloseTo(18.25, 1);
    });

    it("'peak' (techo coherente Σ|p_i|) no depende de la polaridad", () => {
        const s = sub(12, 'cardioid');
        const noPol: SystemSource = { ...s, elements: s.elements.map(e => ({ ...e, polarity: 1 as const })) };
        expect(sourceLevelAtPoint(s, rear, envRef, 'peak')).toBeCloseTo(sourceLevelAtPoint(noPol, rear, envRef, 'peak'), 12);
    });
});
