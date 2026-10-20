import { describe, it, expect } from 'vitest';
import {
    SPEAKER_MODELS,
    MONITOR_MODELS,
    SAFETY_CONSTANTS,
    findSpeakerModel,
    speakerOptionValue,
    speakerSelectValue,
    DEFAULT_SPEAKER_MODELS,
    DEFAULT_SPEAKER_MODEL_IDS,
    collectSpeakerModelWarnings
} from '../../../constants';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { AppState } from '../../../types';

/**
 * IDS ESTABLES Y RESOLVEDOR ÚNICO DE MODELOS (auditoría física 2026-10, HIGH)
 *
 * Antes: DEFAULT_STATE guardaba 'L-Acoustics K2' / 'L-Acoustics KS28' /
 * 'L-Acoustics Kara II' y App.tsx creaba torres 'L-Acoustics Kara'. Ninguno
 * contenía el nombre de catálogo "K2 (SPL 147)" → `includes` fallaba y el motor
 * usaba en silencio genéricos de 140/135/130 dB; el beamforming descartaba las
 * torres (40 → 24 elementos). La logística comparaba con `===` contra el nombre
 * sin marca y nunca coincidía (pesos genéricos de fills y monitores).
 *
 * Valores de referencia: SPL/peso de las entradas del catálogo (constants.ts):
 * K2 147 dB / 56 kg, KS28 145 dB / 79 kg, Kara II 142 dB / 26 kg, X15 HiQ 21 kg.
 */

/** Estado con los nombres que guardaba el DEFAULT_STATE antiguo (proyectos ya guardados). */
const legacyDefaultState = (): AppState => ({
    ...REFERENCE_STATE,
    paModel: 'L-Acoustics K2',
    subModel: 'L-Acoustics KS28',
    towers: [{ ...REFERENCE_STATE.towers[0], model: 'L-Acoustics Kara II' }]
} as AppState);

describe('Catálogo con ids estables', () => {
    it('todas las entradas de altavoces y monitores tienen id único con formato marca.modelo', () => {
        const all = [...Object.values(SPEAKER_MODELS).flat(), ...Object.values(MONITOR_MODELS).flat()];
        const ids = all.map(m => m.id);
        expect(ids.every(id => typeof id === 'string' && /^[a-z0-9-]+\.[a-z0-9-]+$/.test(id))).toBe(true);
        expect(new Set(ids).size).toBe(ids.length);
        expect(ids.length).toBe(119);
    });
});

describe('findSpeakerModel: resolvedor único', () => {
    it('resuelve por id, por el valor de la UI y sin distinguir mayúsculas', () => {
        expect(findSpeakerModel('l-acoustics.k2')).toMatchObject({ matchedBy: 'id', model: { spl: 147, weight: 56 } });
        expect(findSpeakerModel('L-Acoustics K2 (SPL 147)')).toMatchObject({ matchedBy: 'name', id: 'l-acoustics.k2' });
        expect(findSpeakerModel('l-acoustics k2 (spl 147)')?.id).toBe('l-acoustics.k2');
        expect(findSpeakerModel('KS28 (SPL 145)')?.id).toBe('l-acoustics.ks28');
    });

    it('compatibilidad: los nombres antiguos del DEFAULT_STATE resuelven a las entradas reales', () => {
        expect(findSpeakerModel('L-Acoustics K2')).toMatchObject({ id: 'l-acoustics.k2', matchedBy: 'normalized', model: { spl: 147 } });
        expect(findSpeakerModel('L-Acoustics KS28')).toMatchObject({ id: 'l-acoustics.ks28', model: { spl: 145, category: 'sub' } });
        expect(findSpeakerModel('L-Acoustics Kara II')).toMatchObject({ id: 'l-acoustics.kara-ii', model: { spl: 142, weight: 26 } });
        expect(findSpeakerModel('L-Acoustics X15 HiQ', { catalog: 'monitors' })?.id).toBe('l-acoustics.x15-hiq');
        expect(findSpeakerModel('L-Acoustics Kara II (Side)', { catalog: 'monitors' })?.id).toBe('l-acoustics.kara-ii-side');
    });

    it('un sufijo SPL desactualizado no rompe la resolución (el nombre no es la identidad)', () => {
        expect(findSpeakerModel('L-Acoustics K2 (SPL 146)')).toMatchObject({ id: 'l-acoustics.k2', matchedBy: 'normalized' });
    });

    it("alias documentado: 'L-Acoustics Kara' (App.tsx antiguo) → Kara II, marcado como alias", () => {
        const m = findSpeakerModel('L-Acoustics Kara');
        expect(m).toMatchObject({ id: 'l-acoustics.kara-ii', matchedBy: 'alias' });
        expect(m?.aliasNote).toMatch(/Kara II/);
    });

    it('modelo inexistente → null (no hay coincidencias por subcadena)', () => {
        expect(findSpeakerModel('Marca X Caja Y')).toBeNull();
        expect(findSpeakerModel('')).toBeNull();
        expect(findSpeakerModel(undefined)).toBeNull();
        // 'Leo' no debe coincidir con LEO-M ni con Leopard
        expect(findSpeakerModel('Meyer Sound Leo')).toBeNull();
    });

    it('los modelos por defecto salen del catálogo por id y resuelven por nombre exacto', () => {
        for (const key of Object.keys(DEFAULT_SPEAKER_MODEL_IDS) as (keyof typeof DEFAULT_SPEAKER_MODEL_IDS)[]) {
            const catalog = key === 'wedge' || key === 'sidefill' ? 'monitors' : 'speakers';
            const m = findSpeakerModel(DEFAULT_SPEAKER_MODELS[key], { catalog });
            expect(m?.id).toBe(DEFAULT_SPEAKER_MODEL_IDS[key]);
            expect(m?.matchedBy).toBe('name');
        }
        expect(DEFAULT_SPEAKER_MODELS.pa).toBe('L-Acoustics K2 (SPL 147)');
        expect(speakerOptionValue('no.existe')).toBe('no.existe');
        expect(speakerSelectValue('L-Acoustics K2')).toBe('L-Acoustics K2 (SPL 147)');
    });
});

describe('Motor con nombres antiguos: datos reales y avisos explícitos', () => {
    it('estado por defecto antiguo: K2/KS28/Kara II reales y torres dentro del beamforming (24 → 40 elementos)', () => {
        const legacy = runSystemSimulation(legacyDefaultState());
        const canonical = runSystemSimulation(REFERENCE_STATE);
        const aa = legacy.acousticAnalysis;
        // KS28: 145 + 20·log10(12) = 166.58 dB (antes genérico 135 → 156.58 dB)
        expect(aa.maxSubSPL).toBeCloseTo(145 + 20 * Math.log10(12), 6);
        expect(aa.maxTheoreticalSPL).toBeCloseTo(canonical.acousticAnalysis.maxTheoreticalSPL, 6);
        // 2 hangs × 12 K2 + 2 torres × 8 Kara II = 40 elementos (antes 24: torres descartadas)
        expect(aa.beamformingAnalysis?.elements.length).toBe(40);
        // Torre: nivel de las 2 torres de 8 × Kara II, sin trim, en SU punto de referencia
        // (66 m, a 6 m detrás de la torre), con el mismo cálculo que el trim: suma caja a caja con
        // directividad por elemento a 2 kHz (ronda 3B) = 127.6 dB. Como fuente puntual omni salía
        // 134.3 dB: el oyente queda por debajo del eje vertical de la columna.
        // Antes 142 + 20·log10(8) − 20·log10(60.3) = 124.5 dB: el nivel de la torre evaluado
        // a la distancia escenario→torre, es decir, a 60 m de sí misma (auditoría 2026-10, MED).
        // Con el modelo genérico de 130 dB habría salido 12 dB menos.
        // Ronda 4B (MED-3): splAtTarget es ahora el LAeq ponderado A en ese punto (111.51 dB(A),
        // towerLaeq.test.ts). Ronda 5A: el trim usa la misma base, así que gainTrimReference
        // (antes el nivel relativo de 2 kHz, 127.6 dB) da también 111.51 dB(A).
        expect(legacy.towers[1].splAtTarget).toBeCloseTo(canonical.towers[1].splAtTarget, 6);
        expect(legacy.towers[1].gainTrimReference!.towerLevelDb).toBeCloseTo(111.51, 2);
        expect(legacy.towers[1].splAtTarget).toBeCloseTo(111.51, 2);
        expect(legacy.logistics.totalWeight).toBe(canonical.logistics.totalWeight);
        expect(legacy.modelWarnings).toEqual([]);
    });

    it('logística: fills y monitores usan el peso real del catálogo (antes `===` nunca coincidía)', () => {
        const off = runSystemSimulation(REFERENCE_STATE).logistics.totalWeight;
        const ff = runSystemSimulation({ ...REFERENCE_STATE, frontFill: { ...REFERENCE_STATE.frontFill, enabled: true } } as AppState).logistics.totalWeight;
        // 6 × Kara II 26 kg = 156 kg (antes 6 × 20 kg genéricos = 120 kg) + el cableado que
        // la logística asigna por caja (2 m × 0.5 kg/m = 1 kg/caja): 156 + 6 = 162 kg
        expect(ff - off).toBe(6 * 26 + 6 * 2 * SAFETY_CONSTANTS.CABLE_WEIGHT_PER_M);
        const wedges = runSystemSimulation({
            ...REFERENCE_STATE,
            monitorConfig: { ...REFERENCE_STATE.monitorConfig, wedges: { ...REFERENCE_STATE.monitorConfig.wedges, enabled: true } }
        } as AppState).logistics.totalWeight;
        // 8 × X15 HiQ 21 kg = 168 kg (antes 8 × 25 kg genéricos = 200 kg)
        expect(wedges - off).toBe(8 * 21);
    });

    it('bumper por tipo de modelo: Leopard (line_array_medium) ya no cuenta como formato grande', () => {
        const state = { ...REFERENCE_STATE, paModel: 'Meyer Sound Leopard (SPL 139)' } as AppState;
        const rig = runSystemSimulation(state).logistics.riggingAnalysis;
        const singleArray = 12 * 34 + SAFETY_CONSTANTS.BUMPER_WEIGHT_MEDIUM + 12 * 0.4 * SAFETY_CONSTANTS.CABLE_WEIGHT_PER_M;
        // Carga por punto = ⌈(peso del array × 1.25 dinámico) / 2 puntos⌉ = ⌈284.6⌉ = 285 kg
        // (con el bumper grande de 100 kg, que daba 'leo' ⊂ 'Leopard', saldría 319 kg)
        expect(rig.loadPerPoint).toBe(Math.ceil((singleArray * 1.25) / 2));
        expect(rig.loadPerPoint).toBe(285);
    });

    it('modelo no encontrado: aviso explícito en los resultados (no fallback silencioso)', () => {
        const state = {
            ...REFERENCE_STATE,
            paModel: 'Marca X Caja Y',
            towers: [{ ...REFERENCE_STATE.towers[0], model: 'Torre Fantasma' }]
        } as AppState;
        const res = runSystemSimulation(state);
        expect(res.modelWarnings).toHaveLength(2);
        expect(res.modelWarnings![0]).toMatch(/MODELO NO ENCONTRADO: PA principal «Marca X Caja Y»/);
        expect(res.modelWarnings![1]).toMatch(/Torre "Delay 1" «Torre Fantasma».*fuera del mapa de cobertura/);
        expect(res.acousticAnalysis.structuralWarnings.slice(0, 2)).toEqual(res.modelWarnings);
        // El genérico sigue permitiendo calcular, pero ya declarado: 140 dB + acoplamiento
        expect(res.acousticAnalysis.maxTheoreticalSPL).toBeCloseTo(140 + res.acousticAnalysis.lfCouplingGain, 6);
        // La torre sin datos no entra en el beamforming: solo los 2 × 12 del PA
        expect(res.acousticAnalysis.beamformingAnalysis?.elements.length).toBe(24);
    });

    it('alias: aviso informativo y la torre sí entra en el beamforming', () => {
        const state = { ...REFERENCE_STATE, towers: [{ ...REFERENCE_STATE.towers[0], model: 'L-Acoustics Kara' }] } as AppState;
        const warnings = collectSpeakerModelWarnings(state);
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toMatch(/MODELO POR ALIAS: Torre "Delay 1" «L-Acoustics Kara» se calcula como L-Acoustics Kara II \(SPL 142\)/);
        expect(runSystemSimulation(state).acousticAnalysis.beamformingAnalysis?.elements.length).toBe(40);
    });
});
