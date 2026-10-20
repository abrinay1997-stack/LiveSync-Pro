import { describe, it, expect } from 'vitest';
import {
  calculateGainShading,
  calculateTowerGainTrim,
  towerLevelOffsetDb,
  HAAS_FUSION_WINDOW_MS,
  attenuationCoefficient
} from '../../../utils/physics';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { elementDirectivityDb, resolveHorizontalDirectivity } from '../../../utils/physics/elementDirectivity';
import { aWeightingDb } from '../../../utils/physics/thirdOctave';
import { calculateCrowdAttenuation } from '../../../utils/physics/coupling';
import { findSpeakerModel } from '../../../constants';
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

  it('7. Proyecto de referencia: trim en el punto del delay (66 m, en línea con la torre) = +1.37 dB con LAeq por bandas en A (antes −3.97 a 2 kHz, −7.65 sin directividad, −24.1 con el bug original)', () => {
    // CAMBIO (ronda 5A de la auditoría física 2026-10): el trim igualaba los niveles en ENERGÍA caja
    // a caja a UNA frecuencia (2 kHz) y sin ponderar: main 120.62 dB, torre 127.59 dB → −3.97 dB.
    // Ahora usa la base del panel y del objetivo (systemLevelMetrics.ts): LAeq ponderado A por
    // bandas de 1/3 de octava (IEC 61260-1, 63 Hz–16 kHz, 5 subfrecuencias), suma COMPLEJA caja a caja
    // dentro de cada hang/posición (la torre es una columna recta: el punto, 35° bajo su eje y en su
    // zona de Fresnel, cae en los lóbulos secundarios de la columna a 1–4 kHz, −8 dB frente a la suma
    // de energía a 2 kHz; los hangs del main suman +3.7 dB), aire ISO 9613-1 por subfrecuencia,
    // ponderación A (IEC 61672-1) y −12 dB de cresta. El punto (calculateTowerDelayMs) y Δ (Haas) no
    // cambian.
    const res = runSystemSimulation(REFERENCE_STATE);
    const tower = res.towers.find(t => t.id === 'Delay 1')!;
    expect(tower.gainTrimReference?.depthM).toBeCloseTo(66, 6);
    expect(tower.gainTrimReference?.levelOffsetDb).toBe(3); // precedencia 15 ms ∈ [5, 30]
    expect(tower.gainTrim).toBeCloseTo(1.37, 2);

    // Cálculo independiente de la suma por bandas (primitivas verificadas por separado: directividad
    // del elemento, ISO 9613-1, ponderación A, término de público). Punto P = (−8, 66, 1.7) m.
    // Main: 12 × K2 (h 0.35 m) en cadena de pivote frontal (C_i = H_i + h/2·u(θ_i)), caja superior
    // en (±6, 0, 6). Torre: 8 × Kara II (h 0.25 m) en (±8, 60, 6 − 0.25·i), sin inclinación.
    const c = res.soundSpeed;
    const P = { x: -8, y: 66, z: 1.7 };
    const bands = Array.from({ length: 25 }, (_, n) => 1000 * Math.pow(2, (n - 12) / 3)); // 62.5 Hz … 16 kHz
    const dirOf = (name: string) => {
      const m = findSpeakerModel(name)!.model;
      const hd = resolveHorizontalDirectivity(m);
      return { spl: m.spl, h: m.elementHeight!, p: { nominalVerticalDeg: m.verticalDispersion, nominalHorizontalDeg: hd.deg, elementHeight: m.elementHeight!, horizontalControlHz: hd.controlHz, speedOfSound: c } };
    };
    type Box = { x: number; y: number; z: number; tilt: number };
    // Nivel de UNA agrupación (hang o posición de torre): L_1m + 10·log10((1/25)·Σ_b W_b·|p_b|²)
    const groupDbA = (boxes: Box[], d: ReturnType<typeof dirOf>, isTower: boolean) => {
      let sumW = 0;
      for (const fc of bands) {
        const amps = boxes.map(b => {
          const dx = P.x - b.x, dy = P.y - b.y, dz = P.z - b.z;
          const horiz = Math.hypot(dx, dy), r = Math.hypot(horiz, dz);
          let a = 10 ** (elementDirectivityDb(Math.atan2(dx, dy) * 180 / Math.PI, Math.atan2(dz, horiz) * 180 / Math.PI + b.tilt, fc, d.p) / 20);
          if (isTower && P.z < 2 && b.z < 5 && horiz > 10) a *= 10 ** (-(calculateCrowdAttenuation(horiz - 10, fc, 2) * 0.5) / 20);
          return { a: a / r, r };
        });
        let p2 = 0;
        for (let j = 0; j < 5; j++) {
          const f = fc * Math.pow(2, (j + 0.5) / 15 - 1 / 6);
          const k = 2 * Math.PI * f / c;
          const air = attenuationCoefficient(101.325, 293.15, 50, f) * Math.LN10 / 20;
          let re = 0, im = 0;
          for (const { a, r } of amps) { const m = a * Math.exp(-air * r); re += m * Math.cos(k * r); im -= m * Math.sin(k * r); }
          p2 += (re * re + im * im) / 5;
        }
        sumW += p2 * 10 ** (aWeightingDb(fc) / 10);
      }
      return d.spl + 10 * Math.log10(sumW / bands.length);
    };
    const laeq = (groups: number[]) => 10 * Math.log10(groups.reduce((acc, x) => acc + 10 ** (x / 10), 0)) - 12;
    const k2 = dirOf('L-Acoustics K2 (SPL 147)'), kara = dirOf('L-Acoustics Kara II (SPL 142)');
    const splays = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 0];
    const hangs = [-6, 6].map(x => {
      const boxes: Box[] = [];
      let th = splays[0], hy = 0.175 * Math.sin(th * Math.PI / 180), hz = 6 + 0.175 * Math.cos(th * Math.PI / 180);
      for (let i = 0; i < 12; i++) {
        if (i > 0) th += splays[i];
        const uy = -Math.sin(th * Math.PI / 180), uz = -Math.cos(th * Math.PI / 180);
        boxes.push({ x, y: hy + 0.175 * uy, z: hz + 0.175 * uz, tilt: th });
        hy += 0.35 * uy; hz += 0.35 * uz;
      }
      return groupDbA(boxes, k2, false);
    });
    const towerPositions = [-8, 8].map(x => groupDbA(Array.from({ length: 8 }, (_, i) => ({ x, y: 60, z: 6 - 0.25 * i, tilt: 0 })), kara, true));
    const main = laeq(hangs), towers = laeq(towerPositions);
    expect(tower.gainTrimReference!.mainLevelDb).toBeCloseTo(main, 6);
    expect(tower.gainTrimReference!.towerLevelDb).toBeCloseTo(towers, 6);
    expect(main).toBeCloseTo(109.88, 2);   // dB(A) LAeq (antes 120.62 dB: energía a 2 kHz, pico sin ponderar)
    expect(towers).toBeCloseTo(111.51, 2); // dB(A) LAeq (antes 127.59 dB)
    expect(tower.gainTrim).toBeCloseTo(main + 3 - towers, 6);
    // Misma base que el LAeq de la torre en su zona (splAtTarget, ronda 4B MED-3)
    expect(tower.gainTrimReference!.towerLevelDb).toBeCloseTo(tower.splAtTarget, 9);

    // Con el trim aplicado, la torre queda exactamente Δ = +3 dB(A) sobre el main en el punto.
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

  it('10. Ronda 5A: el punto del delay y la regla de Haas se mantienen; sin precedencia (Δ = 0) el trim baja exactamente 3 dB (+1.37 → −1.63 dB)', () => {
    const env = { temperature: 20, humidity: 50, altitude: 0, speedOfSound: 343.5 };
    const haas = calculateTowerGainTrim(REFERENCE_STATE, 0, 343.5, env)!;
    const sync = calculateTowerGainTrim({ ...REFERENCE_STATE, precedenceMs: 0 } as AppState, 0, 343.5, env)!;
    expect(sync.referencePoint).toEqual(haas.referencePoint); // (−8, 66, 1.7): calculateTowerDelayMs
    expect(haas.levelOffsetDb).toBe(3);
    expect(sync.levelOffsetDb).toBe(0);
    expect(sync.trimDb).toBeCloseTo(haas.trimDb - 3, 9);
    expect(sync.trimDb).toBeCloseTo(-1.63, 1);
  });
});
