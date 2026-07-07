import { describe, it, expect } from 'vitest';
import { analyzeFrequencySweep } from '../../../utils/physics/crossoverIntegration/frequencySweep';
import { CrossoverSource } from '../../../utils/physics/crossoverIntegration/types';

/**
 * CROSSOVER ÓPTIMO SIN SESGO (F4.2)
 *
 * La coherencia espacial crece al bajar la frecuencia (la fase se encoge con λ),
 * así que maximizar coherencia a secas recomendaba SIEMPRE la frecuencia más
 * baja del barrido. Ahora se pondera por idoneidad de banda (crossover típico
 * 70-110 Hz).
 */

const sub = (id: string, y: number): CrossoverSource => ({
    id, name: id, category: 'subwoofer', position: { x: 0, y, z: 0 }, orientation: 0,
    nominalSPL: 135, delay: 0, gain: 0, polarity: 'normal', enabled: true,
    lowCutoff: 0, highCutoff: 100, filterSlope: 24, filterType: 'LR24'
} as CrossoverSource);

const pa = (id: string, y: number): CrossoverSource => ({
    id, name: id, category: 'main-pa', position: { x: 0, y, z: 6 }, orientation: 0,
    nominalSPL: 145, delay: 0, gain: 0, polarity: 'normal', enabled: true,
    lowCutoff: 100, highCutoff: 20000, filterSlope: 24, filterType: 'LR24'
} as CrossoverSource);

describe('analyzeFrequencySweep: crossover sugerido sin sesgo a graves', () => {

    it('NO recomienda sistemáticamente la frecuencia más baja del barrido', () => {
        const subs = [sub('s1', 0), sub('s2', 0)];
        const pas = [pa('p1', 0)];
        const freqs = [40, 50, 63, 80, 100, 125, 160, 200];
        const sweep = analyzeFrequencySweep(
            subs, pas, 'LR24', -10, 10, 10, 40, 1.2, 343, freqs, 5
        );
        // El sugerido debe caer en una banda de crossover razonable, no en 40Hz
        expect(sweep.suggestedCrossover).toBeGreaterThanOrEqual(63);
        expect(sweep.suggestedCrossover).toBeLessThanOrEqual(160);
    });

    it('byFrequency reporta la coherencia CRUDA (sin ponderar)', () => {
        const subs = [sub('s1', 0)];
        const pas = [pa('p1', 0)];
        const sweep = analyzeFrequencySweep(
            subs, pas, 'LR24', -5, 5, 10, 30, 1.2, 343, [50, 80, 125], 5
        );
        // La coherencia cruda a 50Hz debe ser >= que a 125Hz (menos fase)
        const c50 = sweep.byFrequency.find(f => f.frequency === 50)!.avgCoherence;
        const c125 = sweep.byFrequency.find(f => f.frequency === 125)!.avgCoherence;
        expect(c50).toBeGreaterThanOrEqual(c125 - 1e-9);
    });
});
