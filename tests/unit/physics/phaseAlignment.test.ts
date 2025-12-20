import { describe, it, expect } from 'vitest';
import { calculateComplexAlignment } from '../../../utils/physics';

describe('Phase Alignment Calculations (Crossover)', () => {
  
  it('1. Should handle zero distance (perfect alignment)', () => {
    // Si los subs y mains están en el mismo plano (0m), la suma debe ser perfecta.
    const result = calculateComplexAlignment(0, 90, 343, 'LR24');
    
    expect(result.phaseDelta).toBe(0);
    expect(result.timeOffset).toBe(0);
    // Suma coherente perfecta = +6 dB
    expect(result.summationDB).toBeCloseTo(6, 0.1);
    expect(result.polarityInvert).toBe(false);
  });

  it('2. Should calculate phase shift for physical distance', () => {
    // 3 metros de distancia
    // Time = (3 / 343) * 1000 ≈ 8.74 ms
    const result = calculateComplexAlignment(3, 90, 343, 'LR24');
    
    expect(result.phaseDelta).toBeGreaterThan(0);
    expect(result.timeOffset).toBeCloseTo(8.75, 0.1);
    
    // La suma no será perfecta (+6dB) pero tampoco cancelación total (-inf)
    // Debería ser un valor físico realista
    expect(result.summationDB).toBeLessThan(6);
    expect(result.summationDB).toBeGreaterThan(-10);
  });

  it('3. Should recommend polarity invert when out of phase', () => {
    // Freq = 90Hz, Lambda = 343/90 ≈ 3.81m
    // Media longitud de onda (180°) ≈ 1.9m
    // Esto debería causar cancelación masiva sin inversión
    const result = calculateComplexAlignment(1.9, 90, 343, 'LR24');
    
    // El algoritmo debe detectar que invirtiendo se gana energía
    expect(result.polarityInvert).toBe(true);
    
    // Con la inversión recomendada, la suma debe ser decente (positiva o cerca de 0)
    // Nota: La función devuelve el summationDB *después* de aplicar la lógica de inversión recomendada si es mejor
    // o el original si no. En este caso, al invertir, recuperamos suma.
    expect(result.summationDB).toBeGreaterThan(-3);
  });

  it('4. Should calculate different group delays for filter types', () => {
    // Group delay depende de la pendiente del filtro
    const freq = 100;
    const lr24 = calculateComplexAlignment(0, freq, 343, 'LR24');
    const bw12 = calculateComplexAlignment(0, freq, 343, 'BW12');
    const bw24 = calculateComplexAlignment(0, freq, 343, 'BW24');

    // LR24 es más "lento" (mayor group delay) que BW12
    expect(lr24.filterGroupDelay).toBeGreaterThan(bw12.filterGroupDelay);
    
    // Todos deben ser positivos
    expect(lr24.filterGroupDelay).toBeGreaterThan(0);
    expect(bw12.filterGroupDelay).toBeGreaterThan(0);
    expect(bw24.filterGroupDelay).toBeGreaterThan(0);
  });

  it('5. Should warn on poor coupling (comb filtering)', () => {
    // Buscamos un punto de suma pobre (< 3dB) pero no total cancelación
    // 120 grados de diferencia de fase da suma 0dB (potencia unitaria)
    // Lambda = 3.81m. 120° = 1/3 Lambda ≈ 1.27m
    const result = calculateComplexAlignment(1.27, 90, 343, 'LR24');

    // La función automáticamente recomienda inversión de polaridad si mejora el resultado
    // El summationDB retornado es el MEJOR resultado (con o sin inversión)
    // Pero debe ADVERTIR si el acoplamiento original era pobre
    expect(result.warning).toBeDefined();
    expect(result.warning).toMatch(/Poor Coupling|Comb Filtering/);

    // Verificar que recomendó inversión para mejorar (opcional)
    expect(result.polarityInvert).toBe(true);
  });

  it('6. Should handle extreme crossover frequencies', () => {
    // Sub muy bajo
    const low = calculateComplexAlignment(5, 40, 343, 'LR24');
    // Crossover muy alto (transición a Low-Mid)
    const high = calculateComplexAlignment(5, 250, 343, 'LR24');

    expect(low.summationDB).not.toBeNaN();
    expect(high.summationDB).not.toBeNaN();
    
    expect(low.timeOffset).toBeCloseTo(14.58, 0.1); // 5m es 14.5ms independiente de freq
    expect(high.timeOffset).toBeCloseTo(14.58, 0.1);
  });

});