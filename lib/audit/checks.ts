/**
 * PRUEBAS DE COHERENCIA del motor sobre el proyecto actual (rápidas y sin dependencias del motor).
 *
 * Cada prueba recalcula un resultado con una fórmula independiente y propia (no llama al motor) y lo compara con la
 * salida real, con un criterio de aceptación explícito. Detectan incoherencias entre lo que el motor dice y lo que
 * implican sus propios datos o la teoría elemental; NO sustituyen la validación contra mediciones (ver
 * docs/PRECISION_CALCULOS.md, nivel 3). Cuando no existe una referencia fiable para el caso (p. ej. viento en el
 * trayecto) la prueba se declara no concluyente (pass = null) en lugar de aprobarse.
 */
import type { AppState, CalculationResult } from '../../types';
import type { Comparison } from '../../shared/schema/types';

const FT_TO_M = 0.3048;

const within = (expected: number, obtained: number, tol: number) => Math.abs(expected - obtained) <= tol;

export function runCoherenceChecks(state: AppState, result: CalculationResult): Comparison[] {
  const out: Comparison[] = [];

  // 1. Velocidad del sonido: c = 331.3·√(1 + T/273.15) (sin humedad). La humedad añade como mucho ~1,5 m/s a 40 °C.
  const c = result.soundSpeed;
  const cRef = 331.3 * Math.sqrt(1 + result.localTemp / 273.15);
  out.push({
    id: 'sound_speed', title: 'Velocidad del sonido frente a la fórmula elemental', criterion: '|Δ| ≤ 1,5 m/s (efecto máximo de la humedad)',
    expected: Math.round(cRef * 100) / 100, obtained: Math.round(c * 100) / 100, unit: 'm/s', pass: within(cRef, c, 1.5),
    reference: 'c = 331,3·√(1 + T/273,15); Cramer (1993) añade el efecto de la humedad', note: `Temperatura usada por el motor: ${result.localTemp} °C.`,
  });

  // 2. Distancia oblicua de cada torre: hipotenusa de la distancia horizontal (en metros) y la altura relativa.
  for (const t of result.towers ?? []) {
    const cfg = state.towers?.find((x) => x.id === t.id);
    if (!cfg) continue;
    const horiz = cfg.distanceUnit === 'ft' ? cfg.distance * FT_TO_M : cfg.distance;
    const slant = Math.hypot(horiz, cfg.height || 0);
    out.push({
      id: `tower_slant:${t.id}`, title: `Distancia oblicua de ${t.id}`, criterion: '|Δ| ≤ 0,01 m',
      expected: Math.round(slant * 1000) / 1000, obtained: Math.round(t.slantDistanceMeters * 1000) / 1000, unit: 'm',
      pass: within(slant, t.slantDistanceMeters, 0.01), reference: 'Pitágoras con la distancia horizontal convertida a metros',
    });
  }

  // 3. Alineación sub↔main: Δt = (r_main − r_sub)/c y reparto del retardo (el que llega antes se retrasa).
  const sm = result.subMainAlignment;
  if (sm) {
    const windy = (state.windSpeed ?? 0) > 0 && state.venueType !== 'indoor';
    const dt = ((sm.mainPathM - sm.subPathM) / c) * 1000;
    out.push({
      id: 'sub_main_arrival', title: 'Diferencia de llegada sub↔main frente a la geometría', criterion: '|Δ| ≤ 0,01 ms',
      expected: Math.round(dt * 1000) / 1000, obtained: Math.round(sm.arrivalDifferenceMs * 1000) / 1000, unit: 'ms',
      pass: windy ? null : within(dt, sm.arrivalDifferenceMs, 0.01),
      reference: windy ? 'none' : 'Δt = (r_main − r_sub)/c con la celeridad del motor',
      note: windy ? 'Con viento el motor corrige la celeridad por trayecto; no hay una referencia independiente simple: no concluyente.' : undefined,
    });
    out.push({
      id: 'sub_delay_split', title: 'El retardo se aplica a la fuente que llega antes', criterion: 'subDelay = máx(0, Δt) y mainDelay = máx(0, −Δt) (|Δ| ≤ 0,001 ms)',
      expected: `${Math.max(0, sm.arrivalDifferenceMs).toFixed(3)} / ${Math.max(0, -sm.arrivalDifferenceMs).toFixed(3)}`,
      obtained: `${sm.subDelayMs.toFixed(3)} / ${sm.mainDelayMs.toFixed(3)}`, unit: 'ms',
      pass: within(Math.max(0, sm.arrivalDifferenceMs), sm.subDelayMs, 0.001) && within(Math.max(0, -sm.arrivalDifferenceMs), sm.mainDelayMs, 0.001),
      reference: 'Definición de la alineación temporal (el que llega antes se retrasa)',
    });
  }

  // 4. Rigging: carga por punto = √((1,25·W)² + F_viento²) / puntos (factor dinámico 1,25 del motor) y margen usado.
  const rig = result.logistics?.riggingAnalysis;
  if (rig && state.riggingPointsPerArray > 0) {
    const dyn = 1.25 * rig.weightPerMainArray;
    const expected = Math.hypot(dyn, rig.windLoadKg ?? 0) / state.riggingPointsPerArray;
    out.push({
      id: 'rigging_load', title: 'Carga por punto de rigging', criterion: '|Δ| ≤ 1,5 kg (redondeos de peso y carga)',
      expected: Math.round(expected * 10) / 10, obtained: rig.loadPerPoint, unit: 'kg', pass: within(expected, rig.loadPerPoint, 1.5),
      reference: 'Combinación vectorial del peso con factor dinámico 1,25 y la carga de viento, repartida entre los puntos',
    });
    const cap = state.riggingCapPerPoint || 1000;
    const margin = (rig.loadPerPoint / cap) * 100;
    out.push({
      id: 'rigging_margin', title: 'Margen de rigging usado', criterion: '|Δ| ≤ 0,6 puntos porcentuales',
      expected: Math.round(margin * 10) / 10, obtained: rig.safetyMargin, unit: '%', pass: within(margin, rig.safetyMargin, 0.6),
      reference: 'carga por punto ÷ capacidad por punto',
    });
  }

  return out;
}
