import { attenuationCoefficient } from '../../../../utils/physics/atmospheric';
import { calculatePhysics } from '../../../../utils/physics/helpers';

// Independent ISO 9613-1 implementation (eqs. 3-5, B.1-B.3)
function iso(f: number, T: number, hr: number, pa: number) {
  const pr = 101.325, T0 = 293.15, T01 = 273.16;
  const C = -6.8346 * Math.pow(T01 / T, 1.261) + 4.6151;
  const h = hr * Math.pow(10, C) * (pr / pa);
  const frO = (pa / pr) * (24 + 4.04e4 * h * (0.02 + h) / (0.391 + h));
  const frN = (pa / pr) * Math.pow(T / T0, -0.5) * (9 + 280 * h * Math.exp(-4.170 * (Math.pow(T / T0, -1 / 3) - 1)));
  return 8.686 * f * f * (1.84e-11 * (pr / pa) * Math.sqrt(T / T0) + Math.pow(T / T0, -2.5) * (0.01275 * Math.exp(-2239.1 / T) / (frO + f * f / frO) + 0.1068 * Math.exp(-3352.0 / T) / (frN + f * f / frN)));
}
const nominal = [63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
const exact = [63.096, 125.89, 251.19, 501.19, 1000, 1995.3, 3981.1, 7943.3, 15849];
console.log('f_nom  code(dB/km)  indep(dB/km)  indep@exact-midband');
nominal.forEach((f, i) => {
  console.log(f, (attenuationCoefficient(101.325, 293.15, 50, f) * 1000).toFixed(3), (iso(f, 293.15, 50, 101.325) * 1000).toFixed(3), (iso(exact[i], 293.15, 50, 101.325) * 1000).toFixed(3));
});

// Cramer 1993 speed of sound
function cramer(tC: number, rh: number, pPa = 101325, xc = 0.0004) {
  const T = tC + 273.15;
  const f = 1.00062 + 3.14e-8 * pPa + 5.6e-7 * tC * tC;
  const psv = Math.exp(1.2378847e-5 * T * T - 1.9121316e-2 * T + 33.93711047 - 6.3431645e3 / T);
  const xw = (rh / 100) * f * psv / pPa;
  const a = [331.5024, 0.603055, -0.000528, 51.471935, 0.1495874, -0.000782, -1.82e-7, 3.73e-8, -2.93e-10, -85.20931, -0.228525, 5.91e-5, -2.835149, -2.15e-13, 29.179762, 0.000486];
  const t = tC, p = pPa;
  return a[0] + a[1]*t + a[2]*t*t + (a[3] + a[4]*t + a[5]*t*t)*xw + (a[6] + a[7]*t + a[8]*t*t)*p + (a[9] + a[10]*t + a[11]*t*t)*xc + a[12]*xw*xw + a[13]*p*p + a[14]*xc*xc + a[15]*xw*p*xc;
}
console.log('\nT RH  code_c  cramer_c  diff(m/s)  diff over 100m (ms)');
for (const [t, rh] of [[0,0],[20,0],[20,50],[30,90],[35,80],[10,50]]) {
  const c = calculatePhysics(t, rh, 0, 0, 0).speedOfSound;
  const cr = cramer(t, rh);
  console.log(t, rh, c.toFixed(2), cr.toFixed(2), (c - cr).toFixed(2), ((100/c - 100/cr)*1000).toFixed(3));
}
