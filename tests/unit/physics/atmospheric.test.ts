import { describe, it, expect } from 'vitest';
import { calculateAtmosphericLoss } from '../../../utils/physics';

describe('Atmospheric Loss Calculations (ISO 9613)', () => {
  
  it('1. Should calculate atmospheric loss at standard conditions', () => {
    // 20°C (293K), 50% Humedad, 100m, 1 atm
    const loss = calculateAtmosphericLoss(100, 293.15, 50, 101.325);
    
    // Verificar que existen las frecuencias clave
    expect(loss[125]).toBeDefined();
    expect(loss[1000]).toBeDefined();
    expect(loss[8000]).toBeDefined();
    expect(loss[16000]).toBeDefined();

    // HF debe perder más que LF
    expect(loss[8000]).toBeGreaterThan(loss[125]);
    
    // Pérdida positiva
    expect(loss[1000]).toBeGreaterThan(0);

    // Valor realista para 100m @ 16kHz (usualmente entre 3dB y 10dB dependiendo de HR)
    expect(loss[16000]).toBeLessThan(20);
  });

  it('2. Should show higher loss at greater distances', () => {
    const tempK = 293.15;
    const hum = 50;
    const press = 101.325;

    const loss50 = calculateAtmosphericLoss(50, tempK, hum, press);
    const loss100 = calculateAtmosphericLoss(100, tempK, hum, press);
    const loss200 = calculateAtmosphericLoss(200, tempK, hum, press);

    // Verificar en una frecuencia sensible (e.g. 8kHz)
    const freq = 8000;
    
    expect(loss200[freq]).toBeGreaterThan(loss100[freq]);
    expect(loss100[freq]).toBeGreaterThan(loss50[freq]);

    // Proporcionalidad (Atenuación es lineal con la distancia en dB/m)
    // loss(200) debe ser aprox 2 * loss(100)
    expect(loss200[freq]).toBeCloseTo(loss100[freq] * 2, 1);
  });

  it('3. Should show frequency-dependent loss (HF > LF)', () => {
    const loss = calculateAtmosphericLoss(100, 293.15, 50, 101.325);

    // La absorción atmosférica aumenta drásticamente con la frecuencia
    expect(loss[125]).toBeLessThan(loss[500]);
    expect(loss[500]).toBeLessThan(loss[2000]);
    expect(loss[2000]).toBeLessThan(loss[8000]);
    expect(loss[8000]).toBeLessThan(loss[16000]);
  });

  it('4. Should handle extreme cold conditions', () => {
    // -20°C (253K), aire seco
    const lossCold = calculateAtmosphericLoss(100, 253.15, 30, 101.325);
    const lossNormal = calculateAtmosphericLoss(100, 293.15, 50, 101.325);

    // Verificar sanidad de datos
    Object.values(lossCold).forEach(val => {
        expect(val).not.toBeNaN();
        expect(val).toBeGreaterThanOrEqual(0);
    });

    // En general, el aire frío y seco absorbe más HF
    // Nota: La relación exacta depende de la frecuencia de relajación molecular, 
    // pero verificamos que calcule algo distinto y válido.
    expect(lossCold[16000]).not.toEqual(lossNormal[16000]);
  });

  it('5. Should return zero loss at zero distance', () => {
    const loss = calculateAtmosphericLoss(0, 293.15, 50, 101.325);

    // Si la distancia es 0, no hay aire que atravesar
    Object.values(loss).forEach(val => {
        expect(val).toBe(0);
    });
  });

});