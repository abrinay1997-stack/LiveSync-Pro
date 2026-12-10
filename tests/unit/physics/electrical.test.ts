import { describe, it, expect } from 'vitest';
import { calculateElectricalDynamics, inrushMultiplierForTopology, generateElectricalDistribution, voiceCoilThermalCompressionDb } from '../../../utils/physics';
import { inrushBreakerAdvice } from '../../../utils/physics/electrical';
import { runSystemSimulation } from '../../../utils/systemEngine';
import type { AppState } from '../../../types';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';

describe('Inrush por topología (F3.2) y breaker por fase (F3.1)', () => {
  it('inrush: AB alto, D medio, PFC bajo (física correcta)', () => {
    expect(inrushMultiplierForTopology('legacy_ab')).toBe(10);
    expect(inrushMultiplierForTopology('modern_d')).toBe(4);
    expect(inrushMultiplierForTopology('modern_pfc')).toBe(1.5);
    expect(inrushMultiplierForTopology(undefined)).toBe(4);
  });

  it('calculateElectricalDynamics usa el multiplicador pasado', () => {
    const ab = calculateElectricalDynamics(100, 1, 10);
    const pfc = calculateElectricalDynamics(100, 1, 1.5);
    expect(ab.inrushCurrentAmps).toBe(1000);
    expect(pfc.inrushCurrentAmps).toBe(150);
  });

  it('F3.1: el breaker trifásico se dimensiona por fase (~⅓), no por total', () => {
    // Mismo total de carga; fases equilibradas ≈ total/3.
    const phaseLoads = { l1: 30, l2: 30, l3: 30 }; // 90A total repartido
    const threePhase = generateElectricalDistribution(
      { ...REFERENCE_STATE, powerPhase: 'three' } as any,
      [], 8, 3500, phaseLoads, 0.95, 4
    );
    const singlePhase = generateElectricalDistribution(
      { ...REFERENCE_STATE, powerPhase: 'single' } as any,
      [], 8, 3500, { l1: 90, l2: 0, l3: 0 }, 0.95, 4
    );
    // Trifásico dimensiona por la fase (30A) → breaker mucho menor que el
    // monofásico que ve toda la corriente. Antes trifásico usaba el total.
    expect(threePhase.mainBreaker.rating).toBeLessThan(singlePhase.mainBreaker.rating);
  });
});

describe('Electrical Safety Calculations (calculateElectricalDynamics)', () => {
  
  it('1. Should calculate power compression after 1 hour runtime', () => {
    // Caso de uso estándar: 1 hora de show
    const result = calculateElectricalDynamics(100, 1);
    
    // Debe haber pérdida por calor (compresión)
    expect(result.powerCompressionDB).toBeGreaterThan(0);
    // Auditoría física 2026-10 (MED): a tensión constante p ∝ 1/R_E → ΔL = 20·log10(R_hot/R_cold)
    // (Small, JAES 1972; Button, JAES 1992). ΔT(1 h) = 130·(1 − e^(−3)) = 123.5 K →
    // R_hot/R_cold = 1 + 0.00393·123.5 = 1.4855 → 20·log10 = 3.44 dB. Este test exigía
    // < 3 dB porque fijaba la fórmula errónea 10·log10 (1.72 dB).
    expect(result.powerCompressionDB).toBeCloseTo(3.4, 1);
    
    // La bobina debe estar caliente (Temp ambiente 25°C + Rise)
    expect(result.voiceCoilTemp).toBeGreaterThan(25);
    // No debería haber fundido la bobina todavía (<200°C)
    expect(result.voiceCoilTemp).toBeLessThan(200);
  });

  it('2. Should show progressive temperature increase over time', () => {
    const amps = 150;
    
    // Calculamos en 3 momentos del tiempo
    const result5min = calculateElectricalDynamics(amps, 5/60);  // Inicio
    const result20min = calculateElectricalDynamics(amps, 20/60); // Constante de tiempo térmica (Tau)
    const result2h = calculateElectricalDynamics(amps, 2);       // Saturación
    
    // La temperatura debe subir progresivamente
    expect(result20min.voiceCoilTemp).toBeGreaterThan(result5min.voiceCoilTemp);
    expect(result2h.voiceCoilTemp).toBeGreaterThan(result20min.voiceCoilTemp);
    
    // Debe saturar en un valor físico realista (Max Rise 130 + Amb 25 = 155 approx)
    // Verificamos que no se vaya al infinito
    expect(result2h.voiceCoilTemp).toBeLessThan(180);
  });

  it('3. Should calculate inrush current as 4x continuous', () => {
    const continuousAmps = 80;
    const result = calculateElectricalDynamics(continuousAmps, 0.1);
    
    // Inrush debe ser exactamente 4 veces la corriente nominal (simulación de carga de capacitores)
    expect(result.inrushCurrentAmps).toBe(continuousAmps * 4);
    expect(result.continuousCurrentAmps).toBe(continuousAmps);
  });

  it('4. Should have minimal compression at startup (t≈0)', () => {
    // Casi cero tiempo (36 segundos)
    const result = calculateElectricalDynamics(100, 0.01);
    
    // La bobina está fría, la compresión debe ser mínima
    expect(result.powerCompressionDB).toBeLessThan(0.5);
    
    // La temperatura debe estar cerca de la ambiente (25°C)
    expect(result.voiceCoilTemp).toBeLessThan(40);
  });

  it('5. Should handle extreme loads without crashing (festival scenario)', () => {
    // Caso extremo: Festival grande, mucha corriente, mucho tiempo
    const result = calculateElectricalDynamics(250, 3);
    
    // Verificar que devuelve números válidos
    expect(result.powerCompressionDB).not.toBeNaN();
    expect(result.voiceCoilTemp).not.toBeNaN();
    
    // Debe haber calculado algo significativo
    expect(result.powerCompressionDB).toBeGreaterThan(0);
    // La bobina debe estar muy caliente
    expect(result.voiceCoilTemp).toBeGreaterThan(100);
    
    // Inrush masivo
    expect(result.inrushCurrentAmps).toBe(1000); // 250 * 4
  });

});

describe('Compresión térmica de la bobina: 20·log10(R_hot/R_cold) (auditoría física 2026-10, MED)', () => {
  it('2 h a potencia máxima: 1.8 dB (10·log, erróneo) → 3.6 dB', () => {
    // ΔT(2 h) = 130·(1 − e^(−6)) = 129.68 K; R_hot/R_cold = 1 + 0.00393·129.68 = 1.50964
    // 20·log10(1.50964) = 3.578 dB (antes 10·log10 = 1.789 dB, valor del informe)
    const r = calculateElectricalDynamics(100, 2);
    expect(r.powerCompressionDB).toBeCloseTo(3.6, 5);
    expect(10 * Math.log10(1 + 0.00393 * 130 * (1 - Math.exp(-6)))).toBeCloseTo(1.789, 3);
    expect(r.voiceCoilTemp).toBe(154); // 25 + 129.68 → 154 °C
  });

  it('valores de referencia: ΔT = 100 K → 20·log10(1.393) = 2.879 dB; ΔT = 0 → 0 dB', () => {
    expect(voiceCoilThermalCompressionDb(100)).toBeCloseTo(2.879, 3);
    expect(voiceCoilThermalCompressionDb(0)).toBe(0);
    // Aluminio/CCAW α ≈ 0.00403 K⁻¹: 20·log10(1.403) = 2.941 dB
    expect(voiceCoilThermalCompressionDb(100, 0.00403)).toBeCloseTo(2.941, 3);
  });
});


describe('Arranque frente al breaker principal (IEC 60898-1 Tabla 7; auditoría 29-nov: el veredicto «generador» salía siempre CRÍTICO)', () => {
  it('umbrales: < 5 × In ok (la curva C no dispara); 5–10 × In curva D o escalonar; ≥ 10 × In escalonar', () => {
    expect(inrushBreakerAdvice(0)).toBe('ok');
    expect(inrushBreakerAdvice(4.99)).toBe('ok');
    expect(inrushBreakerAdvice(5)).toBe('curve_d_or_stagger');
    expect(inrushBreakerAdvice(9.99)).toBe('curve_d_or_stagger');
    expect(inrushBreakerAdvice(10)).toBe('stagger');
    expect(inrushBreakerAdvice(null)).toBe('stagger'); // sin calibre normalizado: no se da por bueno
    expect(inrushBreakerAdvice(NaN)).toBe('stagger');
  });

  it('proyecto de referencia (genérico ×4, breaker ≥ 1.25 × I): no hay falso CRÍTICO — ratio ≤ 3.2 × In → ok', () => {
    const d = runSystemSimulation(REFERENCE_STATE as AppState).logistics.electricalDistribution!;
    expect(d.inrushCurrent.peakOverBreaker!).toBeLessThanOrEqual(4 / 1.25 + 0.01);
    expect(d.inrushCurrent.peakOverBreaker!).toBeGreaterThan(2);
    expect(d.inrushCurrent.breakerAdvice).toBe('ok');
    expect('generatorCanHandle' in d.inrushCurrent).toBe(false); // el veredicto sin fuente se retiró
  });

  it('un amplificador clase AB (×10) pasa de «ok» a recomendar curva D o arranque escalonado', () => {
    const ab = { ...REFERENCE_STATE, amplifierBrand: 'Crown', amplifierModel: 'XTi 6002' } as AppState;
    const d = runSystemSimulation(ab).logistics.electricalDistribution!;
    expect(d.inrushCurrent.peakOverBreaker!).toBeGreaterThanOrEqual(5);
    expect(d.inrushCurrent.breakerAdvice).not.toBe('ok');
  });
});
