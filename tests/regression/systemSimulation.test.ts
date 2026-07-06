import { describe, it, expect } from 'vitest';
import { runSystemSimulation } from '../../utils/systemEngine';
import { REFERENCE_STATE } from '../fixtures/referenceProject';

/**
 * REGRESIÓN DEL PROYECTO DE REFERENCIA (Fase 0 del plan de corrección)
 *
 * Congela los números clave de la simulación completa. Cualquier cambio en
 * la física DEBE actualizar este snapshot en el MISMO commit, con el motivo
 * en el mensaje. Un cambio de snapshot sin fix asociado = regresión.
 *
 * Actualizar con: npx vitest run tests/regression -u
 */

const r1 = (x: number) => Math.round(x * 10) / 10;
const r2 = (x: number) => Math.round(x * 100) / 100;

describe('Regresión: proyecto de referencia (12×K2 estéreo + 12×KS28 + 2 torres Kara II @60m)', () => {

    const result = runSystemSimulation(REFERENCE_STATE);
    const aa = result.acousticAnalysis;

    it('números acústicos clave', () => {
        expect({
            soundSpeed: r2(result.soundSpeed),
            subAlignmentDelay: r2(result.subAlignmentDelay),
            maxTheoreticalSPL: r1(aa.maxTheoreticalSPL),
            maxSubSPL: r1(aa.maxSubSPL),
            powerAlleySPL: r1(aa.powerAlleySPL),
            systemHeadroom: r1(aa.systemHeadroom),
            lfCouplingGain: r1(aa.lfCouplingGain),
            hfCouplingGain: r1(aa.hfCouplingGain),
            verticalCoveragePenalty: r1(aa.verticalCoveragePenalty),
            sti: aa.sti,
            predictedCoherence: aa.predictedCoherence,
            estimatedCapacity: aa.estimatedCapacity
        }).toMatchSnapshot();
    });

    it('curva de respuesta en frecuencia a distancia objetivo (pérdida total por banda)', () => {
        const byFreq = Object.fromEntries(
            aa.frequencyResponse.map(p => [p.freq, r2(p.mainMag)])
        );
        expect(byFreq).toMatchSnapshot();
    });

    it('delays y SPL por torre', () => {
        expect(
            result.towers.map(t => ({
                id: t.id,
                delayTime: r2(t.delayTime),
                slant: r2(t.slantDistanceMeters),
                splAtTarget: r1(t.splAtTarget),
                gainTrim: r1(t.gainTrim)
            }))
        ).toMatchSnapshot();
    });

    it('heatmaps de beamforming (estadísticas por frecuencia)', () => {
        const bf = aa.beamformingAnalysis;
        expect(bf).not.toBeNull();
        expect(
            bf!.heatmaps.map(h => ({
                freq: h.frequency,
                min: r1(h.minSPL),
                max: r1(h.maxSPL),
                avg: r1(h.avgSPL),
                coverage6dB: r1(h.coverage6dB)
            }))
        ).toMatchSnapshot();
    });

    it('logística y potencia', () => {
        const lg = result.logistics;
        expect({
            totalBoxes: lg.totalBoxes,
            totalWeight: lg.totalWeight,
            amplifiers: lg.amplifiers,
            dspChannels: lg.dspChannels,
            totalAmps: lg.powerAnalysis.totalAmps,
            neutral: lg.powerAnalysis.phaseLoad.neutral,
            dampingFactor: r1(lg.electricalAnalysis.effectiveDampingFactor),
            bandwidthMbps: lg.networkAnalysis.bandwidthMbps
        }).toMatchSnapshot();
    });

    it('alineación de crossover sub/main', () => {
        const pa = aa.phaseAlignment;
        expect({
            phaseDelta: pa.phaseDelta,
            summationDB: pa.summationDB,
            polarityInvert: pa.polarityInvert,
            recommendedSubDelay: pa.recommendedSubDelay,
            filterGroupDelay: pa.filterGroupDelay
        }).toMatchSnapshot();
    });
});
