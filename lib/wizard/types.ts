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

export type QuestionWidget = 'fields' | 'eventType' | 'toggle' | 'sizing' | 'splay' | 'towers';

export interface WizardField {
  /** Ruta del registro (shared/schema/params.ts). */
  path: string;
  /** Texto corto sobre el control cuando la pregunta tiene varios campos (si falta se usa la etiqueta del registro). */
  label?: string;
  /** Etiquetas cortas de las opciones (valor → texto) para mostrarlas como píldoras. */
  short?: Record<string, string>;
  /** Campo opcional: vacío = sin dato (se elimina del proyecto). */
  optional?: boolean;
}

/** Un interruptor "¿hay…?" que crea o quita un elemento del sistema (subgraves, torres). */
export interface QuestionToggle {
  isOn: (draft: AppState) => boolean;
  /** Cambios que aplica al borrador al responder sí / no. */
  patches: (on: boolean, draft: AppState) => { path: string; value: unknown }[];
  yes?: string;
  no?: string;
}

/**
 * Una pregunta = una pantalla. Los controles, rangos, opciones y explicaciones salen del registro de parámetros, no se
 * duplican aquí; la secuencia se adapta a lo que se va respondiendo (`when`) y a si el usuario quiere afinar detalles.
 */
export interface WizardQuestion {
  id: string;
  /** La pregunta, en lenguaje llano. */
  title: string;
  /** Una línea que explica para qué sirve. */
  hint?: string;
  widget?: QuestionWidget;
  fields: WizardField[];
  toggle?: QuestionToggle;
  /** Si no se cumple, la pregunta no aparece. */
  when?: (draft: AppState) => boolean;
  /** Se puede omitir sin perder nada imprescindible (conserva el valor actual). */
  optional?: boolean;
  /** Detalle fino: solo se pregunta si el usuario elige afinar. */
  advanced?: boolean;
}
