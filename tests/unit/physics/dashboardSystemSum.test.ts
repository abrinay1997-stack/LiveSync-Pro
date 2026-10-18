import { describe, it, expect } from 'vitest';
import { runSystemSimulation } from '../../../utils/systemEngine';
import {
    analyzePA,
    appStateToSources,
    appStateToVenue,
    appStateToOptions,
    enrichAnalysisWithExistingData
} from '../../../utils/physics/unifiedAnalysis';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { AppState } from '../../../types';

/**
 * SUMA DEL SISTEMA EN EL DASHBOARD (F2.4 + F1.7c del plan)
 *
 * Ejercita el camino REAL del dashboard (ResultsVisualizer):
 * runSystemSimulation → analyzePA → enrichAnalysisWithExistingData.
 * Verifica que el nivel del sistema incluye los subs (antes usaba un proxy
 * fabricado: 130 dB base × 0.3) y que el análisis de subs es real.
 */

const buildDashboard = async (state: AppState) => {
    const calc = runSystemSimulation(state);
    const sources = appStateToSources(state);
    const venue = appStateToVenue(state);
    const options = appStateToOptions(state);
    const base = await analyzePA(sources, venue, [], options);
    return enrichAnalysisWithExistingData(base, calc, state);
};

describe('Dashboard: el nivel del sistema contempla todas las fuentes', () => {

    it('CRITERIO: quitar los subs BAJA el LAeq del dashboard a plena potencia', async () => {
        // Ronda 4B (MED-1): avgSPL es el LAeq EN OPERACIÓN (sistema ajustado al objetivo en el punto
        // objetivo), que se renormaliza al quitar fuentes; la suma de todas las fuentes se comprueba
        // en la capacidad (estadísticas a plena potencia, levelBasis.fullPower).
        const withSubs = await buildDashboard(REFERENCE_STATE);
        const noSubs = await buildDashboard({ ...REFERENCE_STATE, subBoxCount: 0 });
        expect(withSubs.metrics.levelBasis!.fullPower!.avg).toBeGreaterThan(noSubs.metrics.levelBasis!.fullPower!.avg);
        expect(withSubs.metrics.levelBasis!.operation!.capacityAtTargetDbA).toBeGreaterThan(noSubs.metrics.levelBasis!.operation!.capacityAtTargetDbA);
    });

    it('el avgSPL es un número físico realista (no un proxy fijo)', async () => {
        const r = await buildDashboard(REFERENCE_STATE);
        // Ronda 4, corrección 4: el panel ya no muestra el nivel de PICO plano (131.4 / 147.0 /
        // 138.3 dB) sino el LAeq estimado (ponderación A, −12 dB de cresta) sobre el área del mapa,
        // el dominio del objetivo (105 dB(A) LEQ). Ronda 4B: en operación (ajustado al objetivo en el
        // punto objetivo), así que el promedio queda cerca del objetivo: 104.2 dB(A) con 105 dB(A).
        expect(r.metrics.levelBasis?.quantity).toBe('LAeq');
        expect(r.metrics.avgSPL).toBeGreaterThan(100);
        expect(r.metrics.avgSPL).toBeLessThan(110);
        // A plena potencia (capacidad): LAeq medio plausible 100–130 dB(A) para este sistema grande.
        expect(r.metrics.levelBasis!.fullPower!.avg).toBeGreaterThan(100);
        expect(r.metrics.levelBasis!.fullPower!.avg).toBeLessThan(130);
    });

    it('subwooferAnalysis del dashboard es REAL (no null con subs, refleja el conteo)', async () => {
        const r = await buildDashboard(REFERENCE_STATE);
        expect(r.subwooferAnalysis).not.toBeNull();
        expect(r.subwooferAnalysis!.enabled).toBe(true);
        expect(r.subwooferAnalysis!.summary.elementCount).toBe(REFERENCE_STATE.subBoxCount);
    });

    it('sin subs → subwooferAnalysis null (no fabricado)', async () => {
        const r = await buildDashboard({ ...REFERENCE_STATE, subBoxCount: 0 });
        expect(r.subwooferAnalysis).toBeNull();
    });

    it('el rechazo de subs responde al modo (cardioide ≠ omni)', async () => {
        const omni = await buildDashboard({ ...REFERENCE_STATE, subArrayMode: 'omni' });
        const card = await buildDashboard({ ...REFERENCE_STATE, subArrayMode: 'cardioid' });
        expect(omni.metrics.avgSubRearRejection).not.toBe(card.metrics.avgSubRearRejection);
    });
});
