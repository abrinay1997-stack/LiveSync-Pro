import { describe, it, expect } from 'vitest';
import {
  calculateGainShading,
  calculateTowerGainTrim,
  towerLevelOffsetDb,
  HAAS_FUSION_WINDOW_MS,
  attenuationCoefficient
} from '../../../utils/physics';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { AppState } from '../../../types';

/**
 * NIVEL DE TORRES DE DELAY (Gain Shading) — auditoría física 2026-10, HIGH
 *
 * CAMBIO DE COMPORTAMIENTO: este archivo fijaba la fórmula errónea
 *   trim = (L_main,1m − 20·log10(d_torre) + 3) − L_torre,1m
 * que compara el nivel del main EN LA TORRE con el nivel de la torre A 1 m: dos
 * puntos distintos. En el proyecto de referencia daba −24.1 dB y dejaba la torre
 * ~20 dB por debajo del main en su propia zona de cobertura.
 *
 * Física correcta: ambos niveles en el MISMO punto de referencia detrás de la
 * torre (el que usa calculateTowerDelayMs para el delay):
 *   trim = L_main(ref) + Δ − L_torre(ref)
 * Δ = +3 dB si la torre llega 5–30 ms después (ventana de fusión de Haas,
 * JAES 20(2), 1972), 0 dB fuera de ella.
 *
 * Los cinco casos originales se conservan con su intención, actualizados al
 * valor físicamente correcto; se añaden la reproducción del ejemplo de la
 * auditoría, el proyecto de referencia y la regla de Δ.
 */

/** Nivel de una fuente puntual a d metros (dB): divergencia esférica 20·log10(d). */
const at = (levelAt1m: number, d: number) => levelAt1m - 20 * Math.log10(d);

describe('Gain Shading (nivel de torres) en un punto de referencia común', () => {

  it('1. Mismo nivel a 1 m y misma distancia al punto: trim = Δ (0 dB sin precedencia)', () => {
    // Antes: calculateGainShading(137, 137, 1) = +3 dB (comparaba a 1 m con +3 fijo).
    expect(calculateGainShading({ mainLevelAtRefDb: at(137, 10), towerLevelAtRefDb: at(137, 10) })).toBeCloseTo(0, 6);
    expect(calculateGainShading({ mainLevelAtRefDb: at(137, 10), towerLevelAtRefDb: at(137, 10), levelOffsetDb: 3 })).toBeCloseTo(3, 6);
  });

  it('2. Torre 2 dB más débil a igual distancia: trim = +2 dB (con Δ = 0)', () => {
    // Antes: +5 dB (2 dB de diferencia + 3 dB fijos, comparando a 1 m).
    expect(calculateGainShading({ mainLevelAtRefDb: at(137, 10), towerLevelAtRefDb: at(135, 10) })).toBeCloseTo(2, 6);
  });

  it('3. Main a 50 m y torre a 10 m del punto: trim = −20·log10(5) = −13.98 dB', () => {
    // Antes: −31 dB, porque comparaba el main a 50 m con la torre a 1 m.
    const trim = calculateGainShading({ mainLevelAtRefDb: at(137, 50), towerLevelAtRefDb: at(137, 10) });
    expect(trim).toBeCloseTo(-13.98, 2);
  });

  it('4. Duplicar la distancia del main al punto baja el trim 6.02 dB; duplicar la de la torre lo sube 6.02 dB', () => {
    const base = calculateGainShading({ mainLevelAtRefDb: at(137, 25), towerLevelAtRefDb: at(137, 10) });
    const mainFar = calculateGainShading({ mainLevelAtRefDb: at(137, 50), towerLevelAtRefDb: at(137, 10) });
    const towerFar = calculateGainShading({ mainLevelAtRefDb: at(137, 25), towerLevelAtRefDb: at(137, 20) });
    expect(mainFar - base).toBeCloseTo(-6.02, 2);
    expect(towerFar - base).toBeCloseTo(6.02, 2);
  });

  it('5. Distancias muy cortas: resultado finito', () => {
    const trim = calculateGainShading({ mainLevelAtRefDb: at(137, 0.1), towerLevelAtRefDb: at(135, 0.1) });
    expect(Number.isFinite(trim)).toBe(true);
    expect(trim).toBeCloseTo(2, 6);
  });

  it('6. Reproduce el ejemplo de la auditoría: 12×K2 vs 8×Kara II, oyente 20 m detrás de la torre (80 m), Δ = +3 → −0.52 dB', () => {
    const mainMax = 147 + 20 * Math.log10(12);   // 168.58 dB @1 m
    const towerMax = 142 + 20 * Math.log10(8);   // 160.06 dB @1 m
    const trim = calculateGainShading({ mainLevelAtRefDb: at(mainMax, 80), towerLevelAtRefDb: at(towerMax, 20), levelOffsetDb: 3 });
    expect(trim).toBeCloseTo(-0.52, 2);
  });

  it('7. Proyecto de referencia: trim en el punto del delay (66 m, en línea con la torre) = −7.65 dB (antes −24.1 dB)', () => {
    const res = runSystemSimulation(REFERENCE_STATE);
    const tower = res.towers.find(t => t.id === 'Delay 1')!;
    expect(tower.gainTrimReference?.depthM).toBeCloseTo(66, 6);
    expect(tower.gainTrimReference?.levelOffsetDb).toBe(3); // precedencia 15 ms ∈ [5, 30]
    expect(tower.gainTrim).toBeCloseTo(-7.65, 1);

    // Cálculo independiente: punto (−8, 66, 1.7) (torre izquierda en x = −8 m),
    // hangs K2 en (±6, 0, 6), torres Kara II en (±8, 60, 6); nivel por fuente =
    // SPL + 10·log10 N − 20·log10 r − α(2 kHz)·r (ISO 9613-1, 20 °C, 50 % HR).
    const alpha = attenuationCoefficient(101.325, 293.15, 50, 2000);
    const P = { x: -8, y: 66, z: 1.7 };
    const r = (q: { x: number; y: number; z: number }) => Math.hypot(q.x - P.x, q.y - P.y, q.z - P.z);
    const lvl = (spl: number, n: number, d: number) => spl + 10 * Math.log10(n) - 20 * Math.log10(d) - alpha * d;
    const esum = (v: number[]) => 10 * Math.log10(v.reduce((s, x) => s + 10 ** (x / 10), 0));
    const main = esum([{ x: -6, y: 0, z: 6 }, { x: 6, y: 0, z: 6 }].map(q => lvl(147, 12, r(q))));
    const towers = esum([{ x: -8, y: 60, z: 6 }, { x: 8, y: 60, z: 6 }].map(q => lvl(142, 8, r(q))));
    expect(tower.gainTrimReference!.mainLevelDb).toBeCloseTo(main, 6);
    expect(tower.gainTrimReference!.towerLevelDb).toBeCloseTo(towers, 6);
    expect(tower.gainTrim).toBeCloseTo(main + 3 - towers, 6);

    // Con el trim aplicado, la torre queda exactamente Δ = +3 dB sobre el main en el punto.
    expect(towers + tower.gainTrim - main).toBeCloseTo(3, 6);
  });

  it('8. Δ por precedencia: +3 dB dentro de la ventana de Haas (5–30 ms), 0 dB fuera', () => {
    expect(HAAS_FUSION_WINDOW_MS).toEqual({ min: 5, max: 30 });
    expect(towerLevelOffsetDb(15)).toBe(3);
    expect(towerLevelOffsetDb(5)).toBe(3);
    expect(towerLevelOffsetDb(30)).toBe(3);
    expect(towerLevelOffsetDb(0)).toBe(0);
    expect(towerLevelOffsetDb(40)).toBe(0);
  });

  it('9. El trim ignora el `level` que ya puso el usuario (es una recomendación absoluta)', () => {
    const env = { temperature: 20, humidity: 50, altitude: 0, speedOfSound: 343.5 };
    const base = calculateTowerGainTrim(REFERENCE_STATE, 0, 343.5, env)!;
    const withLevel = calculateTowerGainTrim({
      ...REFERENCE_STATE,
      towers: [{ ...REFERENCE_STATE.towers[0], level: -6 }]
    } as AppState, 0, 343.5, env)!;
    expect(withLevel.trimDb).toBeCloseTo(base.trimDb, 9);
    expect(calculateTowerGainTrim(REFERENCE_STATE, 5, 343.5, env)).toBeNull();
  });
});
