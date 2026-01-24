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

// ========================================================================
// BEAMFORMING 2D - MOTOR COMPLETO (Fase 1+2)
// ========================================================================

import type {
    ArrayElement,
    BeamformingPoint,
    BeamformingGrid,
    BeamformingPointResult,
    HeatmapData
} from '../../types';
import { calculateAtmosphericLossAtFrequency } from './atmospheric';

/**
 * Calcula la distancia euclidiana 3D entre dos puntos
 */
const calculateDistance3D = (p1: BeamformingPoint, p2: BeamformingPoint): number => {
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const dz = p2.z - p1.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
};

/**
 * Calcula el ángulo (azimuth, elevation) desde el elemento hacia el punto observador
 *
 * @returns { azimuth: grados horizontal, elevation: grados vertical }
 */
const calculateAngles = (
    elementPos: BeamformingPoint,
    observerPos: BeamformingPoint,
    elementSplayAngle: number
): { azimuth: number; elevation: number } => {
    const dx = observerPos.x - elementPos.x;
    const dy = observerPos.y - elementPos.y;
    const dz = observerPos.z - elementPos.z;

    // Ángulo horizontal (azimuth)
    const azimuth = Math.atan2(dx, dz) * (180 / Math.PI);

    // Ángulo vertical (elevation) considerando el splay del elemento
    const horizontalDist = Math.sqrt(dx * dx + dz * dz);
    const elevationRaw = Math.atan2(dy, horizontalDist) * (180 / Math.PI);
    const elevation = elevationRaw - elementSplayAngle; // Corregir por splay

    return { azimuth, elevation };
};

/**
 * Calcula la directividad de un elemento individual
 *
 * Modelo simplificado:
 * - Vertical: función sinc (line source)
 * - Horizontal: función cosine^n (waveguide)
 *
 * @returns Atenuación en dB (0 = on-axis, valores negativos = off-axis)
 */
const calculateElementDirectivity = (
    azimuth: number,
    elevation: number,
    verticalDispersion: number,
    horizontalDispersion: number
): number => {
    // Directividad vertical (modelo sinc simplificado)
    const verticalAngleNorm = Math.abs(elevation) / (verticalDispersion / 2);
    let verticalLoss = 0;
    if (verticalAngleNorm > 1) {
        // Fuera del lóbulo principal: roll-off rápido
        verticalLoss = -20 * Math.log10(Math.max(0.1, 1 / verticalAngleNorm));
    } else {
        // Dentro del lóbulo: cosine taper
        verticalLoss = -3 * (verticalAngleNorm * verticalAngleNorm); // -3dB en el borde
    }

    // Directividad horizontal (modelo cosine^n para waveguides)
    const horizontalAngleNorm = Math.abs(azimuth) / (horizontalDispersion / 2);
    let horizontalLoss = 0;
    if (horizontalAngleNorm > 1) {
        // Fuera del lóbulo principal
        horizontalLoss = -20 * Math.log10(Math.max(0.1, 1 / horizontalAngleNorm));
    } else {
        // Dentro del lóbulo: cosine taper
        horizontalLoss = -6 * (horizontalAngleNorm * horizontalAngleNorm); // -6dB en el borde
    }

    // Combinar pérdidas
    return verticalLoss + horizontalLoss;
};

/**
 * Calcula la presión acústica compleja de UN elemento en un punto observador
 *
 * P = (P₀/r) × D(θ,φ) × A(d,f) × G × e^(jωt + φ)
 * donde:
 *   - P₀ es la presión de referencia escalada por nominalSPL
 *   - D(θ,φ) es la directividad
 *   - A(d,f) es la atenuación atmosférica (ISO 9613-1)
 *   - G es la ganancia del elemento
 *
 * @returns { real, imag, magnitude, phase }
 */
export const calculateElementContribution = (
    element: ArrayElement,
    observerPoint: BeamformingPoint,
    frequency: number,
    temperature: number,      // Temperatura en °C
    humidity: number,         // Humedad relativa 0-100%
    altitude: number,         // Altitud en metros
    speedOfSound: number = 343
): { real: number; imag: number; magnitude: number; phase: number; distance: number } => {
    // 1. Distancia al observador
    const distance = calculateDistance3D(element.position, observerPoint);

    // 2. Ángulos hacia el observador
    const { azimuth, elevation } = calculateAngles(
        element.position,
        observerPoint,
        element.splayAngle
    );

    // 3. Directividad del elemento
    const directivityLoss = calculateElementDirectivity(
        azimuth,
        elevation,
        element.verticalDispersion,
        element.horizontalDispersion
    );
    const directivityGain = Math.pow(10, directivityLoss / 20); // dB -> lineal

    // 4. Presión base escalada por SPL nominal del elemento @ 1m
    // P_1m = 10^(nominalSPL / 20) (presión relativa a P_ref)
    const nominalPressure = Math.pow(10, element.nominalSPL / 20);

    // 5. Presión a distancia (inverse square law)
    const pressureBase = nominalPressure / Math.max(distance, 0.1);

    // DEBUG: Log para torres (delay > 0 indica torre)
    if (element.delay > 0 && Math.random() < 0.01) { // Log 1% de cálculos de torres
        const splAtDistance = element.nominalSPL - 20 * Math.log10(distance);
        console.log(`[Tower Debug] Element ${element.index}: ${element.model}, dist=${distance.toFixed(1)}m, nominalSPL=${element.nominalSPL}dB, splAtDist=${splAtDistance.toFixed(1)}dB`);
    }

    // 6. Atenuación atmosférica (ISO 9613-1)
    const airLoss = calculateAtmosphericLossAtFrequency(
        distance,
        temperature,
        humidity,
        altitude,
        frequency
    );
    const airAttenuation = Math.pow(10, -airLoss / 20); // dB -> lineal

    // 7. Ganancia del elemento (si existe)
    const gainFactor = Math.pow(10, element.gain / 20); // dB -> lineal

    // 8. Presión total con directividad, absorción atmosférica y ganancia
    const pressure = pressureBase * directivityGain * airAttenuation * gainFactor;

    // 9. Fase (distancia + delay electrónico)
    const timeDelay = (distance / speedOfSound) + (element.delay / 1000);
    const phaseShift = (2 * Math.PI * frequency * timeDelay) % (2 * Math.PI);

    // 10. Componentes complejas
    const real = pressure * Math.cos(phaseShift);
    const imag = pressure * Math.sin(phaseShift);

    return {
        real,
        imag,
        magnitude: pressure,
        phase: phaseShift * (180 / Math.PI), // Convertir a grados
        distance
    };
};

/**
 * Calcula la presión acústica total en un punto (suma vectorial compleja)
 *
 * P_total = Σ P_i × e^(jφ_i)
 *
 * @returns Resultado completo con magnitud, fase y contribuciones individuales
 */
export const calculateComplexPressureAtPoint = (
    elements: ArrayElement[],
    observerPoint: BeamformingPoint,
    frequency: number,
    temperature: number,
    humidity: number,
    altitude: number,
    speedOfSound: number = 343
): BeamformingPointResult => {
    let realSum = 0;
    let imagSum = 0;

    const contributors = elements.map((element) => {
        const contrib = calculateElementContribution(
            element,
            observerPoint,
            frequency,
            temperature,
            humidity,
            altitude,
            speedOfSound
        );

        realSum += contrib.real;
        imagSum += contrib.imag;

        return {
            elementIndex: element.index,
            pressure: contrib.magnitude,
            phase: contrib.phase,
            distance: contrib.distance
        };
    });

    // Magnitud total (coherente)
    const magnitude = Math.sqrt(realSum * realSum + imagSum * imagSum);

    // Fase resultante
    const phase = Math.atan2(imagSum, realSum) * (180 / Math.PI);

    // Convertir magnitud a SPL
    // SPL = 20 * log10(P_total)
    // donde P_total ya está escalada con los SPL nominales de cada elemento
    const spl = 20 * Math.log10(Math.max(magnitude, 1e-10));

    // DEBUG LOG: Ver contribución de cada tipo de elemento
    if (Math.random() < 0.001) { // Log 0.1% de los puntos para no saturar consola
        const paElements = contributors.filter(c => c.elementIndex < 20); // Asume primeros 20 son PA
        const delayElements = contributors.filter(c => c.elementIndex >= 20);
        console.log(`[Beamforming Debug] Point (${observerPoint.x.toFixed(1)}, ${observerPoint.z.toFixed(1)}m):`, {
            totalSPL: spl.toFixed(1) + 'dB',
            pa: paElements.length,
            delays: delayElements.length,
            magnitude: magnitude.toFixed(6)
        });
    }

    return {
        position: observerPoint,
        spl,
        phase,
        magnitude,
        contributors
    };
};

/**
 * Genera un grid de puntos para análisis de cobertura
 *
 * @param resolution - 'low' (25x25), 'medium' (50x50), 'high' (75x75), 'ultra' (100x100)
 */
export const generateBeamformingGrid = (
    zMin: number,      // Distancia mínima (ej: 5m desde el escenario)
    zMax: number,      // Distancia máxima (ej: 100m)
    xMin: number,      // Izquierda (ej: -20m)
    xMax: number,      // Derecha (ej: +20m)
    yMin: number,      // Altura mínima (ej: 0m suelo)
    yMax: number,      // Altura máxima (ej: 10m)
    resolution: 'low' | 'medium' | 'high' | 'ultra' = 'medium'
): BeamformingGrid => {
    const resolutionMap = {
        low: 25,
        medium: 50,
        high: 75,
        ultra: 100
    };

    const res = resolutionMap[resolution];

    return {
        xMin,
        xMax,
        yMin,
        yMax,
        zMin,
        zMax,
        xResolution: res,
        yResolution: res,
        zResolution: 1 // 2D (solo un plano Z)
    };
};

/**
 * Calcula el heatmap completo para una frecuencia
 *
 * Esta es la función principal del motor de beamforming.
 * Cada elemento ya tiene su nominalSPL incluido, por lo que el SPL
 * resultante es absoluto y refleja la suma coherente de todos los elementos.
 *
 * @returns HeatmapData con matriz SPL completa
 */
export const calculateHeatmap = (
    elements: ArrayElement[],
    grid: BeamformingGrid,
    frequency: number,
    targetSPL: number,
    temperature: number,
    humidity: number,
    altitude: number,
    speedOfSound: number = 343
): HeatmapData => {
    const startTime = performance.now();

    const points: BeamformingPointResult[] = [];
    const splMatrix: number[][] = [];

    // Generar puntos del grid (HORIZONTAL PLANE - vista de arriba)
    // Eje X del canvas = Z (distancia desde escenario)
    // Eje Y del canvas = X (ancho del escenario)
    // Y fijo = 1.7m (ear level de audiencia)
    const zStep = (grid.zMax - grid.zMin) / (grid.xResolution - 1);
    const xStep = (grid.xMax - grid.xMin) / (grid.yResolution - 1);
    const yValue = 1.7; // Altura fija a nivel de oído

    let minSPL = Infinity;
    let maxSPL = -Infinity;
    let sumSPL = 0;
    let pointsAboveTarget = 0;

    // Iterar sobre Z (distancia) y X (ancho)
    for (let iz = 0; iz < grid.xResolution; iz++) {
        const xRow: number[] = [];

        for (let ix = 0; ix < grid.yResolution; ix++) {
            const z = grid.zMin + iz * zStep;  // Distancia
            const x = grid.xMin + ix * xStep;  // Ancho

            const observerPoint: BeamformingPoint = { x, y: yValue, z };

            // Calcular presión compleja en este punto (con absorción atmosférica)
            // El SPL resultante es absoluto (ya incluye nominalSPL de cada elemento)
            const result = calculateComplexPressureAtPoint(
                elements,
                observerPoint,
                frequency,
                temperature,
                humidity,
                altitude,
                speedOfSound
            );

            const spl = result.spl;
            points.push(result);
            xRow.push(spl);

            // Estadísticas
            minSPL = Math.min(minSPL, spl);
            maxSPL = Math.max(maxSPL, spl);
            sumSPL += spl;

            if (spl >= targetSPL - 6) {
                pointsAboveTarget++;
            }
        }

        splMatrix.push(xRow);
    }

    const totalPoints = grid.xResolution * grid.yResolution;
    const avgSPL = sumSPL / totalPoints;
    const coverage6dB = (pointsAboveTarget / totalPoints) * 100;

    const computeTime = performance.now() - startTime;

    console.log(`[Beamforming] Computed ${totalPoints} points @ ${frequency}Hz in ${computeTime.toFixed(1)}ms`);

    return {
        frequency,
        grid,
        points,
        splMatrix,
        minSPL,
        maxSPL,
        avgSPL,
        coverage6dB
    };
};
