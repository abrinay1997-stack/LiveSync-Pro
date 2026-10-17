import { describe, it, expect } from 'vitest';
import {
    FT_TO_M,
    toMeters,
    normalizeStateUnits,
    normalizeTowerDistances
} from '../../../utils/physics/units';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { AppState } from '../../../types';

/**
 * PIES → METROS UNA SOLA VEZ AL INGRESAR LOS DATOS (auditoría física 2026-10, MED)
 *
 * Antes `tower.distanceUnit === 'ft'` solo se respetaba en systemEngine, alignment y
 * splEngine. El beamforming (index.ts), la logística, el BOM, el heatmap 3D, el DXF y el
 * visor 3D usaban `tower.distance` tal cual: 200 ft se trataban como 200 m en unos
 * módulos y como 60.96 m en otros.
 *
 * Referencia: 1 ft = 0.3048 m exactos (International Yard and Pound Agreement, 1959;
 * NIST SP 811, Apéndice B).
 */

describe('Conversión y normalización', () => {
    it('1 ft = 0.3048 m; 200 ft = 60.96 m', () => {
        expect(FT_TO_M).toBe(0.3048);
        expect(toMeters(200, 'ft')).toBeCloseTo(60.96, 10);
        expect(toMeters(200, 'm')).toBe(200);
        expect(toMeters(200, undefined)).toBe(200);
    });

    it('normalizeStateUnits: torre 200 ft → 60.96 m y altitud 1000 ft → 304.8 m; sin mutar la entrada', () => {
        const input = {
            ...REFERENCE_STATE,
            distanceUnit: 'ft',
            altitude: 1000,
            altitudeUnit: 'ft',
            towers: [{ ...REFERENCE_STATE.towers[0], distance: 200, distanceUnit: 'ft', height: 6, width: 16 }]
        } as AppState;
        const snapshot = JSON.stringify(input);
        const s = normalizeStateUnits(input);
        expect(s.towers[0].distance).toBeCloseTo(60.96, 10);
        expect(s.towers[0].distanceUnit).toBe('m');
        // Altura y ancho: la UI y el motor siempre los trataron en metros
        expect(s.towers[0].height).toBe(6);
        expect(s.towers[0].width).toBe(16);
        expect(s.distanceUnit).toBe('m');
        expect(s.altitude).toBeCloseTo(304.8, 10);
        expect(s.altitudeUnit).toBe('m');
        expect(JSON.stringify(input)).toBe(snapshot);
    });

    it('es idempotente: normalizar dos veces no vuelve a convertir', () => {
        const input = { ...REFERENCE_STATE, towers: [{ ...REFERENCE_STATE.towers[0], distance: 200, distanceUnit: 'ft' }] } as AppState;
        const once = normalizeStateUnits(input);
        const twice = normalizeStateUnits(once);
        expect(twice.towers[0].distance).toBeCloseTo(60.96, 10);
        // Un estado ya en metros se devuelve tal cual (misma referencia)
        expect(normalizeStateUnits(REFERENCE_STATE as AppState)).toBe(REFERENCE_STATE);
    });

    it('normalizeTowerDistances (UI): convierte las torres pero respeta la altitud en ft (preferencia de visualización)', () => {
        const input = {
            ...REFERENCE_STATE, altitude: 1000, altitudeUnit: 'ft',
            towers: [{ ...REFERENCE_STATE.towers[0], distance: 100, distanceUnit: 'ft' }]
        } as AppState;
        const s = normalizeTowerDistances(input);
        expect(s.towers[0].distance).toBeCloseTo(30.48, 10);
        expect(s.altitude).toBe(1000);
        expect(s.altitudeUnit).toBe('ft');
    });
});

describe('Motor: una torre en pies da los mismos resultados que en metros', () => {
    const feet = 60 / FT_TO_M; // 196.85 ft = 60 m (torre del proyecto de referencia)
    const inMeters = runSystemSimulation(REFERENCE_STATE as AppState);
    const inFeet = runSystemSimulation({
        ...REFERENCE_STATE,
        towers: [{ ...REFERENCE_STATE.towers[0], distance: feet, distanceUnit: 'ft' }]
    } as AppState);

    it('delay, SPL y trim de la torre', () => {
        const a = inMeters.towers.find(t => t.id === 'Delay 1')!;
        const b = inFeet.towers.find(t => t.id === 'Delay 1')!;
        expect(b.distanceMeters).toBeCloseTo(60, 9);
        expect(b.delayTime).toBeCloseTo(a.delayTime, 9);
        expect(b.splAtTarget).toBeCloseTo(a.splAtTarget, 9);
        expect(b.gainTrim).toBeCloseTo(a.gainTrim, 9);
    });

    it('beamforming: las torres quedan a 60 m (antes a 196.85 m en este módulo)', () => {
        const ys = (r: typeof inMeters) => (r.acousticAnalysis.beamformingAnalysis?.elements ?? [])
            .map(e => e.position.y).filter(y => y > 1).sort((x, y) => x - y);
        const towerYs = ys(inFeet);
        expect(towerYs.length).toBeGreaterThan(0);
        const ref = ys(inMeters);
        expect(towerYs.length).toBe(ref.length);
        towerYs.forEach((y, i) => expect(y).toBeCloseTo(ref[i], 9)); // 196.85 × 0.3048 = 60 (± 1e-14)
        expect(Math.max(...towerYs)).toBeLessThan(61);
    });

    it('logística: tirada de cable de la torre = 60 × 1.1 + 20 + 1.5 × 6 = 95 m (antes 246 m con 196.85 "m")', () => {
        const run = (r: typeof inMeters) => r.logistics.cabling.xlrInterconnects[0].length;
        expect(run(inFeet)).toBe(run(inMeters));
        expect(run(inFeet)).toBe(Math.ceil(60 * 1.1 + 20 + 6 * 1.5));
    });
});
