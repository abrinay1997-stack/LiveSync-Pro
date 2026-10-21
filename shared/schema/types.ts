/**
 * CONTRATOS COMPARTIDOS del asistente de IA, el configurador guiado y la auditoría técnica.
 *
 * Los usan a la vez el cliente (React), el Worker (Cloudflare) y los scripts de generación y de auditoría,
 * por eso este archivo no importa nada (ni React, ni el motor, ni tipos de Workers). Cambiarlos exige
 * actualizar los tres lados: ver docs/PLAN_IA_CONFIGURADOR.md §3.
 *
 * Principios:
 *  - La IA PROPONE; el código valida y el usuario decide. Una propuesta nunca se aplica sin validación.
 *  - Todo estado de progreso refleja una operación realmente ejecutada (ver progress.ts).
 *  - Sin secretos ni datos personales en ningún registro.
 */

export const SCHEMA_VERSION = '1.0.0';

// ---------------------------------------------------------------------------
// 1. Inventario técnico de la aplicación (se genera desde el código; ver scripts/generate-app-inventory.ts)
// ---------------------------------------------------------------------------

/** Dónde vive un parámetro en la interfaz manual (acordeones de ConfigurationView y pestañas del recinto). */
export type SectionId =
  | 'env' // Entorno y Atmósfera
  | 'venue' // Recinto (acústica de sala, solo interior)
  | 'main' // Sistema Principal (PA) y subgraves
  | 'monitors' // Monitores y Escenario
  | 'control' // Control FOH & Drive
  | 'targets' // Objetivos de Calibración
  | 'delays' // Torres de Delay
  | 'infra' // Infraestructura, Red y Seguridad (rigging, electricidad, red)
  | 'beamforming' // Beamforming (opciones del análisis)
  | 'internal'; // no visible para el usuario (historial, metadatos)

export type ParamKind = 'number' | 'integer' | 'boolean' | 'enum' | 'string' | 'catalog' | 'numberList' | 'object';

/**
 * Qué puede hacer la IA con un parámetro:
 *  - propose: puede proponer un valor; el usuario lo acepta, rechaza o ajusta (siempre validado).
 *  - confirm: además requiere una confirmación explícita aparte (seguridad estructural/eléctrica o coste logístico).
 *  - readonly: la IA no puede cambiarlo (identificadores, datos derivados, campos internos).
 */
export type AiAccess = 'propose' | 'confirm' | 'readonly';

/** Condición evaluable sobre el estado (todas las de una lista deben cumplirse). */
export interface Cond {
  path: string;
  op: 'eq' | 'neq' | 'in' | 'gt' | 'gte' | 'lt' | 'lte' | 'truthy' | 'falsy';
  value?: unknown;
}

export interface OptionSpec {
  value: string | number | boolean;
  label: string;
  /** Qué implica elegirla, en lenguaje llano (lo usa el asistente guiado para explicar las diferencias). */
  explanation: string;
}

export interface ParamSpec {
  /** Ruta en AppState: 'paBoxCount', 'roomDimensions.length', 'towers[].distance' (el índice se omite). */
  path: string;
  kind: ParamKind;
  /** Etiqueta tal como la ve el usuario en la interfaz manual. */
  label: string;
  description: string;
  section: SectionId;
  unit?: string;
  /** Rango válido: fuera de él la validación es un error. */
  min?: number;
  max?: number;
  step?: number;
  /** Rango habitual: fuera de él (pero dentro del válido) se avisa. */
  typicalMin?: number;
  typicalMax?: number;
  options?: OptionSpec[];
  /**
   * Para kind 'numberList': cómo se guarda en el proyecto ('csv' = texto "1, 1, 2" como `splayAngles`;
   * 'array' = number[]). `min`/`max` se aplican a cada elemento.
   */
  listFormat?: 'csv' | 'array';
  listLength?: { min?: number; max?: number };
  /** Catálogo del que debe salir el valor (kind 'catalog'). */
  catalog?: CatalogId;
  /** Valor por defecto: lo rellena el generador desde DEFAULT_STATE, no se escribe a mano. */
  default?: unknown;
  /** Solo tiene efecto si se cumplen estas condiciones (p. ej. dimensiones de sala solo en interior). */
  appliesWhen?: Cond[];
  appliesWhenText?: string;
  /** Parámetros de los que depende o con los que se relaciona. */
  relatedTo?: string[];
  /** Ids de módulos del motor (ModuleSpec.id) que lo consumen. */
  usedBy: string[];
  aiAccess: AiAccess;
  /** Norma, paper o criterio que respalda el rango o el valor recomendado. */
  reference?: string;
  /** Limitaciones conocidas de cómo el motor usa este parámetro. */
  limitations?: string[];
}

export type CatalogId = 'speakers.top' | 'speakers.sub' | 'speakers.fill' | 'monitors.wedge' | 'monitors.sidefill' | 'amplifiers' | 'consoles' | 'processors';

export interface CatalogEntry {
  /** Id estable (el que guarda el proyecto). */
  id: string;
  name: string;
  brand?: string;
  /** Datos relevantes para decidir (SPL máximo, peso, dispersión…); solo los que existen en el catálogo. */
  specs: Record<string, string | number | boolean | null>;
}

export interface CatalogSpec {
  id: CatalogId;
  label: string;
  entries: CatalogEntry[];
}

export type Severity = 'error' | 'warning' | 'info';

/** Regla determinista de validación: el motor de reglas (rules.ts) la ejecuta; aquí solo su descripción. */
export interface RuleSpec {
  id: string;
  title: string;
  description: string;
  severity: Severity;
  kind: 'range' | 'dependency' | 'compatibility' | 'consistency' | 'engine-limit';
  paths: string[];
  reference?: string;
}

/** Resultado de ejecutar una regla sobre un estado concreto. */
export interface Issue {
  ruleId: string;
  severity: Severity;
  paths: string[];
  message: string;
  /** Cambios que la propia regla recomienda (valores ya validados). */
  suggestion?: { path: string; value: unknown; why: string }[];
}

export type ActionPermission = 'user-only' | 'ai-propose' | 'ai-forbidden';

export interface ActionSpec {
  id: string;
  label: string;
  /** Pantalla o control donde se ejecuta. */
  where: string;
  description: string;
  permission: ActionPermission;
  /** Función de plan necesaria, si la hay. */
  requires?: 'pro' | 'team' | null;
}

export interface ModuleSpec {
  id: string;
  label: string;
  kind: 'screen' | 'panel' | 'tool' | 'engine';
  description: string;
  /** Rutas de AppState que lee. */
  inputs: string[];
  /** Claves de CalculationResult (o de la pantalla) que produce. */
  outputs: string[];
  reference?: string;
  limitations?: string[];
}

export interface ResultSpec {
  path: string;
  label: string;
  unit?: string;
  meaning: string;
  producedBy: string;
}

export interface AppInventory {
  schemaVersion: string;
  /** Huella del texto de AppState en types.ts: permite ver si el inventario está al día. */
  sourceHash: string;
  sections: { id: SectionId; label: string; description: string }[];
  params: ParamSpec[];
  rules: RuleSpec[];
  actions: ActionSpec[];
  modules: ModuleSpec[];
  results: ResultSpec[];
  catalogs: CatalogSpec[];
  /** Limitaciones transversales del producto (lo que no se puede configurar/representar). */
  limitations: string[];
}

// ---------------------------------------------------------------------------
// 2. Propuestas de la IA y su validación
// ---------------------------------------------------------------------------

export type ProposalBasis = 'user_request' | 'project_state' | 'engine_rule' | 'documentation' | 'assumption';

export interface ConfigProposal {
  /** 'p1', 'p2'… (lo asigna el Worker). */
  id: string;
  /** Ruta del registro con índice cuando es un array: 'towers[0].distance'. */
  path: string;
  value: unknown;
  /** Por qué, en español y en una o dos frases. */
  rationale: string;
  basis: ProposalBasis[];
  confidence: 'high' | 'medium' | 'low';
  /** Números [n] de las fuentes de documentación citadas. */
  sourceRefs?: number[];
}

export type RejectionReason = 'unknown_path' | 'readonly' | 'out_of_range' | 'invalid_type' | 'invalid_option' | 'not_applicable' | 'duplicate' | 'malformed';

export interface RejectedProposal {
  path: string;
  value: unknown;
  reason: RejectionReason;
  message: string;
  /**
   * Solo con reason 'duplicate': id de la propuesta YA enviada que otra posterior (misma ruta) sustituye
   * ("la última gana"). El cliente debe retirar esa propuesta; la posterior llega en su propio evento `proposal`.
   */
  proposalId?: string;
}

/** Propuesta que superó la validación determinista del Worker (el cliente la vuelve a validar al aplicarla). */
export interface ValidatedProposal extends ConfigProposal {
  /** Debe confirmarse por separado (AiAccess 'confirm'). */
  requiresConfirmation: boolean;
  /** Avisos de rango habitual, dependencias o reglas, sin bloquear. */
  warnings: string[];
}

export type ConfigureIntent = 'prefill' | 'review';

export interface ConfigureRequest {
  intent: ConfigureIntent;
  /** Texto libre del usuario (prefill) o la pregunta de revisión (review). Máx. 2.000 caracteres. */
  request?: string;
  /** Respuestas del asistente guiado hasta ese momento (ruta → valor). */
  answers?: Record<string, unknown>;
  /** Configuración actual del proyecto (AppState sin historial). */
  config: Record<string, unknown>;
  /** Resumen compacto de los resultados del motor, si ya se calcularon. */
  results?: Record<string, unknown>;
  /** Incidencias de las reglas deterministas ya detectadas en el cliente. */
  issues?: Issue[];
}

// ---------------------------------------------------------------------------
// 3. Progreso (solo se emite lo realmente ejecutado; ver progress.ts)
// ---------------------------------------------------------------------------

export type ProgressStepId =
  | 'request' // Worker: lectura y validación de la solicitud
  | 'knowledge' // Worker: búsqueda en el manual y la base científica
  | 'inventory' // Worker: selección de parámetros y reglas pertinentes del inventario
  | 'context' // Worker: lectura de la configuración del proyecto
  | 'model' // Worker: respuesta del modelo (primer fragmento recibido)
  | 'validate' // Worker: validación determinista de las propuestas
  | 'rules' // Cliente: ejecución de las reglas deterministas
  | 'engine' // Cliente: ejecución del motor de cálculo con la configuración propuesta
  | 'compare' // Cliente: comparación entre resultados actuales y propuestos
  | 'limits' // Cliente: cotejo con las limitaciones conocidas
  | 'done';

export type ProgressStatus = 'start' | 'ok' | 'warn' | 'fail';

export interface ProgressEvent {
  type: 'progress';
  step: ProgressStepId;
  status: ProgressStatus;
  /** Texto para el usuario (ver PROGRESS_LABELS). */
  label: string;
  /** Dato verificable de la operación ("5 fuentes", "3 de 4 propuestas válidas"). */
  detail?: string;
  /** Duración medida de la operación, en ms (cuando termina). */
  ms?: number;
}

// ---------------------------------------------------------------------------
// 4. Cambios aplicados e historial (permite deshacer)
// ---------------------------------------------------------------------------

export type ChangeSource = 'wizard' | 'ai' | 'review' | 'undo';

export interface ConfigChange {
  path: string;
  before: unknown;
  after: unknown;
  source: ChangeSource;
  /** Id de la propuesta de la IA de la que procede, si la hay. */
  proposalId?: string;
}

export interface ConfigChangeSet {
  id: string;
  /** Epoch ms. */
  at: number;
  label: string;
  changes: ConfigChange[];
  /** Registro de ejecución asociado (ConfigRunRecord.id). */
  runId?: string;
  undone?: boolean;
}

/** Máximo de conjuntos de cambios que se conservan en el proyecto. */
export const MAX_CHANGE_SETS = 20;

// ---------------------------------------------------------------------------
// 5. Hallazgos y pruebas
// ---------------------------------------------------------------------------

export type FindingSeverity = 'critical' | 'warning' | 'recommendation' | 'info';

/**
 * Naturaleza del hallazgo. Se distinguen porque no se resuelven igual:
 *  - config: problema de la configuración del usuario (no de la aplicación).
 *  - ux: dificultad de uso o información que la interfaz no da.
 *  - defect: defecto de implementación (la aplicación hace algo incorrecto o inconsistente).
 *  - engine_limit: limitación real del motor (no puede representar o calcular lo pedido).
 *  - ai_context: la IA carece de información documentada para responder con fundamento.
 */
export type FindingClass = 'config' | 'ux' | 'defect' | 'engine_limit' | 'ai_context';

export interface Finding {
  id: string;
  severity: FindingSeverity;
  class: FindingClass;
  title: string;
  detail: string;
  paths?: string[];
  source: 'rule' | 'engine' | 'ai' | 'check' | 'audit';
  /** Acción recomendada para resolverlo. */
  action?: string;
  expected?: unknown;
  obtained?: unknown;
  reference?: string;
}

/** Comparación entre un resultado esperado (con su criterio de aceptación) y el obtenido. */
export interface Comparison {
  id: string;
  title: string;
  /** Criterio de aceptación, p. ej. "|Δ| ≤ 0.1 dB". */
  criterion: string;
  expected: number | string | boolean | null;
  obtained: number | string | boolean | null;
  unit?: string;
  /** true si cumple el criterio; null si no hay referencia fiable (no concluyente). */
  pass: boolean | null;
  /** Referencia independiente usada; 'none' si no existe. */
  reference: string;
  note?: string;
}

// ---------------------------------------------------------------------------
// 6. Registro de ejecuciones (reproducible; sin secretos ni datos personales)
// ---------------------------------------------------------------------------

export type RunMode = 'wizard' | 'review' | 'audit';

export interface ConfigRunRecord {
  id: string;
  schemaVersion: string;
  engineVersion: string;
  /** Epoch ms. */
  createdAt: number;
  projectId: string | null;
  mode: RunMode;
  /** Solicitud original del usuario (recortada a 2.000 caracteres). */
  request?: string;
  /** Configuración de partida y final (AppState sin historial). */
  initialConfig: Record<string, unknown>;
  finalConfig?: Record<string, unknown>;
  rules: { id: string; hit: boolean; severity: Severity }[];
  engine?: { ran: boolean; ms: number; summary: Record<string, number | string | boolean | null>; warnings: string[]; error?: string };
  ai?: {
    used: boolean;
    ms?: number;
    inputTokens?: number;
    outputTokens?: number;
    proposals: ValidatedProposal[];
    rejected: RejectedProposal[];
    questions: string[];
    error?: { code: string; message: string };
  };
  decisions: { proposalId: string; decision: 'accepted' | 'rejected' | 'adjusted'; appliedValue?: unknown }[];
  changes: ConfigChange[];
  issues: Issue[];
  findings: Finding[];
  comparisons: Comparison[];
  limitations: string[];
  progress: ProgressEvent[];
  timings: { totalMs: number };
}

/** Tamaño máximo de un registro al guardarlo en el servidor (bytes de JSON). */
export const MAX_RUN_RECORD_BYTES = 120_000;

/** Máximo de registros por usuario en el servidor (los más antiguos se borran al guardar uno nuevo). */
export const MAX_RUNS_PER_USER = 200;
/** Antigüedad máxima de un registro en el servidor, en días. */
export const MAX_RUN_AGE_DAYS = 180;

/** Resumen de un registro para listados (GET /api/config-runs). El registro completo se pide por id. */
export interface ConfigRunSummary {
  id: string;
  /** Fecha de guardado en el servidor (ISO-8601). */
  savedAt: string;
  /** Epoch ms del registro (ConfigRunRecord.createdAt). */
  createdAt: number;
  projectId: string | null;
  mode: RunMode;
  /** Primeros 200 caracteres de la solicitud, si la hubo. */
  request?: string;
  proposals: number;
  rejected: number;
  decisions: number;
  changes: number;
  issues: number;
  findings: number;
  aiUsed: boolean;
  engineRan: boolean;
  totalMs: number;
  /** Tamaño del registro guardado (bytes de JSON). */
  bytes: number;
}
