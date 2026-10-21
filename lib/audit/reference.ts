/**
 * Referencias físicas ELEMENTALES e independientes del motor, para las pruebas de coherencia. Son fórmulas cerradas de
 * primeros principios (no repiten ninguna ecuación del motor): sirven para detectar entradas mal cableadas o errores
 * grandes, no para certificar la precisión fina (eso es validación contra medición, docs/PRECISION_CALCULOS.md).
 */

const R = 8.314462618; // J/(mol·K), constante de los gases (CODATA 2018)
const M_AIR = 28.9647e-3; // kg/mol, aire seco
const M_VAPOR = 18.0153e-3; // kg/mol, vapor de agua

/** Presión de saturación del vapor de agua (Pa), Magnus–Tetens en la forma de Buck (1981). */
export const saturationVapourPressurePa = (tC: number): number => 611.21 * Math.exp((18.678 - tC / 234.5) * (tC / (257.14 + tC)));

/** Presión barométrica estándar (Pa) a una altitud (m): atmósfera internacional, troposfera. */
export const standardPressurePa = (altM: number): number => 101325 * Math.pow(1 - 2.25577e-5 * altM, 5.25588);

/**
 * Velocidad del sonido en aire húmedo (m/s) como mezcla de gases ideales: c = √(γ·R·T / M), con γ y M ponderados por la
 * fracción molar de vapor x. Concuerda con Cramer (1993) a ≤ 0,15 m/s entre −5 y 40 °C (medido en esta auditoría).
 */
export function speedOfSoundHumid(tC: number, rhPercent: number, pPa = 101325): number {
  const T = tC + 273.15;
  const x = Math.min(0.99, (Math.max(0, Math.min(100, rhPercent)) / 100) * saturationVapourPressurePa(tC) / pPa);
  const M = M_AIR * (1 - x) + M_VAPOR * x;
  const cp = 3.5 * (1 - x) + 4.0 * x; // cp/R: aire diatómico 7/2, vapor triatómico ≈ 4
  const cv = 2.5 * (1 - x) + 3.0 * x;
  return Math.sqrt(((cp / cv) * R * T) / M);
}
