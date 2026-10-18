// Ronda 4 (2026-10-18): efecto suelo con Q de onda esférica (motor) frente al modelo anterior.
// Ejecutar: npx tsx docs/auditorias/2026-10-fisica/scripts/ronda4_ground.ts
// Referencia independiente (scipy.special.wofz): ronda4_ground_ref.py.
import { calculateGroundEffect } from '../../../../utils/physics/acoustics';

const C = 343;
for (const type of ['concrete', 'grass', 'sand', 'wood', 'carpet', 'crowd']) {
    for (const [hs, d] of [[6, 5], [6, 8], [6, 10], [6, 30], [10, 30]]) {
        const g = calculateGroundEffect(hs, 1.7, d, type, C)!;
        const n = g.notches.map(x => `${x.kind === 'null' ? 'N' : 'P'} ${x.freq.toFixed(1)} Hz ${x.depthDb.toFixed(2)}`).join(' | ');
        console.log(`${type.padEnd(8)} hs ${hs} d ${String(d).padStart(2)}: |Q|₁ ${g.reflectionCoeff.toFixed(3)} — ${n}`);
    }
}
console.log('\nAntes: nulo = 20·log10(1 − R): hormigón', (20 * Math.log10(0.05)).toFixed(2), 'dB; hierba', (20 * Math.log10(0.7)).toFixed(2), 'dB; público', (20 * Math.log10(0.8)).toFixed(2), 'dB (a cualquier distancia)');
