import { FREQUENCIES } from '../../constants';

// --- Atmospheric Loss (ISO 9613-1) ---

/**
 * Coeficiente de atenuación atmosférica α en dB/m según ISO 9613-1.
 *
 * @param pressure - Presión atmosférica en kPa
 * @param tempK    - Temperatura en Kelvin
 * @param humidity - Humedad relativa en % (0-100)
 * @param freq     - Frecuencia en Hz
 *
 * Unidades internas (según el estándar):
 * - T01 = 273.16 K (isoterma del punto triple del agua) para p_sat
 * - h = concentración molar de vapor de agua en PORCENTAJE:
 *   h = hr · (p_sat/p_ref) / (p_a/p_ref), con hr = humedad relativa en %
 *
 * Valores de referencia (20 °C, 50 % HR, 101.325 kPa), fórmula exacta:
 *   1 kHz → 4.66 dB/km · 4 kHz → 29.7 dB/km · 8 kHz → 105.3 dB/km
 */
export function attenuationCoefficient(pressure: number, tempK: number, humidity: number, freq: number): number {
  const pr = 101.325;   // kPa, presión de referencia
  const tr = 293.15;    // K, temperatura de referencia (20 °C)
  const T01 = 273.16;   // K, isoterma del punto triple (ISO 9613-1 §B.3)
  const pressureRatio = pressure / pr;
  const T_Tr = tempK / tr;

  // Presión de saturación relativa p_sat/p_ref (ISO 9613-1 ec. B.3)
  const C = -6.8346 * Math.pow(T01 / tempK, 1.261) + 4.6151;
  const psatRatio = Math.pow(10, C);

  // Concentración molar de vapor de agua en % (ISO 9613-1 ec. B.1)
  const h = humidity * psatRatio / pressureRatio;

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

/**
 * Calcula la atenuación atmosférica para una frecuencia específica
 * Usado en beamforming para análisis frecuencia por frecuencia
 *
 * @param distance - Distancia en metros
 * @param tempCelsius - Temperatura en grados Celsius
 * @param humidity - Humedad relativa (0-100%)
 * @param altitude - Altitud en metros sobre el nivel del mar
 * @param frequency - Frecuencia en Hz
 * @returns Atenuación en dB
 */
export const calculateAtmosphericLossAtFrequency = (
  distance: number,
  tempCelsius: number,
  humidity: number,
  altitude: number,
  frequency: number
): number => {
  // Convertir temperatura a Kelvin
  const tempK = tempCelsius + 273.15;

  // Calcular presión atmosférica basada en altitud (barometric formula)
  // P = P₀ × e^(-Mgh/RT)
  // Aproximación simplificada: P ≈ P₀ × (1 - 0.0065h/T₀)^5.255
  const P0 = 101.325; // kPa a nivel del mar
  const pressure = P0 * Math.pow(1 - (0.0065 * altitude) / 288.15, 5.255);

  // Calcular coeficiente de atenuación α (dB/m)
  const alpha = attenuationCoefficient(pressure, tempK, humidity, frequency);

  // Atenuación total = α × distancia
  return alpha * distance;
};