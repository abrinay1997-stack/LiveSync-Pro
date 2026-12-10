/**
 * Importación del clima actual desde Open-Meteo (API gratuita, sin clave).
 *
 * VIENTO = DOS MAGNITUDES (auditoría independiente 29-nov, F2). La API da la velocidad media y la ráfaga a 10 m, y cada una va a su
 * campo: `wind_speed_10m` → `windSpeed` (media; corrige el tiempo de vuelo del sonido y la refracción) y `wind_gusts_10m` →
 * `windGustMs` (ráfaga de diseño; carga del rigging, EN 1991-1-4, y límites operativos). Mezclarlas en un campo hacía que importar la
 * ráfaga corrigiera el rigging pero desplazara ≈ 3.5 ms el retardo de una torre a 60 m (periodo de 1 kHz = 1 ms).
 *
 * Limitaciones que el usuario debe conocer (las dice la regla `wind-api-gust-at-10m`): es un valor de MODELO meteorológico para
 * AHORA a 10 m (Open-Meteo no documenta la agregación de la ráfaga en `current`; en la serie horaria es el máximo de la hora previa),
 * no el máximo de la ventana del evento; un array más alto o un terreno abierto reciben más viento; no se extrapola con un perfil.
 * Las unidades se piden y se COMPRUEBAN (`current_units`): si llegan en otra unidad se convierten y, si no se reconocen, no se escribe.
 *
 * Código puro (sin red ni React) para poder probarlo.
 */
import type { AppState } from '../types';
import { meteorologicalToStageWindDirection, DEFAULT_STAGE_AZIMUTH_DEG } from '../utils/physics/atmospheric';

export const OPEN_METEO_CURRENT_FIELDS = 'temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,wind_direction_10m,surface_pressure';

/** Se pide el viento en m/s de forma explícita (no se depende del valor por defecto de la API). */
export const openMeteoUrl = (lat: number, lon: number): string =>
  `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=${OPEN_METEO_CURRENT_FIELDS}&wind_speed_unit=ms&hourly=temperature_2m&timezone=auto`;

/** Máximo del rango de `windGustMs` en el inventario (shared/schema/params.ts). */
const MAX_WIND_MS = 40;

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

/** m/s por unidad de velocidad de Open-Meteo (`current_units`); undefined si la unidad no se reconoce. */
const MS_PER_UNIT: Record<string, number> = { 'm/s': 1, 'km/h': 1 / 3.6, mph: 0.44704, kn: 0.514444 };

/** Velocidad → m/s según la unidad declarada por la API (sin unidad declarada se asume m/s, lo que se pidió en la URL). */
export function windToMs(value: unknown, unit: unknown): number | undefined {
  if (!finite(value)) return undefined;
  const key = unit === undefined || unit === null || unit === '' ? null : String(unit);
  // `Object.hasOwn`: una unidad como «constructor» o «__proto__» no debe resolver a una propiedad heredada del prototipo.
  const factor = key === null ? 1 : Object.hasOwn(MS_PER_UNIT, key) ? MS_PER_UNIT[key] : undefined;
  if (factor === undefined) return undefined;
  // Acotado al rango válido del inventario (0–40 m/s): un valor absurdo de la API no llega al motor.
  return Math.min(MAX_WIND_MS, Math.max(0, value * factor));
}

/**
 * Campos del proyecto que se rellenan con la respuesta de Open-Meteo. Lo que la API no envía (o no es un número) NO se toca: no se
 * inventan valores. Si llega la velocidad media pero no la ráfaga, `windGustMs` se pone a 0 («sin dato»: el rigging usa la media) para
 * no dejar una ráfaga antigua de otro lugar o de otra hora; el rumbo solo se actualiza junto con la velocidad.
 */
export function weatherPatchFromOpenMeteo(data: any, stageAzimuthDeg: number = DEFAULT_STAGE_AZIMUTH_DEG): Partial<AppState> {
  const c = data?.current;
  if (!c) return {};
  const units = data?.current_units ?? {};
  const patch: Partial<AppState> = {};
  if (finite(c.temperature_2m)) {
    patch.temperature = c.temperature_2m;
    patch.showtimeTemperature = c.temperature_2m; // sincronizada al principio
  }
  if (finite(c.relative_humidity_2m)) patch.humidity = c.relative_humidity_2m;
  const mean = windToMs(c.wind_speed_10m, units.wind_speed_10m);
  const gust = windToMs(c.wind_gusts_10m, units.wind_gusts_10m);
  if (mean !== undefined) {
    patch.windSpeed = mean;
    patch.windGustMs = gust !== undefined ? Math.max(gust, mean) : 0;
  } else if (gust !== undefined) {
    // Solo ráfaga: no se inventa una media. Se guarda la ráfaga para el rigging y se deja la media como estaba.
    patch.windGustMs = gust;
  }
  if (finite(c.wind_direction_10m)) {
    // Rumbo meteorológico (DESDE dónde sopla, norte = 0°) y su equivalente relativo al escenario.
    patch.windFromBearingDeg = c.wind_direction_10m;
    patch.windDirection = meteorologicalToStageWindDirection(c.wind_direction_10m, stageAzimuthDeg);
  }
  if (finite(data.elevation)) patch.altitude = data.elevation;
  return patch;
}
