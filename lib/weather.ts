/**
 * Importación del clima actual desde Open-Meteo (API gratuita, sin clave).
 *
 * VIENTO = RÁFAGA. El rigging (`utils/physics/rigging.ts: calculateWindForce`) usa el viento como ráfaga de diseño a la
 * altura del array (EN 1991-1-4: la presión de pico q_p ≈ 1.7–2.4 × la dinámica de la media de 10 min). Hasta el 2026-11-29 se
 * importaba `wind_speed_10m` (la MEDIA de 10 min a 10 m), que subestimaba esa presión (hallazgo H-09 del inventario). Ahora
 * se importa `wind_gusts_10m`: la ráfaga máxima de la última hora a 10 m. Sigue siendo a 10 m: un array más alto o un terreno
 * abierto reciben más viento, y eso lo dice la regla `wind-api-gust-at-10m`; no se extrapola con un perfil inventado.
 *
 * Código puro (sin red ni React) para poder probarlo.
 */
import type { AppState } from '../types';
import { meteorologicalToStageWindDirection, DEFAULT_STAGE_AZIMUTH_DEG } from '../utils/physics/atmospheric';

export const OPEN_METEO_CURRENT_FIELDS = 'temperature_2m,relative_humidity_2m,wind_gusts_10m,wind_direction_10m,surface_pressure';

export const openMeteoUrl = (lat: number, lon: number): string =>
  `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=${OPEN_METEO_CURRENT_FIELDS}&hourly=temperature_2m&timezone=auto`;

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Campos del proyecto que se rellenan con la respuesta de Open-Meteo. La velocidad del viento llega en km/h (unidad por
 * defecto de la API) y se guarda en m/s. Lo que la API no envía (o no es un número) NO se toca: no se inventan valores.
 */
export function weatherPatchFromOpenMeteo(data: any, stageAzimuthDeg: number = DEFAULT_STAGE_AZIMUTH_DEG): Partial<AppState> {
  const c = data?.current;
  if (!c) return {};
  const patch: Partial<AppState> = {};
  if (finite(c.temperature_2m)) {
    patch.temperature = c.temperature_2m;
    patch.showtimeTemperature = c.temperature_2m; // sincronizada al principio
  }
  if (finite(c.relative_humidity_2m)) patch.humidity = c.relative_humidity_2m;
  if (finite(c.wind_gusts_10m)) patch.windSpeed = c.wind_gusts_10m / 3.6; // km/h → m/s
  if (finite(c.wind_direction_10m)) {
    // Rumbo meteorológico (DESDE dónde sopla, norte = 0°) y su equivalente relativo al escenario.
    patch.windFromBearingDeg = c.wind_direction_10m;
    patch.windDirection = meteorologicalToStageWindDirection(c.wind_direction_10m, stageAzimuthDeg);
  }
  if (finite(data.elevation)) patch.altitude = data.elevation;
  return patch;
}
