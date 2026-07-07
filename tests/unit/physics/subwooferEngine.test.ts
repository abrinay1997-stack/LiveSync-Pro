import { describe, it, expect } from 'vitest';
import { calculateSubwooferAnalysis } from '../../../utils/physics/subwoofer';
import { runSubwooferAnalysis } from '../../../utils/physics/unifiedAnalysis/orchestrator';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { SPEAKER_MODELS } from '../../../constants';
import { AppState, SpeakerModel } from '../../../types';

/**
 * MOTOR REAL DE SUBWOOFERS (F1.7c del plan de corrección)
 *
 * Antes: orchestrator.runSubwooferAnalysis devolvía constantes fijas
 * (frontSPL 110, rearSPL 98, rejection 12, cobertura 85, score 70) sin
 * importar spacing, modo ni geometría. Ahora el orquestador genérico
 * devuelve null y el motor real (calculateSubwooferAnalysis) calcula la
 * física. Criterio central: los números DEBEN cambiar con la configuración.
 */

const subModel = Object.values(SPEAKER_MODELS).flat()
    .find(m => REFERENCE_STATE.subModel.includes(m.name)) as SpeakerModel;

const analyze = (state: AppState) =>
    calculateSubwooferAnalysis(state, subModel, [], {
        speedOfSound: 343,
        includeCrossoverAnalysis: false
    });

describe('El orquestador genérico ya no fabrica métricas de sub', () => {
    it('runSubwooferAnalysis devuelve null (sin AppState no hay física real)', async () => {
        const { result } = await runSubwooferAnalysis([], {} as any, {
            includeSubwooferAnalysis: true,
            subFrequencies: [40, 63, 80]
        } as any);
        expect(result).toBeNull();
    });
});

describe('El motor real calcula (no constantes)', () => {

    it('el modelo de sub se resuelve correctamente', () => {
        expect(subModel).toBeDefined();
        expect(subModel.spl).toBe(145); // KS28
    });

    it('elementCount = subBoxCount configurado', () => {
        const r = analyze({ ...REFERENCE_STATE, subBoxCount: 8, subArrayMode: 'omni' });
        expect(r.summary.elementCount).toBe(8);
    });

    it('las métricas VARÍAN entre frecuencias (la fabricación daba 110 fijo)', () => {
        const r = analyze({ ...REFERENCE_STATE, subArrayMode: 'omni' });
        const fronts = r.metrics.map(m => m.frontSPL);
        const distinct = new Set(fronts.map(v => Math.round(v * 10)));
        expect(distinct.size).toBeGreaterThan(1);
        // Y ninguna es la constante fabricada exacta en todas las bandas
        expect(fronts.every(v => v === 110)).toBe(false);
    });

    it('CRITERIO DE ACEPTACIÓN: los modos direccionales rechazan MÁS que omni', () => {
        const omni = analyze({ ...REFERENCE_STATE, subBoxCount: 8, subArrayMode: 'omni' });
        const card = analyze({ ...REFERENCE_STATE, subBoxCount: 8, subArrayMode: 'cardioid' });
        const ef = analyze({ ...REFERENCE_STATE, subBoxCount: 8, subArrayMode: 'end-fire' });

        // Omni: sin rechazo trasero neto
        expect(Math.abs(omni.summary.avgRejection)).toBeLessThan(3);
        // Direccionales: rechazan claramente más que omni
        expect(card.summary.avgRejection).toBeGreaterThan(omni.summary.avgRejection + 2);
        expect(ef.summary.avgRejection).toBeGreaterThan(omni.summary.avgRejection + 2);
        // End-fire con patrón direccional (no omni)
        expect(ef.configuration.effectivePattern).not.toBe('omni');
    });

    it('GUARDA DE REGRESIÓN: end-fire dispara HACIA ADELANTE (rechazo LF positivo)', () => {
        // Antes del fix disparaba hacia atrás: rechazo −10.8 dB. En la banda de
        // trabajo (≤100Hz) el rechazo debe ser claramente positivo.
        const ef = analyze({ ...REFERENCE_STATE, subBoxCount: 8, subArrayMode: 'end-fire' });
        const lf = ef.metrics.filter(m => m.frequency <= 100);
        const lfRej = lf.reduce((s, m) => s + m.rejection, 0) / lf.length;
        expect(lfRej).toBeGreaterThan(3);
    });

    it('el score responde a la configuración (no es 70 fijo)', () => {
        const omni = analyze({ ...REFERENCE_STATE, subBoxCount: 8, subArrayMode: 'omni' });
        const card = analyze({ ...REFERENCE_STATE, subBoxCount: 8, subArrayMode: 'cardioid' });
        // El score direccional difiere del omni (la fabricación daba 70 para ambos)
        expect(omni.summary.overallScore).not.toBe(card.summary.overallScore);
    });

    it('cambiar subBoxCount cambia el análisis', () => {
        const few = analyze({ ...REFERENCE_STATE, subBoxCount: 2, subArrayMode: 'cardioid' });
        const many = analyze({ ...REFERENCE_STATE, subBoxCount: 12, subArrayMode: 'cardioid' });
        expect(few.summary.elementCount).not.toBe(many.summary.elementCount);
    });

    it('sin subs (subBoxCount 0) → resultado deshabilitado, no inventado', () => {
        const r = analyze({ ...REFERENCE_STATE, subBoxCount: 0 });
        expect(r.enabled).toBe(false);
    });
});
