// Ronda 5B (2026-10-20): sensibilidad del efecto suelo a la clase de Nord2000 (G frente a H para
// "Concreto / Asfalto", C frente a D para "Césped"). Ejecutar:
//   npx vite-node docs/auditorias/2026-10-fisica/scripts/ronda5b_ground_classes.ts
import { groundExcessAttenuationDb } from '../../../../utils/physics/groundReflection';

const C = 343;
/** Primer mínimo local del exceso de atenuación (barrido en 1/96 de octava, 20 Hz–4 kHz). */
const firstNull = (hs: number, hr: number, d: number, sigma: number | null) => {
    let prev = Infinity, prevF = 0, falling = false;
    for (let f = 20; f <= 4000; f *= Math.pow(2, 1 / 96)) {
        const db = groundExcessAttenuationDb(hs, hr, d, f, sigma, C);
        if (db < prev) falling = true;
        else if (falling) return { f: prevF, db: prev };
        prev = db; prevF = f;
    }
    return { f: NaN, db: NaN };
};
for (const [hs, d] of [[6, 5], [6, 10], [6, 30], [10, 30]]) {
    const row = [null, 200000, 20000, 2000, 500, 200, 80].map(s => {
        const n = firstNull(hs, 1.7, d, s);
        return `${s === null ? 'rígido' : s}: ${n.f.toFixed(0)} Hz ${n.db.toFixed(2)} dB`;
    });
    console.log(`hs ${hs} m, d ${d} m → ${row.join(' | ')}`);
}
