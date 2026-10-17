import { describe, it, expect } from 'vitest';
import { calculateElementContribution, calculateFrequencyDependentDirectivity } from '../../../utils/physics/coupling';
import { calculateAtmosphericLossAtFrequency } from '../../../utils/physics/atmospheric';
import { ArrayElement } from '../../../types';

/**
 * SIGNO DEL SPLAY (auditoría física 2026-10, hallazgo CRÍTICO coupling.ts:457)
 *
 * Convención del motor: splay POSITIVO = caja apuntada HACIA ABAJO (la J del
 * array se curva hacia el público; ver buildArrayElements en index.ts).
 * El eje de una caja con splay s está en elevación −s respecto a la horizontal,
 * así que el ángulo fuera de eje de un oyente con elevación geométrica e es
 *     θ_off = e + s.
 * Antes del fix se calculaba e − s: un oyente sobre el eje de una caja
 * apuntada 10° abajo recibía −13.4 dB @ 4 kHz y uno 10° por ENCIMA recibía 0 dB.
 *
 * Referencia geométrica: rotación del eje de cada elemento por su ángulo
 * acumulado (Ureda, JAES 52(5), 2004).
 *
 * Ronda 3B (directividad por elemento, auditoría HIGH coupling.ts:149-198): el
 * patrón vertical ya no es la dispersión de HF escalada por 1/√f sino la línea
 * de altura h, P(x) con x = (π·h·f/c)·sin θ (sinc para x ≤ π/2 y envolvente 1/x
 * fuera; elementDirectivity.ts). Las cajas de estos tests no traen altura → h = 0.3 m.
 * A 1 kHz una caja de 0.3 m es ancha (−0.33 dB a 10° fuera de eje, antes < −3 dB):
 * las aserciones de nivel usan ahora el valor analítico de la línea, calculado
 * aquí de forma independiente (lineDb), y el signo se sigue comprobando por la
 * simetría respecto al eje girado y por la atenuación fuera de él.
 */
const H_DEFAULT = 0.3;
/** Directividad vertical analítica de una línea de altura h (dB), independiente del motor. */
const lineDb = (thetaDeg: number, freq: number, h = H_DEFAULT): number => {
    const x = Math.abs((Math.PI * h * freq / C) * Math.sin(thetaDeg * Math.PI / 180));
    const p = x < 1e-9 ? 1 : x <= Math.PI / 2 ? Math.sin(x) / x : 1 / x;
    return 20 * Math.log10(p);
};

const TEMP = 20, HUM = 50, ALT = 0, C = 343;
const SOURCE_Z = 10;   // caja colgada a 10 m
const RANGE = 30;      // distancia horizontal al oyente (m)

const box = (splayAngle: number): ArrayElement => ({
    index: 0,
    position: { x: 0, y: 0, z: SOURCE_Z },
    splayAngle,
    delay: 0,      // sin delay: no entra en el gate de crowd attenuation
    gain: 0,
    model: 'test',
    verticalDispersion: 10,
    horizontalDispersion: 80,
    nominalSPL: 100
});

/** Nivel relativo a eje (dB): elimina 1/r y absorción ISO 9613-1, deja solo D(θ). */
const relativeLevel = (el: ArrayElement, elevationDeg: number, freq: number): number => {
    const obs = { x: 0, y: RANGE, z: SOURCE_Z + RANGE * Math.tan(elevationDeg * Math.PI / 180) };
    const c = calculateElementContribution(el, obs, freq, TEMP, HUM, ALT, C, 0);
    const air = calculateAtmosphericLossAtFrequency(c.distance, TEMP, HUM, ALT, freq);
    return 20 * Math.log10(c.magnitude * c.distance) - el.nominalSPL + air;
};

describe('Signo del splay en la directividad del elemento (coupling.ts calculateAngles)', () => {
    for (const N of [5, 10, 20]) {
        for (const freq of [1000, 4000]) {
            it(`caja apuntada ${N}° abajo @ ${freq} Hz: ≈0 dB sobre su eje, atenuada por encima`, () => {
                const el = box(N);
                const onAxis = relativeLevel(el, -N, freq);          // oyente exactamente en el eje
                const above = relativeLevel(el, -N + 10, freq);      // 10° por encima del eje
                const below = relativeLevel(el, -N - 10, freq);      // 10° por debajo del eje
                const horizontal = relativeLevel(el, 0, freq);       // a la altura de la caja

                expect(onAxis).toBeCloseTo(0, 6);
                // 10° fuera de eje: valor de la línea de 0.3 m (antes se exigía < −3 dB
                // con el modelo 1/√f, que estrechaba la caja a 1 kHz)
                expect(above).toBeLessThan(onAxis - 0.1);
                expect(above).toBeCloseTo(lineDb(10, freq), 6);
                // simetría del lóbulo respecto al eje girado
                expect(below).toBeCloseTo(above, 6);
                // el oyente horizontal está N° fuera de eje → atenuado
                expect(horizontal).toBeLessThan(onAxis);
                // y coincide con la directividad evaluada a θ_off = N
                expect(horizontal).toBeCloseTo(
                    calculateFrequencyDependentDirectivity(0, N, 10, 80, freq), 6
                );
            });
        }
    }

    it('caso numérico de la auditoría: 10° abajo @ 4 kHz → eje 0 dB (antes −13.4); 10° arriba −5.6 dB con la línea de 0.3 m (antes 0)', () => {
        const el = box(10);
        // Oyente sobre el eje: antes θ_off = −10 − 10 = −20° → −13.4 dB con el modelo
        // antiguo; con el signo correcto, 0 dB.
        expect(relativeLevel(el, -10, 4000)).toBeCloseTo(0, 6);
        // Lo que el signo invertido le daba al oyente del eje es ahora D(20°) de la
        // línea: x = (π·0.3·4000/343)·sin 20° = 3.759 → 1/x → −11.50 dB.
        expect(calculateFrequencyDependentDirectivity(0, 20, 10, 80, 4000)).toBeCloseTo(lineDb(20, 4000), 6);
        expect(lineDb(20, 4000)).toBeCloseTo(-11.50, 2);
        // Oyente 10° por encima del eje (horizontal): antes 0 dB; ahora D(10°):
        // x = 10.99·sin 10° = 1.908 → −5.61 dB (antes −9.2 dB con el modelo 1/√f).
        const above = relativeLevel(el, 0, 4000);
        expect(above).toBeCloseTo(calculateFrequencyDependentDirectivity(0, 10, 10, 80, 4000), 6);
        expect(above).toBeCloseTo(-5.61, 2);
    });
});
