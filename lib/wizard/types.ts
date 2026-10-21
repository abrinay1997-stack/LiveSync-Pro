import type { AppState, CalculationResult } from '../../types';
import type {
  AppInventory,
  ConfigRunRecord,
  ConfigureRequest,
  Issue,
  ProgressEvent,
  RejectedProposal,
  RuleSpec,
  ValidatedProposal,
} from '../../shared/schema/types';
import type { StateLike } from '../../shared/schema/validate';
import type { ChatSource } from '../api';

/** Cliente de /api/ai/configure (lib/api.ts: streamConfigure). Se inyecta para poder probar el asistente sin red. */
export type ConfigureClient = (
  req: ConfigureRequest,
  handlers: {
    onProgress?: (e: ProgressEvent) => void;
    onSources?: (items: ChatSource[]) => void;
    onSummary?: (text: string) => void;
    onProposal?: (p: ValidatedProposal) => void;
    onRejected?: (r: RejectedProposal) => void;
    onQuestion?: (q: string) => void;
    onDone?: (info: { ms: number; trial_remaining?: number; input_tokens?: number; output_tokens?: number }) => void;
  },
  signal?: AbortSignal,
) => Promise<void>;

/** Servicios que el asistente necesita de la aplicación (inyectados: motor, reglas, IA y registro). */
export interface WizardServices {
  inventory: AppInventory;
  rules: Pick<RuleSpec, 'id' | 'severity' | 'kind'>[];
  runRules: (state: StateLike) => Issue[];
  simulate: (state: AppState) => Promise<CalculationResult>;
  /** Sin él, los pasos con IA no se ofrecen (el asistente sigue funcionando con las reglas y el motor). */
  configure?: ConfigureClient;
  /** Guarda el registro (mejor esfuerzo); si falla, el usuario aún puede exportarlo. */
  saveRun?: (record: ConfigRunRecord) => Promise<unknown>;
  engineVersion: string;
  /** Texto breve sobre el coste de la IA para este plan ("usa una de tus 3 preguntas de bienvenida"). */
  aiCostHint?: string;
}

export type WizardWidget = 'default' | 'eventType' | 'sizing' | 'splay' | 'towers';

export interface WizardField {
  /** Ruta del registro (shared/schema/params.ts). */
  path: string;
  label?: string;
  /** Explicación breve en lenguaje llano (si falta se usa la descripción del registro). */
  help?: string;
  widget?: WizardWidget;
}

export interface WizardStep {
  id: string;
  title: string;
  /** Qué se pregunta y para qué sirve, en una o dos frases. */
  intro: string;
  fields: WizardField[];
  /** Si no se cumple, el paso no aparece (la secuencia se adapta al proyecto). */
  when?: (draft: AppState) => boolean;
  /** Se puede omitir sin perder nada imprescindible. */
  optional?: boolean;
}
