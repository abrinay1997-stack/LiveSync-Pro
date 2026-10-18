// Ronda 4 (2026-10-18): signo de θ en calculateFrequencyDependentCoupling (lf/hfCouplingGain).
// Ejecutar: npx tsx docs/auditorias/2026-10-fisica/scripts/ronda4_theta_sign.ts
//
// Pregunta (ronda 3C): la fase usa k·(z·sinθ + y·cosθ), es decir, la dirección
// û = (y: cosθ, z: +sinθ), que apunta HACIA ARRIBA para θ > 0, mientras index.ts
// pasa θ = atan((paHeight − 1.7)/d) > 0 para un oyente POR DEBAJO del array.
// Además la cadena antigua avanzaba la J HACIA EL PÚBLICO (y += h·sin a) cuando el
// pivote frontal la hace retroceder (arrayGeometry: u(θ) = (−sinθ, −cosθ)).
//
// Demostración: son dos inversiones que se compensan. Con fuentes omnidireccionales
// solo importa |Σ e^{jφ_i}|, y
//   φ_antiguo,i = k·(−y_i·cosθ + z_i·sinθ) = −k·(y_i·cosθ − z_i·sinθ) = −φ_real,i
// (y_i ≤ 0 de la cadena real, û_real = (cosθ, −sinθ) hacia abajo). |Σ e^{−jφ}| = |Σ e^{jφ}|.
// Si se hubiera corregido solo una de las dos (p. ej. la profundidad), el resultado cambia.
import { computeLineArrayChain } from '../../../../utils/physics/arrayGeometry';
import { calculateFrequencyDependentCoupling } from '../../../../utils/physics/coupling';

const C = 343.99; // c de Cramer del proyecto de referencia (20 °C, 50 % HR)
const N = 12, H = 0.35, SPLAYS = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6];
const THETA = Math.atan((6 - 1.7) / 30) * 180 / Math.PI; // 8.16°, oyente a 30 m bajo un PA a 6 m

/** Copia literal de la fórmula anterior (commit cc99275, coupling.ts:215-247). */
function oldCoupling(theta: number, f: number): number {
    const positions: { z: number; y: number }[] = [];
    let z = 0, y = 0, cum = 0;
    for (let i = 0; i < N; i++) {
        positions.push({ z, y });
        cum += SPLAYS[i] || 0;
        const a = cum * Math.PI / 180;
        z -= H * Math.cos(a);
        y += H * Math.sin(a);
    }
    const o = theta * Math.PI / 180;
    const subs = [f / Math.pow(2, 1 / 6), f, f * Math.pow(2, 1 / 6)];
    let s = 0;
    for (const ff of subs) {
        const k = 2 * Math.PI * ff / C;
        let re = 0, im = 0;
        for (const p of positions) { const ph = k * (p.z * Math.sin(o) + p.y * Math.cos(o)); re += Math.cos(ph); im += Math.sin(ph); }
        s += Math.hypot(re, im);
    }
    return 20 * Math.log10(Math.max(s / subs.length, 0.001));
}

/** Misma suma omnidireccional sobre las BISAGRAS de la cadena real con û = (cosθ, s·sinθ). */
function hingeSum(theta: number, f: number, upSign: 1 | -1): number {
    const { hinges } = computeLineArrayChain(N, SPLAYS, H);
    const o = theta * Math.PI / 180;
    const subs = [f / Math.pow(2, 1 / 6), f, f * Math.pow(2, 1 / 6)];
    let s = 0;
    for (const ff of subs) {
        const k = 2 * Math.PI * ff / C;
        let re = 0, im = 0;
        for (const p of hinges) { const ph = k * (p.y * Math.cos(o) + upSign * p.z * Math.sin(o)); re += Math.cos(ph); im += Math.sin(ph); }
        s += Math.hypot(re, im);
    }
    return 20 * Math.log10(Math.max(s / subs.length, 0.001));
}

console.log(`θ = ${THETA.toFixed(2)}° (oyente por debajo)`);
for (const f of [1000, 4000, 8000]) {
    const old = oldCoupling(THETA, f);
    const realDown = hingeSum(THETA, f, -1); // cadena real, oyente ABAJO (lo que index.ts quiere)
    const realUp = hingeSum(THETA, f, +1);   // cadena real, oyente ARRIBA (corrigiendo solo la profundidad)
    console.log(`${f} Hz: antiguo ${old.toFixed(4)} dB | cadena real + oyente abajo ${realDown.toFixed(4)} dB ` +
        `(Δ ${(old - realDown).toExponential(1)}) | cadena real + oyente arriba ${realUp.toFixed(2)} dB`);
}

// Simetría con directividad (modelo nuevo): el J-array radia hacia abajo.
console.log('\nModelo nuevo (centros de cara + directividad del elemento, banda de 1/3 oct en potencia):');
for (const f of [1000, 8000]) {
    const down = calculateFrequencyDependentCoupling(N, SPLAYS.join(','), H, THETA, f, C, { nominalVerticalDeg: 10 });
    const up = calculateFrequencyDependentCoupling(N, SPLAYS.join(','), H, -THETA, f, C, { nominalVerticalDeg: 10 });
    console.log(`${f} Hz: oyente ${THETA.toFixed(2)}° abajo ${down.toFixed(2)} dB | ${THETA.toFixed(2)}° arriba ${up.toFixed(2)} dB`);
}
