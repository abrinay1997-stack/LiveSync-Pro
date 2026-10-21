/**
 * Constructor del REGISTRO DE EJECUCIÓN (ConfigRunRecord) de una sesión del asistente. Acumula, en el orden en que
 * ocurren, la solicitud, la configuración de partida, las reglas ejecutadas, el motor, las propuestas de la IA, las
 * decisiones del usuario y los cambios aplicados, de modo que la sesión pueda reproducirse y auditarse.
 *
 * Privacidad: no guarda secretos ni datos personales (la configuración es AppState sin el historial; el texto del
 * usuario se recorta a 2.000 caracteres y es suyo; el nombre del cliente, las notas y el texto libre de la infraestructura se descartan: `stripPrivate`).
 */
import {
  SCHEMA_VERSION,
  type Comparison,
  type ConfigChange,
  type ConfigProposal,
  type ConfigRunRecord,
  type Finding,
  type Issue,
  type ProgressEvent,
  type RejectedProposal,
  type RunMode,
  type Severity,
  type ValidatedProposal,
} from '../../shared/schema/types';
import { stripPrivate } from '../../shared/schema/privacy';

/** Copia del estado SIN historial, metadatos del proyecto (nombre del cliente…) ni texto libre (shared/schema/privacy.ts). */
const stripHistory = (state: Record<string, unknown>): Record<string, unknown> => JSON.parse(JSON.stringify(stripPrivate(state)));

export class RunRecorder {
  private rec: ConfigRunRecord;
  private t0: number;

  constructor(opts: { mode: RunMode; projectId: string | null; engineVersion: string; initialConfig: Record<string, unknown>; request?: string; now?: () => number }) {
    const now = opts.now ?? Date.now;
    this.now = now;
    this.t0 = now();
    this.rec = {
      id: `run-${this.t0.toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      schemaVersion: SCHEMA_VERSION,
      engineVersion: opts.engineVersion,
      createdAt: this.t0,
      projectId: opts.projectId,
      mode: opts.mode,
      request: opts.request?.slice(0, 2000),
      initialConfig: stripHistory(opts.initialConfig),
      rules: [],
      decisions: [],
      changes: [],
      issues: [],
      findings: [],
      comparisons: [],
      limitations: [],
      progress: [],
      timings: { totalMs: 0 },
    };
  }

  private now: () => number;

  get id() {
    return this.rec.id;
  }

  setRequest(text: string) {
    this.rec.request = text.slice(0, 2000);
  }

  progress(e: ProgressEvent) {
    this.rec.progress.push(e);
  }

  /** Reglas ejecutadas: todas las evaluadas, con si saltaron. */
  rules(all: { id: string; severity: Severity }[], issues: Issue[]) {
    const hit = new Set(issues.map((i) => i.ruleId));
    this.rec.rules = all.map((r) => ({ id: r.id, hit: hit.has(r.id), severity: r.severity }));
    this.rec.issues = issues;
  }

  engine(e: NonNullable<ConfigRunRecord['engine']>) {
    this.rec.engine = e;
  }

  aiResult(a: { ms?: number; proposals: ValidatedProposal[]; rejected: RejectedProposal[]; questions: string[]; inputTokens?: number; outputTokens?: number; error?: { code: string; message: string } }) {
    const prev = this.rec.ai;
    this.rec.ai = {
      used: true,
      ms: (prev?.ms ?? 0) + (a.ms ?? 0) || undefined,
      inputTokens: a.inputTokens,
      outputTokens: a.outputTokens,
      proposals: [...(prev?.proposals ?? []), ...a.proposals],
      rejected: [...(prev?.rejected ?? []), ...a.rejected],
      questions: [...(prev?.questions ?? []), ...a.questions],
      ...(a.error ? { error: a.error } : {}),
    };
  }

  decision(proposal: Pick<ConfigProposal, 'id'>, decision: 'accepted' | 'rejected' | 'adjusted', appliedValue?: unknown) {
    this.rec.decisions = this.rec.decisions.filter((d) => d.proposalId !== proposal.id);
    this.rec.decisions.push({ proposalId: proposal.id, decision, ...(appliedValue !== undefined ? { appliedValue } : {}) });
  }

  applied(changes: ConfigChange[], finalConfig: Record<string, unknown>) {
    this.rec.changes = changes;
    this.rec.finalConfig = stripHistory(finalConfig);
  }

  findings(list: Finding[]) {
    this.rec.findings = list;
  }

  comparisons(list: Comparison[]) {
    this.rec.comparisons = list;
  }

  limitations(list: string[]) {
    this.rec.limitations = [...new Set([...this.rec.limitations, ...list])];
  }

  /** Registro completo con el tiempo total transcurrido. */
  finish(): ConfigRunRecord {
    return { ...this.rec, timings: { totalMs: this.now() - this.t0 } };
  }
}

/** Serializa el registro para descargarlo (JSON legible). */
export const runRecordToJson = (rec: ConfigRunRecord): string => JSON.stringify(rec, null, 2);
