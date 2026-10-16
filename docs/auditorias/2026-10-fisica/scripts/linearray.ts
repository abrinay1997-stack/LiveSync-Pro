// Exact coherent sum of N point sources (straight vertical line, h spacing) on the
// perpendicular bisector vs the closed-form models used by splEngine.
const c = 343;
function exactOnAxis(N: number, h: number, d: number, f: number) {
  const k = 2 * Math.PI * f / c;
  // average over 1/3 octave (11 freqs) to avoid single-frequency artefacts
  let pw = 0; const M = 11;
  for (let m = 0; m < M; m++) {
    const ff = f * Math.pow(2, (m - (M - 1) / 2) / (3 * (M - 1)));
    const kk = 2 * Math.PI * ff / c;
    let re = 0, im = 0;
    for (let i = 0; i < N; i++) {
      const z = (i - (N - 1) / 2) * h;
      const r = Math.hypot(d, z);
      re += Math.cos(kk * r) / r; im += Math.sin(kk * r) / r;
    }
    pw += re * re + im * im;
  }
  return 10 * Math.log10(pw / M); // dB re 1 box at 1 m
}
const N = 12, h = 0.35, L = N * h;
console.log(`N=${N} h=${h} L=${L.toFixed(2)} m`);
for (const f of [250, 1000, 4000, 8000]) {
  const dF = L * L * f / (2 * c);
  console.log(`\nf=${f} Hz  Fresnel/transition L^2 f/2c = ${dF.toFixed(1)} m`);
  console.log(' d(m)  exact   peak(+20logN)  err   program(+10logN)  err');
  for (const d of [5, 10, 20, 40, 80]) {
    const ex = exactOnAxis(N, h, d, f);
    const pk = 20 * Math.log10(N) - 20 * Math.log10(d);
    const pg = 10 * Math.log10(N) - 20 * Math.log10(d);
    console.log(String(d).padStart(4), ex.toFixed(1).padStart(7), pk.toFixed(1).padStart(10), (pk - ex).toFixed(1).padStart(7), pg.toFixed(1).padStart(12), (pg - ex).toFixed(1).padStart(7));
  }
}
