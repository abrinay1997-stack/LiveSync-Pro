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
 * - ISO 9613-1 (Atmospheric absorption)
 * - Schultz (1972) - Crowd attenuation model
 *
 * MEJORAS v2.0:
 * - A1: Directividad 3D dependiente de frecuencia
 * - A2: Atenuación por audiencia (crowd attenuation)
 * - A3: Reflexiones de primer orden (suelo)
 */

import { SpeakerModel } from '../../types';

// ============================================================================
// A2: CROWD ATTENUATION MODEL (Schultz 1972 / ISO 9613-2)
// ============================================================================

/**
 * Calcula la atenuación por audiencia (crowd attenuation)
 * Basado en Schultz (1972) y refinado por ISO 9613-2 Annex A
 *
 * La audiencia actúa como un absorber distribuido, especialmente en HF
 *
 * @param distance - Distancia que atraviesa sobre la audiencia (m)
 * @param frequency - Frecuencia en Hz
 * @param crowdDensity - Densidad de personas (personas/m², típico 1-4)
 * @returns Atenuación en dB
 */
export const calculateCrowdAttenuation = (
    distance: number,
    frequency: number,
    crowdDensity: number = 2.0 // personas/m² (típico para concierto)
): number => {
    if (distance <= 0 || crowdDensity <= 0) return 0;

    // Coeficiente de atenuación base (dB/m) según Schultz
    // Aumenta con la frecuencia (HF se absorbe más)
    let attenuationCoeff: number;

    if (frequency < 500) {
        attenuationCoeff = 0.01 * crowdDensity; // ~0.02 dB/m @ 250Hz
    } else if (frequency < 1000) {
        attenuationCoeff = 0.02 * crowdDensity; // ~0.04 dB/m @ 500Hz
    } else if (frequency < 2000) {
        attenuationCoeff = 0.04 * crowdDensity; // ~0.08 dB/m @ 1kHz
    } else if (frequency < 4000) {
        attenuationCoeff = 0.06 * crowdDensity; // ~0.12 dB/m @ 2kHz
    } else if (frequency < 8000) {
        attenuationCoeff = 0.10 * crowdDensity; // ~0.20 dB/m @ 4kHz
    } else {
        attenuationCoeff = 0.15 * crowdDensity; // ~0.30 dB/m @ 8kHz+
    }

    // Atenuación total (limitada a 20dB máximo para evitar valores extremos)
    return Math.min(attenuationCoeff * distance, 20);
};

// ============================================================================
// A3: GROUND REFLECTION MODEL (Image Source Method)
// ============================================================================

/**
 * Calcula la contribución de la reflexión del suelo usando el método de fuente imagen
 *
 * El suelo actúa como espejo acústico, creando una fuente virtual debajo del suelo.
 * Esto puede causar comb filtering dependiendo de la diferencia de camino.
 *
 * @param sourceHeight - Altura de la fuente (m)
 * @param receiverHeight - Altura del receptor (m) - típico 1.7m (ear level)
 * @param horizontalDistance - Distancia horizontal fuente-receptor (m)
 * @param frequency - Frecuencia en Hz
 * @param groundAbsorption - Coeficiente de absorción del suelo (0-1, 0=reflectivo, 1=absorbente)
 * @param speedOfSound - Velocidad del sonido (m/s)
 * @returns { magnitude: factor de atenuación/amplificación, phase: fase adicional en radianes }
 */
export const calculateGroundReflection = (
    sourceHeight: number,
    receiverHeight: number,
    horizontalDistance: number,
    frequency: number,
    groundAbsorption: number = 0.1, // Concreto/asfalto típico
    speedOfSound: number = 343
): { magnitude: number; phase: number } => {
    // Altura de la fuente imagen (debajo del suelo)
    const imageSourceHeight = -sourceHeight;

    // Distancia directa
    const directDistance = Math.sqrt(
        horizontalDistance * horizontalDistance +
        Math.pow(sourceHeight - receiverHeight, 2)
    );

    // Distancia reflejada (desde fuente imagen)
    const reflectedDistance = Math.sqrt(
        horizontalDistance * horizontalDistance +
        Math.pow(imageSourceHeight - receiverHeight, 2)
    );

    // Diferencia de camino
    const pathDifference = reflectedDistance - directDistance;

    // Coeficiente de reflexión del suelo
    // R = (1 - absorción) con inversión de fase para superficies duras
    const reflectionCoeff = (1 - groundAbsorption) * 0.9; // Factor 0.9 por pérdidas

    // Fase de la reflexión (diferencia de camino + inversión por reflexión)
    const wavelength = speedOfSound / frequency;
    const phaseShift = (2 * Math.PI * pathDifference / wavelength) + Math.PI; // +π por inversión

    // Factor de atenuación por distancia adicional
    const distanceRatio = directDistance / Math.max(reflectedDistance, 0.1);

    // Magnitud de la reflexión relativa al directo
    const magnitude = reflectionCoeff * distanceRatio;

    return {
        magnitude,
        phase: phaseShift % (2 * Math.PI)
    };
};

// ============================================================================
// A1: FREQUENCY-DEPENDENT DIRECTIVITY MODEL
// ============================================================================

/**
 * Calcula la directividad dependiente de frecuencia
 *
 * A bajas frecuencias: directividad más amplia (casi omnidireccional)
 * A altas frecuencias: directividad más estrecha (beaming)
 *
 * Basado en el modelo de pistón circular/rectangular
 *
 * @param azimuth - Ángulo horizontal (grados)
 * @param elevation - Ángulo vertical (grados)
 * @param nominalVerticalDispersion - Dispersión vertical nominal (grados) @ 1-2kHz
 * @param nominalHorizontalDispersion - Dispersión horizontal nominal (grados) @ 1-2kHz
 * @param frequency - Frecuencia en Hz
 * @returns Atenuación en dB (0 = on-axis, negativo = off-axis)
 */
export const calculateFrequencyDependentDirectivity = (
    azimuth: number,
    elevation: number,
    nominalVerticalDispersion: number,
    nominalHorizontalDispersion: number,
    frequency: number
): number => {
    // Frecuencia de referencia para dispersión nominal
    const refFrequency = 2000; // Hz

    // Factor de escala de frecuencia (beaming effect)
    // A frecuencias más altas, el patrón se estrecha
    // A frecuencias más bajas, el patrón se ensancha
    const freqRatio = frequency / refFrequency;

    // Dispersión efectiva (se estrecha con frecuencia)
    // Modelo: dispersión ∝ 1/sqrt(f) para pistón
    const verticalDispersion = nominalVerticalDispersion / Math.sqrt(Math.max(freqRatio, 0.25));
    const horizontalDispersion = nominalHorizontalDispersion / Math.sqrt(Math.max(freqRatio, 0.25));

    // Limitar dispersión mínima y máxima
    const effectiveVertical = Math.max(5, Math.min(verticalDispersion, 180));
    const effectiveHorizontal = Math.max(10, Math.min(horizontalDispersion, 180));

    // Directividad vertical: taper cuadrático dentro del lóbulo (0 → −3 dB en el
    // borde) y roll-off logarítmico continuo fuera (−3 dB − pendiente·log10(norm)).
    // El roll-off se endurece ligeramente con la frecuencia (beaming).
    const verticalAngleNorm = Math.abs(elevation) / (effectiveVertical / 2);
    let verticalLoss = 0;
    if (verticalAngleNorm > 1) {
        const rolloffFactor = 1 + (freqRatio - 1) * 0.15;
        verticalLoss = -3 - 12 * rolloffFactor * Math.log10(verticalAngleNorm);
    } else {
        verticalLoss = -3 * Math.pow(verticalAngleNorm, 2);
    }

    // Directividad horizontal: mismo modelo con borde de lóbulo en −6 dB
    const horizontalAngleNorm = Math.abs(azimuth) / (effectiveHorizontal / 2);
    let horizontalLoss = 0;
    if (horizontalAngleNorm > 1) {
        const rolloffFactor = 1 + (freqRatio - 1) * 0.1;
        horizontalLoss = -6 - 12 * rolloffFactor * Math.log10(horizontalAngleNorm);
    } else {
        horizontalLoss = -6 * Math.pow(horizontalAngleNorm, 2);
    }

    // Piso de atenuación: fuera del patrón nunca hay ganancia, y el rechazo
    // real de una caja se agota en torno a −30 dB (difracción/leakage).
    return Math.max(-30, Math.min(0, verticalLoss + horizontalLoss));
};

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

    // 3. Factor de array de una línea CURVADA por el splay real (F4.4).
    // Antes se usaba el sinc de una línea RECTA (ignorando splayAngles, que se
    // aceptaba y nunca se usaba) con nulos profundos que hacían el "SPL máximo"
    // inestable (±decenas de dB con 0.5° de cambio). Ahora:
    //  - se colocan las N cajas con su ángulo de splay acumulado (J-shape),
    //  - se suma la contribución compleja de cada caja en el ángulo del oyente,
    //  - se promedia en 1/3 de octava para eliminar los nulos numéricos.
    const angles = splayAngles
        ? splayAngles.split(',').map(s => parseFloat(s.trim())).filter(n => !isNaN(n))
        : [];

    // Posiciones de las cajas a lo largo del array curvado
    const positions: { z: number; y: number }[] = [];
    let z = 0, y = 0, cumAngle = 0;
    for (let i = 0; i < boxCount; i++) {
        positions.push({ z, y });
        cumAngle += angles[i] || 0;
        const a = (cumAngle * Math.PI) / 180;
        z -= elementHeight * Math.cos(a); // apilado hacia abajo
        y += elementHeight * Math.sin(a); // curvatura hacia adelante
    }

    const observerRad = (observerAngleDeg * Math.PI) / 180;
    // Promediado en 1/3 de octava (±1/6 de octava) para suavizar nulos
    const subFreqs = [frequency / Math.pow(2, 1 / 6), frequency, frequency * Math.pow(2, 1 / 6)];
    let afSum = 0;
    for (const f of subFreqs) {
        const k = (2 * Math.PI * f) / speedOfSound;
        let re = 0, im = 0;
        for (const p of positions) {
            const phase = k * (p.z * Math.sin(observerRad) + p.y * Math.cos(observerRad));
            re += Math.cos(phase);
            im += Math.sin(phase);
        }
        afSum += Math.sqrt(re * re + im * im); // |factor de array|, on-axis recto = N
    }
    const arrayFactor = afSum / subFreqs.length;

    // Coupling = ganancia del factor de array (on-axis coherente = 20·log10(N))
    return 20 * Math.log10(Math.max(arrayFactor, 0.001));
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
    // Convención de ejes: x = ancho, y = profundidad, z = altura
    const dx = observerPos.x - elementPos.x;
    const dy = observerPos.y - elementPos.y;
    const dz = observerPos.z - elementPos.z;

    // Ángulo horizontal (azimuth) en el plano ancho-profundidad
    const azimuth = Math.atan2(dx, dy) * (180 / Math.PI);

    // Ángulo vertical (elevation) relativo al EJE del elemento.
    //
    // Convención del motor (index.ts buildArrayElements, coupling.ts
    // calculateFrequencyDependentCoupling y Visualizer3D): splay POSITIVO =
    // caja inclinada HACIA ABAJO (la J del array se curva hacia el público).
    // elevationRaw es positiva cuando el oyente está POR ENCIMA de la caja, así
    // que el eje de una caja con splay s (grados hacia abajo) está en
    // elevationRaw = −s. El ángulo fuera de eje es, por tanto:
    //     θ_off = elevationRaw − (−s) = elevationRaw + s
    // (geometría de rotación de eje; ver p. ej. Ureda, "Analysis of Loudspeaker
    // Line Arrays", JAES 52(5), 2004, §2 — el eje de cada elemento está girado
    // por su ángulo acumulado). Antes se restaba el splay (auditoría 2026-10,
    // CRÍTICO coupling.ts:457): una caja apuntada 10° abajo daba −13.4 dB a un
    // oyente sobre su propio eje y 0 dB a uno 10° por encima.
    //
    // Ángulo de sitio: el modelo de datos (AppState.splayAngles) guarda N
    // ángulos para N cajas; splays[0] es el ángulo bumper→caja 1 (ver
    // SplayEditor/App.tsx, que exigen N valores), es decir, actúa como ángulo
    // de sitio del array. No existe un campo de sitio separado.
    const horizontalDist = Math.sqrt(dx * dx + dy * dy);
    const elevationRaw = Math.atan2(dz, horizontalDist) * (180 / Math.PI);
    const elevation = elevationRaw + elementSplayAngle;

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
    // Directividad vertical: taper cuadrático (0 → −3 dB en el borde del lóbulo)
    // y roll-off logarítmico continuo fuera del lóbulo.
    const verticalAngleNorm = Math.abs(elevation) / (verticalDispersion / 2);
    let verticalLoss = 0;
    if (verticalAngleNorm > 1) {
        verticalLoss = -3 - 20 * Math.log10(verticalAngleNorm);
    } else {
        verticalLoss = -3 * (verticalAngleNorm * verticalAngleNorm);
    }

    // Directividad horizontal: borde de lóbulo en −6 dB, mismo roll-off
    const horizontalAngleNorm = Math.abs(azimuth) / (horizontalDispersion / 2);
    let horizontalLoss = 0;
    if (horizontalAngleNorm > 1) {
        horizontalLoss = -6 - 20 * Math.log10(horizontalAngleNorm);
    } else {
        horizontalLoss = -6 * (horizontalAngleNorm * horizontalAngleNorm);
    }

    // Nunca ganancia fuera de eje; rechazo máximo realista ~−30 dB
    return Math.max(-30, Math.min(0, verticalLoss + horizontalLoss));
};

/**
 * Calcula la presión acústica compleja de UN elemento en un punto observador
 *
 * P = (P₀/r) × D(θ,φ,f) × A(d,f) × C(d,f) × G × e^(jωt + φ)
 * donde:
 *   - P₀ es la presión de referencia escalada por nominalSPL
 *   - D(θ,φ,f) es la directividad DEPENDIENTE DE FRECUENCIA (A1)
 *   - A(d,f) es la atenuación atmosférica (ISO 9613-1)
 *   - C(d,f) es la atenuación por audiencia (A2 - crowd attenuation)
 *   - G es la ganancia del elemento
 *
 * MEJORAS v2.0: A1 (directividad por frecuencia), A2 (crowd attenuation)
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
    speedOfSound: number = 343,
    crowdDensity: number = 2.0 // A2: Densidad de audiencia (personas/m²)
): { real: number; imag: number; magnitude: number; phase: number; distance: number } => {
    // 1. Distancia al observador
    const distance = calculateDistance3D(element.position, observerPoint);

    // 2. Ángulos hacia el observador
    const { azimuth, elevation } = calculateAngles(
        element.position,
        observerPoint,
        element.splayAngle
    );

    // 3. [A1] Directividad DEPENDIENTE DE FRECUENCIA
    const directivityLoss = calculateFrequencyDependentDirectivity(
        azimuth,
        elevation,
        element.verticalDispersion,
        element.horizontalDispersion,
        frequency
    );
    const directivityGain = Math.pow(10, directivityLoss / 20); // dB -> lineal

    // 4. Presión base escalada por SPL nominal del elemento @ 1m
    // P_1m = 10^(nominalSPL / 20) (presión relativa a P_ref)
    const nominalPressure = Math.pow(10, element.nominalSPL / 20);

    // 5. Presión a distancia (inverse square law)
    const pressureBase = nominalPressure / Math.max(distance, 0.1);

    // 6. Atenuación atmosférica (ISO 9613-1)
    const airLoss = calculateAtmosphericLossAtFrequency(
        distance,
        temperature,
        humidity,
        altitude,
        frequency
    );
    const airAttenuation = Math.pow(10, -airLoss / 20); // dB -> lineal

    // 7. [A2] Atenuación por audiencia (crowd attenuation) - CONSERVADOR
    // Solo aplicar atenuación muy conservadora para evitar penalizar excesivamente al PA
    // La audiencia solo atenúa el sonido que pasa SOBRE ella (no el sonido directo elevado)
    let crowdAttenuation = 1.0;

    // Solo aplicar si:
    // - El observador está a nivel de audiencia (altura z < 2m)
    // - La fuente está relativamente baja (torres de delay) O muy lejos
    // - Hay suficiente distancia horizontal
    const horizontalDist = Math.sqrt(
        Math.pow(observerPoint.x - element.position.x, 2) +
        Math.pow(observerPoint.y - element.position.y, 2)
    );

    // Solo aplicar para torres de delay (element.delay > 0) que están a nivel del público
    // El PA principal está elevado y su sonido pasa por encima de la audiencia
    if (observerPoint.z < 2.0 && element.delay > 0 && element.position.z < 5 && horizontalDist > 10 && crowdDensity > 0) {
        // Atenuación muy conservadora (50% de lo calculado)
        const crowdDistance = Math.max(0, horizontalDist - 10);
        const crowdLoss = calculateCrowdAttenuation(crowdDistance, frequency, crowdDensity) * 0.5;
        crowdAttenuation = Math.pow(10, -crowdLoss / 20);
    }

    // 8. Ganancia del elemento (si existe)
    const gainFactor = Math.pow(10, element.gain / 20); // dB -> lineal

    // 9. Presión total con todas las atenuaciones
    const pressure = pressureBase * directivityGain * airAttenuation * crowdAttenuation * gainFactor;

    // 10. Fase (distancia + delay electrónico)
    const timeDelay = (distance / speedOfSound) + (element.delay / 1000);
    const phaseShift = (2 * Math.PI * frequency * timeDelay) % (2 * Math.PI);

    // 11. Componentes complejas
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
 * P_total = Σ P_i × e^(jφ_i) + Σ P_reflected_i × e^(jφ_reflected_i)
 *
 * MEJORAS v2.0:
 * - A3: Incluye reflexiones de primer orden del suelo (DESHABILITADO por defecto)
 *
 * NOTA: La reflexión de suelo está deshabilitada por defecto porque el modelo
 * simplificado puede causar interferencia destructiva irreal. Habilitar solo
 * para análisis específicos de comb filtering.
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
    speedOfSound: number = 343,
    includeGroundReflection: boolean = false, // A3: DESHABILITADO por defecto (causa interferencia)
    groundAbsorption: number = 0.3 // Aumentado para reducir reflexión si se habilita
): BeamformingPointResult => {
    let realSum = 0;
    let imagSum = 0;

    const contributors = elements.map((element) => {
        // Contribución directa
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

        // [A3] Contribución de reflexión del suelo
        if (includeGroundReflection && element.position.y > 0.5) {
            const horizontalDist = Math.sqrt(
                Math.pow(observerPoint.x - element.position.x, 2) +
                Math.pow(observerPoint.z - element.position.z, 2)
            );

            // Solo calcular reflexión si hay distancia horizontal significativa
            if (horizontalDist > 1) {
                const reflection = calculateGroundReflection(
                    element.position.y,
                    observerPoint.y,
                    horizontalDist,
                    frequency,
                    groundAbsorption,
                    speedOfSound
                );

                // Añadir contribución reflejada (escalada por magnitud de reflexión)
                const reflectedMag = contrib.magnitude * reflection.magnitude;
                const reflectedPhase = (contrib.phase * Math.PI / 180) + reflection.phase;

                realSum += reflectedMag * Math.cos(reflectedPhase);
                imagSum += reflectedMag * Math.sin(reflectedPhase);
            }
        }

        return {
            elementIndex: element.index,
            pressure: contrib.magnitude,
            phase: contrib.phase,
            distance: contrib.distance
        };
    });

    // Magnitud total (coherente con reflexiones)
    const magnitude = Math.sqrt(realSum * realSum + imagSum * imagSum);

    // Fase resultante
    const phase = Math.atan2(imagSum, realSum) * (180 / Math.PI);

    // Convertir magnitud a SPL
    // SPL = 20 * log10(P_total)
    const spl = 20 * Math.log10(Math.max(magnitude, 1e-10));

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
    // grid.zMin/zMax almacenan el rango de PROFUNDIDAD del plano analizado;
    // grid.xMin/xMax el ancho. La altura del plano es fija (oído: 1.7 m).
    // Convención de posiciones: {x: ancho, y: profundidad, z: altura}.
    const zStep = (grid.zMax - grid.zMin) / (grid.xResolution - 1);
    const xStep = (grid.xMax - grid.xMin) / (grid.yResolution - 1);
    const earHeight = 1.7; // Altura fija a nivel de oído

    let minSPL = Infinity;
    let maxSPL = -Infinity;
    let sumSPL = 0;
    let pointsAboveTarget = 0;

    // Iterar sobre Z (distancia) y X (ancho)
    for (let iz = 0; iz < grid.xResolution; iz++) {
        const xRow: number[] = [];

        for (let ix = 0; ix < grid.yResolution; ix++) {
            const depth = grid.zMin + iz * zStep;  // Distancia desde el escenario
            const x = grid.xMin + ix * xStep;      // Ancho

            const observerPoint: BeamformingPoint = { x, y: depth, z: earHeight };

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
            // Acumular POTENCIA para el promedio energético (C4), no dB aritmético
            sumSPL += Math.pow(10, spl / 10);

            if (spl >= targetSPL - 6) {
                pointsAboveTarget++;
            }
        }

        splMatrix.push(xRow);
    }

    const totalPoints = grid.xResolution * grid.yResolution;
    // Promedio ENERGÉTICO: 10·log10(mean(10^(spl/10))). La media aritmética de
    // dB sesgaba −3.8 a −12 dB (auditoría C4).
    const avgSPL = 10 * Math.log10(sumSPL / totalPoints);
    const coverage6dB = (pointsAboveTarget / totalPoints) * 100;

    const computeTime = performance.now() - startTime;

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
