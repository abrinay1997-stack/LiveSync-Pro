import { describe, it, expect } from 'vitest';
import { calculateRiggingVectors } from '../../../utils/physics';
import { BridleConfig } from '../../../types';

describe('Rigging Safety Calculations (calculateRiggingVectors)', () => {
  
  // Configuración base para los tests
  const baseBridle: BridleConfig = {
    enabled: true,
    beamSpan: 4,
    legLength: 2.83,
    safetyFactor: 5,
    dynamicFactor: 1.25
  };

  it('1. Should calculate valid geometry correctly (90 degrees)', () => {
    // Caso ideal: Span 4m, Pierna ~2.83m (Triángulo rectángulo isósceles, ángulo apex 90°)
    // Altura = sqrt(2.83^2 - 2^2) ≈ 2m
    const result = calculateRiggingVectors(1000, baseBridle, 0, 0);

    expect(result).toBeDefined();
    if (!result) return;

    // Ángulo debe ser cercano a 90°
    expect(result.bridleAngle).toBeCloseTo(90, 0);
    
    // Carga vertical = Peso * DynamicFactor (1000 * 1.25 = 1250)
    expect(result.verticalLoad).toBe(1250);
    
    // Estado debe ser seguro
    expect(result.safetyStatus).toBe('safe');
    expect(result.alerts).toHaveLength(0);
  });

  it('2. Should handle IMPOSSIBLE geometry (Leg < Half Span)', () => {
    const impossibleBridle: BridleConfig = {
      ...baseBridle,
      beamSpan: 10,
      legLength: 2 // 2m es menor que la mitad del span (5m)
    };

    const result = calculateRiggingVectors(1000, impossibleBridle, 0, 0);

    expect(result).toBeDefined();
    if (!result) return;

    expect(result.safetyStatus).toBe('critical');
    expect(result.legTension).toBe(Infinity);
    expect(result.alerts.some(a => a.includes('GEOMETRÍA IMPOSIBLE'))).toBe(true);
  });

  it('3. Should detect DANGEROUS angles (>120°)', () => {
    const wideBridle: BridleConfig = {
      ...baseBridle,
      beamSpan: 6,
      legLength: 3.2 // Muy poca altura, ángulo muy abierto
    };

    const result = calculateRiggingVectors(1000, wideBridle, 0, 0);

    expect(result).toBeDefined();
    if (!result) return;

    expect(result.bridleAngle).toBeGreaterThan(120);
    expect(result.safetyStatus).toBe('critical');
    expect(result.alerts.some(a => a.includes('ÁNGULO CRÍTICO'))).toBe(true);
  });

  it('4. Should calculate Wind Load accurately', () => {
    const weight = 1500;
    const windSpeed = 15; // m/s
    const area = 6; // m²

    const result = calculateRiggingVectors(weight, baseBridle, windSpeed, area);

    expect(result).toBeDefined();
    if (!result) return;

    // Debe haber carga de viento
    expect(result.windLoadKg).toBeGreaterThan(0);
    
    // La carga total dinámica debe ser mayor que solo la vertical debido al vector de viento
    expect(result.dynamicTotalLoad).toBeGreaterThan(result.verticalLoad);
  });

  it('4b. Should alert on DANGEROUS WIND (>20% of weight)', () => {
    // Forzamos un caso donde el viento supere el 20% del peso
    // Peso bajo, mucho viento y área
    const weight = 500;
    const windSpeed = 25; // Huracán
    const area = 4;

    const result = calculateRiggingVectors(weight, baseBridle, windSpeed, area);
    
    expect(result).toBeDefined();
    if (!result) return;

    expect(result.alerts.some(a => a.includes('VIENTO PELIGROSO'))).toBe(true);
  });

  it('5. Should detect Component Overload (WLL Exceeded)', () => {
    // Configuración que genera tensión extrema
    const heavyLoad = 3000;
    const overloadedBridle: BridleConfig = {
      enabled: true,
      beamSpan: 8,
      legLength: 5, // Ángulo razonable pero carga alta
      safetyFactor: 5, // WLL nominal = 2000kg (simulado en la función como 2000 para SF5)
      dynamicFactor: 1.25
    };

    // Half span = 4. Height = 3. cos(theta) = 0.6
    // Vertical per leg = (3000 * 1.25) / 2 = 1875
    // Tension Geometric = 1875 / 0.6 = 3125 kg
    // 3125 > 2000 (WLL)

    const result = calculateRiggingVectors(heavyLoad, overloadedBridle, 10, 8);

    expect(result).toBeDefined();
    if (!result) return;

    expect(result.legTension).toBeGreaterThan(2000);
    expect(result.safetyStatus).toBe('critical');
    expect(result.alerts.some(a => a.includes('SOBRECARGA COMPONENTE'))).toBe(true);
  });
});