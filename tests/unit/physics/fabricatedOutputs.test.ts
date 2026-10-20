import { describe, it, expect } from 'vitest';
import {
    arrayFactorMagnitude,
    axialRejectionDb,
    bandAxialRejectionDb,
    beamwidth6dBDeg,
    calculateEndFireDelays,
    calculateCSAConfiguration,
    calculateGradientCardioid,
    MAX_REPORTED_REJECTION_DB,
    PointSourceDrive
} from '../../../utils/physics/subwoofer/arrayModes';
import { calculateZoneLFAnalysis, subComplexLevelAtPoint } from '../../../utils/physics/flexibleZones/zoneAnalysis';
import { ZoneAnalysisSource } from '../../../utils/physics/flexibleZones/types';
import { autoOptimize } from '../../../utils/physics/advancedAnalysis';
import { calculateHeatmap } from '../../../utils/physics';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { AppState, ArrayElement, BeamformingGrid } from '../../../types';

/**
 * SALIDAS FABRICADAS (auditoría física 2026-10, MED)
 *
 * Regla del proyecto: nunca Math.random() en resultados ni constantes mágicas sin fuente.
 * Cada salida se sustituye por un cálculo de un motor existente o se elimina:
 *  - zoneAnalysis: frecuencias problemáticas por Math.random() → suma compleja por frecuencia.
 *  - arrayModes: rechazos 15 + 2(N−4), 12 + 2·min(N), 15·score, ancho de haz 90/120/110°
 *    → factor de array en campo lejano (Kinsler §7; Olson §1.8).
 *  - index.ts: subArrayStats.rearRejectionDB 15/12 fijos → factor de array, octava de 63 Hz.
 *  - advancedAnalysis.autoOptimize: "+5 % de cobertura" → heatmap recalculado.
 *  - systemEngine: fila de outfills con valores fijos → eliminada; SPL de torre a 60 m de sí
 *    misma → nivel en su punto de referencia.
 *  - roomEQ: "el EQ añade SNR" → eliminado (ver roomEQ.test.ts, caso 10).
 */

const C = 343;

describe('Factor de array en campo lejano: valores analíticos', () => {
    const f = 63;
    const lambda = C / f;

    it('end-fire N = 3, d = λ/4: rechazo = 20·log10(3) = 9.54 dB (antes tabla 10 dB)', () => {
        const r = calculateEndFireDelays(3, lambda / 4, f, C);
        expect(r.theoreticalRejection).toBeCloseTo(9.5, 1);
    });

    it('end-fire N = 4, d = λ/6: |AF(180°)| = |sin(4π/3)/sin(π/3)| = 1 → 20·log10(4) = 12.04 dB', () => {
        const d = lambda / 6;
        const ef = calculateEndFireDelays(4, d, f, C);
        expect(ef.theoreticalRejection).toBeCloseTo(12.0, 1);
        // Antes: 4 elementos fuera de 0.8–1.2·λ/4 → (10 + 2)·0.8 = 9.6 → 10 dB inventados
    });

    it('end-fire N = 4, d = λ/4: null teórico → limitado a 40 dB (antes 15 dB)', () => {
        expect(calculateEndFireDelays(4, lambda / 4, f, C).theoreticalRejection).toBe(MAX_REPORTED_REJECTION_DB);
    });

    it('CSA 1 + 1 a λ/4, rear invertido con delay d/c y 0 dB: null trasero (40 dB) y +6.02 dB al frente', () => {
        const csa = calculateCSAConfiguration(1, 1, lambda / 4, f, C);
        expect(csa.rearGains).toEqual([0]); // antes −2 dB sin fuente
        expect(csa.theoreticalRejection).toBe(MAX_REPORTED_REJECTION_DB);
        const sources: PointSourceDrive[] = [
            { x: 0, y: 0, delayMs: 0, gainDb: 0, polarity: 'normal' },
            { x: 0, y: -lambda / 4, delayMs: csa.rearDelays[0], gainDb: 0, polarity: 'inverted' }
        ];
        expect(20 * Math.log10(arrayFactorMagnitude(sources, f, 0, C))).toBeCloseTo(6.02, 2);
    });

    it('CSA 2 + 1 a λ/4: |AF(0°)| = 3, |AF(180°)| = 1 → 9.54 dB (antes 12 + 2·1 = 14 dB)', () => {
        expect(calculateCSAConfiguration(2, 1, lambda / 4, f, C).theoreticalRejection).toBeCloseTo(9.5, 1);
    });

    it('gradiente: sin "microDelay" del 10 % ni rear a −3 dB; rechazo desde las posiciones', () => {
        const front = [{ x: -1, y: 0, z: 0 }, { x: 1, y: 0, z: 0 }];
        const rear = [{ x: -1, y: -lambda / 4, z: 0 }, { x: 1, y: -lambda / 4, z: 0 }];
        const g = calculateGradientCardioid(front, rear, f, C);
        expect(g.frontConfig.every(c => c.delay === 0 && c.gain === 0)).toBe(true);
        expect(g.rearConfig.every(c => c.gain === 0 && c.polarity === 'inverted')).toBe(true);
        expect(g.rearConfig[0].delay).toBeCloseTo((lambda / 4 / C) * 1000, 9);
        expect(g.theoreticalRejection).toBe(MAX_REPORTED_REJECTION_DB);
        expect(g.optimizationScore).toBe(1);
    });

    it('ancho de haz a −6 dB: 2 fuentes en fase a λ/2 → θ₆ = asin(2/3) = 41.8° → 84° (barrido de 1°)', () => {
        const sources: PointSourceDrive[] = [
            { x: -lambda / 4, y: 0, delayMs: 0, gainDb: 0, polarity: 'normal' },
            { x: lambda / 4, y: 0, delayMs: 0, gainDb: 0, polarity: 'normal' }
        ];
        expect(beamwidth6dBDeg(sources, f, C)).toBe(84);
        // Una sola fuente es omnidireccional: nunca cae 6 dB
        expect(beamwidth6dBDeg([sources[0]], f, C)).toBe(360);
    });

    it('rechazo promediado en la octava = 10·log10(Σ|AF(0)|²/Σ|AF(180)|²) (cálculo independiente)', () => {
        const d = lambda / 4;
        const ef = calculateEndFireDelays(4, d, f, C);
        const sources: PointSourceDrive[] = ef.delays.map((delayMs, i) => ({ x: 0, y: i * d, delayMs, gainDb: 0, polarity: 'normal' }));
        let num = 0, den = 0;
        for (let j = -12; j <= 12; j++) {
            const fj = f * Math.pow(2, j / 24);
            const kd = (2 * Math.PI * fj / C) * d;
            num += 16;                                            // |AF(0)| = N = 4
            const s = Math.abs(Math.sin(kd)) < 1e-12 ? 4 : Math.sin(4 * kd) / Math.sin(kd);
            den += s * s;                                         // |AF(180)| = |sin(N·kd)/sin(kd)|
        }
        expect(bandAxialRejectionDb(sources, f, C)).toBeCloseTo(10 * Math.log10(num / den), 6);
        expect(axialRejectionDb(sources, f, C)).toBe(MAX_REPORTED_REJECTION_DB);
    });
});

describe('subArrayStats del motor principal: calculado, no fijo', () => {
    it('CSA con 12 subs (8 + 4): rechazo de la octava de 63 Hz desde el factor de array (antes 15 dB fijos)', () => {
        const aa = runSystemSimulation({ ...REFERENCE_STATE, subBoxCount: 12, subArrayMode: 'cardioid' } as AppState).acousticAnalysis;
        const c = 343;
        const sos = runSystemSimulation({ ...REFERENCE_STATE, subBoxCount: 12, subArrayMode: 'cardioid' } as AppState).soundSpeed;
        const d = (sos / 63) / 4;
        // Front: 8 en y = 0; rear: 4 en y = −d, invertidos, delay d/c, 0 dB.
        // |AF(0)| = |8 − 4·e^{−j2kd}|, |AF(180)| = |8 − 4| = 4
        let num = 0, den = 0;
        for (let j = -12; j <= 12; j++) {
            const k = 2 * Math.PI * 63 * Math.pow(2, j / 24) / sos;
            num += (8 - 4 * Math.cos(2 * k * d)) ** 2 + (4 * Math.sin(2 * k * d)) ** 2;
            den += 16;
        }
        expect(c).toBe(343);
        expect(aa.subArrayStats!.rearRejectionDB).toBeCloseTo(10 * Math.log10(num / den), 1);
        expect(aa.subArrayStats!.rearRejectionDB).not.toBe(15);
    });

    it('end-fire con 12 subs: rechazo calculado, distinto del 12 dB fijo, y omni sin estadísticas', () => {
        const ef = runSystemSimulation({ ...REFERENCE_STATE, subBoxCount: 12, subArrayMode: 'end-fire' } as AppState).acousticAnalysis;
        expect(ef.subArrayStats!.rearRejectionDB).toBeGreaterThan(12);
        expect(ef.subArrayStats!.rearRejectionDB).toBeLessThanOrEqual(40);
        const omni = runSystemSimulation({ ...REFERENCE_STATE, subArrayMode: 'omni' } as AppState).acousticAnalysis;
        expect(omni.subArrayStats).toBeNull();
    });
});

describe('Zonas: frecuencias problemáticas deterministas y físicas (antes Math.random())', () => {
    const sub = (id: string, x: number, polarity: 'normal' | 'inverted' = 'normal'): ZoneAnalysisSource => ({
        id, name: id, type: 'subwoofer', position: { x, y: 0, z: 0.5 }, orientation: 0,
        delay: 0, gain: 0, polarity, nominalSPL: 130, enabled: true
    });
    const line = Array.from({ length: 31 }, (_, i) => ({ x: -15 + i, y: 20 }));

    it('suma compleja: dos subs iguales equidistantes → +6.02 dB; con polaridad invertida → cancelación', () => {
        const p = { x: 0, y: 20, z: 0.5 };
        const one = subComplexLevelAtPoint([sub('a', -5)], p, 80);
        const two = subComplexLevelAtPoint([sub('a', -5), sub('b', 5)], p, 80);
        expect(two - one).toBeCloseTo(20 * Math.log10(2), 6);
        expect(subComplexLevelAtPoint([sub('a', -5), sub('b', 5, 'inverted')], p, 80)).toBeLessThan(one - 100);
    });

    it('un sub lejano: variación por distancia < 6 dB → ninguna frecuencia marcada', () => {
        const r = calculateZoneLFAnalysis([sub('a', 0)], line, 0.5);
        expect(r.problematicFrequencies).toEqual([]);
    });

    it('dos subs a 10 m: lóbulos de interferencia → frecuencias marcadas, siempre las mismas', () => {
        const srcs = [sub('a', -5), sub('b', 5)];
        const r1 = calculateZoneLFAnalysis(srcs, line, 0.5);
        const r2 = calculateZoneLFAnalysis(srcs, line, 0.5);
        expect(r1.problematicFrequencies.length).toBeGreaterThan(0);
        expect(r2.problematicFrequencies).toEqual(r1.problematicFrequencies);
    });
});

describe('autoOptimize: mejora recalculada con el motor (antes +5 % fijo)', () => {
    const el = (index: number, y: number, z: number, delay: number): ArrayElement => ({
        index, position: { x: 0, y, z }, splayAngle: 0, delay, gain: 0, model: 'test',
        verticalDispersion: 90, horizontalDispersion: 90, nominalSPL: 130
    });
    const grid: BeamformingGrid = { xMin: -10, xMax: 10, yMin: 1.7, yMax: 1.7, zMin: 5, zMax: 60, xResolution: 8, yResolution: 5, zResolution: 1 };
    const env = { temperature: 20, humidity: 50, altitude: 0 };

    it('coverageAfter y variationAfter = heatmap recalculado con los elementos optimizados', () => {
        // Torre a 30 m con un delay deliberadamente erróneo (300 ms): el optimizador lo corrige
        const elements = [el(0, 0, 8, 0), el(1, 30, 6, 300)];
        const before = calculateHeatmap(elements, grid, 1000, 100, env.temperature, env.humidity, env.altitude, C);
        const res = autoOptimize(elements, before, 100, C, 10, env);
        expect(res.changes.length).toBeGreaterThan(0);
        const after = calculateHeatmap(res.optimizedElements, grid, 1000, 100, env.temperature, env.humidity, env.altitude, C);
        expect(res.improvement.coverageAfter).toBeCloseTo(after.coverage6dB, 9);
        expect(res.improvement.variationAfter).toBeCloseTo(after.maxSPL - after.minSPL, 9);
        expect(res.improvement.coverageBefore).toBeCloseTo(before.coverage6dB, 9);
    });
});

describe('systemEngine: torres y outfills', () => {
    it('la fila de outfills con valores fijos ya no existe (0.5 ms, 10/12 m, máx − 3 dB, −3 dB)', () => {
        const r = runSystemSimulation({ ...REFERENCE_STATE, outFill: { ...REFERENCE_STATE.outFill, enabled: true } } as AppState);
        expect(r.towers.some(t => t.id.startsWith('Outfills'))).toBe(false);
        // Siguen en la logística: 2 × count cajas
        const off = runSystemSimulation(REFERENCE_STATE as AppState);
        expect(r.logistics.totalBoxes - off.logistics.totalBoxes).toBe(REFERENCE_STATE.outFill.count * 2);
    });

    // Lo que fija este test es el PUNTO: el de referencia del delay (66 m), no la distancia
    // escenario→torre. El nivel del trim (suma caja a caja con directividad a 2 kHz, pico sin
    // ponderar; ronda 3B) es 127.6 dB; como fuente puntual omni eran 134.3 dB. Desde la ronda 4B
    // (MED-3) `splAtTarget` ya no es ese nivel relativo sino el LAeq ponderado A en el mismo punto
    // (splEngine por bandas − 12 dB de cresta), la base del objetivo: 111.51 dB(A)
    // (referencia independiente en towerLaeq.test.ts). Desde la ronda 5A el trim usa esa MISMA
    // base (LAeq por bandas en A): gainTrimReference.towerLevelDb pasa de 127.6 dB (energía a
    // 2 kHz, pico sin ponderar) a 111.51 dB(A) = splAtTarget (gainShading.test.ts, caso 7).
    it('nivel de la torre en su punto de referencia (66 m) y no a la distancia escenario→torre (124.5 dB)', () => {
        const t = runSystemSimulation(REFERENCE_STATE as AppState).towers.find(x => x.id === 'Delay 1')!;
        expect(t.gainTrimReference!.towerLevelDb).toBeCloseTo(111.51, 2);
        expect(t.splAtTarget).toBeCloseTo(111.51, 2);
        expect(t.gainTrimReference!.depthM).toBeCloseTo(66, 6);
    });
});
