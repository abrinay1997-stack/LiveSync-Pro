import type { AppState, CalculationResult } from '../../types';
import { stripPrivate } from '../../shared/schema/privacy';

/** Límite que acepta el servidor para el bloque <project_context>. */
export const MAX_CONTEXT_CHARS = 36_000;
/** Plan Gratis: el servidor admite 12.000 caracteres de contexto (worker/src/routes/ai.ts FREE_LIMITS). */
export const FREE_CONTEXT_CHARS = 11_000;

type Json = string | number | boolean | null | Json[] | { [k: string]: Json };

/**
 * Reduce un valor arbitrario a JSON compacto: redondea números, recorta arrays largos
 * (indicando cuántos elementos se omitieron) y descarta funciones/undefined.
 */
export function compact(value: unknown, maxArray = 24, depth = 0): Json | undefined {
  if (value === null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? Math.round(value * 1000) / 1000 : null;
  if (typeof value === 'string') return value.length > 400 ? value.slice(0, 400) + '…' : value;
  if (typeof value === 'boolean') return value;
  if (depth > 6) return undefined;
  if (Array.isArray(value)) {
    const items = value.slice(0, maxArray).map((v) => compact(v, maxArray, depth + 1)).filter((v) => v !== undefined) as Json[];
    if (value.length > maxArray) items.push(`… ${value.length - maxArray} elementos más omitidos`);
    return items;
  }
  if (typeof value === 'object') {
    const out: { [k: string]: Json } = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const c = compact(v, maxArray, depth + 1);
      if (c !== undefined) out[k] = c;
    }
    return out;
  }
  return undefined;
}

/**
 * Contexto del proyecto para el asistente: configuración completa + resultados del motor.
 * Si excede el límite, se reducen primero las series largas de los resultados (respuesta en
 * frecuencia, impulso, mapas) y se indica explícitamente en `nota` qué se resumió.
 */
export function buildProjectContext(
  projectName: string | undefined,
  state: AppState,
  result: CalculationResult | null,
  maxChars: number = MAX_CONTEXT_CHARS,
): { context: Record<string, unknown>; summarized: boolean } {
  // Solo entradas del motor: sin historial para deshacer, sin metadatos del proyecto (nombre del cliente…) ni texto libre
  // (notas, descripción de la infraestructura). El nombre del proyecto tampoco sale: suele llevar el del cliente o el evento.
  void projectName;
  const base = {
    configuracion: compact(stripPrivate(state as unknown as Record<string, unknown>)),
  };
  if (!result) {
    return { context: { ...base, resultados: 'Aún no se ha ejecutado "Calcular Sistema".' }, summarized: false };
  }
  for (const maxArray of [24, 8, 3]) {
    const ctx = { ...base, resultados: compact(result, maxArray) } as Record<string, unknown>;
    if (maxArray < 24) ctx.nota = `Series de resultados recortadas a ${maxArray} elementos para respetar el límite de contexto.`;
    if (JSON.stringify(ctx).length <= maxChars) return { context: ctx, summarized: maxArray < 24 };
  }
  // Último recurso: solo métricas escalares de nivel superior.
  const scalars: Record<string, unknown> = {};
  const aa = (result.acousticAnalysis ?? {}) as unknown as Record<string, unknown>;
  for (const [k, v] of Object.entries(aa)) if (typeof v !== 'object' || v === null) scalars[k] = compact(v);
  return {
    context: {
      ...base,
      resultados: {
        soundSpeed: compact(result.soundSpeed),
        subAlignmentDelay: compact(result.subAlignmentDelay),
        towers: compact(result.towers, 8),
        acousticAnalysis: scalars,
      },
      nota: 'Resultados resumidos a métricas escalares por tamaño.',
    },
    summarized: true,
  };
}
