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

// --- Velocidad del sonido en aire húmedo (Cramer 1993) ---
//
// Auditoría física 2026-10 (MED): antes c = √(γ·R·T)·(1 + 0.0016·HR·T/293.15),
// con un término de humedad ~4× menor que el real: a 35 °C / 80 % HR daba
// 352.38 m/s frente a 354.48 m/s (−2.1 m/s, 1.7 ms cada 100 m).
//
// O. Cramer, "The variation of the specific heat ratio and the speed of sound in
// air with temperature, pressure, humidity, and CO2 concentration", JASA 93(5),
// 2510–2516 (1993), ec. (15) y Tabla III:
//   c = a0 + a1·t + a2·t² + (a3 + a4·t + a5·t²)·xw + (a6 + a7·t + a8·t²)·p
//       + (a9 + a10·t + a11·t²)·xc + a12·xw² + a13·p² + a14·xc² + a15·xw·p·xc
// t en °C, p en Pa, xw y xc fracciones molares de vapor de agua y CO2. La
// fracción molar del vapor sale de la humedad relativa con la presión de vapor
// saturante y el factor de realce de Giacomo (1982) / Davis (1992), "Equation
// for the determination of the density of moist air", Metrologia 29:
//   p_sv = exp(1.2378847e−5·T² − 1.9121316e−2·T + 33.93711047 − 6.3431645e3/T)  [Pa, T en K]
//   f    = 1.00062 + 3.14e−8·p + 5.6e−7·t²
//   xw   = (HR/100)·f·p_sv/p
// Validez declarada por Cramer: 0–30 °C, 75–102 kPa, xw ≤ 0.06, xc ≤ 0.01.
// Fuera de 0–30 °C se extrapola (p. ej. 35 °C: límite documentado en el informe).
// Comprobación: 0 °C, aire seco, 314 ppm CO2 → 331.45 m/s.

const CRAMER_A = [
    331.5024, 0.603055, -0.000528, 51.471935, 0.1495874, -0.000782, -1.82e-7, 3.73e-8,
    -2.93e-10, -85.20931, -0.228525, 5.91e-5, -2.835149, -2.15e-13, 29.179762, 0.000486
];

/** Fracción molar de CO2 por defecto (≈ 400 ppm, atmósfera actual; Cramer usó 314 ppm). */
export const DEFAULT_CO2_MOLE_FRACTION = 0.0004;

/** Fracción molar de vapor de agua xw a partir de HR (%), t (°C) y p (Pa) — Davis (1992). */
export const waterVapourMoleFraction = (tempC: number, humidityPercent: number, pressurePa: number = 101325): number => {
    const T = tempC + 273.15;
    const psv = Math.exp(1.2378847e-5 * T * T - 1.9121316e-2 * T + 33.93711047 - 6.3431645e3 / T);
    const f = 1.00062 + 3.14e-8 * pressurePa + 5.6e-7 * tempC * tempC;
    const rh = Math.max(0, Math.min(100, humidityPercent)) / 100;
    return (rh * f * psv) / pressurePa;
};

/**
 * Velocidad del sonido en aire en reposo (m/s), Cramer (1993), ver arriba.
 * @param tempC temperatura (°C)
 * @param humidityPercent humedad relativa (%)
 * @param pressurePa presión (Pa)
 * @param co2MoleFraction fracción molar de CO2 (adimensional)
 */
export const speedOfSoundCramer = (
    tempC: number,
    humidityPercent: number,
    pressurePa: number = 101325,
    co2MoleFraction: number = DEFAULT_CO2_MOLE_FRACTION
): number => {
    const a = CRAMER_A;
    const t = tempC;
    const p = pressurePa;
    const xw = waterVapourMoleFraction(tempC, humidityPercent, pressurePa);
    const xc = co2MoleFraction;
    return a[0] + a[1] * t + a[2] * t * t
        + (a[3] + a[4] * t + a[5] * t * t) * xw
        + (a[6] + a[7] * t + a[8] * t * t) * p
        + (a[9] + a[10] * t + a[11] * t * t) * xc
        + a[12] * xw * xw + a[13] * p * p + a[14] * xc * xc + a[15] * xw * p * xc;
};

// --- Viento: velocidad efectiva por trayecto ---
//
// Auditoría física 2026-10 (MED): antes c += w·cos(dir) se aplicaba a TODOS los
// trayectos (también en interior), y el botón de clima escribía el rumbo
// meteorológico ("viene del norte") en un campo relativo al escenario.
//
// Aproximación de celeridad efectiva (Ostashev & Wilson, Acoustics in Moving
// Inhomogeneous Media, 2ª ed., 2015, cap. 2; Salomons, Computational Atmospheric
// Acoustics, 2001, cap. 2): c_eff = c + v·û, con û el vector unitario del
// trayecto fuente→receptor y v el viento (horizontal). Un trayecto perpendicular
// al viento no se corrige; en interior no hay viento. Validez: |v| ≪ c, viento
// uniforme (sin gradiente vertical: la refracción por perfil de viento no se
// modela aquí).
//
// Convención (ejes del motor {x: ancho, y: profundidad hacia el público, z: altura}):
// `windDirection` (AppState) = dirección HACIA la que sopla el viento, en grados,
// medida en sentido horario (vista en planta) desde el eje escenario→público:
// 0° = hacia el público (+y, a favor del sonido), 90° = hacia +x (derecha mirando
// desde el escenario al público), 180° = hacia el escenario (en contra).
//   v = |v|·(sin θ, cos θ, 0)

export interface WindVector { x: number; y: number }

export const ZERO_WIND: WindVector = { x: 0, y: 0 };

/** Vector de viento (m/s) en ejes del escenario. Interior → sin viento. */
export const windVectorStage = (
    windSpeed: number,
    windDirectionDeg: number,
    venueType: 'indoor' | 'outdoor' | 'semi-outdoor' = 'outdoor'
): WindVector => {
    if (venueType === 'indoor' || !Number.isFinite(windSpeed) || windSpeed <= 0) return { ...ZERO_WIND };
    const th = ((Number.isFinite(windDirectionDeg) ? windDirectionDeg : 0) * Math.PI) / 180;
    return { x: windSpeed * Math.sin(th), y: windSpeed * Math.cos(th) };
};

/** Vector de viento del proyecto (AppState) en ejes del escenario. */
export const stageWindVector = (state: { windSpeed?: number; windDirection?: number; venueType: 'indoor' | 'outdoor' | 'semi-outdoor' }): WindVector =>
    windVectorStage(state.windSpeed ?? 0, state.windDirection ?? 0, state.venueType);

/**
 * Celeridad efectiva del trayecto from→to (m/s): c + v·û. Las posiciones van
 * en ejes del motor {x, y, z}; el viento es horizontal (sin componente z).
 */
export const effectiveSoundSpeed = (
    speedOfSound: number,
    wind: WindVector | undefined,
    from: { x: number; y: number; z: number },
    to: { x: number; y: number; z: number }
): number => {
    if (!wind || (wind.x === 0 && wind.y === 0)) return speedOfSound;
    const dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const len = Math.hypot(dx, dy, dz);
    if (len === 0) return speedOfSound;
    return speedOfSound + (wind.x * dx + wind.y * dy) / len;
};

/** Tiempo de vuelo (ms) del trayecto from→to con la celeridad efectiva. */
export const travelTimeMs = (
    speedOfSound: number,
    wind: WindVector | undefined,
    from: { x: number; y: number; z: number },
    to: { x: number; y: number; z: number }
): number => {
    const len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
    return (len / effectiveSoundSpeed(speedOfSound, wind, from, to)) * 1000;
};

/**
 * Rumbo meteorológico → dirección relativa al escenario (convención de arriba).
 * Las APIs de clima (Open-Meteo `wind_direction_10m`, convención WMO) dan el
 * rumbo DESDE el que sopla el viento, en grados horarios desde el norte
 * geográfico; el viento va hacia (rumbo + 180°). Con el azimut del escenario
 * (rumbo geográfico hacia el que apunta el PA, del escenario al público):
 *   θ_escenario = (rumbo_desde + 180° − azimut_escenario) mod 360°
 * Ej.: escenario mirando al norte (azimut 0°) y viento DEL norte → θ = 180°
 * (en contra del sonido).
 */
export const meteorologicalToStageWindDirection = (windFromDeg: number, stageAzimuthDeg: number = 0): number => {
    const th = (windFromDeg + 180 - stageAzimuthDeg) % 360;
    return th < 0 ? th + 360 : th;
};

/**
 * Azimut del escenario por defecto (°): 0 = el PA apunta al norte geográfico.
 * Es un SUPUESTO: si se importa el viento de la API sin indicar el azimut real,
 * la dirección resultante solo es correcta para un escenario orientado al norte.
 */
export const DEFAULT_STAGE_AZIMUTH_DEG = 0;