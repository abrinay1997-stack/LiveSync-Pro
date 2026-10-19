import { describe, it, expect, vi } from 'vitest';
import { calculateGroundEffect } from '../../../utils/physics/acoustics';
import { HELP_DB } from '../../../components/HelpSystem';

/**
 * EFECTO SUELO: AYUDA COHERENTE CON EL MODELO Y |Q| SIN NULO (ronda 4B de la auditoría física, LOW-6)
 *
 * - La ayuda RES_GROUND decía "−10 a −15 dB a menos de 10 m", pero el modelo (Chien–Soroka +
 *   Delany–Bazley, ronda 4) da −17.2 dB a 10 m sobre hormigón. El texto cita ahora los valores del
 *   modelo para la fuente a 6 m: hormigón −11 / −15 / −17 dB y hierba −10 / −13 / −14 dB a 5 / 8 / 10 m.
 * - `reflectionCoeff` devolvía 1 ("suelo rígido") cuando no había ningún nulo en 20 Hz–20 kHz; ahora null.
 */

// Barrido plano (sin extremos) para forzar el caso "sin nulo": la guarda Δr > 1 cm del modelo hace que
// con un suelo real siempre haya un primer nulo por debajo de 20 kHz.
const flat = vi.hoisted(() => ({ on: false }));
vi.mock('../../../utils/physics/groundReflection', async (importOriginal) => {
    const mod = await importOriginal<typeof import('../../../utils/physics/groundReflection')>();
    return {
        ...mod,
        groundExcessAttenuationDb: (...args: Parameters<typeof mod.groundExcessAttenuationDb>) =>
            flat.on ? 0 : mod.groundExcessAttenuationDb(...args)
    };
});

describe('Ayuda RES_GROUND = modelo', () => {
    it('cita las profundidades del primer nulo que da el modelo a 5 / 8 / 10 m con la fuente a 6 m', () => {
        const text = HELP_DB.RES_GROUND.advanced;
        expect(text).not.toContain('−10 a −15 dB a menos de 10 m');
        const depth = (ground: string, d: number) => Math.round(calculateGroundEffect(6, 1.7, d, ground, 343)!.notches.find(n => n.kind === 'null')!.depthDb);
        expect([5, 8, 10].map(d => depth('concrete', d))).toEqual([-11, -15, -17]);
        expect([5, 8, 10].map(d => depth('grass', d))).toEqual([-10, -13, -14]);
        expect(text).toContain('−11 dB a 5 m, −15 dB a 8 m y −17 dB a 10 m');
        expect(text).toContain('hierba: −10, −13 y −14 dB');
    });
});

describe('reflectionCoeff sin nulo', () => {
    it('con nulo: |Q| en el primer nulo (hormigón a 10 m → 0.9995); sin ningún extremo: null (antes 1)', () => {
        const withNull = calculateGroundEffect(6, 1.7, 10, 'concrete', 343)!;
        expect(withNull.reflectionCoeff).toBeCloseTo(0.9995, 4);
        flat.on = true;
        try {
            const none = calculateGroundEffect(6, 1.7, 10, 'concrete', 343)!;
            expect(none.notches).toEqual([]);
            expect(none.reflectionCoeff).toBeNull();
        } finally {
            flat.on = false;
        }
    });
});
