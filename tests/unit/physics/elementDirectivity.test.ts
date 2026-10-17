import { describe, it, expect } from 'vitest';
import {
    elementDirectivityDb,
    lineApertureEnvelope,
    verticalElementCoverageDeg,
    horizontalElementCoverageDeg,
    keelePatternControlHz,
    resolveHorizontalDirectivity,
    HORIZONTAL_DIRECTIVITY_DATA,
    FALLBACK_HORIZONTAL_DEG,
    FALLBACK_HORIZONTAL_CONTROL_HZ,
    calculateBeamformingAnalysis,
    buildArrayElements
} from '../../../utils/physics';
import { findSpeakerModel } from '../../../constants';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { AppState, SpeakerModel } from '../../../types';

/**
 * DIRECTIVIDAD POR ELEMENTO (auditoría física 2026-10, HIGH coupling.ts:149-198, 536)
 *
 * Antes: dispersión vertical de HF (5–10°) escalada por 1/√f a todas las
 * frecuencias (caja de 0.35 m a 1 kHz → 14°) y horizontal 80° fija para todos
 * los modelos que se estrechaba a 40° a 8 kHz.
 * Ahora (elementDirectivity.ts):
 *  - Vertical: línea de altura h, x = (k·h_ef/2)·sin θ (Olson 1957; Ureda, JAES
 *    52(5), 2004), con directividad constante al valor de la guía de onda por
 *    encima de la frecuencia en que la línea se estrecha a ese valor.
 *  - Horizontal: cobertura publicada por el fabricante, constante por encima de
 *    la frecuencia de control de patrón y ensanchada ∝ 1/f por debajo (Keele,
 *    AES preprint 1038, 1975: θ·W·f = 25.4·10³ m·°·Hz).
 *  - Lóbulo P(x) = sinc(x) (|x| ≤ π/2) y envolvente 1/|x| fuera: P(2) = 0.5 → −6.02 dB.
 * Cobertura = ángulo total entre puntos a −6 dB (convención de AES2 / hojas de datos).
 */

const C = 343;
const k = (f: number) => 2 * Math.PI * f / C;
const K2 = { nominalVerticalDeg: 10, nominalHorizontalDeg: 70, elementHeight: 0.35, horizontalControlHz: 300, speedOfSound: C };

describe('Lóbulo común P(x)', () => {
    it('continuo y derivable en x = π/2 (sinc y 1/x coinciden en valor 2/π y pendiente −4/π²)', () => {
        const a = Math.PI / 2;
        expect(lineApertureEnvelope(a - 1e-9)).toBeCloseTo(2 / Math.PI, 8);
        expect(lineApertureEnvelope(a + 1e-9)).toBeCloseTo(2 / Math.PI, 8);
        const e = 1e-5;
        const slopeL = (lineApertureEnvelope(a) - lineApertureEnvelope(a - e)) / e;
        const slopeR = (lineApertureEnvelope(a + e) - lineApertureEnvelope(a)) / e;
        expect(slopeL).toBeCloseTo(-4 / (Math.PI * Math.PI), 3);
        expect(slopeR).toBeCloseTo(-4 / (Math.PI * Math.PI), 3);
    });
    it('P(2) = 0.5 (−6.02 dB) y monótona decreciente', () => {
        expect(20 * Math.log10(lineApertureEnvelope(2))).toBeCloseTo(-6.02, 2);
        let prev = 1;
        for (let x = 0; x <= 50; x += 0.01) {
            const v = lineApertureEnvelope(x);
            expect(v).toBeLessThanOrEqual(prev + 1e-12);
            prev = v;
        }
    });
});

describe('Directividad vertical: línea de altura h con directividad constante en HF', () => {
    it('CRITERIO: caja de 0.35 m a 1 kHz cubre ≥ 60° en vertical (77.2°; antes 14°)', () => {
        // 2·asin(4/(k·h)) = 2·asin(4/(18.318·0.35)) = 2·asin(0.6239) = 77.2°
        const cov = verticalElementCoverageDeg(1000, 0.35, 10, C);
        expect(cov).toBeGreaterThanOrEqual(60);
        expect(cov).toBeCloseTo(77.2, 1);
        // el borde de cobertura es exactamente −6.02 dB en la función de directividad
        expect(elementDirectivityDb(0, cov / 2, 1000, K2)).toBeCloseTo(-6.02, 2);
    });

    it('por debajo de π/2 coincide con el sinc exacto de la línea (125 Hz, 90°: −0.23 dB)', () => {
        const x = k(125) * 0.35 / 2; // 0.4007
        expect(elementDirectivityDb(0, 90, 125, K2)).toBeCloseTo(20 * Math.log10(Math.sin(x) / x), 9);
        expect(elementDirectivityDb(0, 90, 125, K2)).toBeCloseTo(-0.23, 2);
    });

    it('se estrecha con la frecuencia hasta el valor de la guía (K2: 17.95° a 4 kHz; 10° desde 7.16 kHz)', () => {
        expect(verticalElementCoverageDeg(4000, 0.35, 10, C)).toBeCloseTo(17.95, 1);
        // f_CD = 4c/(2π·h·sin 5°) = 7157 Hz: por encima, cobertura constante = θ_nom
        const fCd = 4 * C / (2 * Math.PI * 0.35 * Math.sin(5 * Math.PI / 180));
        expect(fCd).toBeCloseTo(7157, -1);
        for (const f of [7200, 8000, 12000, 16000]) {
            expect(verticalElementCoverageDeg(f, 0.35, 10, C)).toBeCloseTo(10, 6);
            expect(elementDirectivityDb(0, 5, f, K2)).toBeCloseTo(-6.02, 2);
        }
        // Cobertura monótona y transición continua: en dB, a ángulo fijo, un paso de
        // frecuencia de 1 % cambia el nivel < 0.15 dB (sin salto en c/h = 980 Hz ni en f_CD).
        let prev = 180;
        for (let f = 50; f <= 20000; f *= 1.01) {
            const cov = verticalElementCoverageDeg(f, 0.35, 10, C);
            expect(cov).toBeLessThanOrEqual(prev + 1e-9);
            prev = cov;
        }
        for (const ang of [3, 10, 30, 60]) {
            let prevDb = elementDirectivityDb(0, ang, 50, K2);
            for (let f = 50 * 1.01; f <= 20000; f *= 1.01) {
                const d = elementDirectivityDb(0, ang, f, K2);
                if (d > -30 && prevDb > -30) expect(Math.abs(d - prevDb), `θ=${ang}° f=${f.toFixed(0)}`).toBeLessThan(0.15);
                prevDb = d;
            }
        }
    });

    it('a baja frecuencia la caja es casi omni en vertical (cobertura 180° por debajo de ~620 Hz para 0.35 m)', () => {
        // 4/(k·h) ≥ 1 ⇔ f ≤ 4c/(2π·h) = 624 Hz
        expect(verticalElementCoverageDeg(600, 0.35, 10, C)).toBe(180);
        expect(verticalElementCoverageDeg(650, 0.35, 10, C)).toBeLessThan(180);
    });
});

describe('Directividad horizontal: cobertura publicada y directividad constante', () => {
    it('CRITERIO: K2 (70°) no se reduce a la mitad en HF: −6.02 dB en ±35° de 1 a 16 kHz (antes 40° a 8 kHz)', () => {
        for (const f of [1000, 2000, 4000, 8000, 16000]) {
            expect(horizontalElementCoverageDeg(f, 70, 300)).toBe(70);
            expect(elementDirectivityDb(35, 0, f, K2)).toBeCloseTo(-6.02, 2);
        }
    });

    it('por debajo del control de patrón se ensancha ∝ 1/f (Keele): K2 a 125 Hz → 168°', () => {
        expect(horizontalElementCoverageDeg(125, 70, 300)).toBeCloseTo(168, 6);
        expect(elementDirectivityDb(84, 0, 125, K2)).toBeCloseTo(-6.02 + elementDirectivityDb(0, 0, 125, K2), 2);
        expect(horizontalElementCoverageDeg(20, 70, 300)).toBe(360);
    });

    it('rechazo trasero: K2 a 180° en HF = 20·log10(70/(4·180)) = −20.2 dB; nunca ganancia y monótona', () => {
        expect(elementDirectivityDb(180, 0, 8000, K2)).toBeCloseTo(20 * Math.log10(70 / 720), 6);
        expect(elementDirectivityDb(180, 0, 8000, K2)).toBeCloseTo(-20.2, 1);
        for (const f of [63, 250, 1000, 8000]) {
            let prev = 0;
            for (let az = 0; az <= 180; az += 0.5) {
                const d = elementDirectivityDb(az, 0, f, K2);
                expect(d).toBeLessThanOrEqual(prev + 1e-9);
                prev = d;
            }
        }
    });

    it('la relación de Keele reproduce los f_pc publicados con error ≤ 20 % (validación independiente)', () => {
        const checks = ['l-acoustics.k2', 'db-audiotechnik.j8', 'db-audiotechnik.y8', 'jbl.vtx-a12', 'jbl.vtx-v25'];
        for (const id of checks) {
            const s = HORIZONTAL_DIRECTIVITY_DATA[id];
            const keele = keelePatternControlHz(s.deg, s.widthM!);
            expect(Math.abs(keele / s.controlHz! - 1), id).toBeLessThanOrEqual(0.2);
        }
        // K2: 25 400/(70·1.338) = 271 Hz frente a 300 Hz publicados
        expect(keelePatternControlHz(70, 1.338)).toBeCloseTo(271.2, 1);
    });
});

describe('Datos por modelo y respaldo declarado', () => {
    it('el respaldo es la mediana de los datos verificados (90° y 250 Hz)', () => {
        const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b); const m = s.length / 2; return s.length % 2 ? s[Math.floor(m)] : (s[m - 1] + s[m]) / 2; };
        const specs = Object.values(HORIZONTAL_DIRECTIVITY_DATA);
        expect(median(specs.map(s => s.deg))).toBe(FALLBACK_HORIZONTAL_DEG);
        expect(median(specs.filter(s => s.controlHz).map(s => s.controlHz!))).toBe(FALLBACK_HORIZONTAL_CONTROL_HZ);
    });

    it('los ids de la tabla existen en el catálogo', () => {
        for (const id of Object.keys(HORIZONTAL_DIRECTIVITY_DATA)) {
            expect(findSpeakerModel(id)?.id, id).toBe(id);
        }
    });

    it('modelo publicado → dato; modelo sin dato → respaldo con estimated = true', () => {
        const k2 = resolveHorizontalDirectivity(findSpeakerModel('l-acoustics.k2')!.model);
        expect(k2).toMatchObject({ deg: 70, controlHz: 300, estimated: false, controlSource: 'published' });
        const k1 = resolveHorizontalDirectivity(findSpeakerModel('l-acoustics.k1')!.model);
        expect(k1.controlSource).toBe('keele');
        expect(k1.controlHz).toBeCloseTo(25400 / (90 * 1.342), 6);
        const leoM = resolveHorizontalDirectivity(findSpeakerModel('meyer-sound.leo-m')!.model);
        expect(leoM).toMatchObject({ deg: 90, controlHz: 250, estimated: true });
    });

    it('proyecto de referencia: PA K2 y torres Kara II con 70° publicados, sin aviso de estimación', () => {
        const pa = findSpeakerModel(REFERENCE_STATE.paModel, { category: 'top' })!.model as SpeakerModel;
        const els = buildArrayElements(REFERENCE_STATE, pa, 343);
        expect(new Set(els.map(e => e.horizontalDispersion))).toEqual(new Set([70]));
        expect(els.filter(e => e.group?.startsWith('pa-')).every(e => e.elementHeight === 0.35)).toBe(true);
        expect(els.filter(e => e.group?.startsWith('tower-')).every(e => e.elementHeight === 0.25)).toBe(true);
        const state: AppState = { ...REFERENCE_STATE, beamformingConfig: { ...REFERENCE_STATE.beamformingConfig!, frequencies: [1000], gridResolution: 'low' } };
        const bf = calculateBeamformingAnalysis(state, pa, 343)!;
        expect(bf.warnings.some(w => w.startsWith('DIRECTIVIDAD ESTIMADA'))).toBe(false);
    });

    it('un PA sin dato publicado (Meyer LEO-M) genera el aviso de directividad estimada', () => {
        const leo = findSpeakerModel('meyer-sound.leo-m')!;
        const state: AppState = { ...REFERENCE_STATE, paModel: leo.optionValue, towers: [], beamformingConfig: { ...REFERENCE_STATE.beamformingConfig!, frequencies: [1000], gridResolution: 'low' } };
        const bf = calculateBeamformingAnalysis(state, leo.model, 343)!;
        const w = bf.warnings.find(x => x.startsWith('DIRECTIVIDAD ESTIMADA'));
        expect(w).toBeDefined();
        expect(w).toContain('90°');
    });
});
