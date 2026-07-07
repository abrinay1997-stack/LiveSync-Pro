import { describe, it, expect } from 'vitest';
import { calculateBeamformingAnalysis } from '../../../utils/physics';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { SPEAKER_MODELS } from '../../../constants';
import { AppState, SpeakerModel } from '../../../types';

/**
 * ESTÉREO REAL EN BEAMFORMING (F2.3 del plan)
 *
 * Antes, todos los elementos del PA se creaban en x=0 ("stereo se manejará
 * por separado", que nunca se hizo): el heatmap ignoraba el segundo hang y
 * la suma en el eje central. Ahora el estéreo proscenio modela DOS hangs.
 */

const paModel = Object.values(SPEAKER_MODELS).flat()
    .find(m => REFERENCE_STATE.paModel.includes(m.name)) as SpeakerModel;

const analyze = (state: AppState) => calculateBeamformingAnalysis(state, paModel, 343);

describe('Beamforming: estéreo modela dos hangs', () => {

    it('estéreo genera el DOBLE de elementos de PA que mono', () => {
        const stereo = analyze({ ...REFERENCE_STATE, mainPASetup: 'stereo', towers: [] })!;
        const mono = analyze({ ...REFERENCE_STATE, mainPASetup: 'mono', towers: [] })!;
        const paStereo = stereo.elements.filter(e => e.delay === 0).length;
        const paMono = mono.elements.filter(e => e.delay === 0).length;
        expect(paStereo).toBe(paMono * 2);
        expect(paMono).toBe(REFERENCE_STATE.paBoxCount);
    });

    it('los dos hangs están en x = ±stageWidth/2', () => {
        const stereo = analyze({ ...REFERENCE_STATE, mainPASetup: 'stereo', towers: [] })!;
        const xs = new Set(stereo.elements.filter(e => e.delay === 0).map(e => Math.round(e.position.x * 10) / 10));
        expect(xs.has(-REFERENCE_STATE.stageWidth / 2)).toBe(true);
        expect(xs.has(REFERENCE_STATE.stageWidth / 2)).toBe(true);
    });

    it('CRITERIO: el estéreo entrega más nivel medio que el mono (dos hangs)', () => {
        const stereo = analyze({ ...REFERENCE_STATE, mainPASetup: 'stereo', towers: [] })!;
        const mono = analyze({ ...REFERENCE_STATE, mainPASetup: 'mono', towers: [] })!;
        expect(stereo.heatmaps[0].avgSPL).toBeGreaterThan(mono.heatmaps[0].avgSPL);
    });
});
