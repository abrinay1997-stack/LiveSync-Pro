import { describe, it, expect } from 'vitest';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { DEFAULT_STATE } from '../../../lib/defaultState';
import { WIND_STOP_SHOW_MS, WIND_UNSAFE_MS } from '../../../utils/physics/rigging';
import type { AppState } from '../../../types';

/**
 * Auditoría del configurador (2026-10): con 16 m/s el motor avisaba "CRÍTICO: DETENER SHOW" pero el estado de rigging
 * seguía "safe" (la carga de viento por punto es pequeña frente a una capacidad de 1.000 kg). Los límites operativos de
 * viento (manual §5.2: 10 m/s peligro, 15 m/s detener) elevan ahora el estado de rigging, que debe ser coherente con los avisos.
 */
const at = (windSpeed: number, venueType: AppState['venueType'] = 'outdoor') =>
  runSystemSimulation({ ...DEFAULT_STATE, venueType, windSpeed, riggingCapPerPoint: 5000 } as AppState);

describe('Límites operativos de viento y estado de rigging', () => {
  it('sin viento el estado depende solo de la carga (seguro con 5.000 kg por punto)', () => {
    expect(at(0).logistics.riggingAnalysis.safetyStatus).toBe('safe');
  });

  it('entre 10 y 15 m/s: PELIGRO ESTRUCTURAL y rigging al menos en aviso', () => {
    const r = at(WIND_UNSAFE_MS + 1);
    expect(r.acousticAnalysis.structuralWarnings.some((w) => /PELIGRO ESTRUCTURAL/.test(w))).toBe(true);
    expect(r.logistics.riggingAnalysis.safetyStatus).toBe('warning');
  });

  it('por encima de 15 m/s: DETENER SHOW y rigging crítico, con su advertencia', () => {
    const r = at(WIND_STOP_SHOW_MS + 1);
    expect(r.acousticAnalysis.structuralWarnings.some((w) => /DETENER SHOW/.test(w))).toBe(true);
    expect(r.logistics.riggingAnalysis.safetyStatus).toBe('critical');
    expect(r.logistics.riggingAnalysis.warnings.some((w) => /LÍMITE OPERATIVO/.test(w))).toBe(true);
  });

  it('en interior el viento no se aplica y no altera el estado', () => {
    expect(at(WIND_STOP_SHOW_MS + 5, 'indoor').logistics.riggingAnalysis.safetyStatus).toBe('safe');
  });

  it('un estado ya crítico por carga no se rebaja con viento moderado', () => {
    const r = runSystemSimulation({ ...DEFAULT_STATE, windSpeed: 12, riggingCapPerPoint: 100 } as AppState);
    expect(r.logistics.riggingAnalysis.safetyStatus).toBe('critical');
  });
});
