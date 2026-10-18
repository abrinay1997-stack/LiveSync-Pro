import { describe, it, expect } from 'vitest';
import {
    speedOfSoundCramer, waterVapourMoleFraction, effectiveSoundSpeed, windVectorStage,
    meteorologicalToStageWindDirection, travelTimeMs
} from '../../../utils/physics/atmospheric';
import { calculatePhysics } from '../../../utils/physics/helpers';
import { calculateTowerDelayMs } from '../../../utils/physics/delays';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { AppState } from '../../../types';

/**
 * VELOCIDAD DEL SONIDO (CRAMER 1993) Y VIENTO POR TRAYECTO (auditoría física 2026-10, MED).
 *
 * Antes: c = √(γRT)·(1 + 0.0016·HR·T/293.15) + w·cos(dir), el viento sumado a
 * TODOS los trayectos (también en interior) y el rumbo meteorológico de la API
 * escrito tal cual en un campo relativo al escenario.
 *
 * Referencias:
 *  - O. Cramer, JASA 93(5):2510–2516 (1993), ec. (15) y Tabla III; xw con p_sv y
 *    factor de realce de Davis, Metrologia 29 (1992).
 *  - Celeridad efectiva c_eff = c + v·û (Ostashev & Wilson, Acoustics in Moving
 *    Inhomogeneous Media, 2ª ed., 2015; Salomons, Computational Atmospheric
 *    Acoustics, 2001).
 * Valores esperados de Cramer recalculados con un script independiente:
 * docs/auditorias/2026-10-fisica/scripts/ronda3c_cramer_ref.py.
 */

describe('Cramer (1993): velocidad del sonido en aire húmedo', () => {
    it('35 °C / 80 % HR / 101.325 kPa: 354.48 m/s (antes 352.38, −2.11 m/s = 1.69 ms cada 100 m)', () => {
        const c = speedOfSoundCramer(35, 80, 101325);
        expect(c).toBeCloseTo(354.4845, 2);
        expect(waterVapourMoleFraction(35, 80, 101325)).toBeCloseTo(0.04464, 4);
        const old = Math.sqrt(1.4 * 287.05 * 308.15) * (1 + 0.0016 * 0.8 * (308.15 / 293.15));
        expect(old - c).toBeCloseTo(-2.107, 2);
        expect((100 / old - 100 / c) * 1000).toBeCloseTo(1.687, 2);
    });

    it('control: 0 °C, aire seco, 314 ppm de CO2 → 331.45 m/s (a0 = 331.5024 más los términos de p y CO2)', () => {
        expect(speedOfSoundCramer(0, 0, 101325, 0.000314)).toBeCloseTo(331.455, 2);
    });

    it('20 °C / 50 % HR: 343.99 m/s; calculatePhysics devuelve Cramer en aire en reposo', () => {
        expect(speedOfSoundCramer(20, 50)).toBeCloseTo(343.987, 2);
        expect(calculatePhysics(20, 50, 0).speedOfSound).toBeCloseTo(343.987, 2);
        // el viento ya NO se suma a la c global
        expect(calculatePhysics(20, 50, 0, 10, 0).speedOfSound).toBeCloseTo(343.987, 2);
    });

    it('la humedad aumenta c (30 °C: 0 % → 90 % HR, +1.9 m/s)', () => {
        expect(speedOfSoundCramer(30, 90) - speedOfSoundCramer(30, 0)).toBeGreaterThan(1.5);
        expect(speedOfSoundCramer(30, 90)).toBeCloseTo(351.238, 2);
    });
});

describe('Viento por trayecto: c_eff = c + v·û', () => {
    const c = 343;
    const stage = { x: 0, y: 0, z: 6 };

    it('trayecto perpendicular al viento → sin corrección', () => {
        const crosswind = windVectorStage(8, 90); // hacia +x
        expect(crosswind.x).toBeCloseTo(8, 10);
        expect(crosswind.y).toBeCloseTo(0, 10);
        expect(effectiveSoundSpeed(c, crosswind, { x: 0, y: 0, z: 0 }, { x: 0, y: 50, z: 0 })).toBe(c);
    });

    it('a favor / en contra / a 45° del trayecto', () => {
        const to = { x: 0, y: 100, z: 6 };
        expect(effectiveSoundSpeed(c, windVectorStage(5, 0), stage, to)).toBeCloseTo(348, 10);
        expect(effectiveSoundSpeed(c, windVectorStage(5, 180), stage, to)).toBeCloseTo(338, 10);
        expect(effectiveSoundSpeed(c, windVectorStage(5, 45), stage, to)).toBeCloseTo(343 + 5 * Math.SQRT1_2, 10);
        // 100 m con 5 m/s en contra: 100/338 s = 295.86 ms (291.55 ms sin viento)
        expect(travelTimeMs(c, windVectorStage(5, 180), stage, to)).toBeCloseTo(100 / 338 * 1000, 6);
    });

    it('trayecto inclinado: solo cuenta la componente horizontal sobre û', () => {
        // fuente a 6 m, oyente a 1.7 m y 30 m: û_y = 30/√(30² + 4.3²)
        const to = { x: 0, y: 30, z: 1.7 };
        const uy = 30 / Math.hypot(30, 4.3);
        expect(effectiveSoundSpeed(c, windVectorStage(10, 0), stage, to)).toBeCloseTo(c + 10 * uy, 10);
    });

    it('en interior no hay viento', () => {
        const w = calculatePhysics(20, 50, 0, 10, 0, 'indoor').wind;
        expect(w.x).toBe(0);
        expect(w.y).toBe(0);
        expect(calculatePhysics(20, 50, 0, 10, 0, 'outdoor').wind.y).toBeCloseTo(10, 10);
    });
});

describe('Delays de torre con viento por trayecto', () => {
    const base = { paHeight: 6, towerDistance: 60, towerHeight: 8, venueDepth: 100, precedenceMs: 15, speedOfSound: 343 };

    it('viento cruzado (90°) → mismo delay que sin viento', () => {
        const still = calculateTowerDelayMs(base).delayMs;
        expect(calculateTowerDelayMs({ ...base, wind: windVectorStage(10, 90) }).delayMs).toBeCloseTo(still, 10);
    });

    it('5 m/s en contra: delay = d_PA/c_PA + 15 − d_T/c_T con c = 343 + v·û de cada trayecto', () => {
        const r = calculateTowerDelayMs({ ...base, wind: windVectorStage(5, 180) });
        const ref = r.referenceDepth; // 60 + 0.3·40 = 72 m
        expect(ref).toBeCloseTo(72, 10);
        const dPA = Math.hypot(72, 6 - 1.7), dT = Math.hypot(12, 8 - 1.7);
        const expected = (dPA / (343 - 5 * 72 / dPA)) * 1000 + 15 - (dT / (343 - 5 * 12 / dT)) * 1000;
        expect(r.delayMs).toBeCloseTo(expected, 8);
        // +2.59 ms respecto al aire en calma: PA→ref 210.29 → 213.39 ms, torre→ref 39.51 → 40.03 ms
        expect(r.delayMs - calculateTowerDelayMs(base).delayMs).toBeCloseTo(2.588, 2);
    });

    it('proyecto de referencia: c 343.51 → 343.99 m/s (Cramer) y delay de torre 186.05 → 185.82 ms', () => {
        const res = runSystemSimulation(REFERENCE_STATE);
        expect(res.soundSpeed).toBeCloseTo(343.99, 2);
        expect(res.towers[1].delayTime).toBeCloseTo(185.82, 2);
    });

    it('en interior el viento no cambia los delays', () => {
        const indoor = { ...REFERENCE_STATE, venueType: 'indoor' } as AppState;
        const calm = runSystemSimulation(indoor).towers.map(t => t.delayTime);
        const windy = runSystemSimulation({ ...indoor, windSpeed: 12, windDirection: 180 }).towers.map(t => t.delayTime);
        expect(windy).toEqual(calm);
    });
});

describe('Rumbo meteorológico → dirección relativa al escenario', () => {
    it('viento DEL norte con el PA mirando al norte → sopla hacia el escenario (180°)', () => {
        expect(meteorologicalToStageWindDirection(0, 0)).toBe(180);
    });
    it('viento del sur, PA al norte → hacia el público (0°)', () => {
        expect(meteorologicalToStageWindDirection(180, 0)).toBe(0);
    });
    it('viento del norte, PA mirando al este (90°) → hacia +x (90°, derecha mirando al público = sur)', () => {
        expect(meteorologicalToStageWindDirection(0, 90)).toBe(90);
    });
    it('viento del oeste (270°), PA al este → a favor (0°)', () => {
        expect(meteorologicalToStageWindDirection(270, 90)).toBe(0);
    });
});
