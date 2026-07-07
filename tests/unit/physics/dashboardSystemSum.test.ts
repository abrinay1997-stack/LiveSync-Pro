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

    it('CRITERIO: quitar los subs BAJA el avgSPL del dashboard', async () => {
        const withSubs = await buildDashboard(REFERENCE_STATE);
        const noSubs = await buildDashboard({ ...REFERENCE_STATE, subBoxCount: 0 });
        expect(withSubs.metrics.avgSPL).toBeGreaterThan(noSubs.metrics.avgSPL);
    });

    it('el avgSPL es un número físico realista (no un proxy fijo)', async () => {
        const r = await buildDashboard(REFERENCE_STATE);
        // Sistema grande a 30 m: nivel de programa plausible (100-140 dB)
        expect(r.metrics.avgSPL).toBeGreaterThan(100);
        expect(r.metrics.avgSPL).toBeLessThan(140);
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
