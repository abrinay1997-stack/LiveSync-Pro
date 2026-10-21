import type { AppState, CalculationResult } from '../../types';
import { stripPrivate } from '../../shared/schema/privacy';
import { buildEngineDigest, type DigestInput } from '../../lib/audit/digest';
import { engineSummary } from '../../lib/audit/findings';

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
 * Contexto del proyecto para el asistente: la configuración (solo entradas del motor) y el RESUMEN de lo que calculó el
 * motor de la aplicación (métricas y hallazgos priorizados, `lib/audit/digest.ts`). La IA no recibe el resultado crudo ni
 * recalcula nada: lee los hallazgos y sugiere cambios de parámetros. Si el contexto excede el límite, se recorta primero el
 * detalle de los hallazgos y después los menos graves, y se indica en `nota`.
 */
export function buildProjectContext(
  projectName: string | undefined,
  state: AppState,
  result: CalculationResult | null,
  maxChars: number = MAX_CONTEXT_CHARS,
  extras: Omit<DigestInput, 'result'> = {},
): { context: Record<string, unknown>; summarized: boolean } {
  // Solo entradas del motor: sin historial para deshacer, sin metadatos del proyecto (nombre del cliente…) ni texto libre
  // (notas, descripción de la infraestructura). El nombre del proyecto tampoco sale: suele llevar el del cliente o el evento.
  void projectName;
  const base = { configuracion: compact(stripPrivate(state as unknown as Record<string, unknown>)) };
  if (!result) {
    return { context: { ...base, resultados: 'Aún no se ha calculado el sistema: no hay resultados del motor.' }, summarized: false };
  }
  const tiers: { maxFindings: number; detail: boolean }[] = [
    { maxFindings: 20, detail: true },
    { maxFindings: 12, detail: false },
    { maxFindings: 6, detail: false },
    { maxFindings: 0, detail: false },
  ];
  for (const [i, tier] of tiers.entries()) {
    const digest = buildEngineDigest({ result, ...extras }, tier);
    const ctx: Record<string, unknown> = { ...base, resultados: digest };
    if (i > 0) ctx.nota = `Hallazgos recortados a los ${tier.maxFindings} más graves (de ${digest.totalHallazgos}) para respetar el límite de contexto.`;
    if (JSON.stringify(ctx).length <= maxChars) return { context: ctx, summarized: i > 0 };
  }
  // Último recurso: solo la configuración y las métricas escalares.
  return {
    context: { ...base, resultados: { metricas: engineSummary(result) }, nota: 'Solo métricas del motor por tamaño.' },
    summarized: true,
  };
}
