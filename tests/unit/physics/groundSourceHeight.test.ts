import { describe, it, expect } from 'vitest';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { calculateGroundEffect, lineArrayGroundSourceHeight } from '../../../utils/physics/acoustics';
import { computeLineArrayChain } from '../../../utils/physics/arrayGeometry';
import { calculateComplexPressureAtPoint } from '../../../utils/physics/coupling';
import { buildArrayElements } from '../../../utils/physics/arrayElements';
import { groundEffectRatio } from '../../../utils/physics/groundReflection';
import { thirdOctaveBandCentres, thirdOctaveSubFrequencies } from '../../../utils/physics/thirdOctave';
import { findSpeakerModel } from '../../../constants';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import type { AppState } from '../../../types';

/**
 * EFECTO SUELO CON LA FUENTE EN EL CENTRO ACÚSTICO DE LA CADENA (ronda 4B de la auditoría física, LOW-3)
 *
 * Antes la tarjeta "Efecto Suelo" ponía la fuente puntual a la altura de la caja SUPERIOR (6 m en el
 * proyecto de referencia). Ahora usa la caja que apunta al oyente (Urban, Heil & Bauman, JAES 51(10),
 * 2003: en un arreglo curvo cada oyente lo cubren sobre todo las cajas que lo apuntan), y se comprueba
 * contra el exceso por suelo del ARREGLO REAL (fuentes imagen caja a caja con Q de onda esférica,
 * calculateComplexPressureAtPoint con σ = 200) por bandas de 1/3 oct.
 */

const SPLAYS = REFERENCE_STATE.splayAngles.split(',').map(Number);
const H = 0.35, SIGMA = 200, C = 343;

/** Exceso por suelo por banda de 1/3 oct (dB): arreglo real o fuente puntual a altura hs. */
const bands = thirdOctaveBandCentres(63, 2000);
const arrayExcess = (d: number) => {
    const st = { ...REFERENCE_STATE, mainPASetup: 'mono' } as AppState;
    const els = buildArrayElements(st, findSpeakerModel(st.paModel)!.model, C).filter(e => e.group?.startsWith('pa-'));
    return bands.map(fc => {
        let a = 0, b = 0;
        for (const f of thirdOctaveSubFrequencies(fc, 21)) {
            a += calculateComplexPressureAtPoint(els, { x: 0, y: d, z: 1.7 }, f, 20, 50, 0, C, false).magnitude ** 2;
            b += calculateComplexPressureAtPoint(els, { x: 0, y: d, z: 1.7 }, f, 20, 50, 0, C, true, SIGMA).magnitude ** 2;
        }
        return 10 * Math.log10(b / a);
    });
};
const pointExcess = (hs: number, d: number) => bands.map(fc => {
    const fs = thirdOctaveSubFrequencies(fc, 21);
    const s = fs.reduce((acc, f) => { const r = groundEffectRatio(hs, 1.7, d, f, SIGMA, C); return acc + r.re * r.re + r.im * r.im; }, 0);
    return 10 * Math.log10(s / fs.length);
});
const rms = (a: number[], b: number[]) => Math.sqrt(a.reduce((s, x, i) => s + (x - b[i]) ** 2, 0) / a.length);

describe('Centro acústico de la cadena para el peine de suelo', () => {
    it('proyecto de referencia a 30 m: la caja que apunta al oyente (4.ª, 6° de inclinación frente a 6.17° de elevación) está a 4.95 m (no a 6 m)', () => {
        const hs = lineArrayGroundSourceHeight(12, SPLAYS, H, 6, 30);
        // Cálculo directo: caja con |θ_i − atan((z_i − 1.7)/(30 − y_i))| mínimo
        const ch = computeLineArrayChain(12, SPLAYS, H, { y: 0, z: 6 });
        const errs = ch.centres.map((c, i) => Math.abs(ch.tilts[i] - Math.atan2(c.z - 1.7, 30 - c.y) * 180 / Math.PI));
        const best = errs.indexOf(Math.min(...errs));
        expect(hs).toBeCloseTo(ch.centres[best].z, 12);
        expect(hs).toBeCloseTo(4.95, 2);
    });

    it('frente al arreglo real (1/3 oct, 63 Hz–2 kHz): error RMS 1.07 dB con el centro acústico frente a 2.70 dB con la caja superior', () => {
        const arr = arrayExcess(30);
        const aimed = rms(pointExcess(lineArrayGroundSourceHeight(12, SPLAYS, H, 6, 30), 30), arr);
        const top = rms(pointExcess(6, 30), arr);
        expect(aimed).toBeCloseTo(1.07, 1);
        expect(top).toBeCloseTo(2.70, 1);
        expect(aimed).toBeLessThan(top / 2);
    });

    it('la tarjeta del motor usa esa altura: primer nulo de hierba a 30 m −10.1 dB en 250 Hz, la banda del nulo del arreglo real (antes −11.3 dB en 218 Hz con 6 m)', () => {
        const r = runSystemSimulation(REFERENCE_STATE);
        const ge = r.acousticAnalysis.groundEffect!;
        const hs = lineArrayGroundSourceHeight(12, SPLAYS, H, 6, 30);
        expect(ge.sourceHeightM).toBeCloseTo(hs, 12);
        const ref = calculateGroundEffect(hs, 1.7, 30, 'grass', r.soundSpeed)!;
        expect(ge.notches).toEqual(ref.notches);
        const first = ge.notches.find(n => n.kind === 'null')!;
        const old = calculateGroundEffect(6, 1.7, 30, 'grass', r.soundSpeed)!.notches.find(n => n.kind === 'null')!;
        expect(old.freq).toBeCloseTo(218, -1);
        expect(old.depthDb).toBeCloseTo(-11.3, 1);
        expect(first.freq).toBeCloseTo(250, -1);
        expect(first.depthDb).toBeCloseTo(-10.1, 1);
    });
});
