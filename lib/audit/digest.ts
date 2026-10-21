/**
 * RESUMEN DEL MOTOR para el asistente de IA.
 *
 * Principio (decisión del dueño, 2026-10-21): el motor de la aplicación hace TODOS los cálculos; la IA no recalcula
 * nada. Solo lee lo que el motor ya produjo —métricas y hallazgos— y, con el manual y la base científica, sugiere
 * cambios en los parámetros de la aplicación. Por eso a la IA no se le envía el resultado crudo (series de respuesta en
 * frecuencia, mapas…: decenas de miles de caracteres que invitan a «rehacer las cuentas» y queman tokens) sino este
 * resumen: unas pocas métricas y la lista priorizada de hallazgos, cada uno con los parámetros implicados y la acción
 * que la propia aplicación ya recomienda.
 *
 * Código puro (sin React ni red). No inventa nada: reutiliza `engineSummary` y `collectFindings`.
 */
import type { CalculationResult } from '../../types';
import type { UnifiedAnalysisResult } from '../../utils/physics/unifiedAnalysis/types';
import type { Comparison, Finding, Issue, RuleSpec } from '../../shared/schema/types';
import { collectFindings, engineSummary } from './findings';

export interface DigestFinding {
  /** 'crítico' | 'aviso' | 'recomendación' | 'información' (en español: es lo que lee la IA y lo que cita al usuario). */
  gravedad: string;
  titulo: string;
  detalle?: string;
  /** Rutas de los parámetros implicados (las del inventario técnico). */
  parametros?: string[];
  /** Lo que la aplicación ya recomienda hacer. */
  accion?: string;
  referencia?: string;
}

export interface EngineDigest {
  /** Valores escalares del motor (margen, cobertura, STI, rigging, corriente…). */
  metricas: Record<string, number | string | boolean | null>;
  /** Hallazgos ordenados por gravedad (los más graves primero). */
  hallazgos: DigestFinding[];
  /** Cuántos hallazgos había en total (si se recortó la lista). */
  totalHallazgos: number;
}

const SEVERITY_ES: Record<Finding['severity'], string> = { critical: 'crítico', warning: 'aviso', recommendation: 'recomendación', info: 'información' };
const clip = (s: string | undefined, n: number) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s);

export interface DigestInput {
  result: CalculationResult;
  issues?: Issue[];
  rules?: Pick<RuleSpec, 'id' | 'kind'>[];
  unified?: Pick<UnifiedAnalysisResult, 'warnings' | 'recommendations'> | null;
  checks?: Comparison[];
}

/**
 * Resumen de lo que calculó el motor. `maxFindings` acota la lista (los más graves se conservan); `detail: false` quita
 * los textos largos para cuando el contexto tiene que caber en el plan Gratis.
 */
export function buildEngineDigest(input: DigestInput, opts: { maxFindings?: number; detail?: boolean } = {}): EngineDigest {
  const { maxFindings = 20, detail = true } = opts;
  const all = collectFindings({ issues: input.issues, rules: input.rules, result: input.result, unified: input.unified, checks: input.checks }).filter(
    // «Sin referencia fiable» y demás información de la auditoría no son hallazgos del diseño.
    (f) => f.severity !== 'info' || f.source === 'rule',
  );
  const hallazgos = all.slice(0, maxFindings).map<DigestFinding>((f) => ({
    gravedad: SEVERITY_ES[f.severity],
    titulo: clip(f.title, 200)!,
    ...(detail && f.detail && f.detail !== f.title ? { detalle: clip(f.detail, 260) } : {}),
    ...(f.paths?.length ? { parametros: f.paths.slice(0, 6) } : {}),
    ...(f.action ? { accion: clip(f.action, 240) } : {}),
    ...(detail && f.reference ? { referencia: clip(f.reference, 80) } : {}),
  }));
  return { metricas: engineSummary(input.result), hallazgos, totalHallazgos: all.length };
}
