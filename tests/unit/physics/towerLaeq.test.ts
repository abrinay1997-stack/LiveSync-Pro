import { describe, it, expect } from 'vitest';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { aWeightingDb, thirdOctaveBandCentres, thirdOctaveSubFrequencies } from '../../../utils/physics/thirdOctave';
import { elementDirectivityDb, resolveHorizontalDirectivity } from '../../../utils/physics/elementDirectivity';
import { attenuationCoefficient } from '../../../utils/physics/atmospheric';
import { calculateCrowdAttenuation } from '../../../utils/physics/coupling';
import { findSpeakerModel } from '../../../constants';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import type { AppState } from '../../../types';

/**
 * NIVEL DE LAS TORRES EN LA BASE DEL OBJETIVO (ronda 4B de la auditoría física 2026-10, MED-3)
 *
 * Antes: `splAtTarget` y `headroomWarning` de cada torre comparaban con el objetivo (LEQ en
 * dB(A)) el nivel de PICO de catálogo con la energía a 2 kHz y sin ponderar (el nivel relativo
 * que usa el trim): 127.6 dB en el proyecto de referencia, así que con objetivo 120 dB(A) la torre
 * "llegaba" sin aviso aunque su LAeq real fuera muy inferior.
 * Ahora: LAeq = suma de energía de las posiciones de la torre por splEngine (caja a caja, bandas
 * de 1/3 oct, ponderación A de IEC 61672-1, aire ISO 9613-1, público) − 12 dB de cresta, en el
 * punto de referencia del delay/trim (66 m, x = −8 m).
 *
 * Referencia independiente: reimplementación directa de la suma por bandas (abajo), con las
 * primitivas verificadas por separado (directividad del elemento, ISO 9613-1, ponderación A).
 */

/** LAeq de una columna recta de n cajas Kara II (sin trim) en P, reimplementado desde cero. */
const independentTowerLaeq = (towerXs: number[], towerY: number, topZ: number, n: number, P: { x: number; y: number; z: number }, c: number): number => {
    const kara = findSpeakerModel('L-Acoustics Kara II (SPL 142)')!.model;
    const h = kara.elementHeight!; // 0.25 m
    const hd = resolveHorizontalDirectivity(kara);
    const params = { nominalVerticalDeg: kara.verticalDispersion, nominalHorizontalDeg: hd.deg, elementHeight: h, horizontalControlHz: hd.controlHz, speedOfSound: c };
    const bands = thirdOctaveBandCentres(63, 16000);
    let total = 0;
    for (const x0 of towerXs) {
        // Columna recta: centro de la caja superior a topZ (convención del motor) y el resto a −i·h
        const boxes = Array.from({ length: n }, (_, i) => ({ x: x0, y: towerY, z: topZ - i * h }));
        let sumW = 0;
        for (const fc of bands) {
            const fs = thirdOctaveSubFrequencies(fc, 5);
            const amps = boxes.map(b => {
                const dx = P.x - b.x, dy = P.y - b.y, dz = P.z - b.z;
                const horiz = Math.hypot(dx, dy), r = Math.hypot(horiz, dz);
                let a = 10 ** (elementDirectivityDb(Math.atan2(dx, dy) * 180 / Math.PI, Math.atan2(dz, horiz) * 180 / Math.PI, fc, params) / 20);
                if (P.z < 2 && b.z < 5 && horiz > 10) a *= 10 ** (-(calculateCrowdAttenuation(horiz - 10, fc, 2) * 0.5) / 20);
                return { a: a / r, r };
            });
            let p2 = 0;
            for (const f of fs) {
                const k = 2 * Math.PI * f / c;
                const air = attenuationCoefficient(101.325, 293.15, 50, f) * Math.LN10 / 20;
                let re = 0, im = 0;
                for (const { a, r } of amps) { const m = a * Math.exp(-air * r); re += m * Math.cos(k * r); im -= m * Math.sin(k * r); }
                p2 += re * re + im * im;
            }
            sumW += (p2 / fs.length) * 10 ** (aWeightingDb(fc) / 10);
        }
        total += 10 ** ((kara.spl + 10 * Math.log10(sumW / bands.length)) / 10);
    }
    return 10 * Math.log10(total) - 12;
};

describe('Torres: LAeq ponderado A en su zona (la base del objetivo)', () => {
    const ref = runSystemSimulation(REFERENCE_STATE);
    const tower = ref.towers.find(t => t.id === 'Delay 1')!;

    it('proyecto de referencia: 111.51 dB(A) LAeq en (−8, 66, 1.7) m, igual a la reimplementación independiente', () => {
        const indep = independentTowerLaeq([-8, 8], 60, 6, 8, { x: -8, y: 66, z: 1.7 }, ref.soundSpeed);
        expect(tower.splAtTarget).toBeCloseTo(indep, 6);
        expect(tower.splAtTarget).toBeCloseTo(111.51, 2);
        // Ronda 5A: el trim usa esta MISMA base (LAeq por bandas en A), así que su nivel de torre es
        // el splAtTarget. Antes (rondas 3B–4B) el trim usaba la energía a 2 kHz sin ponderar: 127.6 dB,
        // 16 dB por encima del LAeq (gainShading.test.ts, caso 7).
        expect(tower.gainTrimReference!.towerLevelDb).toBeCloseTo(tower.splAtTarget, 9);
        expect(tower.gainTrimReference!.depthM).toBeCloseTo(66, 6);
    });

    it('avisa cuando la torre sola no alcanza el objetivo: 105 → sin aviso; 115 y 120 dB(A) → aviso (antes ninguno)', () => {
        expect(tower.headroomWarning).toBe(false);
        for (const t of [115, 120]) {
            const r = runSystemSimulation({ ...REFERENCE_STATE, targetSPL: t } as AppState);
            const tw = r.towers.find(x => x.id === 'Delay 1')!;
            expect(tw.splAtTarget).toBeCloseTo(111.51, 2); // el objetivo no cambia la física
            expect(tw.headroomWarning).toBe(true);
        }
    });

    it('torre de 2 × Kara II: 107.32 dB(A) (antes 119.5 dB de pico a 2 kHz) y la reimplementación coincide', () => {
        const st = { ...REFERENCE_STATE, towers: [{ ...REFERENCE_STATE.towers[0], boxCount: 2 }] } as AppState;
        const r = runSystemSimulation(st);
        const tw = r.towers.find(x => x.id === 'Delay 1')!;
        expect(tw.splAtTarget).toBeCloseTo(independentTowerLaeq([-8, 8], 60, 6, 2, { x: -8, y: 66, z: 1.7 }, r.soundSpeed), 6);
        expect(tw.splAtTarget).toBeCloseTo(107.32, 2);
        expect(tw.gainTrimReference!.towerLevelDb).toBeCloseTo(107.32, 2); // ronda 5A: misma base (antes 119.5 dB a 2 kHz)
        expect(tw.headroomWarning).toBe(false);
        expect(runSystemSimulation({ ...st, targetSPL: 108 } as AppState).towers.find(x => x.id === 'Delay 1')!.headroomWarning).toBe(true);
    });

    it('front fill en la misma base: 6 × Kara II a 3 m → 118.10 dB(A) LAeq (antes 132.5 dB: pico de UNA caja − 20·log10 3)', () => {
        const r = runSystemSimulation({ ...REFERENCE_STATE, frontFill: { ...REFERENCE_STATE.frontFill, enabled: true } } as AppState);
        const ff = r.towers.find(t => t.id === 'Frontfill Zone')!;
        expect(ff.splAtTarget).toBeCloseTo(118.10, 2);
        expect(ff.headroomWarning).toBe(false);
    });
});
