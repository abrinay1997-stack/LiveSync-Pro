/**
 * COUPLING.TS - Frequency-Dependent Array Coupling Analysis
 *
 * Implementa suma vectorial compleja para calcular coupling gain real
 * en función de frecuencia y ángulo off-axis.
 *
 * Basado en:
 * - Harry Olson - Acoustical Engineering (1957)
 * - Christian Heil - WST Theory (L-Acoustics, 1992)
 * - Suma vectorial compleja de presiones acústicas
 */

import { SpeakerModel } from '../../types';

/**
 * Calcula el coupling gain dependiente de frecuencia para un line array.
 *
 * A bajas frecuencias (λ >> espaciado): Suma energética pura (20*log10(N))
 * A altas frecuencias (λ < espaciado): Suma vectorial con interferencia
 *
 * @param boxCount - Número de cajas en el array
 * @param splayAngles - String de ángulos separados por coma (ej: "2,3,4,2")
 * @param elementHeight - Altura de cada elemento en metros (ej: 0.3m)
 * @param observerAngleDeg - Ángulo vertical del oyente respecto al eje del array (grados)
 * @param frequency - Frecuencia de análisis en Hz
 * @param speedOfSound - Velocidad del sonido en m/s
 * @returns Coupling gain en dB (puede ser negativo si hay cancelación)
 */
export const calculateFrequencyDependentCoupling = (
    boxCount: number,
    splayAngles: string,
    elementHeight: number,
    observerAngleDeg: number,
    frequency: number,
    speedOfSound: number = 343
): number => {
    // 1. Calcular longitud de onda
    const wavelength = speedOfSound / frequency;

    // 2. Si λ >> espaciado: coupling perfecto (coherencia total)
    // Criterio: λ > 4 × altura_elemento
    if (wavelength > 4 * elementHeight) {
        // Suma energética pura (todas las fuentes en fase)
        return 20 * Math.log10(boxCount);
    }

    // 3. Si λ ≈ espaciado: usar directividad de line source (suma vectorial)
    const arrayLength = boxCount * elementHeight;
    const angleRad = (observerAngleDeg * Math.PI) / 180;

    // Modelo de Line Source de Olson (función sinc)
    // R(θ) = |sin(x)/x| donde x = (π × L / λ) × sin(θ)
    const x = (Math.PI * arrayLength / wavelength) * Math.sin(angleRad);

    // Función sinc (cardinal sine)
    let sinc: number;
    if (Math.abs(x) < 0.01) {
        // Límite cuando x → 0: sinc(0) = 1
        sinc = 1;
    } else {
        sinc = Math.sin(x) / x;
    }

    // 4. Coupling gain corregido
    // Ganancia teórica (suma energética)
    const energySum = 20 * Math.log10(boxCount);

    // Pérdida por directividad (interferencia)
    const directivityLoss = -20 * Math.log10(Math.max(Math.abs(sinc), 0.001));

    // Coupling real = Suma energética - Pérdida directiva
    return energySum - directivityLoss;
};

/**
 * Calcula el coupling gain para múltiples frecuencias.
 * Útil para generar curvas de respuesta en frecuencia.
 *
 * @returns Array de { freq: Hz, coupling: dB }
 */
export const calculateCouplingCurve = (
    boxCount: number,
    splayAngles: string,
    elementHeight: number,
    observerAngleDeg: number,
    speedOfSound: number = 343
): Array<{ freq: number; coupling: number }> => {
    // Frecuencias de análisis (octavas desde 125Hz hasta 16kHz)
    const frequencies = [125, 250, 500, 1000, 2000, 4000, 8000, 16000];

    return frequencies.map(freq => ({
        freq,
        coupling: calculateFrequencyDependentCoupling(
            boxCount,
            splayAngles,
            elementHeight,
            observerAngleDeg,
            freq,
            speedOfSound
        )
    }));
};

/**
 * Detecta la presencia de grating lobes (lóbulos espurios).
 *
 * Los grating lobes aparecen cuando el espaciado entre elementos
 * es mayor que λ/2, causando radiación en ángulos no deseados.
 *
 * @returns Objeto con análisis de grating lobes
 */
export const analyzeGratingLobes = (
    boxCount: number,
    elementHeight: number,
    splayAngles: string,
    speedOfSound: number = 343
): {
    hasGratingLobes: boolean;
    firstGratingLobeFreq: number;
    criticalFrequencies: number[];
    severity: 'none' | 'minor' | 'moderate' | 'severe';
    recommendation: string;
} => {
    // 1. Frecuencia donde aparece el primer grating lobe
    // f_grating = c / d (cuando d = λ)
    const firstGratingLobeFreq = speedOfSound / elementHeight;

    // 2. Verificar si está en rango audible (20Hz - 20kHz)
    const hasGratingLobes = firstGratingLobeFreq < 20000;

    // 3. Frecuencias críticas (donde hay riesgo de lobing)
    const criticalFrequencies: number[] = [];
    if (hasGratingLobes) {
        // Múltiplos de la frecuencia fundamental de grating
        for (let n = 1; n * firstGratingLobeFreq < 20000; n++) {
            criticalFrequencies.push(n * firstGratingLobeFreq);
        }
    }

    // 4. Evaluar severidad
    let severity: 'none' | 'minor' | 'moderate' | 'severe' = 'none';
    let recommendation = "Espaciado óptimo. No hay riesgo de grating lobes.";

    if (firstGratingLobeFreq < 4000) {
        severity = 'severe';
        recommendation = `CRÍTICO: Grating lobes aparecen a ${firstGratingLobeFreq.toFixed(0)}Hz. Reducir espaciado o usar elementos más pequeños.`;
    } else if (firstGratingLobeFreq < 8000) {
        severity = 'moderate';
        recommendation = `ADVERTENCIA: Grating lobes en ${firstGratingLobeFreq.toFixed(0)}Hz afectan presencia vocal. Considerar optimizar splay angles.`;
    } else if (firstGratingLobeFreq < 16000) {
        severity = 'minor';
        recommendation = `Grating lobes presentes en HF extremo (${firstGratingLobeFreq.toFixed(0)}Hz). Impacto menor en inteligibilidad.`;
    }

    // 5. Analizar progresión de splay angles
    if (splayAngles && splayAngles.trim().length > 0) {
        const angles = splayAngles.split(',').map(s => parseFloat(s.trim())).filter(n => !isNaN(n));
        const maxAngle = Math.max(...angles);

        // Si hay ángulos muy grandes, empeorar la evaluación
        if (maxAngle > 10 && severity === 'minor') {
            severity = 'moderate';
            recommendation += ` Ángulos de splay grandes (>${maxAngle.toFixed(1)}°) rompen coherencia WST.`;
        }
    }

    return {
        hasGratingLobes,
        firstGratingLobeFreq,
        criticalFrequencies: criticalFrequencies.slice(0, 3), // Limitar a 3 frecuencias
        severity,
        recommendation
    };
};

/**
 * Calcula el "coupling efficiency" - qué tan bien el array mantiene
 * su ganancia teórica a diferentes frecuencias.
 *
 * Efficiency = 100% significa que el coupling real = coupling teórico
 * Efficiency < 50% indica pérdida severa por interferencia
 *
 * @returns Porcentaje de eficiencia (0-100%)
 */
export const calculateCouplingEfficiency = (
    boxCount: number,
    splayAngles: string,
    elementHeight: number,
    observerAngleDeg: number,
    frequency: number,
    speedOfSound: number = 343
): number => {
    const theoreticalCoupling = 20 * Math.log10(boxCount);
    const actualCoupling = calculateFrequencyDependentCoupling(
        boxCount,
        splayAngles,
        elementHeight,
        observerAngleDeg,
        frequency,
        speedOfSound
    );

    // Eficiencia = (Coupling real / Coupling teórico) × 100%
    // Convertir de dB a ratio lineal para el cálculo
    const theoreticalRatio = Math.pow(10, theoreticalCoupling / 20);
    const actualRatio = Math.pow(10, actualCoupling / 20);

    const efficiency = (actualRatio / theoreticalRatio) * 100;

    // Limitar a 0-100%
    return Math.max(0, Math.min(100, efficiency));
};
