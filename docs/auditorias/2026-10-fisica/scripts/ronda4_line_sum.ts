// Ronda 4 (2026-10-18): suma por bandas de splEngine frente a la suma exacta y al modelo anterior.
// Ejecutar: npx tsx docs/auditorias/2026-10-fisica/scripts/ronda4_line_sum.ts
// La referencia independiente está en ronda4_line_sum_ref.py (mismas cifras).
import { sourceBandPowerAtPoint, buildSystemSources, sourceLevelAtPoint, systemLevelAtPoint, SystemSource, SplEnv } from '../../../../utils/physics/splEngine';
import { REFERENCE_STATE } from '../../../../tests/fixtures/referenceProject';

const envNoAir: SplEnv = { temperature: 20, humidity: 50, altitude: 0, speedOfSound: 343 };
const line = (fc: number): SystemSource => ({
    id: 'line', kind: 'pa', position: { x: 0, y: 0, z: 0 }, nominalSPL: 0, boxCount: 12, delayMs: 0, gainDb: 0,
    elements: Array.from({ length: 12 }, (_, i) => ({ position: { x: 0, y: 0, z: (i - 5.5) * 0.35 }, tiltDeg: 0, directivity: null })),
    bandCentresHz: [fc]
});
console.log('1) Línea de 12 omni (h 0.35 m), mediatriz, banda de 1/3 oct (aire ISO a 20 °C/50 % incluido)');
for (const fc of [250, 1000, 4000, 8000]) {
    const row: string[] = [];
    for (const d of [5, 10, 20, 40, 80]) {
        const p2 = sourceBandPowerAtPoint(line(fc), { x: 0, y: d, z: 0 }, envNoAir)[0];
        row.push(`${d} m ${(10 * Math.log10(p2)).toFixed(2)}`);
    }
    console.log(`${fc} Hz: ${row.join(' | ')}`);
}

const env: SplEnv = { temperature: 20, humidity: 50, altitude: 0, speedOfSound: 343.99 };
const src = buildSystemSources(REFERENCE_STATE, env.speedOfSound);
console.log('\n2) Proyecto de referencia, nivel de programa (pico de catálogo, plano):');
for (const p of [{ x: 0, y: 30, z: 1.7 }, { x: 0, y: 40, z: 1.7 }, { x: 0, y: 50, z: 1.7 }, { x: -8, y: 66, z: 1.7 }, { x: 0, y: 10, z: 1.7 }]) {
    const parts = src.map(s => `${s.id} ${sourceLevelAtPoint(s, p, env, 'program').toFixed(1)}`).join(', ');
    console.log(`(${p.x}, ${p.y}, ${p.z}): sistema ${systemLevelAtPoint(src, p, env).toFixed(2)} dB — ${parts}`);
}
// Torre delante (hacia el escenario) y detrás (su zona) a 10 m de la torre de x = −8
const tower = src.find(s => s.id === 'tower-0-0')!;
const front = sourceLevelAtPoint(tower, { x: -8, y: 50, z: 1.7 }, env, 'program');
const behind = sourceLevelAtPoint(tower, { x: -8, y: 70, z: 1.7 }, env, 'program');
console.log(`\n3) Torre (−8, 60): 10 m hacia el escenario ${front.toFixed(1)} dB, 10 m en su zona ${behind.toFixed(1)} dB (Δ ${(behind - front).toFixed(1)} dB; antes 0)`);
