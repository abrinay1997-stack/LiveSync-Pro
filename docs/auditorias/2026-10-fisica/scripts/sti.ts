import { calculateSTI } from '../../../../utils/physics/acoustics';
const F = [0.63,0.8,1,1.25,1.6,2,2.5,3.15,4,5,6.3,8,10,12.5];
const alpha = [0.085,0.127,0.230,0.233,0.309,0.224,0.173], beta=[0.085,0.078,0.065,0.011,0.047,0.095];
function sti(T: number, snr: number, q: number) { // q = direct/reverberant energy ratio = (Dc/r)^2
  const mti: number[] = [];
  for (let k = 0; k < 7; k++) {
    let s = 0;
    for (const f of F) {
      const x = 2*Math.PI*f*T/13.8;
      // |q + 1/(1+jx)|/(q+1)
      const re = q + 1/(1+x*x), im = -x/(1+x*x);
      let m = Math.hypot(re, im)/(q+1) / (1 + Math.pow(10, -snr/10));
      m = Math.min(m, 0.9999);
      const snrApp = Math.max(-15, Math.min(15, 10*Math.log10(m/(1-m))));
      s += (snrApp+15)/30;
    }
    mti.push(s/F.length);
  }
  let v = 0; for (let k=0;k<7;k++) v += alpha[k]*mti[k]; for (let k=0;k<6;k++) v -= beta[k]*Math.sqrt(mti[k]*mti[k+1]);
  return v;
}
for (const T of [0.5, 1, 2, 4]) {
  console.log(`T=${T}s SNR=20: code ${calculateSTI(T, 20)} | diffuse-only ${sti(T,20,0).toFixed(2)} | at r=Dc (q=1) ${sti(T,20,1).toFixed(2)} | at r=Dc/2 (q=4) ${sti(T,20,4).toFixed(2)}`);
}
