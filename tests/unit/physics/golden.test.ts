import { describe, it, expect } from 'vitest';
import { calculateComplexPressureAtPoint } from '../../../utils/physics/coupling';
import { calculateTotalSubwooferPressure } from '../../../utils/physics/subwoofer/subwooferPhysics';
import { calculateSPLAtDistance } from '../../../utils/physics/timeAlignment/arrivalTimeCalculator';
import { calculateRoomAcoustics } from '../../../utils/physics/acoustics';
import { ArrayElement } from '../../../types';
import { SubwooferElement, BoundaryCoupling } from '../../../utils/physics/subwoofer/types';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';

/**
 * SUITE GOLDEN (Fase 0 del plan de corrección)
 *
 * Verdades físicas externas — casos de libro de texto que NO dependen de
 * decisiones de modelado. Si alguno falla, la física core está rota.
 */

const C = 343; // m/s

// Nota de geometría (convención {x: ancho, y: profundidad, z: altura}):
// los elementos y el observador se colocan a z=2.5 m de altura para quedar
// fuera del gate de "crowd attenuation" de calculateElementContribution
// (se activa con observador < 2 m de altura y elemento con delay > 0), que
// de otro modo rompería la simetría de los casos de interferencia pura.
const makeElement = (overrides: Partial<ArrayElement> = {}): ArrayElement => ({
    index: 0,
    position: { x: 0, y: 0, z: 2.5 },
    splayAngle: 0,
    delay: 0,
    gain: 0,
    model: 'test',
    verticalDispersion: 90,
    horizontalDispersion: 120,
    nominalSPL: 100,
    ...overrides
});

const NO_COUPLING: BoundaryCoupling = {
    groundDistance: 0,
    wallDistance: null,
    sideWallDistance: null,
    couplingGain: 0,
    couplingType: 'full-space',
    effectiveMaxFrequency: 500
};

const makeSub = (overrides: Partial<SubwooferElement> = {}): SubwooferElement => ({
    id: 'sub',
    position: { x: 0, y: 0, z: 0 },
    orientation: 0,
    model: 'test-sub',
    nominalSPL: 135,
    delay: 0,
    polarity: 'normal',
    gain: 0,
    boundaryCoupling: NO_COUPLING,
    mutualCouplingFactor: 1.0,
    role: 'single',
    groupIndex: 0,
    ...overrides
});

// Punto de observación en el eje (elevación y azimut = 0 respecto a los elementos)
const onAxisPoint = (distance: number) => ({ x: 0, y: distance, z: 2.5 });

const env = { freq: 1000, temp: 20, hum: 50, alt: 0 };

const splAtPoint = (elements: ArrayElement[], distance: number, freq = env.freq) =>
    calculateComplexPressureAtPoint(elements, onAxisPoint(distance), freq, env.temp, env.hum, env.alt, C).spl;

describe('GOLDEN: suma de dos fuentes (interferencia de libro de texto)', () => {

    it('dos fuentes idénticas en fase suman +6.02 dB sobre una', () => {
        const one = splAtPoint([makeElement()], 20);
        const two = splAtPoint([makeElement(), makeElement({ index: 1 })], 20);
        expect(two - one).toBeCloseTo(6.02, 1);
    });

    it('dos fuentes idénticas en contrafase (delay = T/2) cancelan > 40 dB', () => {
        const halfPeriodMs = 1000 / (2 * env.freq);
        const one = splAtPoint([makeElement()], 20);
        const two = splAtPoint([makeElement(), makeElement({ index: 1, delay: halfPeriodMs })], 20);
        expect(one - two).toBeGreaterThan(40);
    });

    it('dos fuentes a 90° (delay = T/4) suman +3.01 dB', () => {
        const quarterPeriodMs = 1000 / (4 * env.freq);
        const one = splAtPoint([makeElement()], 20);
        const two = splAtPoint([makeElement(), makeElement({ index: 1, delay: quarterPeriodMs })], 20);
        expect(two - one).toBeCloseTo(3.01, 1);
    });
});

describe('GOLDEN: ley del inverso del cuadrado', () => {

    it('−6.02 dB por duplicación de distancia', () => {
        expect(calculateSPLAtDistance(135, 1) - calculateSPLAtDistance(135, 2)).toBeCloseTo(6.02, 2);
        expect(calculateSPLAtDistance(135, 10) - calculateSPLAtDistance(135, 20)).toBeCloseTo(6.02, 2);
    });

    it('−20 dB por década de distancia', () => {
        expect(calculateSPLAtDistance(135, 1) - calculateSPLAtDistance(135, 10)).toBeCloseTo(20, 2);
    });
});

describe('GOLDEN: Eyring + aire, T_mid (sala de referencia 30×20×10 de hormigón, vacía)', () => {

    it('RT60 = T_mid de 0.161·V/(−S·ln(1−α) + 4mV) con α por banda del hormigón', () => {
        // Auditoría física 2026-10: antes se fijaba Sabine sin aire con α único
        // 0.03 → 0.161·6000/(2200·0.03) = 14.64 s. Ahora (Kuttruff, Room
        // Acoustics, Eyring con absorción del aire; T_mid según ISO 3382-1):
        //   α_hormigón(500 Hz) = 0.02, α_hormigón(1 kHz) = 0.03 (constants.ts)
        //   aire 20 °C / 50 % HR (ISO 9613-1 exacta): 2.728 dB/km @500, 4.665 dB/km @1k
        //   m = (dB/m)/(10·log10 e)
        const state = {
            ...REFERENCE_STATE,
            venueType: 'indoor' as const,
            venueOccupancy: 0,
            roomDimensions: {
                length: 30, width: 20, height: 10,
                wallMaterial: 'concrete', ceilingMaterial: 'concrete', floorMaterial: 'concrete'
            }
        };
        const { rt60 } = calculateRoomAcoustics(state as any, 12, '');
        const V = 6000, S = 2200;
        const T = (alpha: number, dBkm: number) =>
            (0.161 * V) / (-S * Math.log(1 - alpha) + 4 * (dBkm / 1000 / (10 * Math.LOG10E)) * V);
        const expected = (T(0.02, 2.728) + T(0.03, 4.665)) / 2; // = 13.32 s
        expect(expected).toBeCloseTo(13.32, 2);
        expect(rt60).toBeCloseTo(expected, 2);
    });
});

describe('GOLDEN: CSA cardioide (stack invertido, física de libro)', () => {
    // Frecuencia objetivo 80 Hz → λ = 4.2875 m, spacing = λ/4 = 1.0719 m
    // Rear: delay = spacing/c, polaridad invertida, misma ganancia.
    // Teoría: hacia atrás cancelación profunda; hacia delante suma ≈ +6 dB
    // (2·d/c de retardo + inversión = 360° a f0 → en fase).
    const f0 = 80;
    const spacing = C / f0 / 4;
    const rearDelayMs = (spacing / C) * 1000;

    const front = makeSub({ id: 'front', position: { x: 0, y: 0, z: 0 } });
    const rear = makeSub({
        id: 'rear',
        position: { x: 0, y: -spacing, z: 0 },
        delay: rearDelayMs,
        polarity: 'inverted'
    });

    const single = (dist: number) =>
        calculateTotalSubwooferPressure([front], { x: 0, y: dist, z: 0 }, f0, C).spl;
    const pair = (dist: number) =>
        calculateTotalSubwooferPressure([front, rear], { x: 0, y: dist, z: 0 }, f0, C).spl;

    it('rechazo trasero > 25 dB en el eje trasero a 20 m', () => {
        const rejection = pair(20) - pair(-20);
        expect(rejection).toBeGreaterThan(25);
    });

    it('suma frontal ≈ +6 dB sobre una caja sola (±1 dB en campo lejano)', () => {
        expect(pair(40) - single(40)).toBeGreaterThan(5);
        expect(pair(40) - single(40)).toBeLessThan(6.5);
    });
});

describe('GOLDEN: end-fire 4 elementos @ λ/4', () => {
    const f0 = 80;
    const spacing = C / f0 / 4;
    const stepMs = (spacing / C) * 1000;

    // Sub 0 = el más trasero (dispara primero), cada uno hacia el público retrasa stepMs.
    // Posiciones: y = −3s (trasero) … y = 0 (frontal). Público en y > 0.
    const elements = [0, 1, 2, 3].map(i =>
        makeSub({
            id: `ef-${i}`,
            position: { x: 0, y: -(3 - i) * spacing, z: 0 },
            delay: i * stepMs
        })
    );
    const single = [makeSub({ id: 'solo', position: { x: 0, y: 0, z: 0 } })];

    const spl = (els: SubwooferElement[], dist: number) =>
        calculateTotalSubwooferPressure(els, { x: 0, y: dist, z: 0 }, f0, C).spl;

    it('ganancia frontal ≈ +12 dB (4 fuentes coherentes) en campo lejano', () => {
        const gain = spl(elements, 60) - spl(single, 60);
        expect(gain).toBeGreaterThan(11);
        expect(gain).toBeLessThan(12.5);
    });

    it('rechazo trasero > 20 dB (polaridades alternantes hacia atrás)', () => {
        const rejection = spl(elements, 60) - spl(elements, -60);
        expect(rejection).toBeGreaterThan(20);
    });
});
