import { describe, it, expect } from 'vitest';
import { calculateArrayMechanics } from '../../../utils/physics/rigging';
import { arrayMechanicsRows } from '../../../utils/pdfGenerator';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { SAFETY_CONSTANTS } from '../../../constants';
import type { AppState } from '../../../types';

/**
 * RONDA 5B (2026-10-20): centro de gravedad, reparto entre motores y carga por eslabón
 * (utils/physics/rigging.ts, calculateArrayMechanics). Sólido rígido plano; estática clásica
 * ΣF = 0, ΣM = 0 (Beer & Johnston, Statics, cap. 4). Detalle y límites:
 * docs/auditorias/2026-10-fisica/RONDA5B_STI_SUELO_RIGGING.md §3.
 * Referencia independiente (polígonos, matrices de rotación y sistemas lineales):
 *   python3 -I docs/auditorias/2026-10-fisica/scripts/ronda5b_rigging_ref.py
 */

describe('Caso resuelto a mano: 2 cajas, splay 10°', () => {
    // 2 cajas de 50 kg, h = 0.4 m, d = 0.5 m, sitio 0°, splay entre cajas 10°, sin bumper.
    // Origen en la bisagra frontal superior de la caja 1; y + hacia el público, z + arriba.
    //  Caja 1 (θ = 0): CdG = (−d/2, −h/2) = (−0.25, −0.20).
    //  Caja 2 (θ = 10°): bisagra H₂ = (0, −0.4); u = (−sin10°, −cos10°) = (−0.173648, −0.984808);
    //    n = (cos10°, −sin10°) = (0.984808, −0.173648);
    //    CdG = H₂ + 0.2·u − 0.25·n = (−0.034730 − 0.246202, −0.4 − 0.196962 + 0.043412)
    //        = (−0.280932, −0.553550).
    //  CdG total: y = (−0.25 − 0.280932)/2 = −0.265466 m; z = (−0.2 − 0.553550)/2 = −0.376775 m.
    //  Pickpoint único (sitio 0°): x* = 0.265466 m detrás de la bisagra frontal.
    //  Motores en 0 y 0.5 m: F_t = 100·0.265466/0.5 = 53.093 kg; F_d = 46.907 kg.
    //  Eslabón bumper–caja 1 (lleva 100 kg, CdG a 0.265466 m, eslabón trasero a d = 0.5 m):
    //    T = 100·0.265466/0.5 = 53.093 kg (tracción); pasador = (0, 100) + T·(0, −1) → 46.907 kg.
    //  Eslabón caja 1–caja 2 (lleva 50 kg, CdG y = −0.280932, pasador en H₂.y = 0):
    //    T = 50·0.280932/0.5 = 28.093 kg; pasador = (−T·sin10°, 50 − T·cos10°)
    //      = (−4.878, 22.334) → 22.860 kg.
    const r = calculateArrayMechanics({
        boxCount: 2, boxMassKg: 50, splays: [0, 10], boxHeightM: 0.4, boxDepthM: 0.5,
        pickPointsM: { front: 0, rear: 0.5 }
    })!;

    it('CdG y pickpoint único', () => {
        expect(r.totalMassKg).toBe(100);
        expect(r.cog.y).toBeCloseTo(-0.265466, 5);
        expect(r.cog.z).toBeCloseTo(-0.376775, 5);
        expect(r.singlePickPointM).toBeCloseTo(0.265466, 5);
    });

    it('reparto delantero/trasero 46.907 / 53.093 kg', () => {
        expect(r.motors!.frontKg).toBeCloseTo(46.907, 3);
        expect(r.motors!.rearKg).toBeCloseTo(53.093, 3);
        expect(r.motors!.status).toBe('ok');
    });

    it('eslabones: bumper–caja 1 lleva las dos cajas; caja 1–caja 2 con la componente del ángulo', () => {
        expect(r.links[0].loadBelowKg).toBe(100);
        expect(r.links[0].rearLinkKg).toBeCloseTo(53.093, 3);
        expect(r.links[0].frontPinKg).toBeCloseTo(46.907, 3);
        expect(r.links[1].loadBelowKg).toBe(50);
        expect(r.links[1].rearLinkKg).toBeCloseTo(28.093, 3);
        expect(r.links[1].frontPinKg).toBeCloseTo(22.860, 3);
        expect(r.links[1].frontPinVerticalKg).toBeCloseTo(22.334, 3);
        expect(r.links[1].rearLinkKgPerSide).toBeCloseTo(28.093 / 2, 3);
    });
});

describe('12 × K2 del proyecto de referencia (frente a la referencia independiente en Python)', () => {
    // 12 × 56 kg, h = 0.354 m, d = 0.400 m (hoja de L-Acoustics), splays 1,1,2,…,6 (s₀ = 1° de sitio),
    // bumper 100 kg + cable 2.4 kg a d/2, factor dinámico 1.25, motores en 0 y 1.2 m.
    const r = calculateArrayMechanics({
        boxCount: 12, boxMassKg: 56, splays: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6],
        boxHeightM: 0.354, boxDepthM: 0.4, bumperMassKg: 100, extraMassKg: 2.4,
        pickPointsM: { front: 0, rear: 1.2 }, dynamicFactor: 1.25
    })!;

    it('CdG 0.486 m detrás y 1.748 m por debajo de la bisagra frontal; pickpoint único a 0.486 m', () => {
        expect(r.totalMassKg).toBeCloseTo(774.4, 6);
        expect(r.cog.y).toBeCloseTo(-0.48615004, 6);
        expect(r.cog.z).toBeCloseTo(-1.74771201, 6);
        expect(r.singlePickPointM).toBeCloseTo(0.48622410, 6);
    });

    it('motores 575.78 / 392.22 kg (el reparto igual daba 484 kg en cada uno)', () => {
        expect(r.motors!.frontKg).toBeCloseTo(575.7792, 3);
        expect(r.motors!.rearKg).toBeCloseTo(392.2208, 3);
        expect(r.motors!.frontKg + r.motors!.rearKg).toBeCloseTo(774.4 * 1.25, 6);
    });

    it('eslabón superior: 840 kg debajo; el trasero lleva 1112.5 kg (más que el peso, por la J)', () => {
        expect(r.links[0].loadBelowKg).toBeCloseTo(840, 6);
        expect(r.links[0].rearLinkKg).toBeCloseTo(1112.4929, 3);
        expect(r.links[0].frontPinKg).toBeCloseTo(273.0147, 3);
        expect(r.links[0].frontPinVerticalKg).toBeLessThan(0); // el pasador frontal trabaja a compresión
        expect(r.links[11].rearLinkKg).toBeCloseTo(46.5222, 3);
        expect(r.links[11].frontPinKg).toBeCloseTo(42.3686, 3);
        expect(r.estimated).toBe(true);
    });
});

describe('Casos límite', () => {
    it('array recto: CdG a d/2 y reparto 50/50 con puntos en 0 y d', () => {
        const r = calculateArrayMechanics({
            boxCount: 12, boxMassKg: 56, splays: new Array(12).fill(0), boxHeightM: 0.354, boxDepthM: 0.4,
            bumperMassKg: 100, pickPointsM: { front: 0, rear: 0.4 }
        })!;
        expect(r.cog.y).toBeCloseTo(-0.2, 10);
        expect(r.motors!.frontKg).toBeCloseTo(386, 9);
        expect(r.motors!.rearKg).toBeCloseTo(386, 9);
        expect(r.links[0].rearLinkKg).toBeCloseTo(336, 9); // 672·0.2/0.4
    });

    it('CdG detrás del punto trasero: motor delantero sin carga y aviso', () => {
        const r = calculateArrayMechanics({
            boxCount: 12, boxMassKg: 56, splays: [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6], boxHeightM: 0.354, boxDepthM: 0.4,
            pickPointsM: { front: 0, rear: 0.4 }
        })!;
        expect(r.motors!.status).toBe('front-slack');
        expect(r.motors!.frontKg).toBeLessThan(0);
        expect(r.warnings.some(w => w.includes('MOTOR DELANTERO SIN CARGA'))).toBe(true);
    });

    it('con WLL de eslabón: utilización y factor de seguridad logrado', () => {
        const r = calculateArrayMechanics({
            boxCount: 2, boxMassKg: 50, splays: [0, 10], boxHeightM: 0.4, boxDepthM: 0.5,
            linkWllKgPerSide: 100, linkWllSafetyFactor: 4
        })!;
        // Eslabón 0: max(|T|, pasador)/2 = 53.093/2 = 26.547 kg por lado → 26.5 % y SF = 400/26.547 = 15.07
        expect(r.links[0].utilization).toBeCloseTo(0.265466, 5);
        expect(r.links[0].achievedSafetyFactor).toBeCloseTo(15.0679, 3);
    });

    it('sin fondo o sin cajas no se calcula', () => {
        expect(calculateArrayMechanics({ boxCount: 0, boxMassKg: 50, splays: [], boxHeightM: 0.4, boxDepthM: 0.5 })).toBeNull();
        expect(calculateArrayMechanics({ boxCount: 4, boxMassKg: 50, splays: [], boxHeightM: 0.4, boxDepthM: 0 })).toBeNull();
    });
});

describe('Integración en el motor (logística)', () => {
    it('proyecto de referencia: CdG del array principal y sin avisos nuevos', () => {
        const rig = runSystemSimulation(REFERENCE_STATE).logistics.riggingAnalysis;
        const m = rig.arrayMechanics!;
        expect(m.totalMassKg).toBeCloseTo(12 * 56 + SAFETY_CONSTANTS.BUMPER_WEIGHT_LARGE + 12 * 0.4 * SAFETY_CONSTANTS.CABLE_WEIGHT_PER_M, 6);
        expect(m.cog.y).toBeCloseTo(-0.48615004, 6);
        expect(m.motors).toBeUndefined(); // sin geometría del bumper no se inventa el reparto
        expect(rig.warnings!.some(w => w.startsWith('ARRAY:'))).toBe(false);
    });

    it('con los puntos del bumper: motor más cargado frente a la capacidad por punto', () => {
        const state = { ...REFERENCE_STATE, bumperPickPointsM: { front: 0, rear: 1.2 }, riggingCapPerPoint: 500 } as AppState;
        const rig = runSystemSimulation(state).logistics.riggingAnalysis;
        expect(rig.arrayMechanics!.motors!.frontKg).toBeCloseTo(575.7792, 3);
        // Reparto igual: 484 kg < 500 kg; el motor delantero real lleva 576 kg > 500 kg
        expect(rig.loadPerPoint).toBe(484);
        expect(rig.safetyStatus).toBe('critical');
        expect(rig.warnings!.some(w => w.includes('motor delantero con 576 kg'))).toBe(true);
    });

    it('par de puntos incompleto (campo vacío → NaN, o null tras guardar en JSON): no se inventa el reparto', () => {
        for (const pick of [{ front: NaN, rear: 1.2 }, { front: null, rear: 1.2 }]) {
            const state = { ...REFERENCE_STATE, bumperPickPointsM: pick } as unknown as AppState;
            const rig = runSystemSimulation(state).logistics.riggingAnalysis;
            expect(rig.arrayMechanics!.motors).toBeUndefined();
            expect(rig.loadPerPoint).toBe(484);
        }
    });

    it('filas del PDF: CdG, pickpoint, motores, eslabones y supuestos', () => {
        const r = calculateArrayMechanics({
            boxCount: 2, boxMassKg: 50, splays: [0, 10], boxHeightM: 0.4, boxDepthM: 0.5,
            pickPointsM: { front: 0, rear: 0.5 }
        })!;
        const rows = arrayMechanicsRows(r);
        const val = (label: string) => rows.find(x => x[0] === label)?.[1];
        expect(val('Centro de gravedad (estimación 2D)')).toBe('0.27 m detrás y 0.38 m debajo de la bisagra frontal de la caja 1');
        expect(val('Pickpoint único')).toBe('0.27 m detrás de la bisagra frontal');
        expect(val('Motores (delantero / trasero)')).toBe('47 / 53 kg (factor dinámico 1x)');
        // Eslabón superior: T = 53.093 kg → 26.5 kg/lado; pasador 46.907 kg → 23.5 kg/lado
        expect(val('Eslabón bumper–caja 1')).toBe('100 kg debajo; trasero 27 kg/lado (tracción), pasador 23 kg/lado');
        expect(rows.some(x => x[0].startsWith('Eslabón más cargado'))).toBe(false);
        expect(rows[rows.length - 1][0]).toBe('Supuestos');
        expect(arrayMechanicsRows(null)).toEqual([]);
    });

    it('modelo sin fondo publicado (Kara II): arrayMechanics null', () => {
        const rig = runSystemSimulation({ ...REFERENCE_STATE, paModel: 'L-Acoustics Kara II (SPL 142)' } as AppState).logistics.riggingAnalysis;
        expect(rig.arrayMechanics).toBeNull();
    });
});
