import { describe, it, expect } from 'vitest';
import { calculateElectricalDynamics } from '../../../utils/physics';

describe('Electrical Safety Calculations (calculateElectricalDynamics)', () => {
  
  it('1. Should calculate power compression after 1 hour runtime', () => {
    // Caso de uso estándar: 1 hora de show
    const result = calculateElectricalDynamics(100, 1);
    
    // Debe haber pérdida por calor (compresión)
    expect(result.powerCompressionDB).toBeGreaterThan(0);
    // Un valor típico para 1 hora es entre 1dB y 2.5dB dependiendo de la intensidad
    expect(result.powerCompressionDB).toBeLessThan(3);
    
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