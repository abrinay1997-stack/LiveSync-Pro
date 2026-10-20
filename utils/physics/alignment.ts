import { AppState, DriftAnalysis, PhaseAlignmentResult, SubMainAlignment } from '../../types';
// Imports directos (no desde el índice '../physics'): el índice re-exporta este
// módulo y la dependencia circular dejaba undefined los exports nuevos al
// cargar alignment.ts antes que el índice.
import { attenuationCoefficient, effectiveSoundSpeed, stageWindVector, travelTimeMs, WindVector } from './atmospheric';
import { getFilterRelativePhaseDeg, getFilterGroupDelayMs, filterRequiresPolarityInversion } from './crossoverFilters';
import { calculatePhysics, coherentSummationGainDb } from './helpers';
import { calculateTowerDelayMs } from './delays';
import { toMeters } from './units';
import { buildSystemSources, sourceLevelAtPoint, DEFAULT_CREST_FACTOR_DB } from './splEngine';
import type { SplEnv, SystemSource } from './splEngine';
import { SUB_ARRAY_SPACING_M } from './subwoofer/subArrayLayout';

// --- Temporal Drift Calculation (Time Alignment Stability) ---
export const calculateTemporalDrift = (
  currentPhysics: { speedOfSound: number, tempK: number, pressure: number },
  state: AppState,
  towers: AppState['towers']
): DriftAnalysis | null => {
  if (state.showtimeTemperature === state.temperature) return null;

  const altM = toMeters(state.altitude, state.altitudeUnit);
  // Uses calculatePhysics from parent to simulate showtime conditions
  const showPhysics = calculatePhysics(state.showtimeTemperature, state.humidity, altM, state.windSpeed, state.windDirection, state.venueType);
  // Viento por trayecto (c_eff = c + v·û, nulo en interior), el mismo en prueba y
  // show: el drift que se informa es el térmico.
  const wind = stageWindVector(state);

  const refDist = 100;
  const lossCheck = attenuationCoefficient(currentPhysics.pressure, currentPhysics.tempK, state.humidity, 12000) * refDist;
  const lossShow = attenuationCoefficient(showPhysics.pressure, showPhysics.tempK, state.humidity, 12000) * refDist;
  
  const tonalDrift = lossShow - lossCheck; 

  const driftData: DriftAnalysis = {
    soundSpeedCheck: currentPhysics.speedOfSound,
    soundSpeedShow: showPhysics.speedOfSound,
    deltaSpeed: showPhysics.speedOfSound - currentPhysics.speedOfSound,
    critical: false,
    tonalDrift,
    towers: []
  };

  let maxDrift = 0;

  towers.forEach(t => {
    const horizontalDistM = toMeters(t.distance, t.distanceUnit);
    const heightM = t.height || 0;
    const slantDistM = Math.sqrt(Math.pow(horizontalDistM, 2) + Math.pow(heightM, 2));

    // Trayecto desde la línea de escenario (0, 0, 0) a la torre (0, d, h).
    const origin = { x: 0, y: 0, z: 0 };
    const towerPos = { x: 0, y: horizontalDistM, z: heightM };
    const timeCheck = slantDistM > 0 ? travelTimeMs(currentPhysics.speedOfSound, wind, origin, towerPos) : 0;
    const timeShow = slantDistM > 0 ? travelTimeMs(showPhysics.speedOfSound, wind, origin, towerPos) : 0;
    const drift = timeShow - timeCheck; 
    
    if (Math.abs(drift) > maxDrift) maxDrift = Math.abs(drift);

    driftData.towers.push({
      id: t.id,
      originalDelay: timeCheck + (state.precedenceMs || 0),
      driftMs: drift,
      newDelayRequired: timeShow + (state.precedenceMs || 0)
    });
  });

  driftData.critical = maxDrift > 0.5;

  return driftData;
};

/** Normaliza un ángulo en grados a [0, 360). */
const normalizePhaseDeg = (deg: number): number => ((deg % 360) + 360) % 360;

// --- EXPERT LEVEL: Complex Phase Alignment (Crossover) ---
/**
 * Fase y suma sub/main en fc para una DIFERENCIA DE CAMINO dada.
 * @param subDistance diferencia de camino |P_main − L| − |P_sub − L| en metros
 *   (positiva = el sub está más cerca del oyente y llega antes). Desde la
 *   auditoría 2026-10 el motor la obtiene con calculateSubMainAlignment (geometría
 *   real en un punto de referencia), ya no del offset horizontal `subDistance`.
 */
export const calculateComplexAlignment = (
  subDistance: number,
  crossoverFreq: number,
  speedOfSound: number,
  filterType: string = 'LR24'
): PhaseAlignmentResult => {
  // Early return only if crossover frequency is invalid
  if (crossoverFreq === 0) {
      return {
        phaseDelta: 0,
        timeOffset: 0,
        summationDB: 6,
        polarityInvert: false,
        filterGroupDelay: 0,
        recommendedSubDelay: 0,
        recommendedPolarity: 'normal'
      };
  }

  const wavelength = speedOfSound / crossoverFreq;
  const timeFlight = (subDistance / speedOfSound) * 1000; // ms
  const physicalPhaseDeg = (subDistance / wavelength) * 360;

  // Fase relativa LP−HP en fc desde la fuente única de verdad (crossoverFilters.ts)
  const filterPhaseDeg = getFilterRelativePhaseDeg(filterType);
  // Group delay informativo (NO se suma a la alineación: LP y HP comparten
  // group delay similar en fc, no hay nada que compensar entre ramas)
  const groupDelayMs = getFilterGroupDelayMs(filterType, crossoverFreq);

  // Handle perfect alignment case (zero distance)
  if (subDistance === 0) {
      const needsInversion = filterRequiresPolarityInversion(filterType);
      return {
        phaseDelta: filterPhaseDeg % 360,
        timeOffset: 0,
        summationDB: 6, // Perfect coherent summation (physical), filter phase may affect at crossover
        polarityInvert: needsInversion,
        filterGroupDelay: parseFloat(groupDelayMs.toFixed(2)),
        // Sin offset físico no hay delay que compensar. El group delay del LP
        // NO se suma: la rama HP del main tiene un group delay similar en fc.
        recommendedSubDelay: 0,
        recommendedPolarity: needsInversion ? 'inverted' : 'normal'
      };
  }

  // Include BOTH physical phase AND filter phase in coherent summation
  // This is critical for accurate sub/main alignment predictions.
  // Normalizada a [0, 360): con diferencia de camino negativa (el main llega
  // antes que el sub) el % de JS devolvía fases negativas.
  const totalRelativePhase = normalizePhaseDeg(physicalPhaseDeg + filterPhaseDeg);

  // G = 10·log10(2 + 2·cos φ) (dos fuentes iguales; Kinsler §1.10), fuente única
  // en helpers.coherentSummationGainDb, con suelo de −40 dB en contrafase.
  const deltaRad = (totalRelativePhase * Math.PI) / 180;
  const summationDB = coherentSummationGainDb(Math.cos(deltaRad));

  const deltaRadInv = ((totalRelativePhase + 180) * Math.PI) / 180;
  const summationDBInv = coherentSummationGainDb(Math.cos(deltaRadInv));
  
  const recommendInvert = summationDBInv > summationDB;

  const finalSum = recommendInvert ? summationDBInv : summationDB;

  // Generate warnings based on ORIGINAL coupling (before polarity correction)
  // This alerts the user even if polarity inversion improves the result
  let warning = "";
  if (summationDB < -3) {
    warning = "Destructive Interference (Cancellation)";
  } else if (summationDB < 3) {
    warning = "Poor Coupling (Comb Filtering)";
  }

  // Override warning if final sum is critically bad
  if (finalSum < -3) warning = "Critical Cancellation - Check Distance";

  // Delay recomendado = SOLO el tiempo de vuelo físico. La versión anterior
  // sumaba también groupDelayMs (medio período en LR24): aplicada literal,
  // dejaba al sub 180° respecto al main en fc → cancelación en el crossover.
  // Ambas ramas del filtro comparten group delay en fc; no hay nada que
  // compensar entre ellas. La polaridad recomendada acompaña a ESTE delay
  // (offset físico compensado → queda solo la fase del filtro).
  // Un delay negativo no es realizable: si el main llega antes (diferencia de
  // camino < 0) lo que se retrasa es el main (ver calculateSubMainAlignment).
  const recommendedSubDelay = Math.max(0, timeFlight);
  const recommendedPolarity = filterRequiresPolarityInversion(filterType) ? 'inverted' : 'normal';

  return {
      phaseDelta: parseFloat(totalRelativePhase.toFixed(1)),
      timeOffset: parseFloat(timeFlight.toFixed(2)),
      summationDB: parseFloat(finalSum.toFixed(1)),
      polarityInvert: recommendInvert,
      filterGroupDelay: parseFloat(groupDelayMs.toFixed(2)),
      warning: warning || undefined,
      recommendedSubDelay: parseFloat(recommendedSubDelay.toFixed(2)),
      recommendedPolarity: recommendedPolarity as 'normal' | 'inverted'
  };
};

// ============================================================================
// ALINEACIÓN SUB ↔ MAIN CON GEOMETRÍA REAL (auditoría física 2026-10, HIGH)
// ============================================================================

/**
 * Altura de oído del oyente de referencia (m), público de pie. Misma
 * convención que delays.ts (calculateTowerDelayMs) y que la suma del sistema.
 */
export const LISTENER_EAR_HEIGHT_M = 1.7;

/**
 * Altura del centro acústico de los subs apoyados en el suelo (m).
 * Supuesto declarado: centro de una pila de dos cajas de ~0.55 m (KS28: 0.55 m
 * de alto). Sensibilidad: con 0 m en lugar de 0.5 m, Δt cambia ~0.1 ms a 20 m
 * (≈3° a 80 Hz), despreciable frente al efecto de la altura del main.
 */
export const SUB_ACOUSTIC_CENTRE_HEIGHT_M = 0.5;

/** Fracción de la profundidad de audiencia usada como referencia si no hay FOH. */
export const SUB_ALIGNMENT_DEPTH_FRACTION = 2 / 3;

type Point3D = { x: number; y: number; z: number };

export interface SubMainArrivalParams {
  /** Centro acústico del main (m). Convención {x: ancho, y: profundidad, z: altura}. */
  mainPosition: Point3D;
  /** Centro acústico del sub (m). */
  subPosition: Point3D;
  /** Oyente de referencia (m). */
  listener: Point3D;
  /** Frecuencia de crossover (Hz). */
  crossoverFreq: number;
  /** Velocidad del sonido (m/s). */
  speedOfSound: number;
  /** Tipo de filtro (LR24, BW12, …) para la fase relativa LP−HP en fc. */
  filterType: string;
  /** Viento en ejes del escenario (m/s); c_eff = c + v·û por trayecto. Opcional. */
  wind?: WindVector;
}

/**
 * Diferencia de llegada sub↔main en un oyente y su efecto en el crossover.
 *
 *   Δt = (|P_main − L| − |P_sub − L|) / c                         [s]
 *   φ  = 360°·fc·Δt + φ_filtro(LP−HP, fc)                          [°]
 *   G  = 10·log10(2 + 2·cos φ)  (dB respecto a una sola fuente)
 *
 * Ref.: retardo de propagación r/c de una onda esférica en campo libre (Kinsler
 * et al., Fundamentals of Acoustics, 4ª ed., cap. 5) y suma coherente de dos
 * fuentes de igual amplitud (ibid. §1.10). Fase del filtro: crossoverFilters.ts.
 * Unidades: posiciones en m, c en m/s, Δt en ms, fc en Hz, φ en grados.
 *
 * Validez: amplitudes iguales en fc (diseño del crossover), campo libre sin
 * reflexión de suelo ni directividad, una sola frecuencia (fc). La alineación es
 * exacta solo en el punto de referencia; fuera de él el residuo crece con la
 * diferencia de geometría (inevitable con fuentes no coincidentes).
 */
export const calculateSubMainArrivalAlignment = (p: SubMainArrivalParams): Omit<SubMainAlignment, 'referenceSource'> => {
  const { mainPosition: m, subPosition: s, listener: l, crossoverFreq, speedOfSound, filterType, wind } = p;
  const mainPathM = Math.hypot(m.x - l.x, m.y - l.y, m.z - l.z);
  const subPathM = Math.hypot(s.x - l.x, s.y - l.y, s.z - l.z);
  // Δt con la celeridad efectiva de cada trayecto (sin viento: (r_m − r_s)/c).
  const arrivalDifferenceMs = (mainPathM / effectiveSoundSpeed(speedOfSound, wind, m, l)
    - subPathM / effectiveSoundSpeed(speedOfSound, wind, s, l)) * 1000;

  const filterPhaseDeg = getFilterRelativePhaseDeg(filterType);
  const fc = crossoverFreq > 0 ? crossoverFreq : 0;
  // Sin compensar (ningún delay aplicado): vuelo + filtro, polaridad normal.
  const uncompensatedPhaseDeg = normalizePhaseDeg(360 * fc * (arrivalDifferenceMs / 1000) + filterPhaseDeg);
  const uncompensatedSummationDb = coherentSummationGainDb(Math.cos(uncompensatedPhaseDeg * Math.PI / 180));

  // Compensado: se retrasa la fuente que llega antes en |Δt| → en el punto de
  // referencia queda solo la fase del filtro (y la polaridad que la corrige).
  const polarityInvert = filterRequiresPolarityInversion(filterType);
  const residualPhaseDeg = normalizePhaseDeg(filterPhaseDeg + (polarityInvert ? 180 : 0));
  const residualSummationDb = coherentSummationGainDb(Math.cos(residualPhaseDeg * Math.PI / 180));

  return {
    referenceDistanceM: l.y,
    listenerHeightM: l.z,
    mainPathM,
    subPathM,
    arrivalDifferenceMs,
    subDelayMs: Math.max(0, arrivalDifferenceMs),
    mainDelayMs: Math.max(0, -arrivalDifferenceMs),
    crossoverFreq: fc,
    filterPhaseDeg,
    uncompensatedPhaseDeg,
    uncompensatedSummationDb,
    polarityInvert,
    residualPhaseDeg,
    residualSummationDb
  };
};

/**
 * Alineación sub↔main del proyecto en el oyente de referencia:
 * - Referencia: posición de FOH (`fohDistance`) sobre el eje central; si no hay
 *   FOH, 2/3 de la profundidad de audiencia (`targetDistance`).
 * - Main: centro acústico a `paHeight` (altura del centro del array, misma
 *   convención que delays.ts) en la línea de PA (y = 0); en estéreo de
 *   proscenio el hang está en x = ±stageWidth/2 (el oyente central equidista de
 *   ambos). Mono y layouts multizona: hang sobre el eje del oyente (x = 0).
 * - Subs: apoyados en el suelo en x = 0, y = `subDistance` (positivo hacia el
 *   público, convención F2.6), centro acústico a SUB_ACOUSTIC_CENTRE_HEIGHT_M.
 * - Oyente a LISTENER_EAR_HEIGHT_M.
 * - End-fire (subArrayLayout.ts): la caja frontal está en `subDistance` y lleva el
 *   mayor retardo, (N−1)·d/c; la caja i, en y_i = y_frontal − (N−1−i)·d, lleva i·d/c.
 *   Hacia el público todas llegan a la vez que la caja MÁS TRASERA sin retardo:
 *   t_i = (L − y_i)/c + i·d/c = (L − y_frontal + (N−1)·d)/c para todo i. El centro
 *   acústico equivalente (para el tiempo de llegada) está (N−1)·d detrás de la caja
 *   frontal. Exacto en el eje del arreglo (el oyente de referencia está prácticamente
 *   en él). Antes se omitía: con 12 cajas el delay sub↔main quedaba ≈ 48 ms corto
 *   (ronda 5A, pendiente; corregido en la integración de la ronda 5). En un CSA la fila
 *   frontal va sin retardo y fija la fase hacia delante: sin cambio.
 * Antes (systemEngine) el delay era subDistance/c: ignoraba la altura del PA y
 * la posición del oyente (PA a 12 m, oyente a 20 m → 0 ms en vez de 7.2 ms).
 */
/** Distancia (m) de la caja frontal de un end-fire a su centro acústico equivalente: (N−1)·d. 0 en otros modos. */
export const endFireDepthM = (state: Pick<AppState, 'subArrayMode' | 'subBoxCount'>): number =>
  state.subArrayMode === 'end-fire' ? Math.max(0, Math.floor(state.subBoxCount || 0) - 1) * SUB_ARRAY_SPACING_M : 0;

export const calculateSubMainAlignment = (state: AppState, speedOfSound: number): SubMainAlignment => {
  const hasFoh = Number.isFinite(state.fohDistance) && state.fohDistance > 0;
  const depth = Number.isFinite(state.targetDistance) && state.targetDistance > 0 ? state.targetDistance : 0;
  const referenceDistanceM = hasFoh ? state.fohDistance : SUB_ALIGNMENT_DEPTH_FRACTION * depth;

  const mainX = state.stageLayout === 'proscenium' && state.mainPASetup === 'stereo'
    ? -(state.stageWidth || 0) / 2
    : 0;

  const r = calculateSubMainArrivalAlignment({
    mainPosition: { x: mainX, y: 0, z: state.paHeight },
    subPosition: { x: 0, y: (state.subDistance || 0) - endFireDepthM(state), z: SUB_ACOUSTIC_CENTRE_HEIGHT_M },
    listener: { x: 0, y: referenceDistanceM, z: LISTENER_EAR_HEIGHT_M },
    crossoverFreq: state.crossoverFreq,
    speedOfSound,
    filterType: state.crossoverFilterType,
    wind: stageWindVector(state)
  });

  return { ...r, referenceSource: hasFoh ? 'foh' : 'two_thirds_depth' };
};

// ============================================================================
// NIVEL DE TORRES DE DELAY (Gain Shading) — auditoría física 2026-10, HIGH
// ============================================================================

/**
 * Ventana de fusión del efecto de precedencia (ms). Haas, "The Influence of a
 * Single Echo on the Audibility of Speech", J. Audio Eng. Soc. 20(2):146–159
 * (1972; trad. de Acustica 1:49–58, 1951): con retardos de ~5 a 30 ms la segunda
 * llegada se funde con la primera y la localización sigue en la primera aunque
 * la segunda sea hasta ~10 dB más intensa. Las fuentes secundarias citan 5–30,
 * 5–35 o 1–40 ms; se toma la intersección conservadora 5–30 ms (cifras exactas
 * del artículo pendientes de verificar, ver Dataset Explorer `efecto_precedencia_haas`).
 */
export const HAAS_FUSION_WINDOW_MS = { min: 5, max: 30 } as const;

/**
 * Δ (dB) de nivel de la torre sobre el main en el punto de referencia cuando la
 * torre llega dentro de la ventana de Haas: +3 dB, muy por debajo del margen de
 * ~10 dB de Haas (la torre domina en su zona y la imagen sigue en el escenario).
 */
export const TOWER_PRECEDENCE_LEVEL_OFFSET_DB = 3;

/**
 * Frecuencia (Hz) con la que el trim de torres evaluaba el nivel de banda ancha hasta la ronda 4B
 * (energía caja a caja a 2 kHz). Desde la ronda 5A el trim usa el LAeq por bandas
 * (calculateTowerGainTrim) y esta constante solo fija la frecuencia de la forma fina del mapa 3D
 * (systemLevelMap.SYSTEM_MAP_TOP_FREQUENCY_HZ), que se corrige con la suma por bandas en los nodos.
 */
export const TOWER_TRIM_REFERENCE_FREQUENCY_HZ = 2000;

/**
 * Δ según el margen de precedencia configurado: +3 dB si la torre llega entre
 * 5 y 30 ms después del main; 0 dB (igual nivel, cruce espacial a nivel igual)
 * si llega sincronizada (< 5 ms) o fuera de la ventana de fusión (> 30 ms,
 * riesgo de eco: no conviene reforzar la segunda llegada).
 */
export const towerLevelOffsetDb = (precedenceMs: number): number =>
  precedenceMs >= HAAS_FUSION_WINDOW_MS.min && precedenceMs <= HAAS_FUSION_WINDOW_MS.max
    ? TOWER_PRECEDENCE_LEVEL_OFFSET_DB
    : 0;

/**
 * Trim de ganancia de una torre (dB):
 *
 *   trim = L_main(ref) + Δ − L_tower(ref)
 *
 * con ambos niveles evaluados en el MISMO punto de referencia detrás de la torre.
 * Antes se comparaba el nivel del main en la torre con el nivel de la torre a
 * 1 m (+3 dB), lo que dejaba la torre ~20 dB por debajo del main en su zona
 * (proyecto de referencia: −24.1 dB).
 * Unidades: dB SPL (los dos niveles en la misma convención) y dB para Δ.
 */
export const calculateGainShading = ({
  mainLevelAtRefDb,
  towerLevelAtRefDb,
  levelOffsetDb = 0
}: {
  mainLevelAtRefDb: number;
  towerLevelAtRefDb: number;
  levelOffsetDb?: number;
}): number => mainLevelAtRefDb + levelOffsetDb - towerLevelAtRefDb;

export interface TowerGainTrimResult {
  /** Trim recomendado (dB), sin contar el `level` que ya haya puesto el usuario. */
  trimDb: number;
  /** Punto de referencia (m) {x, y, z}: el mismo de calculateTowerDelayMs, en línea con la torre. */
  referencePoint: Point3D;
  /** LAeq del main (todos los hangs) en el punto, a plena potencia (dB(A); ronda 5A). */
  mainLevelAtRefDb: number;
  /** LAeq de la torre (todas sus posiciones, sin trim) en el punto, a plena potencia (dB(A); ronda 5A). */
  towerLevelAtRefDb: number;
  /** Δ aplicado (dB). */
  levelOffsetDb: number;
}

/**
 * LAeq (dB(A)) de un conjunto de agrupaciones de splEngine en un punto, a plena potencia: suma de
 * energía de sourceLevelAtPoint(…, 'program', 'A') − factor de cresta. Es la base del panel
 * (systemLevelMetrics.ts), del objetivo y del `splAtTarget` de las torres (ronda 4B, MED-3).
 */
export const groupLaeqAtPoint = (
  sources: SystemSource[],
  point: Point3D,
  env: SplEnv,
  crestFactorDb: number = DEFAULT_CREST_FACTOR_DB
): number | null => {
  let power = 0;
  for (const s of sources) {
    if (s.elements.length === 0) continue;
    power += Math.pow(10, sourceLevelAtPoint(s, point, env, 'program', 'A') / 10);
  }
  return power > 0 ? 10 * Math.log10(power) - crestFactorDb : null;
};

/**
 * Trim de la torre `towerIndex` del proyecto:  trim = LAeq_main(ref) + Δ − LAeq_torre(ref).
 * - Punto de referencia (sin cambios): profundidad de calculateTowerDelayMs (torre + 30 % del tramo
 *   hasta el fondo, mínimo 3 m), a la altura de oído, en línea con la posición de la torre más
 *   cercana al eje (la torre cubre ese punto). Es el punto donde se alinea el delay.
 * - Δ (sin cambios): +3 dB dentro de la ventana de fusión de Haas (towerLevelOffsetDb).
 * - Niveles (ronda 5A de la auditoría física 2026-10): LAeq ponderado A por bandas de 1/3 de
 *   octava, la MISMA base que el panel (systemLevelMetrics.ts), el objetivo (LEQ en dB(A)) y el
 *   `splAtTarget` de la torre: splEngine.sourceLevelAtPoint(…, 'program', 'A') de cada agrupación
 *   (suma COMPLEJA caja a caja dentro de cada hang/posición en 25 bandas de 63 Hz a 16 kHz con 5
 *   subfrecuencias, directividad del elemento por banda, aire ISO 9613-1 por subfrecuencia,
 *   término de público de las torres y ponderación A de IEC 61672-1:2013), energía entre
 *   agrupaciones y − 12 dB de cresta (se cancela en la diferencia; se informa en LAeq). Main =
 *   todos los hangs del PA; torre = todas las posiciones de ESTA torre con trim 0 (se ignora el
 *   `level` del usuario: la recomendación es absoluta).
 *   Antes (rondas 3B–4B) cada caja se sumaba en ENERGÍA a una sola frecuencia (2 kHz) y sin
 *   ponderar: igualaba torre y main en 2 kHz aunque el oído (y el objetivo) juzgan el LAeq de banda
 *   ancha, donde pesan las bandas de 1–4 kHz y caen más las de 8–16 kHz bajo el eje de la torre.
 * Límites: la torre es una columna recta sin inclinación (no hay campo de sitio para torres; si se
 * inclina hacia su zona, el trim recomendado baja); sin reflexión de suelo; espectro rosa ideal en
 * ambos sistemas (mismo programa); un modelo de torre que no está en el catálogo usa el genérico de
 * splEngine (y se avisa en `modelWarnings`). Estimación de partida a verificar con medición.
 */
export const calculateTowerGainTrim = (
  state: AppState,
  towerIndex: number,
  speedOfSound: number,
  env: SplEnv
): TowerGainTrimResult | null => {
  const tower = state.towers?.[towerIndex];
  if (!tower) return null;
  const distM = toMeters(tower.distance, tower.distanceUnit);
  const { referenceDepth } = calculateTowerDelayMs({
    paHeight: state.paHeight,
    towerDistance: distM,
    towerHeight: tower.height || 0,
    venueDepth: Math.max(state.targetDistance, distM + 20),
    precedenceMs: state.precedenceMs || 0,
    speedOfSound
  });

  const sources = buildSystemSources(state, speedOfSound);
  const mainSources = sources.filter(s => s.kind === 'pa' && s.elements.length > 0);
  const towerSources = sources
    .filter(s => s.kind === 'tower' && s.id.startsWith(`tower-${towerIndex}-`) && s.elements.length > 0)
    .map(s => ({ ...s, gainDb: 0 }));
  if (mainSources.length === 0 || towerSources.length === 0) return null;

  const nearestX = towerSources.reduce((best, s) => Math.abs(s.position.x) < Math.abs(best) ? s.position.x : best, towerSources[0].position.x);
  const referencePoint: Point3D = { x: nearestX, y: referenceDepth, z: LISTENER_EAR_HEIGHT_M };

  const mainLevelAtRefDb = groupLaeqAtPoint(mainSources, referencePoint, env)!;
  const towerLevelAtRefDb = groupLaeqAtPoint(towerSources, referencePoint, env)!;
  const levelOffsetDb = towerLevelOffsetDb(state.precedenceMs || 0);

  return {
    trimDb: calculateGainShading({ mainLevelAtRefDb, towerLevelAtRefDb, levelOffsetDb }),
    referencePoint,
    mainLevelAtRefDb,
    towerLevelAtRefDb,
    levelOffsetDb
  };
};
