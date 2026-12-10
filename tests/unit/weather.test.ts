/**
 * Importación del clima (auditoría independiente 29-nov, F2/F8): la velocidad MEDIA (`wind_speed_10m`) va a `windSpeed` (acústica:
 * retardos y refracción) y la RÁFAGA (`wind_gusts_10m`) a `windGustMs` (rigging y límites operativos, EN 1991-1-4). Mezclarlas en un
 * campo hacía que importar la ráfaga corrigiera el rigging pero desplazara ≈ 3.5 ms el retardo de una torre a 60 m.
 * Las unidades se piden en m/s y se comprueban en `current_units`.
 */
import { describe, expect, it } from 'vitest';
import { OPEN_METEO_CURRENT_FIELDS, openMeteoUrl, weatherPatchFromOpenMeteo, windToMs } from '../../lib/weather';
import { calculateWindForce } from '../../utils/physics/rigging';
import { designWindGustMs } from '../../shared/schema/limits';

// Respuesta pedida en m/s (lo que la URL solicita): media 5 m/s, ráfaga 12 m/s.
const response = (over: Record<string, unknown> = {}) => ({
  elevation: 2600,
  current_units: { wind_speed_10m: 'm/s', wind_gusts_10m: 'm/s' },
  current: { temperature_2m: 14.2, relative_humidity_2m: 41, wind_speed_10m: 5, wind_gusts_10m: 12, wind_direction_10m: 270, surface_pressure: 740 },
  ...over,
});

describe('importación del clima (Open-Meteo): media y ráfaga por separado', () => {
  it('pide la media Y la ráfaga, y el viento en m/s de forma explícita', () => {
    expect(OPEN_METEO_CURRENT_FIELDS).toContain('wind_speed_10m');
    expect(OPEN_METEO_CURRENT_FIELDS).toContain('wind_gusts_10m');
    const url = openMeteoUrl(4.6, -74.1);
    expect(url).toMatch(/latitude=4\.6&longitude=-74\.1&current=.*wind_gusts_10m/);
    expect(url).toContain('wind_speed_unit=ms');
  });

  it('la media va a windSpeed (acústica) y la ráfaga a windGustMs (rigging): ya no se pisan', () => {
    const p = weatherPatchFromOpenMeteo(response());
    expect(p.windSpeed).toBeCloseTo(5, 9);
    expect(p.windGustMs).toBeCloseTo(12, 9);
    expect(designWindGustMs(p)).toBeCloseTo(12, 9);
  });

  it('con la ráfaga el rigging calcula una carga mayor que con la media (F ∝ v²: (12/5)² = 5.8)', () => {
    const p = weatherPatchFromOpenMeteo(response());
    const f = (v: number) => calculateWindForce(v, 4).forceN;
    expect(f(p.windGustMs!)).toBeGreaterThan(f(p.windSpeed!) * 5);
  });

  it('las unidades se COMPRUEBAN: km/h, mph y nudos se convierten a m/s; una unidad desconocida no escribe nada', () => {
    const kmh = weatherPatchFromOpenMeteo(response({ current_units: { wind_speed_10m: 'km/h', wind_gusts_10m: 'km/h' }, current: { wind_speed_10m: 18, wind_gusts_10m: 43.2 } }));
    expect(kmh.windSpeed).toBeCloseTo(5, 9);
    expect(kmh.windGustMs).toBeCloseTo(12, 9);
    expect(windToMs(10, 'mph')).toBeCloseTo(4.4704, 4);
    expect(windToMs(10, 'kn')).toBeCloseTo(5.14444, 4);
    expect(windToMs(10, 'furlongs/fortnight')).toBeUndefined();
    const weird = weatherPatchFromOpenMeteo(response({ current_units: { wind_speed_10m: 'furlongs/fortnight', wind_gusts_10m: 'furlongs/fortnight' } }));
    expect(weird.windSpeed).toBeUndefined();
    expect(weird.windGustMs).toBeUndefined();
  });

  it('sin `current_units` se asume m/s (lo pedido en la URL)', () => {
    const p = weatherPatchFromOpenMeteo({ current: { wind_speed_10m: 5, wind_gusts_10m: 12 } });
    expect(p).toMatchObject({ windSpeed: 5, windGustMs: 12 });
  });

  it('si llega la media pero NO la ráfaga: windGustMs = 0 («sin dato»), no se conserva una ráfaga antigua', () => {
    const p = weatherPatchFromOpenMeteo(response({ current: { wind_speed_10m: 5, wind_gusts_10m: null, wind_direction_10m: 90 } }));
    expect(p.windSpeed).toBe(5);
    expect(p.windGustMs).toBe(0);
    expect(designWindGustMs(p)).toBe(5); // el rigging cae a la media, y la regla wind-api-gust-at-10m lo avisa
  });

  it('una ráfaga nunca es menor que la media (datos incoherentes de la API se corrigen al alza)', () => {
    const p = weatherPatchFromOpenMeteo(response({ current: { wind_speed_10m: 8, wind_gusts_10m: 6 } }));
    expect(p.windGustMs).toBe(8);
  });

  it('rellena temperatura, humedad, rumbo del viento (meteorológico y relativo al escenario) y altitud', () => {
    const p = weatherPatchFromOpenMeteo(response(), 90);
    expect(p).toMatchObject({ temperature: 14.2, showtimeTemperature: 14.2, humidity: 41, windFromBearingDeg: 270, altitude: 2600 });
    // Viento DESDE el oeste (270°) con el PA apuntando al este (90°): sopla hacia el público → 0° relativo (a favor).
    expect(p.windDirection).toBeCloseTo(0, 6);
  });

  it('lo que la API no envía o no es un número NO se toca (no se inventan valores)', () => {
    const p = weatherPatchFromOpenMeteo({ current: { temperature_2m: 20, wind_gusts_10m: null, wind_speed_10m: undefined, relative_humidity_2m: 'x' } });
    expect(p).toEqual({ temperature: 20, showtimeTemperature: 20 });
    expect(weatherPatchFromOpenMeteo({})).toEqual({});
    expect(weatherPatchFromOpenMeteo(null)).toEqual({});
  });
});

describe('endurecimiento de la respuesta de la API (auditoría 10-dic, B6)', () => {
  it.each(['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf'])('una unidad «%s» no resuelve a una propiedad del prototipo: no se escribe nada', (unit) => {
    expect(windToMs(10, unit)).toBeUndefined();
    const p = weatherPatchFromOpenMeteo({ current: { wind_speed_10m: 5, wind_gusts_10m: 12 }, current_units: { wind_speed_10m: unit, wind_gusts_10m: unit } });
    expect(p.windSpeed).toBeUndefined();
    expect(p.windGustMs).toBeUndefined();
  });

  it('valores absurdos o negativos se acotan al rango del inventario (0–40 m/s)', () => {
    expect(windToMs(1e308, 'm/s')).toBe(40);
    expect(windToMs(500, 'km/h')).toBe(40);
    expect(windToMs(-5, 'm/s')).toBe(0);
    const p = weatherPatchFromOpenMeteo({ current: { wind_speed_10m: 1e9, wind_gusts_10m: 1e9 } });
    expect(p.windSpeed).toBe(40);
    expect(p.windGustMs).toBe(40);
  });
});

