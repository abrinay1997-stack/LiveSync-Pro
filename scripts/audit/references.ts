/**
 * Referencias INDEPENDIENTES del banco de auditoría: implementaciones escritas aparte de las del motor (otro código,
 * otra forma de calcular) para contrastar sus salidas. Cada una cita su fuente.
 */

/**
 * Coeficiente de absorción atmosférica de tono puro, ISO 9613-1:1993 (ecuaciones 3, 4 y 5 y Anexo B), en dB/m.
 * Entradas: frecuencia (Hz), temperatura (K), humedad relativa (%), presión (kPa).
 */
export function iso9613Alpha(f: number, tK: number, rh: number, pKPa: number): number {
  const pr = 101.325; // presión de referencia (kPa)
  const t0 = 293.15; // temperatura de referencia (K)
  const t01 = 273.16; // temperatura del punto triple (K)
  const c = -6.8346 * Math.pow(t01 / tK, 1.261) + 4.6151; // exponente de la presión de saturación
  const h = rh * Math.pow(10, c) * (pr / pKPa); // concentración molar de vapor de agua (%)
  const x = pKPa / pr;
  const tr = tK / t0;
  const frO = x * (24 + (4.04e4 * h * (0.02 + h)) / (0.391 + h)); // relajación del oxígeno
  const frN = x * Math.pow(tr, -0.5) * (9 + 280 * h * Math.exp(-4.17 * (Math.pow(tr, -1 / 3) - 1))); // relajación del nitrógeno
  const classical = 1.84e-11 * (1 / x) * Math.sqrt(tr);
  const relax =
    Math.pow(tr, -2.5) * (0.01275 * Math.exp(-2239.1 / tK) / (frO + (f * f) / frO) + 0.1068 * Math.exp(-3352 / tK) / (frN + (f * f) / frN));
  return 8.686 * f * f * (classical + relax);
}

export { speedOfSoundHumid, standardPressurePa } from '../../lib/audit/reference';

/** Presión barométrica estándar (kPa) a una altitud (m): fórmula barométrica internacional. */
export const standardPressureKPa = (altM: number): number => 101.325 * Math.pow(1 - 2.25577e-5 * altM, 5.25588);

/** Presión dinámica q = ½·ρ·v² (Pa) con ρ = 1,225 kg/m³ (EN 1991-1-4, ec. 4.10 con la densidad de referencia). */
export const dynamicPressurePa = (v: number): number => 0.5 * 1.225 * v * v;

export const FT_TO_M = 0.3048;
