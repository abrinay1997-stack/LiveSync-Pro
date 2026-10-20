import { describe, it, expect } from 'vitest';
import { analyzeGratingLobes } from '../../../utils/physics/coupling';
import {
    gratingLobeLevelDb,
    evaluateWay,
    WST_RESIDUAL_LOBE_DB,
    LineArrayWay
} from '../../../utils/physics/lineArraySampling';
import { getElementHeight } from '../../../utils/physics/helpers';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { findSpeakerModel } from '../../../constants';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { AppState, SpeakerModel } from '../../../types';

/**
 * LÓBULOS DE REJILLA CON EL FACTOR DE LLENADO DE WST (ronda 5A de la auditoría física 2026-10)
 *
 * Antes: f = c/h con h la altura de la caja y CRÍTICO si f < 4 kHz → "CRÍTICO: Grating lobes
 * aparecen a 983 Hz" en TODO arreglo de K2 (h = 0.35 m), porque cada caja contaba como fuente
 * puntual a todas las frecuencias.
 * Ahora (lineArraySampling.ts): por vía, con su banda, su paso s y su factor de llenado ARF:
 *  - teorema del producto (Kinsler et al., 4.ª ed., §7.4; Olson 1957): en el lóbulo m de la línea
 *    (sin θ_m = m·λ/s) el factor de elemento de una cinta plana de altura ARF·s vale sinc(m·ARF):
 *    L_GL = 20·log10|sin(π·m·ARF)/(π·m·ARF)|;
 *  - primer criterio WST (Urban, Heil & Bauman, JAES 51(10), 2003): s ≤ λ/2 o ARF ≥ 0.8
 *    (residuo 20·log10|sinc(0.8)| = −12.62 dB);
 *  - severo si el lóbulo queda a menos de 6.02 dB del principal (dentro del propio criterio −6 dB).
 */

const C = 343;
const sincDb = (x: number) => 20 * Math.log10(Math.abs(Math.sin(Math.PI * x) / (Math.PI * x)));
const model = (name: string) => findSpeakerModel(name)!.model as SpeakerModel;
const way = (bandHz: [number, number], stepM: number, arf: number): LineArrayWay =>
    ({ name: 'HF', bandHz, stepM, activeRadiatingFactor: arf, source: 'dato del test', estimated: false });

describe('Nivel del lóbulo de rejilla: 20·log10|sinc(m·ARF)| (cálculo independiente)', () => {
    it('ARF 0.8 (mínimo WST) → −12.62 dB; 0.7 → −8.69; 0.6 → −5.94; 0.5 → −3.92; 0 (fuentes puntuales) → 0 dB', () => {
        expect(WST_RESIDUAL_LOBE_DB).toBeCloseTo(sincDb(0.8), 9);
        expect(WST_RESIDUAL_LOBE_DB).toBeCloseTo(-12.62, 2);
        expect(gratingLobeLevelDb(0.7)).toBeCloseTo(-8.69, 2);
        expect(gratingLobeLevelDb(0.6)).toBeCloseTo(-5.94, 2);
        expect(gratingLobeLevelDb(0.5)).toBeCloseTo(20 * Math.log10(2 / Math.PI), 9); // −3.92 dB
        expect(gratingLobeLevelDb(0)).toBe(0);
        // Segundo lóbulo (m = 2) con ARF 0.8: 20·log10|sinc(1.6)| = −14.46 dB
        expect(gratingLobeLevelDb(0.8, 2)).toBeCloseTo(sincDb(1.6), 9);
    });
});

describe('Proyecto de referencia (12 × K2): sin el falso "CRÍTICO … 983 Hz"', () => {
    it('K2 (elemento WST declarado por el fabricante): severidad none y sin aviso en el motor (antes CRÍTICO a 983 Hz)', () => {
        const k2 = model('L-Acoustics K2 (SPL 147)');
        const g = analyzeGratingLobes(24, getElementHeight(k2), REFERENCE_STATE.splayAngles, C, { model: k2 });
        expect(g.severity).toBe('none');
        expect(g.hasGratingLobes).toBe(false);
        expect(g.dataBasis).toBe('declared');
        expect(g.estimated).toBe(false);
        expect(g.criticalFrequencies).toEqual([]);
        // c/h se conserva como dato GEOMÉTRICO (fuentes puntuales con paso h): 343/0.35 = 980 Hz
        expect(g.firstGratingLobeFreq).toBeCloseTo(C / 0.35, 6);

        const r = runSystemSimulation(REFERENCE_STATE);
        expect(r.acousticAnalysis.gratingLobeAnalysis.severity).toBe('none');
        expect(r.acousticAnalysis.structuralWarnings.some(w => w.includes('GRATING'))).toBe(false);
    });

    it('otras cajas de line array del catálogo (Kara II, J8): sin aviso, marcado como ESTIMACIÓN (supuesto WST)', () => {
        for (const name of ['L-Acoustics Kara II (SPL 142)', 'd&b audiotechnik J8 (SPL 145)']) {
            const m = model(name);
            const g = analyzeGratingLobes(12, getElementHeight(m), '', C, { model: m });
            expect(g.severity).toBe('none');
            expect(g.dataBasis).toBe('assumed');
            expect(g.estimated).toBe(true);
            expect(g.recommendation).toContain('ESTIMACIÓN');
        }
    });
});

describe('Arreglos realmente mal espaciados: sí avisan', () => {
    it('columna de cajas de fuente puntual (Yamaha DZR315): CRÍTICO desde c/h, lóbulo a 0 dB (ARF 0, cota conservadora)', () => {
        const st = { ...REFERENCE_STATE, paModel: 'Yamaha DZR315 (SPL 143)', paBoxCount: 4, splayAngles: '0,0,0' } as AppState;
        const r = runSystemSimulation(st);
        const g = r.acousticAnalysis.gratingLobeAnalysis;
        expect(g.severity).toBe('severe');
        expect(g.hasGratingLobes).toBe(true);
        const h = getElementHeight(model('Yamaha DZR315 (SPL 143)'));
        expect(g.criticalFrequencies[0]).toBeCloseTo(r.soundSpeed / h, 6);
        expect(r.acousticAnalysis.structuralWarnings.some(w => w.startsWith('GRATING LOBES: CRÍTICO (ESTIMACIÓN)'))).toBe(true);
    });

    it('vía de HF 1–20 kHz con paso 0.5 m: ARF 0.5 → severo (−3.92 dB desde 1 kHz); 0.7 → moderado (−8.69 dB); 0.85 → sin lóbulos', () => {
        const bad = analyzeGratingLobes(12, 0.5, '', C, { ways: [way([1000, 20000], 0.5, 0.5)] });
        expect(bad.severity).toBe('severe');
        expect(bad.ways[0].onsetHz).toBe(1000);                 // c/s = 686 Hz < cruce: empieza en la banda
        expect(bad.ways[0].lobeLevelDb).toBeCloseTo(sincDb(0.5), 9);
        expect(bad.recommendation).toMatch(/^CRÍTICO: lóbulos de rejilla desde 1000 Hz/);
        expect(analyzeGratingLobes(12, 0.5, '', C, { ways: [way([1000, 20000], 0.5, 0.7)] }).severity).toBe('moderate');
        expect(analyzeGratingLobes(12, 0.5, '', C, { ways: [way([1000, 20000], 0.5, 0.85)] }).severity).toBe('none');
    });

    it('la banda de la vía cuenta: MF con paso 0.35 m hasta el cruce de 480 Hz (< c/2s = 490 Hz) es continua aunque ARF = 0', () => {
        expect(evaluateWay(way([200, 480], 0.35, 0), C).severity).toBe('none');
        // Hasta 900 Hz (entre c/2s = 490 y c/s = 980 Hz): solo con curvatura/apuntado
        const minor = evaluateWay(way([200, 900], 0.35, 0.4), C);
        expect(minor.severity).toBe('minor');
        expect(minor.onsetHz).toBeCloseTo(C / 0.7, 6);
        // Hasta 1.5 kHz con ARF 0.4: lóbulo de −2.42 dB desde 980 Hz → severo
        const severe = evaluateWay(way([200, 1500], 0.35, 0.4), C);
        expect(severe.severity).toBe('severe');
        expect(severe.onsetHz).toBeCloseTo(C / 0.35, 6);
        expect(severe.lobeLevelDb).toBeCloseTo(sincDb(0.4), 9);
    });

    it('sin modelo del catálogo: no evaluable (sin aviso, ESTIMACIÓN); una sola caja: sin lóbulos', () => {
        const g = analyzeGratingLobes(8, 0.44, '', C);
        expect(g.severity).toBe('none');
        expect(g.dataBasis).toBe('unknown');
        expect(g.estimated).toBe(true);
        expect(g.firstGratingLobeFreq).toBeCloseTo(C / 0.44, 6); // elementHeight.test.ts
        expect(analyzeGratingLobes(1, 0.3, '', C, { model: model('Yamaha DZR315 (SPL 143)') }).severity).toBe('none');
    });
});
