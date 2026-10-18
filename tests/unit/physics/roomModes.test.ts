import { describe, it, expect } from 'vitest';
import {
    calculateRoomModes, countRoomModes, weylModeCount, modalBandwidthHz, analyzeRoomModes,
    calculateRT60ByBand, calculateOccupancyCorrection
} from '../../../utils/physics/acoustics';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { AppState } from '../../../types';

/**
 * MODOS DE SALA SIN TRUNCAR + FRECUENCIA DE SCHROEDER (auditoría física 2026-10, MED).
 *
 * Antes: índices p, q, r ≤ 4 → en 30×20×10 m solo 124 de los modos ≤ 200 Hz (el
 * más alto a 80 Hz) y aviso de cruce con cualquier modo a ±5 Hz, también por
 * encima de f_S (régimen estadístico).
 *
 * Referencias:
 *  - f = (c/2)·√((p/L)² + (q/W)² + (r/H)²)  (Kuttruff, Room Acoustics, 5ª ed., ec. 3.13)
 *  - Weyl–Bolt: N(f) ≈ (4π/3)V(f/c)³ + (π/4)S(f/c)² + (L_t/8)(f/c)  (Kuttruff ec. 3.15–3.16)
 *  - f_S = 2000·√(T/V)  (Schroeder & Kuttruff, JASA 34, 1962; Kuttruff ec. 3.43)
 *  - Ancho de banda de media potencia de un modo B = 6.91/(π·T) ≈ 2.2/T (Kuttruff §3.3)
 * Conteo exacto verificado con un script independiente:
 * docs/auditorias/2026-10-fisica/scripts/ronda3c_modes_ref.py (c = 343 m/s).
 */

describe('Modos de sala: enumeración completa (antes p, q, r ≤ 4)', () => {
    it('30×20×10 m: 5566 modos ≤ 200 Hz (antes 124); Weyl–Bolt 5587.5 (−0.4 %)', () => {
        const n = countRoomModes(30, 20, 10, 200);
        expect(n).toBe(5566);
        const list = calculateRoomModes(30, 20, 10, 200);
        expect(list.length).toBe(5566);
        expect(list.filter(m => m.type === 'Axial').length).toBe(68);       // 34 + 23 + 11
        expect(list.filter(m => m.type === 'Tangential').length).toBe(1099);
        expect(list.filter(m => m.type === 'Oblique').length).toBe(4399);
        expect(list[list.length - 1].freq).toBeCloseTo(199.84, 1);          // antes 80 Hz
        const weyl = weylModeCount(30, 20, 10, 200);
        expect(weyl).toBeCloseTo(5587.5, 0);
        expect(Math.abs(n - weyl) / weyl).toBeLessThan(0.01);
    });

    it('10×8×4 m: 353 modos ≤ 200 Hz (Weyl 353.3)', () => {
        expect(countRoomModes(10, 8, 4, 200)).toBe(353);
        expect(calculateRoomModes(10, 8, 4, 200).length).toBe(353);
        expect(weylModeCount(10, 8, 4, 200)).toBeCloseTo(353.3, 1);
    });

    it('frecuencias de Rayleigh: L(1) = c/2L = 5.717 Hz; L(1)W(1) = 10.307 Hz', () => {
        const list = calculateRoomModes(30, 20, 10, 20);
        expect(list[0].freq).toBeCloseTo(343 / 60, 3);
        expect(list[0].type).toBe('Axial');
        const lw = list.find(m => m.axis.trim() === 'L(1) W(1)')!;
        expect(lw.freq).toBeCloseTo(171.5 * Math.sqrt(1 / 900 + 1 / 400), 3);
        expect(lw.type).toBe('Tangential');
    });

    it('ancho de banda modal: B(T = 2 s) = 6.91/(2π) = 1.100 Hz', () => {
        expect(modalBandwidthHz(2)).toBeCloseTo(1.0998, 3);
    });
});

describe('Análisis modal del motor: solo por debajo de Schroeder', () => {
    const indoor = (occ: number, crossoverFreq = 80): AppState =>
        ({ ...REFERENCE_STATE, venueType: 'indoor', venueOccupancy: occ, crossoverFreq } as AppState);

    it('sala de referencia llena (100 %): f_S = 2000·√(T125/V) ≈ 54.9 Hz, modos solo hasta f_S y sin aviso de cruce a 80 Hz', () => {
        const st = indoor(100);
        const occ = calculateOccupancyCorrection(20, 50, 100, 'indoor', 0);
        const t125 = calculateRT60ByBand({
            length: 30, width: 20, height: 10, wallMaterial: 'concrete', ceilingMaterial: 'metal', floorMaterial: 'concrete',
            occupancyPercent: 100, temperatureC: occ.correctedTemperature, humidity: occ.correctedHumidity, pressureKPa: 101.325
        })[125];
        const a = analyzeRoomModes(st, 80)!;
        expect(a.schroederFrequencyHz).toBeCloseTo(2000 * Math.sqrt(t125 / 6000), 6);
        expect(a.schroederFrequencyHz).toBeCloseTo(54.9, 1);
        expect(a.modes.length).toBe(countRoomModes(30, 20, 10, a.schroederFrequencyHz));
        expect(a.modes.every(m => m.freq <= a.schroederFrequencyHz)).toBe(true);
        expect(a.crossoverCollision).toBeNull(); // 80 Hz > f_S: régimen estadístico

        const aa = runSystemSimulation(st).acousticAnalysis;
        expect(aa.structuralWarnings.some(w => w.startsWith('RESONANCIA'))).toBe(false);
        expect(aa.roomModeAnalysis?.modeCountTo200Hz).toBe(5566);
        expect(Math.max(...aa.roomModes.map(m => m.freq))).toBeLessThanOrEqual(aa.roomModeAnalysis!.schroederFrequencyHz);
    });

    it('sala vacía de hormigón (T125 ≈ 31.6 s, f_S ≈ 145 Hz): cruce a 80 Hz sobre el axial L(14) = 80.03 Hz → aviso; a 82 Hz → sin aviso', () => {
        const a80 = analyzeRoomModes(indoor(0), 80)!;
        expect(a80.schroederFrequencyHz).toBeCloseTo(145.0, 0);
        expect(a80.crossoverCollision?.axis.trim()).toBe('L(14)');
        expect(a80.crossoverCollision!.freq).toBeCloseTo(14 * 343 / 60, 3);
        // |80 − 80.033| = 0.033 Hz < B/2 = 1.1/T ≈ 0.035 Hz
        expect(Math.abs(a80.crossoverCollision!.freq - 80)).toBeLessThanOrEqual(a80.modalBandwidthHz / 2);
        expect(analyzeRoomModes(indoor(0), 82)!.crossoverCollision).toBeNull();
        const aa = runSystemSimulation(indoor(0)).acousticAnalysis;
        expect(aa.structuralWarnings.some(w => w.startsWith('RESONANCIA') && w.includes('L(14)'))).toBe(true);
    });
});
