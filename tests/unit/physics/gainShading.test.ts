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

  it('7. Proyecto de referencia: trim en el punto del delay (66 m, en línea con la torre) = −3.97 dB con directividad por caja (antes −7.65 sin directividad, −24.1 con el bug original)', () => {
    // CAMBIO (ronda 3B, directividad del elemento): antes cada agrupación era una
    // fuente puntual (10·log10 N) y el trim salía −7.65 dB. El punto (−8, 66, 1.7)
    // está 6 m detrás y 4.3 m por debajo de la torre: ~30° bajo el eje de una
    // columna recta de Kara II (h = 0.25 m), −6…−8 dB a 2 kHz; y las cajas bajas
    // del main (36° hacia abajo) apenas llegan a 66 m. Ahora el trim suma caja a
    // caja con la directividad del elemento (elementDirectivity.ts).
    const res = runSystemSimulation(REFERENCE_STATE);
    const tower = res.towers.find(t => t.id === 'Delay 1')!;
    expect(tower.gainTrimReference?.depthM).toBeCloseTo(66, 6);
    expect(tower.gainTrimReference?.levelOffsetDb).toBe(3); // precedencia 15 ms ∈ [5, 30]
    expect(tower.gainTrim).toBeCloseTo(-3.97, 1);

    // Cálculo independiente (sin funciones del motor salvo α de ISO 9613-1):
    // punto P = (−8, 66, 1.7); f = 2 kHz; c = velocidad del sonido de la simulación.
    // Cada caja: L = SPL − 20·log10 r − α·r + D_v + D_h (suma de energía), con
    //   D_v = 20·log10 P((k·h_ef/2)·sin|θ_off|), h_ef = min(h, 4/(k·sin(θ_nom/2))),
    //   D_h = 20·log10 P(4·|az|/θ_h), P(x) = sinc(x) si x ≤ π/2, 1/x si no; techo −30 dB.
    // Main: 12 × K2 (h 0.35 m, θ_nom 10°, θ_h 70°) en cadena de pivote frontal
    // (C_i = H_i + h/2·u(θ_i)), caja superior en (±6, 0, 6). Torre: 8 × Kara II
    // (h 0.25 m, θ_nom 10°, θ_h 70°) en (±8, 60, 6 − 0.25·i), sin inclinación.
    const f = 2000, c = res.soundSpeed, k = 2 * Math.PI * f / c;
    const alpha = attenuationCoefficient(101.325, 293.15, 50, f);
    const P = { x: -8, y: 66, z: 1.7 };
    const env = (x: number) => { const a = Math.abs(x); return a < 1e-9 ? 1 : a <= Math.PI / 2 ? Math.sin(a) / a : 1 / a; };
    const boxDb = (q: { x: number; y: number; z: number }, tilt: number, h: number, spl: number, isTower: boolean) => {
      const dx = P.x - q.x, dy = P.y - q.y, dz = P.z - q.z;
      const r = Math.hypot(dx, dy, dz);
      const az = Math.abs(Math.atan2(dx, dy)) * 180 / Math.PI;
      const off = Math.min(90, Math.abs(Math.atan2(dz, Math.hypot(dx, dy)) * 180 / Math.PI + tilt));
      const hEf = Math.min(h, 4 / (k * Math.sin(5 * Math.PI / 180)));
      const d = Math.max(-30, 20 * Math.log10(env(k * hEf / 2 * Math.sin(off * Math.PI / 180)) * env(4 * az / 70)));
      // Término de público del motor (coupling.calculateElementContribution): solo cajas
      // de torre por debajo de 5 m con > 10 m de recorrido horizontal; a 2 kHz y 2 p/m²,
      // 0.5 · 0.12 dB/m · (d_h − 10). Aquí afecta a las 3 cajas bajas de la torre lejana.
      const hd = Math.hypot(dx, dy);
      const crowd = isTower && q.z < 5 && hd > 10 ? 0.5 * Math.min(0.12 * (hd - 10), 20) : 0;
      return spl - 20 * Math.log10(r) - alpha * r + d - crowd;
    };
    const esum = (v: number[]) => 10 * Math.log10(v.reduce((acc, x) => acc + 10 ** (x / 10), 0));
    const splays = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 0];
    const mainDb: number[] = [];
    for (const x of [-6, 6]) {
      let th = splays[0], hy = 0.175 * Math.sin(th * Math.PI / 180), hz = 6 + 0.175 * Math.cos(th * Math.PI / 180);
      for (let i = 0; i < 12; i++) {
        if (i > 0) th += splays[i];
        const uy = -Math.sin(th * Math.PI / 180), uz = -Math.cos(th * Math.PI / 180);
        mainDb.push(boxDb({ x, y: hy + 0.175 * uy, z: hz + 0.175 * uz }, th, 0.35, 147, false));
        hy += 0.35 * uy; hz += 0.35 * uz;
      }
    }
    const towerDb: number[] = [];
    for (const x of [-8, 8]) for (let i = 0; i < 8; i++) towerDb.push(boxDb({ x, y: 60, z: 6 - 0.25 * i }, 0, 0.25, 142, true));
    const main = esum(mainDb), towers = esum(towerDb);
    expect(tower.gainTrimReference!.mainLevelDb).toBeCloseTo(main, 6);
    expect(tower.gainTrimReference!.towerLevelDb).toBeCloseTo(towers, 6);
    expect(main).toBeCloseTo(120.62, 1);  // antes 123.6 dB (fuente puntual, 10·log10 12 por hang)
    expect(towers).toBeCloseTo(127.59, 1); // antes 134.3 dB (fuente puntual en eje)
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
