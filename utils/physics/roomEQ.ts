import { AppState, RoomEQCorrection, EQPoint, RoomMode, ImageSourceReflection } from '../../types';
import { MATERIAL_ABSORPTION_BY_FREQ, EQ_BANDS } from '../../constants';
import { calculateSTI } from './acoustics';

/**
 * ROOM EQ CORRECTION MODULE
 *
 * Generates corrective EQ suggestions for problematic indoor spaces.
 * Uses reverse acoustic engineering to compensate for room issues.
 *
 * Key Principles:
 * 1. Only apply CUTS, never boosts (preserves headroom)
 * 2. Target frequency-dependent RT60 issues
 * 3. Notch out strong room modes
 * 4. Integrate ground effect comb filtering
 * 5. Consider distance critical (Dc) for field type
 */

/**
 * Calculate RT60 per frequency band using Sabine/Eyring
 */
const calculateRT60ByFrequency = (
    volume: number,
    totalSurfaceArea: number,
    avgAlphaByFreq: Record<number, number>
): Record<number, number> => {
    const rt60ByFreq: Record<number, number> = {};

    for (const freq of EQ_BANDS) {
        const alpha = avgAlphaByFreq[freq] || 0.1;

        // Use Eyring for high absorption (>0.3), Sabine for live rooms
        if (alpha > 0.3) {
            rt60ByFreq[freq] = (0.161 * volume) / (-totalSurfaceArea * Math.log(1 - alpha));
        } else {
            rt60ByFreq[freq] = (0.161 * volume) / (totalSurfaceArea * alpha);
        }
    }

    return rt60ByFreq;
};

/**
 * Frecuencia de Schroeder f_S = 2000·√(T/V) (Hz; T en s, V en m³).
 * M. R. Schroeder & K. H. Kuttruff, "On frequency response curves in rooms",
 * JASA 34 (1962); Kuttruff, Room Acoustics, 5ª ed., ec. (3.43). Por encima de f_S
 * los modos se solapan (régimen estadístico) y no tiene sentido ecualizarlos
 * individualmente.
 */
export const schroederFrequency = (rt60: number, volume: number): number =>
    volume > 0 && rt60 > 0 ? 2000 * Math.sqrt(rt60 / volume) : 0;

/**
 * Límite inferior (Hz) de la banda de paso del sistema para decidir qué modos
 * se ecualizan. Sin datos de respuesta por modelo en constants.ts, se toma la
 * banda de octava más baja que reproduce el sistema — 31.5 Hz con subgraves,
 * 63 Hz sin ellos — y su borde inferior f_c/√2 (IEC 61260-1:2014, bandas de
 * octava de base 2): 22.3 Hz y 44.5 Hz. Un notch por debajo de ese borde actúa
 * sobre energía que el PA no radia.
 */
export const paPassbandLowHz = (state: Pick<AppState, 'subBoxCount'>): number =>
    ((state.subBoxCount ?? 0) > 0 ? 31.5 : 63) / Math.SQRT2;

/**
 * Main function: Generate Room EQ Correction
 */
export const generateRoomEQCorrection = (
    state: AppState,
    rt60: number,
    modes: RoomMode[],
    reflections: ImageSourceReflection[],
    groundEffect: { notches: { freq: number; depthDb: number; kind: 'null' | 'peak' }[]; reflectionCoeff: number } | null,
    criticalDistance: number
): RoomEQCorrection | null => {
    // Only for indoor venues
    if (state.venueType !== 'indoor' || !state.roomDimensions) {
        return null;
    }

    const { length, width, height, wallMaterial, ceilingMaterial, floorMaterial } = state.roomDimensions;
    const volume = length * width * height;

    // Calculate surface areas
    const wallArea = (length * height * 2) + (width * height * 2);
    const ceilingArea = length * width;
    const floorArea = length * width;
    const totalSurfaceArea = wallArea + ceilingArea + floorArea;

    // Calculate average absorption per frequency band
    const avgAlphaByFreq: Record<number, number> = {};
    for (const freq of EQ_BANDS) {
        const wallAlpha = MATERIAL_ABSORPTION_BY_FREQ[wallMaterial]?.[freq] || 0.05;
        const ceilingAlpha = MATERIAL_ABSORPTION_BY_FREQ[ceilingMaterial]?.[freq] || 0.05;
        const floorAlpha = MATERIAL_ABSORPTION_BY_FREQ[floorMaterial]?.[freq] || 0.05;

        avgAlphaByFreq[freq] = (
            (wallArea * wallAlpha) +
            (ceilingArea * ceilingAlpha) +
            (floorArea * floorAlpha)
        ) / totalSurfaceArea;
    }

    // Get RT60 per frequency band
    let rt60ByFreq: Record<number, number>;

    // CHECK IF USER PROVIDED FIELD-MEASURED RT60
    if (state.roomDimensions.useFieldMeasuredRT60 && state.roomDimensions.fieldRT60 && state.roomDimensions.fieldRT60 > 0) {
        // USE MEASURED VALUES INSTEAD OF CALCULATION
        rt60ByFreq = {};

        // Check if per-band measurements are available
        if (state.roomDimensions.fieldRT60Bands) {
            const bands = state.roomDimensions.fieldRT60Bands;
            // Map user-provided octave bands to EQ_BANDS
            rt60ByFreq[63] = bands['125Hz'] ? bands['125Hz'] * 1.1 : state.roomDimensions.fieldRT60 * 1.15; // Estimate low end
            rt60ByFreq[125] = bands['125Hz'] || state.roomDimensions.fieldRT60 * 1.1;
            rt60ByFreq[250] = bands['250Hz'] || state.roomDimensions.fieldRT60 * 1.05;
            rt60ByFreq[500] = bands['500Hz'] || state.roomDimensions.fieldRT60;
            rt60ByFreq[1000] = bands['1kHz'] || state.roomDimensions.fieldRT60;
            rt60ByFreq[2000] = bands['2kHz'] || state.roomDimensions.fieldRT60 * 0.95;
            rt60ByFreq[4000] = bands['4kHz'] || state.roomDimensions.fieldRT60 * 0.85;
            rt60ByFreq[8000] = bands['8kHz'] || state.roomDimensions.fieldRT60 * 0.7;
            rt60ByFreq[16000] = bands['8kHz'] ? bands['8kHz'] * 0.8 : state.roomDimensions.fieldRT60 * 0.6; // Estimate high end
        } else {
            // Use single RT60 value with typical frequency-dependent scaling
            // Real rooms typically have longer RT60 in low frequencies and shorter in high frequencies
            const baseRT60 = state.roomDimensions.fieldRT60;
            rt60ByFreq[63] = baseRT60 * 1.15;   // +15% for very low frequencies
            rt60ByFreq[125] = baseRT60 * 1.1;   // +10% for low frequencies
            rt60ByFreq[250] = baseRT60 * 1.05;  // +5% for low-mid
            rt60ByFreq[500] = baseRT60;         // Reference
            rt60ByFreq[1000] = baseRT60;        // Reference (measured frequency)
            rt60ByFreq[2000] = baseRT60 * 0.95; // -5% for high-mid
            rt60ByFreq[4000] = baseRT60 * 0.85; // -15% for high frequencies
            rt60ByFreq[8000] = baseRT60 * 0.7;  // -30% for very high frequencies
            rt60ByFreq[16000] = baseRT60 * 0.6; // -40% for extreme high frequencies
        }
    } else {
        // CALCULATE RT60 USING MATERIAL PROPERTIES (original behavior)
        rt60ByFreq = calculateRT60ByFrequency(volume, totalSurfaceArea, avgAlphaByFreq);
    }

    // Initialize EQ points array
    const points: EQPoint[] = [];
    const recommendations: string[] = [];

    // --- ANALYSIS 1: LOW FREQUENCY ISSUES (< 200Hz) ---

    // 1.1: Small room HPF (prevent boom)
    if (volume < 500) {
        const cutoffFreq = volume < 200 ? 50 : 45;
        points.push({
            frequency: cutoffFreq,
            gain: 0, // HPF doesn't have gain, but slope
            filterType: 'HPF',
            slope: 18, // dB/oct
            reason: `Sala pequeña (${volume.toFixed(0)}m³) - Evitar acumulación de graves`,
            priority: 'Important'
        });
        recommendations.push(`* Aplicar HPF @ ${cutoffFreq}Hz para evitar boom en sala pequena`);
    }

    // 1.2: High RT60 in low frequencies
    const rt60_125 = rt60ByFreq[125] || rt60;
    if (rt60_125 > 1.0) {
        // Tope de −6 dB: Math.max (antes Math.min forzaba ≥ 6 dB de corte y sin
        // límite inferior → −67 dB en la sala de referencia; auditoría 2026-10).
        const cutAmount = Math.max(-6, -(rt60_125 - 0.8) * 2);
        points.push({
            frequency: 100,
            gain: cutAmount,
            filterType: 'Low Shelf',
            Q: 0.7,
            reason: `RT60 alto en graves (${rt60_125.toFixed(2)}s) - Reducir acumulación`,
            priority: 'Important'
        });
        recommendations.push(`* Low Shelf @ 100Hz ${cutAmount.toFixed(1)}dB para controlar reverb de graves`);
    }

    // 1.3: Room Modes (Notch filters for strong axial modes)
    // NOTA TÉCNICA: Los modos de sala son posición-dependientes. Un modo puede ser muy
    // fuerte en una posición (nodo de presión) y casi inexistente en otra (nodo de velocidad).
    // Para sistemas de PA con audiencia distribuida, aplicamos corrección conservadora
    // basada en los modos más problemáticos, asumiendo posición promedio.
    // En instalaciones fijas con posición de escucha conocida, se recomienda medir in-situ.
    // Solo modos DENTRO de la banda de paso del PA y POR DEBAJO de Schroeder
    // (auditoría 2026-10: antes se ponían notches a 6/9/11 Hz en la sala de
    // referencia). f_S con el RT de la banda de 125 Hz, donde viven los modos.
    const fLow = paPassbandLowHz(state);
    const fSchroeder = schroederFrequency(rt60_125, volume);
    const axialModes = modes.filter(m =>
        m.type === 'Axial' && m.freq < 200 && m.freq >= fLow && m.freq <= fSchroeder
    );
    const skippedModes = modes.filter(m => m.type === 'Axial' && m.freq < fLow).length;
    if (skippedModes > 0) {
        recommendations.push(`(i) ${skippedModes} modo(s) axial(es) por debajo de la banda de paso del PA (< ${fLow.toFixed(0)}Hz): no se ecualizan.`);
    }
    axialModes.slice(0, 3).forEach(mode => {
        // Tope de −6 dB por variación posicional del modo: Math.max (antes Math.min).
        const cutDepth = Math.max(-6, -mode.dangerLevel * 1.0);
        points.push({
            frequency: mode.freq,
            gain: cutDepth,
            filterType: 'Notch',
            Q: 3.0, // Narrow notch
            reason: `Modo ${mode.type} ${mode.axis} - Resonancia fuerte`,
            priority: 'Critical'
        });
        recommendations.push(`(!) Notch critico @ ${mode.freq.toFixed(0)}Hz Q=3.0 ${cutDepth.toFixed(1)}dB`);
    });

    // --- ANALYSIS 2: MID-FREQUENCY INTELLIGIBILITY (500Hz - 2kHz) ---

    const rt60_1k = rt60ByFreq[1000] || rt60;
    if (rt60_1k > 0.8) {
        // Cut midrange to improve intelligibility
        const cutAmount = Math.max(-4, -(rt60_1k - 0.6) * 3); // Tope −4 dB (antes Math.min: sin tope)
        points.push({
            frequency: 800,
            gain: cutAmount,
            filterType: 'Bell',
            Q: 1.5,
            reason: `RT60 alto en medios (${rt60_1k.toFixed(2)}s) - Mejorar inteligibilidad`,
            priority: 'Important'
        });
        recommendations.push(`* Bell @ 800Hz ${cutAmount.toFixed(1)}dB Q=1.5 para mejorar claridad vocal`);
    }

    // --- ANALYSIS 3: HIGH FREQUENCY ISSUES (> 4kHz) ---

    // 3.1: Reflective ceiling/walls
    const rt60_4k = rt60ByFreq[4000] || rt60;
    if (rt60_4k > 0.6 && (ceilingMaterial === 'concrete' || ceilingMaterial === 'metal' || wallMaterial === 'concrete')) {
        const cutAmount = Math.max(-3, -(rt60_4k - 0.4) * 4); // Tope −3 dB (antes Math.min: sin tope)
        points.push({
            frequency: 8000,
            gain: cutAmount,
            filterType: 'High Shelf',
            Q: 0.7,
            reason: `Techo/paredes reflectivas (${ceilingMaterial}) - Reducir brillo excesivo`,
            priority: 'Optional'
        });
        recommendations.push(`* High Shelf @ 8kHz ${cutAmount.toFixed(1)}dB para suavizar agudos reflectivos`);
    }

    // --- ANALYSIS 4: GROUND EFFECT INTEGRATION ---
    // NOTA TÉCNICA: El comb filtering por suelo causa PEAKS (suma constructiva) y NULLS (cancelación)
    // - Los PEAKS sí se pueden cortar con Notch (hay energía excesiva)
    // - Los NULLS NO se deben cortar (ya no hay energía, cortar empeora)
    // El código original cortaba los nulls, lo cual era incorrecto.
    // Ahora solo procesamos los PEAKS (constructive interference)

    if (groundEffect && groundEffect.notches.length > 0) {
        // Contrato explícito del productor (calculateGroundEffect):
        // kind === 'peak'  → refuerzo por suma constructiva (depthDb > 0): SÍ se corta
        // kind === 'null'  → cancelación de fase (depthDb < 0): el EQ NO puede
        //                    rellenar un null; solo se informa (la solución es
        //                    física: altura de fuente/receptor o distancia)
        let processed = 0;
        for (const notch of groundEffect.notches) {
            if (processed >= 2) break;
            if (notch.freq >= 300 || Math.abs(notch.depthDb) <= 3) continue;

            if (notch.kind === 'peak') {
                // Corte proporcional a la altura del pico, máximo −6 dB
                const cutAmount = Math.max(-6, -notch.depthDb);
                points.push({
                    frequency: notch.freq,
                    gain: cutAmount,
                    filterType: 'Notch',
                    Q: 2.0,
                    reason: `Comb filtering suelo @ ${notch.freq.toFixed(0)}Hz (suma constructiva +${notch.depthDb.toFixed(1)}dB)`,
                    priority: 'Important'
                });
                recommendations.push(`* Notch @ ${notch.freq.toFixed(0)}Hz Q=2.0 ${cutAmount.toFixed(1)}dB (reflexión de suelo - peak)`);
            } else {
                recommendations.push(`(i) Cancelación por ground bounce @ ${notch.freq.toFixed(0)}Hz (${notch.depthDb.toFixed(1)}dB) - EQ no puede corregirla; ajustar altura de PA o posición`);
            }
            processed++;
        }
    }

    // --- ANALYSIS 5: FIELD TYPE (Direct vs Reverberant) ---

    const targetDistance = state.targetDistance || 20;
    const inReverberantField = targetDistance > criticalDistance;

    if (inReverberantField && rt60_1k > 1.0) {
        recommendations.push(`(i) Audiencia en campo reverberante (> ${criticalDistance.toFixed(1)}m Dc). EQ ayudara pero considere delay towers.`);
    }

    // --- CALCULATE FREQUENCY RESPONSE CURVE ---

    const frequencyResponse = EQ_BANDS.map(freq => {
        let totalGain = 0;

        // Sum all applicable filters at this frequency
        points.forEach(point => {
            if (point.filterType === 'Bell' || point.filterType === 'Notch') {
                // Bell/Notch filter response (always cuts, gain is negative)
                const Q = point.Q || 1.0;
                const fc = point.frequency;
                const x = freq / fc;
                const response = point.gain / (1 + Math.pow(Q * (x - 1/x), 2));
                totalGain += response;
            } else if (point.filterType === 'Low Shelf') {
                // Low Shelf: full cut below fc, no cut above fc*2, transition in between
                if (freq <= point.frequency) {
                    totalGain += point.gain; // Full cut
                } else if (freq < point.frequency * 2) {
                    // Linear transition from full cut to 0dB
                    const ratio = (freq - point.frequency) / point.frequency;
                    totalGain += point.gain * (1 - ratio);
                } // else: no effect above fc*2
            } else if (point.filterType === 'High Shelf') {
                // High Shelf: full cut above fc, no cut below fc/2, transition in between
                if (freq >= point.frequency) {
                    totalGain += point.gain; // Full cut
                } else if (freq > point.frequency / 2) {
                    // Linear transition from 0dB to full cut
                    const ratio = (freq - point.frequency / 2) / (point.frequency / 2);
                    totalGain += point.gain * ratio;
                } // else: no effect below fc/2
            } else if (point.filterType === 'HPF' && freq < point.frequency * 2) {
                // Approximate HPF slope (attenuation below cutoff)
                const octavesBelow = Math.log2(point.frequency / freq);
                if (octavesBelow > 0) {
                    totalGain -= Math.min(40, octavesBelow * (point.slope || 18));
                }
            }
        });

        return { freq, db: Math.min(0, totalGain) }; // Cap at 0dB (never boost)
    });

    // --- SEVERITY ASSESSMENT ---

    let severity: RoomEQCorrection['severity'] = 'Problemas Menores';
    const criticalFilters = points.filter(p => p.priority === 'Critical').length;
    const totalCutDB = points.reduce((sum, p) => sum + Math.abs(p.gain), 0);

    // Clasificación basada en RT60 (acústica estándar)
    if (rt60 >= 3.0) {
        severity = 'Catedral / Caverna (Ininteligible)';
        recommendations.unshift('(!) CRÍTICO: RT60 > 3.0s - Sala tipo catedral. Inteligibilidad prácticamente imposible. REQUIERE tratamiento acústico físico urgente.');
    } else if (rt60 >= 1.5 && rt60 < 3.0) {
        severity = 'Sala Muy Problemática';
        recommendations.unshift('(!) ADVERTENCIA: RT60 excesivo (1.5-2.5s). Esta sala requiere corrección extrema. Considere tratamiento acústico físico.');
    } else if (rt60 >= 0.9 && rt60 < 1.5) {
        severity = 'Sala Problemática';
        if (criticalFilters > 2 || totalCutDB > 15) {
            recommendations.unshift('ALERTA: Sala con reverberación alta (0.9-1.4s) y múltiples modos problemáticos. EQ ayudará pero no resolverá todo.');
        }
    } else if (rt60 >= 0.6 && rt60 < 0.9) {
        severity = 'Sala Aceptable (Viva)';
        if (criticalFilters === 0 && totalCutDB < 8) {
            recommendations.unshift('✓ Sala ligeramente viva pero manejable. Correcciones EQ menores.');
        }
    } else if (rt60 >= 0.3 && rt60 < 0.6) {
        severity = 'Sala Ideal / Controlada';
        recommendations.unshift('✓ EXCELENTE: RT60 en rango óptimo (0.3-0.5s). Sala con buen control acústico.');
    } else if (rt60 < 0.3) {
        severity = 'Sala "Muerta" (Anecoica)';
        if (rt60 < 0.2) {
            recommendations.unshift('(i) SALA EXTREMADAMENTE SECA: RT60 < 0.2s. Sonido sin vida natural. Considere agregar difusión controlada.');
        } else {
            recommendations.unshift('(i) Sala muy seca (0.2-0.3s). Audio limpio pero puede sonar "sin vida". Bueno para grabación/broadcast.');
        }
    }

    // Validación adicional por filtros críticos (override si hay problemas graves de modos)
    if (criticalFilters > 3 && rt60 < 1.5) {
        severity = 'Sala Problemática';
        recommendations.unshift('(!) ADVERTENCIA: Múltiples modos de sala críticos detectados. RT60 aceptable pero geometría problemática.');
    }

    // --- OVERALL STRATEGY ---

    let strategy = '';
    if (rt60_125 > rt60_4k) {
        strategy = 'Reducir acumulacion de graves y controlar reverberacion en medios para mejorar inteligibilidad.';
    } else if (rt60_4k > rt60_125) {
        strategy = 'Atenuar agudos reflectivos y suavizar respuesta en alta frecuencia.';
    } else {
        strategy = 'Corregir modos especificos y optimizar balance tonal general.';
    }

    // --- STI IMPROVEMENT (Theoretical) ---
    // NOTA TÉCNICA: El EQ NO reduce el RT60 real de la sala (eso requiere tratamiento acústico físico).
    // Lo que SÍ hace el EQ es mejorar la relación Direct/Reverberant (D/R) en frecuencias problemáticas,
    // lo cual mejora la inteligibilidad percibida. Modelamos esto como una mejora "efectiva" del STI.

    const stiBefore = calculateSTI(rt60_1k, 15); // Assume SNR=15dB
    // Estimación: Cortes EQ mejoran D/R ratio en ~2-3dB en frecuencias tratadas,
    // lo cual equivale aproximadamente a una mejora del 10-15% en STI efectivo
    const effectiveSNRImprovement = points.length > 0 ? Math.min(3, points.length * 0.5) : 0; // dB
    const stiAfter = calculateSTI(rt60_1k, 15 + effectiveSNRImprovement);
    const percentImprovement = ((stiAfter - stiBefore) / stiBefore) * 100;

    // Add final recommendations
    if (points.length > 5) {
        recommendations.push('(i) Multiples filtros pueden causar distorsion de fase. Aplicar con precaucion y verificar con mediciones.');
    }

    if (points.length === 0) {
        recommendations.push('(OK) Esta sala tiene buena acustica natural. No se requiere correccion EQ significativa.');
    }

    return {
        points,
        frequencyResponse,
        overallStrategy: strategy,
        severity,
        recommendations,
        stiImprovement: {
            before: stiBefore,
            after: stiAfter,
            percentImprovement: parseFloat(percentImprovement.toFixed(1))
        }
    };
};