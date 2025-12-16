import { describe, it, expect } from 'vitest';
import { calculateGainShading } from '../../../utils/physics';

describe('Gain Shading Calculations (Level Alignment)', () => {
  
  // NOTA: Según utils/physics.ts, la fórmula incluye un offset de +3dB
  // Trim = (MainSPL_at_Distance + 3) - TowerMaxSPL
  
  it('1. Should calculate near-zero gain when Main and Tower have same SPL at 1m', () => {
    // Main: 137dB, Tower: 137dB, Dist: 1m
    // Loss @ 1m = 0 dB.
    // Target = 137 - 0 + 3 = 140 dB.
    // Trim = 140 - 137 = +3 dB.
    const gain = calculateGainShading(137, 137, 1);
    expect(gain).toBeCloseTo(3, 0.1);
  });

  it('2. Should calculate positive gain when Tower is quieter than Main', () => {
    // Main: 137dB, Tower: 135dB, Dist: 1m
    // Target = 140 dB.
    // Trim = 140 - 135 = +5 dB.
    const gain = calculateGainShading(137, 135, 1);
    expect(gain).toBeCloseTo(5, 0.1);
  });

  it('3. Should increase attenuation (negative gain) with distance', () => {
    // Main: 137, Tower: 137, Distance: 50m
    // Loss = 20 * log10(50) ≈ 34 dB.
    // Main @ 50m ≈ 103 dB.
    // Target = 103 + 3 = 106 dB.
    // Trim = 106 - 137 = -31 dB.
    
    const gain = calculateGainShading(137, 137, 50);
    
    // Verificamos que el resultado sea negativo (atenuación) y cercano al valor físico
    expect(gain).toBeLessThan(0);
    expect(gain).toBeCloseTo(-31, 1);
  });

  it('4. Should handle doubling distance (approx -6 dB effect)', () => {
    // Calcular a 25m y 50m
    const gain25 = calculateGainShading(137, 137, 25);
    const gain50 = calculateGainShading(137, 137, 50);

    // Al duplicar distancia, el Main cae 6dB, por lo tanto el Target cae 6dB.
    // El Trim debe bajar 6dB (hacerse más negativo).
    // gain50 ≈ gain25 - 6
    expect(gain50).toBeCloseTo(gain25 - 6, 0.5);
  });

  it('5. Should handle very close distances', () => {
    // Distancia < 1m (Campo cercano extremo / simulación teórica)
    const gain = calculateGainShading(137, 135, 0.1);
    
    // log10(0.1) = -1. Loss = -20dB (Ganancia por proximidad teórica).
    // Main @ 0.1m = 157 dB. Target = 160 dB.
    // Trim = 160 - 135 = 25 dB.
    
    expect(gain).not.toBeNaN();
    expect(Number.isFinite(gain)).toBe(true);
    expect(gain).toBeGreaterThan(0);
  });

});