import { describe, it, expect } from 'vitest';
import { calculateTowerDelayMs } from '../../../utils/physics/delays';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { calculateBeamformingAnalysis } from '../../../utils/physics';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { SPEAKER_MODELS } from '../../../constants';

/**
 * DELAY DE TORRES UNIFICADO (F1.5 del plan de corrección)
 *
 * Antes: dos cálculos contradictorios para la misma torre.
 * - systemEngine: slant/c + precedencia (~176 ms para 60 m) ✓ aproximado
 * - beamforming ("focus point 2/3"): ~40 ms para 60 m — la torre llegaba
 *   ANTES que el PA en toda su cobertura real (inversión de precedencia).
 * Ahora ambos usan delays.ts: t_PA(ref) + precedencia − t_torre(ref),
 * con ref dentro de la zona de cobertura de la torre.
 */

const C = 343;

describe('calculateTowerDelayMs: física de la alineación', () => {

    it('caso del plan: torre a 100 m ≈ 292 ms + margen (jamás ~100 ms)', () => {
        const { delayMs } = calculateTowerDelayMs({
            paHeight: 10,
            towerDistance: 100,
            towerHeight: 6,
            venueDepth: 120,
            precedenceMs: 10,
            speedOfSound: C
        });
        // t_PA(torre) directo = hypot(100, 4)/343 ≈ 291.8 ms. El método del
        // punto de referencia da un valor cercano (±15 ms) + margen.
        expect(delayMs).toBeGreaterThan(280);
        expect(delayMs).toBeLessThan(320);
        // El bug antiguo producía ~0.34·d/c ≈ 100 ms
        expect(delayMs).toBeGreaterThan(200);
    });

    it('el punto de referencia queda DETRÁS de la torre (en su cobertura)', () => {
        const { referenceDepth } = calculateTowerDelayMs({
            paHeight: 8, towerDistance: 60, towerHeight: 6, venueDepth: 100
        });
        expect(referenceDepth).toBeGreaterThan(60);
    });

    it('en el punto de referencia, la torre llega exactamente precedenceMs después del PA', () => {
        const p = calculateTowerDelayMs({
            paHeight: 8, towerDistance: 60, towerHeight: 6, venueDepth: 100,
            precedenceMs: 12, speedOfSound: C
        });
        const towerArrival = p.towerTimeMs + p.delayMs;
        expect(towerArrival - p.paTimeMs).toBeCloseTo(12, 6);
    });

    it('nunca negativo (torre muy cerca del escenario)', () => {
        const { delayMs } = calculateTowerDelayMs({
            paHeight: 2, towerDistance: 1, towerHeight: 10, venueDepth: 100, precedenceMs: 0
        });
        expect(delayMs).toBeGreaterThanOrEqual(0);
    });
});

describe('CRITERIO DE ACEPTACIÓN: mismo delay en todos los consumidores', () => {

    it('systemEngine y beamforming usan el mismo delay para la misma torre', () => {
        const result = runSystemSimulation(REFERENCE_STATE);
        const towerRow = result.towers.find(t => t.id === 'Delay 1')!;
        expect(towerRow).toBeDefined();

        const paModelData = Object.values(SPEAKER_MODELS).flat()
            .find(m => REFERENCE_STATE.paModel.includes(m.name))!;
        const bf = calculateBeamformingAnalysis(REFERENCE_STATE, paModelData, result.soundSpeed)!;
        const towerElement = bf.elements.find(e => e.delay > 0)!;
        expect(towerElement).toBeDefined();

        expect(towerElement.delay).toBeCloseTo(towerRow.delayTime, 1);
    });

    it('la torre del proyecto de referencia queda alineada tras el PA, no adelantada', () => {
        const result = runSystemSimulation(REFERENCE_STATE);
        const towerRow = result.towers.find(t => t.id === 'Delay 1')!;
        // Torre a 60 m: el tiempo de vuelo del PA a esa zona es ~175-195 ms.
        // Con el bug del focus point el beamforming usaba ~40 ms.
        expect(towerRow.delayTime).toBeGreaterThan(170);
        expect(towerRow.delayTime).toBeLessThan(210);
    });
});
