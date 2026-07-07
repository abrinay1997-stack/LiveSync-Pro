import { describe, it, expect } from 'vitest';
import { calculateAtmosphericLoss, attenuationCoefficient, calculateAtmosphericLossAtFrequency } from '../../../utils/physics';

describe('Atmospheric Loss Calculations (ISO 9613-1)', () => {

  // ==========================================================================
  // GOLDEN: valores de la fórmula exacta del estándar
  // Condiciones: 20 °C (293.15 K), 50 % HR, 101.325 kPa. α en dB/km.
  // Estos valores fueron verificados contra ISO 9613-1 con T01 = 273.16 K
  // y h (concentración molar de vapor) en porcentaje.
  // ==========================================================================
  it('1. Golden ISO 9613-1 @ 20°C / 50% HR (tolerancia ±2%)', () => {
    const cases: Array<[number, number]> = [
      // [frecuencia Hz, α esperado dB/km]
      [125, 0.44],
      [500, 2.73],
      [1000, 4.66],
      [2000, 9.89],
      [4000, 29.7],
      [8000, 105.3],
      [12500, 237.6],
    ];

    for (const [freq, expected] of cases) {
      const alphaDbPerKm = attenuationCoefficient(101.325, 293.15, 50, freq) * 1000;
      expect(alphaDbPerKm, `α @ ${freq}Hz`).toBeGreaterThan(expected * 0.98);
      expect(alphaDbPerKm, `α @ ${freq}Hz`).toBeLessThan(expected * 1.02);
    }
  });

  it('2. Presión de saturación implícita correcta (vía sensibilidad a humedad en LF)', () => {
    // A 125 Hz y 20 °C, más humedad => MÁS absorción relajacional de N2/O2 cerca
    // de su frecuencia de relajación => α crece con h en LF hasta cierto punto.
    // Con el bug antiguo (p_sat de 0 °C, h en fracción) esta relación se rompía.
    const dry = attenuationCoefficient(101.325, 293.15, 10, 125);
    const humid = attenuationCoefficient(101.325, 293.15, 80, 125);
    expect(dry).not.toBeCloseTo(humid, 6);
  });

  it('3. En HF (8 kHz, 20 °C) el aire seco absorbe más que el húmedo', () => {
    const dry = attenuationCoefficient(101.325, 293.15, 20, 8000) * 1000;
    const humid = attenuationCoefficient(101.325, 293.15, 80, 8000) * 1000;
    expect(dry).toBeGreaterThan(humid);
  });

  it('4. Pérdida acumulada realista a 100 m @ 16 kHz (~30-45 dB, 20°C/50%)', () => {
    // El test antiguo exigía < 20 dB: ese valor consagraba el bug (daba ~2 dB).
    const loss = calculateAtmosphericLoss(100, 293.15, 50, 101.325);
    expect(loss[16000]).toBeGreaterThan(25);
    expect(loss[16000]).toBeLessThan(50);
  });

  it('5. Linealidad con la distancia', () => {
    const loss50 = calculateAtmosphericLoss(50, 293.15, 50, 101.325);
    const loss100 = calculateAtmosphericLoss(100, 293.15, 50, 101.325);
    const loss200 = calculateAtmosphericLoss(200, 293.15, 50, 101.325);

    expect(loss200[8000]).toBeCloseTo(loss100[8000] * 2, 1);
    expect(loss100[8000]).toBeCloseTo(loss50[8000] * 2, 1);
  });

  it('6. Monotonía con la frecuencia (HF > LF)', () => {
    const loss = calculateAtmosphericLoss(100, 293.15, 50, 101.325);
    expect(loss[125]).toBeLessThan(loss[500]);
    expect(loss[500]).toBeLessThan(loss[2000]);
    expect(loss[2000]).toBeLessThan(loss[8000]);
    expect(loss[8000]).toBeLessThan(loss[16000]);
  });

  it('7. Condiciones extremas: sin NaN ni negativos a -20 °C', () => {
    const lossCold = calculateAtmosphericLoss(100, 253.15, 30, 101.325);
    Object.values(lossCold).forEach(val => {
      expect(val).not.toBeNaN();
      expect(val).toBeGreaterThanOrEqual(0);
    });
  });

  it('8. Distancia cero = pérdida cero', () => {
    const loss = calculateAtmosphericLoss(0, 293.15, 50, 101.325);
    Object.values(loss).forEach(val => expect(val).toBe(0));
  });

  it('9. Variante por altitud coherente con la base', () => {
    // A nivel del mar ambas rutas deben coincidir
    const direct = attenuationCoefficient(101.325, 293.15, 50, 4000) * 100;
    const viaAltitude = calculateAtmosphericLossAtFrequency(100, 20, 50, 0, 4000);
    expect(viaAltitude).toBeCloseTo(direct, 3);

    // En altitud (2500 m) la presión baja y α cambia — debe ser distinto y válido
    const highAlt = calculateAtmosphericLossAtFrequency(100, 20, 50, 2500, 4000);
    expect(highAlt).not.toBeNaN();
    expect(highAlt).toBeGreaterThan(0);
    expect(highAlt).not.toBeCloseTo(viaAltitude, 2);
  });
});
