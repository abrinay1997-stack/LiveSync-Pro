/**
 * Viento = DOS magnitudes (auditoría independiente 29-nov, F2). `windSpeed` (media) gobierna la acústica —retardo de las torres,
 * refracción—; `windGustMs` (ráfaga de diseño) gobierna el rigging (EN 1991-1-4) y los límites operativos. Sin ráfaga se usa la media
 * como ráfaga (comportamiento anterior). Antes, importar la ráfaga en `windSpeed` corregía el rigging pero desplazaba ≈ 3.4–3.7 ms el
 * retardo de una torre a 60 m (el periodo de 1 kHz es 1 ms).
 */
import { describe, expect, it } from 'vitest';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { designWindGustMs } from '../../../shared/schema/limits';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import type { AppState } from '../../../types';

const run = (over: Partial<AppState>) => runSystemSimulation({ ...REFERENCE_STATE, venueType: 'outdoor', windDirection: 0, ...over } as AppState);
const windKg = (r: ReturnType<typeof run>) => r.logistics.riggingAnalysis.windLoadKg;
const towerDelay = (r: ReturnType<typeof run>) => r.towers[1].delayTime;

describe('designWindGustMs', () => {
  it('= máx(media, ráfaga); 0, NaN, null, negativos y ausentes no cuentan', () => {
    expect(designWindGustMs({ windSpeed: 5, windGustMs: 12 })).toBe(12);
    expect(designWindGustMs({ windSpeed: 8, windGustMs: 6 })).toBe(8);
    expect(designWindGustMs({ windSpeed: 5, windGustMs: 0 })).toBe(5);
    expect(designWindGustMs({ windSpeed: 5 })).toBe(5);
    expect(designWindGustMs({ windSpeed: 5, windGustMs: NaN })).toBe(5);
    expect(designWindGustMs({ windSpeed: 5, windGustMs: null })).toBe(5);
    expect(designWindGustMs({ windSpeed: -3, windGustMs: -9 })).toBe(0);
    expect(designWindGustMs({})).toBe(0);
  });
});

describe('la ráfaga carga el rigging; la media gobierna la acústica', () => {
  it('con media 5 y ráfaga 12 el retardo de la torre es EL MISMO que con media 5 sola (no se mueve 3–4 ms)', () => {
    const meanOnly = run({ windSpeed: 5, windGustMs: 0 });
    const withGust = run({ windSpeed: 5, windGustMs: 12 });
    expect(towerDelay(withGust)).toBeCloseTo(towerDelay(meanOnly), 9);
    // Y lo que habría pasado al meter la ráfaga en windSpeed (diseño anterior): un desplazamiento de varios ms.
    const gustAsMean = run({ windSpeed: 12, windGustMs: 0 });
    expect(Math.abs(towerDelay(gustAsMean) - towerDelay(meanOnly))).toBeGreaterThan(2);
  });

  it('con media 5 y ráfaga 12 la carga de viento del PA es la de 12 m/s (F ∝ v²), no la de 5', () => {
    const gust = windKg(run({ windSpeed: 5, windGustMs: 12 }));
    expect(gust).toBeCloseTo(windKg(run({ windSpeed: 12, windGustMs: 0 })), 6);
    expect(gust).toBeCloseTo(windKg(run({ windSpeed: 5, windGustMs: 0 })) * (12 / 5) ** 2, 0);
  });

  it('sin ráfaga (0 o ausente) el rigging usa la media como antes, y el aviso del motor lo dice', () => {
    const noField = runSystemSimulation({ ...REFERENCE_STATE, venueType: 'outdoor', windSpeed: 9 } as AppState);
    const zero = run({ windSpeed: 9, windGustMs: 0 });
    expect(windKg(noField)).toBeCloseTo(windKg(zero), 9);
    expect(zero.logistics.riggingAnalysis.warnings!.some((w) => w.includes('Sin ráfaga de diseño indicada'))).toBe(true);
    expect(run({ windSpeed: 9, windGustMs: 12 }).logistics.riggingAnalysis.warnings!.some((w) => w.includes('Usa 12 m/s como ráfaga de diseño'))).toBe(true);
  });

  it('una ráfaga menor que la media se ignora (no puede ser menor)', () => {
    expect(windKg(run({ windSpeed: 9, windGustMs: 3 }))).toBeCloseTo(windKg(run({ windSpeed: 9, windGustMs: 0 })), 9);
  });

  it('los límites operativos comparan la RÁFAGA: media 5 m/s + ráfaga 16 m/s → DETENER SHOW y rigging crítico', () => {
    const r = run({ windSpeed: 5, windGustMs: 16 });
    expect(r.acousticAnalysis.structuralWarnings.some((w) => w.includes('DETENER SHOW'))).toBe(true);
    expect(r.logistics.riggingAnalysis.safetyStatus).toBe('critical');
    expect(r.logistics.riggingAnalysis.warnings!.some((w) => w.includes('VIENTO SOBRE EL LÍMITE OPERATIVO: 16 m/s'))).toBe(true);
    // Con la media sola (5 m/s) no habría ningún aviso de viento.
    const calm = run({ windSpeed: 5, windGustMs: 0 });
    expect(calm.acousticAnalysis.structuralWarnings.some((w) => w.includes('DETENER SHOW') || w.includes('PELIGRO ESTRUCTURAL'))).toBe(false);
  });

  it('la refracción acústica se juzga con la media: ráfaga alta con media baja en contra NO dispara «refracción ascendente»', () => {
    const r = run({ windSpeed: 3, windGustMs: 14, windDirection: 180 });
    expect(r.acousticAnalysis.structuralWarnings.some((w) => w.includes('REFRACCIÓN ASCENDENTE'))).toBe(false);
    const strong = run({ windSpeed: 7, windGustMs: 0, windDirection: 180 });
    expect(strong.acousticAnalysis.structuralWarnings.some((w) => w.includes('REFRACCIÓN ASCENDENTE'))).toBe(true);
  });

  it('en interior ni la media ni la ráfaga cargan el rigging', () => {
    const r = runSystemSimulation({ ...REFERENCE_STATE, venueType: 'indoor', windSpeed: 5, windGustMs: 20 } as AppState);
    expect(r.logistics.riggingAnalysis.windLoadKg).toBe(0);
  });
});
