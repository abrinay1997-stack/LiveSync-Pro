/**
 * Importación del clima (hallazgo H-09, 2026-11-29): el viento que se guarda es la RÁFAGA máxima de la última hora a 10 m
 * (`wind_gusts_10m`), no la media de 10 min: el rigging lo trata como ráfaga de diseño (EN 1991-1-4).
 */
import { describe, expect, it } from 'vitest';
import { OPEN_METEO_CURRENT_FIELDS, openMeteoUrl, weatherPatchFromOpenMeteo } from '../../lib/weather';
import { calculateWindForce } from '../../utils/physics/rigging';

const response = (over: Record<string, unknown> = {}) => ({
  elevation: 2600,
  current: { temperature_2m: 14.2, relative_humidity_2m: 41, wind_speed_10m: 18, wind_gusts_10m: 43.2, wind_direction_10m: 270, surface_pressure: 740 },
  ...over,
});

describe('importación del clima (Open-Meteo)', () => {
  it('pide la RÁFAGA (wind_gusts_10m) y no la media (wind_speed_10m)', () => {
    expect(OPEN_METEO_CURRENT_FIELDS).toContain('wind_gusts_10m');
    expect(OPEN_METEO_CURRENT_FIELDS).not.toContain('wind_speed_10m');
    expect(openMeteoUrl(4.6, -74.1)).toMatch(/latitude=4\.6&longitude=-74\.1&current=.*wind_gusts_10m/);
  });

  it('el viento guardado es la ráfaga en m/s (43.2 km/h → 12 m/s), no la media (18 km/h → 5 m/s)', () => {
    const p = weatherPatchFromOpenMeteo(response());
    expect(p.windSpeed).toBeCloseTo(43.2 / 3.6, 9);
    expect(p.windSpeed).not.toBeCloseTo(18 / 3.6, 3);
  });

  it('con la ráfaga el rigging calcula una carga de viento mayor que con la media (la media subestima)', () => {
    const gust = weatherPatchFromOpenMeteo(response()).windSpeed!;
    const mean = 18 / 3.6;
    const f = (v: number) => calculateWindForce(v, 4).forceN;
    expect(f(gust)).toBeGreaterThan(f(mean) * 1.8); // F ∝ v²: (12/5)² = 5.8
  });

  it('rellena temperatura, humedad, rumbo del viento (meteorológico y relativo al escenario) y altitud', () => {
    const p = weatherPatchFromOpenMeteo(response(), 90);
    expect(p).toMatchObject({ temperature: 14.2, showtimeTemperature: 14.2, humidity: 41, windFromBearingDeg: 270, altitude: 2600 });
    expect(typeof p.windDirection).toBe('number');
  });

  it('lo que la API no envía o no es un número NO se toca (no se inventan valores)', () => {
    const p = weatherPatchFromOpenMeteo({ current: { temperature_2m: 20, wind_gusts_10m: null, relative_humidity_2m: 'x' } });
    expect(p).toEqual({ temperature: 20, showtimeTemperature: 20 });
    expect(weatherPatchFromOpenMeteo({})).toEqual({});
    expect(weatherPatchFromOpenMeteo(null)).toEqual({});
  });
});
