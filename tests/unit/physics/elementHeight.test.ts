import { describe, it, expect } from 'vitest';
import { getElementHeight } from '../../../utils/physics/helpers';
import { analyzeGratingLobes } from '../../../utils/physics/coupling';
import { SPEAKER_MODELS } from '../../../constants';
import { SpeakerModel } from '../../../types';

/**
 * ALTURA DE ELEMENTO POR MODELO (F3.4)
 *
 * Antes todo usaba 0.3 m fijo → mismas frecuencias de grating lobe y límite
 * WST para un K1 (caja grande) y un Kiva II (caja pequeña), errando hasta 2×.
 */

const find = (name: string) =>
    Object.values(SPEAKER_MODELS).flat().find(m => m.name.includes(name)) as SpeakerModel;

describe('getElementHeight: altura real por modelo', () => {
    it('usa el valor explícito del datasheet cuando existe', () => {
        expect(getElementHeight(find('K1'))).toBe(0.44);
        expect(getElementHeight(find('K2'))).toBe(0.35);
        expect(getElementHeight(find('Kiva II'))).toBe(0.17);
    });

    it('estima por tipo de caja cuando falta el valor', () => {
        expect(getElementHeight({ type: 'line_array_large' })).toBe(0.38);
        expect(getElementHeight({ type: 'line_array_medium' })).toBe(0.25);
        expect(getElementHeight({ type: 'line_array_compact' })).toBe(0.17);
        expect(getElementHeight(undefined)).toBe(0.3);
    });

    it('CRITERIO: el grating lobe difiere entre K1 y Kiva II (antes idéntico)', () => {
        const c = 343;
        const k1 = analyzeGratingLobes(8, getElementHeight(find('K1')), '', c);
        const kiva = analyzeGratingLobes(8, getElementHeight(find('Kiva II')), '', c);
        // f_grating = c/d: K1 (0.44m) ≈ 780Hz, Kiva II (0.17m) ≈ 2018Hz
        expect(k1.firstGratingLobeFreq).toBeCloseTo(c / 0.44, 0);
        expect(kiva.firstGratingLobeFreq).toBeCloseTo(c / 0.17, 0);
        expect(kiva.firstGratingLobeFreq).toBeGreaterThan(k1.firstGratingLobeFreq * 2);
    });
});
