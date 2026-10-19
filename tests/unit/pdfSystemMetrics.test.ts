import { describe, it, expect, vi } from 'vitest';

// jsPDF real con `save` sustituido: se captura el documento en lugar de descargarlo (jsdom no descarga).
const captured = vi.hoisted(() => [] as Array<{ output: () => string }>);
vi.mock('jspdf', async (importOriginal) => {
    const mod = await importOriginal<typeof import('jspdf')>();
    class CapturingPDF extends mod.jsPDF {
        constructor(...args: ConstructorParameters<typeof mod.jsPDF>) {
            super(...args);
            captured.push(this);
            (this as unknown as { save: () => unknown }).save = () => this;
        }
    }
    return { ...mod, default: CapturingPDF, jsPDF: CapturingPDF };
});

import { generateSystemReportPDF, systemLevelReportRows } from '../../utils/pdfGenerator';
import { computeSystemLevelMetrics } from '../../utils/physics/systemLevelMetrics';
import { enrichAnalysisWithExistingData } from '../../utils/physics/unifiedAnalysis/resultIntegrator';
import { runSystemSimulation } from '../../utils/systemEngine';
import { REFERENCE_STATE } from '../fixtures/referenceProject';
import type { AppState, Project } from '../../types';
import type { UnifiedAnalysisResult } from '../../utils/physics/unifiedAnalysis/types';

/**
 * INFORME PDF CON LAS MÉTRICAS LAeq DEL PANEL (ronda 4B de la auditoría física 2026-10, MED-2)
 *
 * Antes el PDF solo daba el mapa de 1 kHz por banda (nivel de banda a plena potencia contra el
 * objetivo por banda): con 120 dB(A), 91.3 % de cobertura frente al 50.2 % del panel. Ahora añade la
 * tabla "COBERTURA DEL SISTEMA (LAeq)" con las mismas métricas que el panel (systemLevelMetrics.ts)
 * y rotula el mapa de 1 kHz como "POR BANDA (CAPACIDAD, PLENA POTENCIA)".
 */

const emptyBase = (): UnifiedAnalysisResult => ({
    metrics: {}, warnings: [], recommendations: [], summary: { categoryScores: {}, oneLiner: '', paragraph: '' }, processorPreset: {}
} as unknown as UnifiedAnalysisResult);

describe('PDF: métricas LAeq del sistema = las del panel', () => {
    it('las filas repiten exactamente el panel (105 dB(A): 97.7 / 113.2 / 104.2 dB(A), 93.6 %, capacidad 117.0, headroom +12.0)', () => {
        const r = runSystemSimulation(REFERENCE_STATE);
        const m = computeSystemLevelMetrics(REFERENCE_STATE, r.soundSpeed);
        const panel = enrichAnalysisWithExistingData(emptyBase(), r, REFERENCE_STATE).metrics;
        const rows = systemLevelReportRows(m, REFERENCE_STATE.targetDistance);
        const val = (label: string) => rows.find(x => x[0] === label)![1];
        expect(val('LAeq mínimo (operación)')).toBe(`${panel.minSPL.toFixed(1)} dB(A)`);
        expect(val('LAeq máximo (operación)')).toBe(`${panel.maxSPL.toFixed(1)} dB(A)`);
        expect(val('LAeq promedio (operación)')).toBe(`${panel.avgSPL.toFixed(1)} dB(A)`);
        expect(val('Cobertura -6 dB (operación)')).toBe(`${panel.coverage6dB.toFixed(1)}%`);
        expect(val('LAeq mínimo (operación)')).toBe('97.7 dB(A)');
        expect(val('LAeq promedio (operación)')).toBe('104.2 dB(A)');
        expect(val('Cobertura -6 dB (operación)')).toBe('93.6%');
        expect(val('Capacidad en el punto objetivo')).toBe('117.0 dB(A)');
        expect(val('Headroom')).toBe('+12.0 dB');
        expect(val('Operación')).toBe('-12.0 dB');
    });

    it('con 120 dB(A) (sin headroom): cobertura 50.2 % como el panel (el mapa de 1 kHz daba 91.3 %) y aviso de headroom', () => {
        const st = { ...REFERENCE_STATE, targetSPL: 120 } as AppState;
        const r = runSystemSimulation(st);
        const rows = systemLevelReportRows(computeSystemLevelMetrics(st, r.soundSpeed), st.targetDistance);
        const row = (label: string) => rows.find(x => x[0] === label)!;
        expect(row('Cobertura -6 dB (operación)')[1]).toBe('50.2%');
        expect(row('Headroom')[1]).toBe('-3.0 dB');
        expect(row('Headroom')[2]).toContain('No alcanza');
        expect(row('Operación')[2]).toContain('plena potencia');
    });

    it('el informe completo incluye la tabla LAeq y rotula el mapa de 1 kHz como capacidad por banda', async () => {
        const project = { id: 'p', name: 'Referencia', state: REFERENCE_STATE } as unknown as Project;
        await generateSystemReportPDF(REFERENCE_STATE, project, runSystemSimulation(REFERENCE_STATE));
        const text = captured[captured.length - 1].output();
        // En el flujo del PDF los paréntesis del texto van escapados: "\(".
        expect(text).toContain('COBERTURA DEL SISTEMA \\(LAeq dB\\(A\\), objetivo 105 dB\\(A\\)\\)');
        expect(text).toContain('(93.6%) Tj');
        expect(text).toContain('\\(CAPACIDAD, PLENA POTENCIA\\)');
    });
});
