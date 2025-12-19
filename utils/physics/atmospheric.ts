import { FREQUENCIES } from '../../constants';

// --- Atmospheric Loss (ISO 9613-1) ---

export function attenuationCoefficient(pressure: number, tempK: number, humidity: number, freq: number): number {
  const pr = 101.325; 
  const tr = 293.15; 
  const pressureRatio = pressure / pr; 
  const T_Tr = tempK / tr;
  
  const C = -6.8346 * Math.pow(tr / tempK, 1.261) + 4.6151;
  const psat = pr * Math.pow(10, C);
  // ISO 9613-1: Molar concentration of water vapor
  // h = (RH% / 100) * (psat / pressure)
  const h = (humidity / 100) * (psat / pressure);
  const frO = pressureRatio * (24 + 4.04e4 * h * ((0.02 + h) / (0.391 + h)));
  const frN = pressureRatio * Math.pow(T_Tr, -0.5) * (9 + 280 * h * Math.exp(-4.17 * (Math.pow(T_Tr, -1/3) - 1)));
  
  const alpha = 8.686 * freq * freq * (
    1.84e-11 * Math.sqrt(T_Tr) / pressureRatio +
    Math.pow(T_Tr, -2.5) * (
      (0.01275 * Math.exp(-2239.1 / tempK)) / (frO + (freq*freq)/frO) +
      (0.1068 * Math.exp(-3352 / tempK)) / (frN + (freq*freq)/frN)
    )
  );
  
  return alpha;
}

export const calculateAtmosphericLoss = (
  distance: number,
  tempK: number,
  humidity: number,
  pressure: number = 101.325
) => {
  const loss: Record<number, number> = {};
  FREQUENCIES.forEach(f => {
    const alpha = attenuationCoefficient(pressure, tempK, humidity, f);
    loss[f] = alpha * distance;
  });
  return loss;
};