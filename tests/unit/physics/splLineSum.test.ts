import { describe, it, expect } from 'vitest';
import {
    sourceBandPowerAtPoint,
    sourceLevelAtPoint,
    systemLevelAtPoint,
    buildSystemSources,
    SystemSource,
    SplEnv
} from '../../../utils/physics/splEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { AppState } from '../../../types';

/**
 * SUMA DE LÍNEA DE splEngine POR BANDAS (auditoría física 2026-10, MED splEngine.ts:194-209; ronda 4)
 *
 * Antes cada agrupación era una fuente puntual omnidireccional: 'peak' = +20·log10 N y
 * 'program' = +10·log10 N con divergencia esférica desde 1 m. Frente a la suma exacta de 12
 * cajas, 'peak' sobreestimaba +9–10 dB dentro de L²f/2c (Ureda, JAES 52(5), 2004) y
 * 'program' infraestimaba −10.8 dB en campo lejano de baja frecuencia; las torres contaban
 * igual delante que detrás. Ahora: suma compleja caja a caja en bandas de 1/3 de octava
 * (IEC 61260-1) con 5 subfrecuencias en potencia, directividad del elemento y aire ISO 9613-1.
 *
 * Valores de referencia: scripts/ronda4_line_sum_ref.py (Python, suma exacta escrita desde
 * cero con ISO 9613-1 propia, sin el código TS).
 */

const env343: SplEnv = { temperature: 20, humidity: 50, altitude: 0, speedOfSound: 343 };
const envRef: SplEnv = { temperature: 20, humidity: 50, altitude: 0, speedOfSound: 343.99 };

/** 12 fuentes omnidireccionales en línea vertical recta, h = 0.35 m, centrada en z = 0. */
const straightLine = (fc: number): SystemSource => ({
    id: 'line', kind: 'pa', position: { x: 0, y: 0, z: 0 }, nominalSPL: 0, boxCount: 12, delayMs: 0, gainDb: 0,
    elements: Array.from({ length: 12 }, (_, i) => ({ position: { x: 0, y: 0, z: (i - 5.5) * 0.35 }, tiltDeg: 0, directivity: null })),
    bandCentresHz: [fc]
});
const lineDb = (fc: number, d: number) => 10 * Math.log10(sourceBandPowerAtPoint(straightLine(fc), { x: 0, y: d, z: 0 }, env343)[0]);

describe('splEngine: suma de línea frente a la suma exacta de 12 cajas (fila MED del INFORME)', () => {

    it('coincide con la suma exacta (Python) en la mediatriz, 250 Hz–8 kHz, 5–80 m', () => {
        // dB re una caja a 1 m, con aire ISO 9613-1 (20 °C, 50 % HR), c = 343 m/s
        const ref: Record<number, Record<number, number>> = {
            250: { 5: 5.913, 10: 1.130, 20: -4.575, 40: -10.538, 80: -16.590 },
            1000: { 5: -1.305, 10: -5.091, 20: -6.114, 40: -11.034, 80: -16.949 },
            4000: { 5: -2.446, 10: -9.169, 20: -13.547, 40: -18.341, 80: -20.424 },
            8000: { 5: -2.126, 10: -9.447, 20: -16.949, 40: -23.185, 80: -31.360 }
        };
        for (const fc of [250, 1000, 4000, 8000]) {
            for (const d of [5, 10, 20, 40, 80]) {
                expect(lineDb(fc, d)).toBeCloseTo(ref[fc][d], 2);
            }
        }
    });

    it('el modelo anterior (+20·log10 N esférico) sobreestimaba 8.5–10.5 dB a 4–8 kHz dentro de L²f/2c', () => {
        // Sin aire (columna "exacta" del script): 4 kHz 10 m −8.878, 20 m −12.947; 8 kHz 10 m −8.346, 20 m −14.916.
        const exactNoAir: Array<[number, number, number]> = [[4000, 10, -8.878], [4000, 20, -12.947], [8000, 10, -8.346], [8000, 20, -14.916]];
        for (const [, d, ex] of exactNoAir) {
            const oldPeak = 20 * Math.log10(12) - 20 * Math.log10(d);
            const err = oldPeak - ex;
            expect(err).toBeGreaterThan(8.4);
            expect(err).toBeLessThan(10.6);
        }
    });

    it('subgraves: 12 KS28 omni en línea (1.5 m) a 30 m suman de forma coherente: 136.02 dB (antes 126.24, −9.8 dB)', () => {
        // Python: suma exacta en 6 bandas de 31.5–100 Hz con aire, 145 dB de semiespacio por caja.
        const subs = buildSystemSources(REFERENCE_STATE, envRef.speedOfSound).find(s => s.kind === 'sub')!;
        expect(subs.elements).toHaveLength(12);
        const level = sourceLevelAtPoint(subs, { x: 0, y: 30, z: 1.7 }, envRef, 'program');
        expect(level).toBeCloseTo(136.023, 2);
        const oldProgram = 145 + 10 * Math.log10(12) - 20 * Math.log10(Math.hypot(30, 1.7));
        expect(level - oldProgram).toBeCloseTo(9.78, 1);
    });

    it('una sola caja en eje: L_1m − 20·log10 r − aire, promedio de sus 25 bandas (control de la normalización)', () => {
        const one: AppState = { ...REFERENCE_STATE, mainPASetup: 'mono', paBoxCount: 1, splayAngles: '0', subBoxCount: 0, towers: [] };
        const pa = buildSystemSources(one, 343).find(s => s.kind === 'pa')!;
        expect(pa.bandCentresHz).toHaveLength(25);
        // Oyente en el eje de la caja (a la altura de su centro, 6 m) a 20 m
        const near = sourceLevelAtPoint(pa, { x: 0, y: 20, z: 6 }, { ...env343, humidity: 100, temperature: 20 }, 'program');
        // Cota: sin aire sería 147 − 26.02 = 120.98; el aire solo puede restar (≤ 1 dB a 20 m con HR 100 %)
        expect(near).toBeLessThanOrEqual(147 - 20 * Math.log10(20) + 1e-9);
        expect(near).toBeGreaterThan(147 - 20 * Math.log10(20) - 1.0);
    });

    it('las torres ya no cuentan igual delante de sí mismas: 10 m detrás de la torre (su zona) 12.3 dB más que 10 m delante', () => {
        // Antes (fuente puntual omnidireccional): el mismo nivel a ±10 m. Ahora el lóbulo horizontal de la
        // caja (Kara II, 70°, Keele bajo f_pc; elementDirectivity.ts) atenúa hacia el escenario.
        const tower = buildSystemSources(REFERENCE_STATE, envRef.speedOfSound).find(s => s.id === 'tower-0-0')!;
        const front = sourceLevelAtPoint(tower, { x: -8, y: 50, z: 1.7 }, envRef, 'program');
        const behind = sourceLevelAtPoint(tower, { x: -8, y: 70, z: 1.7 }, envRef, 'program');
        expect(behind - front).toBeCloseTo(12.3, 1);
    });

    it("'peak' sigue siendo el techo coherente: nunca menor que 'program'", () => {
        const sources = buildSystemSources(REFERENCE_STATE, envRef.speedOfSound);
        for (const p of [{ x: 0, y: 10, z: 1.7 }, { x: 0, y: 30, z: 1.7 }, { x: 10, y: 50, z: 1.7 }]) {
            expect(systemLevelAtPoint(sources, p, envRef, 'peak')).toBeGreaterThanOrEqual(systemLevelAtPoint(sources, p, envRef, 'program') - 1e-9);
        }
    });
});
