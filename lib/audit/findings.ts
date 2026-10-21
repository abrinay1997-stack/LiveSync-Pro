/**
 * Recopilación de HALLAZGOS para el panel de resultados: reúne, con una sola forma (`Finding`), lo que ya detectan
 * las reglas deterministas, el motor de cálculo, el análisis unificado, las pruebas de coherencia y las propuestas
 * de la IA todavía sin aplicar. No calcula nada nuevo: no inventa avisos, solo traduce y ordena los existentes.
 *
 * Clasificación (`FindingClass`): todo lo que sale de la configuración del usuario es 'config'; las limitaciones del
 * motor que declara una regla 'engine-limit' son 'engine_limit'; una prueba de coherencia que falla es un posible
 * 'defect'. 'ux' y 'ai_context' los aporta la auditoría técnica (scripts/run-config-audit.ts).
 */
import type { AppState, CalculationResult } from '../../types';
import type { UnifiedAnalysisResult } from '../../utils/physics/unifiedAnalysis/types';
import type { Comparison, Finding, FindingSeverity, Issue, RuleSpec, ValidatedProposal } from '../../shared/schema/types';

export interface FindingsInput {
  issues?: Issue[];
  /** Reglas (para saber cuáles son limitaciones del motor); opcional. */
  rules?: Pick<RuleSpec, 'id' | 'kind'>[];
  result?: CalculationResult | null;
  unified?: Pick<UnifiedAnalysisResult, 'warnings' | 'recommendations'> | null;
  /** Propuestas de la IA pendientes de decisión. */
  proposals?: ValidatedProposal[];
  checks?: Comparison[];
}

const ORDER: Record<FindingSeverity, number> = { critical: 0, warning: 1, recommendation: 2, info: 3 };

let seq = 0;
const fid = (prefix: string) => `${prefix}-${++seq}`;

/** Ordena: críticos primero, luego avisos, recomendaciones e información (estable dentro de cada nivel). */
export function sortFindings(list: Finding[]): Finding[] {
  return list.map((f, i) => ({ f, i })).sort((a, b) => ORDER[a.f.severity] - ORDER[b.f.severity] || a.i - b.i).map((x) => x.f);
}

export function countBySeverity(list: Finding[]): Record<FindingSeverity, number> {
  const out: Record<FindingSeverity, number> = { critical: 0, warning: 0, recommendation: 0, info: 0 };
  for (const f of list) out[f.severity]++;
  return out;
}

const issueSeverity = (s: Issue['severity']): FindingSeverity => (s === 'error' ? 'critical' : s === 'warning' ? 'warning' : 'info');

/** Avisos de seguridad del motor que empiezan por un rótulo crítico se tratan como críticos. */
const isCriticalText = (t: string) => /cr[ií]tic|sobrecarga|peligro|inseguro|no volar|riesgo/i.test(t);

export function collectFindings(input: FindingsInput): Finding[] {
  seq = 0;
  const out: Finding[] = [];
  const engineLimitRules = new Set((input.rules ?? []).filter((r) => r.kind === 'engine-limit').map((r) => r.id));

  // 1. Reglas deterministas (configuración)
  for (const i of input.issues ?? []) {
    out.push({
      id: fid('rule'),
      severity: issueSeverity(i.severity),
      class: engineLimitRules.has(i.ruleId) ? 'engine_limit' : 'config',
      title: i.message,
      detail: i.message,
      paths: i.paths,
      source: 'rule',
      action: i.suggestion?.length ? i.suggestion.map((s) => `${s.path} → ${JSON.stringify(s.value)} (${s.why})`).join('; ') : undefined,
    });
  }

  // 2. Motor de cálculo (solo avisos que el motor ya produce)
  const r = input.result;
  if (r) {
    const a = r.acousticAnalysis;
    for (const w of a?.structuralWarnings ?? []) {
      out.push({ id: fid('eng'), severity: isCriticalText(w) ? 'critical' : 'warning', class: 'config', title: w, detail: w, source: 'engine' });
    }
    for (const w of r.modelWarnings ?? []) {
      out.push({
        id: fid('eng'), severity: 'warning', class: 'config', title: w, detail: w, source: 'engine', paths: ['paModel', 'subModel'],
        action: 'Elige un modelo del catálogo para que el motor use sus datos reales.',
      });
    }
    const rig = r.logistics?.riggingAnalysis;
    if (rig?.safetyStatus === 'critical') {
      out.push({
        id: fid('eng'), severity: 'critical', class: 'config', source: 'engine', paths: ['riggingCapPerPoint', 'riggingPointsPerArray', 'paBoxCount'],
        title: `Rigging: ${rig.loadPerPoint} kg por punto con una capacidad de ${rig.capacityPerPoint} kg`,
        detail: `Margen usado: ${rig.safetyMargin}%. La estimación no sustituye la verificación de un rigger certificado con los datos del fabricante.`,
        action: 'Reduce el número de cajas, añade puntos de colgado o confirma una capacidad mayor con el venue.',
      });
    } else if (rig?.safetyStatus === 'warning') {
      out.push({
        id: fid('eng'), severity: 'warning', class: 'config', source: 'engine', paths: ['riggingCapPerPoint'],
        title: `Rigging con poco margen (${rig.safetyMargin}% de la capacidad por punto)`, detail: `${rig.loadPerPoint} kg por punto de ${rig.capacityPerPoint} kg.`,
      });
    }
    for (const w of rig?.warnings ?? []) {
      out.push({ id: fid('eng'), severity: isCriticalText(w) ? 'critical' : 'warning', class: 'config', title: w, detail: w, source: 'engine', paths: ['riggingCapPerPoint'] });
    }
    for (const e of (r.logistics?.electricalDistribution?.errors as string[] | undefined) ?? []) {
      out.push({ id: fid('eng'), severity: 'critical', class: 'config', title: String(e), detail: String(e), source: 'engine', paths: ['powerVoltage', 'powerPhase', 'speakerCableGauge'] });
    }
    const el = r.logistics?.electricalAnalysis;
    if (el && (el.status === 'critical' || el.status === 'poor')) {
      out.push({
        id: fid('eng'), severity: el.status === 'critical' ? 'critical' : 'warning', class: 'config', source: 'engine', paths: ['speakerCableGauge', 'cableLengthMeters'],
        title: `Cableado de altavoces: factor de amortiguamiento ${Math.round(el.effectiveDampingFactor)} (${el.status})`, detail: el.advice, action: el.advice,
      });
    }
    const pw = r.logistics?.powerAnalysis;
    if (pw?.groundWarning) {
      out.push({ id: fid('eng'), severity: 'critical', class: 'config', source: 'engine', paths: ['powerGroundCheck'], title: 'Sin conductor de tierra verificado', detail: 'El motor exige confirmar la tierra de protección antes de energizar.' });
    }
    if (pw && pw.phaseBalanced === false) {
      out.push({ id: fid('eng'), severity: 'warning', class: 'config', source: 'engine', paths: ['powerPhase'], title: `Fases desequilibradas (neutro ${pw.phaseLoad?.neutral} A)`, detail: 'Reparte las cargas entre fases.' });
    }
    if (r.logistics?.networkAnalysis?.linkStatus === 'Critical') {
      out.push({
        id: fid('eng'), severity: 'critical', class: 'config', source: 'engine', paths: ['networkConfig.channelCount', 'networkConfig.sampleRate', 'networkConfig.bitDepth'],
        title: `Red de audio saturada (${r.logistics.networkAnalysis.bandwidthMbps} Mbps)`, detail: r.logistics.networkAnalysis.description,
      });
    }
    for (const t of r.towers ?? []) {
      if (t.headroomWarning) {
        out.push({
          id: fid('eng'), severity: 'warning', class: 'config', source: 'engine', paths: ['targetSPL', 'towers'],
          title: `${t.id}: no alcanza el objetivo en su zona (${Math.round(t.splAtTarget * 10) / 10} dB(A))`, detail: 'La fuente sola queda por debajo del objetivo de nivel.',
        });
      }
    }
    if (typeof a?.systemHeadroom === 'number' && a.systemHeadroom < 0) {
      out.push({
        id: fid('eng'), severity: 'warning', class: 'config', source: 'engine', paths: ['paBoxCount', 'targetSPL', 'targetDistance'],
        title: `El sistema no alcanza el objetivo (${Math.round(a.systemHeadroom * 10) / 10} dB de margen)`, detail: 'Con esta configuración el nivel pedido a esa distancia excede la capacidad del sistema.',
        action: 'Aumenta las cajas, reduce el objetivo o acerca la distancia de referencia.',
      });
    }
    if (typeof a?.sti === 'number' && a.sti > 0 && a.sti < 0.5) {
      out.push({
        id: fid('eng'), severity: 'recommendation', class: 'config', source: 'engine', paths: ['roomDimensions', 'backgroundNoiseDbA'],
        title: `Inteligibilidad baja (STI ${a.sti.toFixed(2)})`, detail: 'Un STI inferior a 0,5 se considera pobre (IEC 60268-16). Revisa la reverberación y el ruido de fondo.', reference: 'IEC 60268-16',
      });
    }
    if (a?.gratingLobeAnalysis && (a.gratingLobeAnalysis.severity === 'severe' || a.gratingLobeAnalysis.severity === 'moderate')) {
      out.push({
        id: fid('eng'), severity: a.gratingLobeAnalysis.severity === 'severe' ? 'warning' : 'recommendation', class: 'config', source: 'engine', paths: ['splayAngles', 'paModel'],
        title: 'Lóbulos de rejilla en agudos', detail: a.gratingLobeAnalysis.recommendation,
      });
    }
  }

  // 3. Análisis unificado
  for (const w of input.unified?.warnings ?? []) {
    out.push({
      id: fid('uni'), severity: w.severity === 'critical' ? 'critical' : w.severity === 'warning' ? 'warning' : 'info', class: 'config', source: 'engine',
      title: w.message, detail: w.message,
    });
  }
  for (const rec of input.unified?.recommendations ?? []) {
    out.push({
      id: fid('uni'), severity: rec.priority === 'critical' || rec.priority === 'high' ? 'warning' : 'recommendation', class: 'config', source: 'engine',
      title: rec.title, detail: rec.description,
      action: rec.adjustmentParams ? `${rec.adjustmentParams.parameter}: ${rec.adjustmentParams.currentValue} → ${rec.adjustmentParams.suggestedValue} ${rec.adjustmentParams.unit}` : undefined,
    });
  }

  // 4. Propuestas de la IA pendientes de decisión
  for (const p of input.proposals ?? []) {
    out.push({
      id: fid('ai'), severity: 'recommendation', class: 'config', source: 'ai', paths: [p.path],
      title: `Propuesta: ${p.path} → ${JSON.stringify(p.value)}`, detail: p.rationale,
      action: p.requiresConfirmation ? 'Requiere confirmación explícita (afecta a seguridad o logística).' : 'Acepta, rechaza o ajusta el valor.',
    });
  }

  // 5. Pruebas de coherencia: un fallo es un posible defecto del motor; sin referencia fiable no es concluyente
  for (const c of input.checks ?? []) {
    if (c.pass === false) {
      out.push({
        id: fid('chk'), severity: 'critical', class: 'defect', source: 'check', title: `Prueba fallida: ${c.title}`,
        detail: `Criterio: ${c.criterion}. Esperado ${c.expected}${c.unit ? ' ' + c.unit : ''}, obtenido ${c.obtained}${c.unit ? ' ' + c.unit : ''}.${c.note ? ' ' + c.note : ''}`,
        expected: c.expected, obtained: c.obtained, reference: c.reference,
        action: 'Informa del caso con el registro de la ejecución para su revisión.',
      });
    } else if (c.pass === null) {
      out.push({ id: fid('chk'), severity: 'info', class: 'engine_limit', source: 'check', title: `Sin referencia fiable: ${c.title}`, detail: c.note ?? 'No existe una referencia independiente; el resultado no es una verificación concluyente.' });
    }
  }

  // El mismo aviso puede llegar por dos vías (p. ej. el motor y el análisis unificado): se muestra una sola vez, con la
  // mayor gravedad con la que llegó.
  const best = new Map<string, Finding>();
  for (const f of out) {
    const key = f.title.trim().toLowerCase();
    const prev = best.get(key);
    if (!prev || ORDER[f.severity] < ORDER[prev.severity]) best.set(key, f);
  }
  return sortFindings(out.filter((f) => best.get(f.title.trim().toLowerCase()) === f));
}

/** Resumen escalar del resultado del motor para el registro de ejecuciones (valores medibles y comparables). */
export function engineSummary(result: CalculationResult | null | undefined): Record<string, number | string | boolean | null> {
  if (!result) return {};
  const a = result.acousticAnalysis;
  const rig = result.logistics?.riggingAnalysis;
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null);
  return {
    soundSpeed: num(result.soundSpeed),
    subAlignmentDelayMs: num(result.subAlignmentDelay),
    mainDelayMs: num(result.subMainAlignment?.mainDelayMs),
    maxTheoreticalSPL: num(a?.maxTheoreticalSPL),
    systemHeadroomDb: num(a?.systemHeadroom),
    coverageDepthM: num(a?.coverageDepth),
    estimatedCapacityPax: num(a?.estimatedCapacity),
    sti: num(a?.sti),
    rt60: num(a?.rt60),
    structuralWarnings: a?.structuralWarnings?.length ?? 0,
    towers: result.towers?.length ?? 0,
    riggingLoadPerPointKg: num(rig?.loadPerPoint),
    riggingStatus: rig?.safetyStatus ?? null,
    totalWeightKg: num(result.logistics?.totalWeight),
    powerTotalAmps: num(result.logistics?.powerAnalysis?.totalAmps),
    electricalStatus: result.logistics?.electricalAnalysis?.status ?? null,
    networkStatus: result.logistics?.networkAnalysis?.linkStatus ?? null,
  };
}
