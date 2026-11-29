/**
 * Cliente de la API de LiveSync Pro (Cloudflare Worker, mismo origen: /api/*).
 * Reemplaza a supabase-js. La sesión viaja en una cookie HttpOnly que el
 * navegador envía sola; aquí nunca se manejan tokens ni secretos.
 */
import type { LaunchPromo, UserProfile } from '../types';
import type {
  ConfigRunRecord,
  ConfigRunSummary,
  ConfigureRequest,
  ProgressEvent,
  RejectedProposal,
  ValidatedProposal,
} from '../shared/schema/types';
import { readSseStream } from './sse';

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Sin conexión con el servidor');
  }
  const text = await res.text();
  let data: any = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    throw new ApiError(res.status, data?.error?.code ?? 'HTTP_ERROR', data?.error?.message ?? `Error ${res.status}`);
  }
  return data as T;
}

// ---------------------------------------------------------------------------
// Tipos de la API
// ---------------------------------------------------------------------------
export interface ApiProject {
  id: string;
  user_id: string;
  team_id: string | null;
  name: string;
  data: Record<string, unknown>;
  version: number;
  created_at: string;
  updated_at: string;
}

export interface TeamMember {
  id: string;
  email: string;
  name: string | null;
  role: 'owner' | 'member';
}

export interface TeamInfo {
  id: string;
  name: string;
  owner_email: string | null;
  is_owner: boolean;
  join_code?: string;
  max_members: number;
  members?: TeamMember[];
}

/**
 * Estado del asistente de IA. La interfaz no conoce el proveedor ni el modelo (el servidor decide): solo si hay
 * asistente disponible y si las conversaciones pueden usarse para mejorar el modelo (hay que avisarlo al usuario).
 */
export interface AiStatus {
  /** Plan efectivo y modo de IA. */
  plan: string;
  ai: 'full' | 'trial';
  /** Plan Gratis: preguntas de bienvenida que quedan. */
  trial_remaining?: number;
  /** Hay un proveedor habilitado y configurado en el servidor. */
  available: boolean;
  /** El proveedor puede usar las preguntas y respuestas para mejorar sus modelos (modalidad «contributor»). */
  shares_data: boolean;
  spent_today_usd: number;
  daily_budget_usd: number;
}

export type PlanKey = 'core' | 'partner' | 'corporate';
export type BillingInterval = 'month' | 'year';

export interface PublicPromoResponse {
  promo: LaunchPromo | null;
}

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------
export const api = {
  // Autenticación
  loginWithGoogle(next: string = window.location.pathname + window.location.search) {
    window.location.href = `/api/auth/google/start?next=${encodeURIComponent(next)}`;
  },
  me: () => request<{ user: UserProfile }>('GET', '/auth/me').then((r) => r.user),
  logout: () => request<{ ok: true }>('POST', '/auth/logout'),
  /** Derecho de supresión: borra la cuenta y sus datos personales. `confirm` es el correo de la cuenta, escrito tal cual. */
  deleteAccount: (confirm: string) => request<{ ok: true }>('DELETE', '/auth/account', { confirm }),

  // Proyectos
  listProjects: () => request<{ projects: ApiProject[] }>('GET', '/projects').then((r) => r.projects),
  saveProject: (id: string, payload: { name: string; data: Record<string, unknown>; team_id: string | null }) =>
    request<{ project: ApiProject }>('PUT', `/projects/${id}`, payload).then((r) => r.project),
  deleteProject: (id: string) => request<{ ok: true }>('DELETE', `/projects/${id}`),

  // Equipos
  myTeam: () => request<{ team: TeamInfo | null }>('GET', '/teams/me').then((r) => r.team),
  createTeam: () => request<{ team: { id: string; join_code: string; name: string }; created: boolean }>('POST', '/teams'),
  joinTeam: (code: string) => request<{ ok: true; team: { id: string; name: string } }>('POST', '/teams/join', { code }),
  leaveTeam: () => request<{ ok: true }>('POST', '/teams/leave'),
  kickMember: (memberId: string) => request<{ ok: true }>('DELETE', `/teams/members/${memberId}`),
  dissolveTeam: () => request<{ ok: true; members_affected: number }>('POST', '/teams/dissolve'),
  rotateTeamCode: () => request<{ join_code: string }>('POST', '/teams/rotate-code'),

  // Licencias
  redeemLicense: (code: string) => request<{ ok: true; message: string; team_code?: string }>('POST', '/licenses/redeem', { code }),

  // Pagos (el usuario lo determina la sesión, nunca el cliente)
  checkout: (plan: PlanKey, interval: BillingInterval) => request<{ url: string }>('POST', '/billing/checkout', { plan, interval }),
  portal: () => request<{ url: string }>('POST', '/billing/portal'),

  // IA
  aiStatus: () => request<AiStatus>('GET', '/ai/status'),

  // Registro de ejecuciones del asistente de configuración (solo el propietario; el servidor redacta secretos y correos).
  // saveConfigRun devuelve el id DEFINITIVO del registro (puede diferir del enviado si ese id ya era de otro usuario).
  saveConfigRun: (record: ConfigRunRecord) => request<{ id: string }>('POST', '/config-runs', record),
  listConfigRuns: (projectId: string | null) =>
    request<{ runs: ConfigRunSummary[] }>('GET', `/config-runs${projectId ? `?project_id=${encodeURIComponent(projectId)}` : ''}`).then((r) => r.runs),
  getConfigRun: (id: string) => request<{ run: ConfigRunRecord }>('GET', `/config-runs/${encodeURIComponent(id)}`).then((r) => r.run),
  deleteConfigRun: (id: string) => request<{ ok: true }>('DELETE', `/config-runs/${encodeURIComponent(id)}`),

  // Público (sin sesión): oferta de lanzamiento activa o null (docs/ESTRATEGIA_CRECIMIENTO.md §6).
  publicPromo: () => request<PublicPromoResponse>('GET', '/public/promo').then((r) => r?.promo ?? null),
};

// ---------------------------------------------------------------------------
// IA en streaming (SSE sobre fetch POST): chat y configuración asistida
// ---------------------------------------------------------------------------
export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface ChatSource {
  n: number;
  title: string;
  source: 'manual' | 'ciencia';
  /** Página interna (/manual/#id, /ciencia/#id). */
  url: string | null;
  citation: string | null;
  /** Fuente original (paper, norma, DOI) cuando existe. */
  source_url?: string | null;
}

/** Fin de una respuesta en streaming (no incluye proveedor ni modelo). */
export interface ChatDone {
  /** Duración total en el servidor, ms. */
  ms: number;
  stop_reason?: string;
  cost_usd: number;
  /** Plan Gratis: preguntas de bienvenida que quedan tras esta respuesta. */
  trial_remaining?: number;
}

export type ConfigureDone = ChatDone;

/**
 * POST + lectura del flujo SSE. Los errores HTTP previos al flujo (límites del plan, presupuesto, validación) se lanzan
 * como ApiError con el código del servidor; un evento `error` dentro del flujo también. Un aborto termina en silencio.
 */
async function postEventStream(path: string, payload: unknown, onEvent: (evt: any) => void, signal?: AbortSignal): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') return;
    throw new ApiError(0, 'NETWORK', 'Sin conexión con el servidor');
  }
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data?.error?.code ?? 'HTTP_ERROR', data?.error?.message ?? `Error ${res.status}`);
  }
  await readSseStream(
    res.body,
    (evt) => {
      if (evt?.type === 'error') throw new ApiError(502, evt.code ?? 'AI_ERROR', evt.message ?? 'El asistente no pudo completar la solicitud.');
      onEvent(evt);
    },
    signal,
  );
}

export async function streamAiChat(
  params: { messages: ChatTurn[]; context?: unknown },
  handlers: {
    onDelta: (text: string) => void;
    onDone?: (info: ChatDone) => void;
    onSources?: (items: ChatSource[]) => void;
    /** Pasos reales del servidor (solicitud, documentación, inventario, contexto, modelo). */
    onProgress?: (event: ProgressEvent) => void;
  },
  signal?: AbortSignal,
): Promise<void> {
  await postEventStream(
    '/ai/chat',
    // Solo viajan los mensajes y el contexto: el servidor decide el proveedor y el modelo.
    { messages: params.messages, ...(params.context !== undefined ? { context: params.context } : {}) },
    (evt) => {
      switch (evt?.type) {
        case 'progress':
          handlers.onProgress?.(evt as ProgressEvent);
          break;
        case 'delta':
          handlers.onDelta(evt.text);
          break;
        case 'sources':
          handlers.onSources?.(evt.items ?? []);
          break;
        case 'done':
          handlers.onDone?.(evt as ChatDone);
          break;
      }
    },
    signal,
  );
}

/**
 * Configuración asistida: la IA PROPONE, el servidor valida cada propuesta y el usuario decide (nada se aplica aquí).
 * Los eventos llegan a medida que se producen: progreso real, fuentes, resumen, propuestas validadas, propuestas
 * descartadas con motivo (`onRejected`; con reason 'duplicate' y proposalId la propuesta ya enviada con ese id queda
 * sustituida por otra posterior), preguntas y fin.
 */
export async function streamConfigure(
  req: ConfigureRequest,
  handlers: {
    onProgress?: (event: ProgressEvent) => void;
    onSources?: (items: ChatSource[]) => void;
    onSummary?: (text: string) => void;
    onProposal?: (proposal: ValidatedProposal) => void;
    onRejected?: (rejected: RejectedProposal) => void;
    onQuestion?: (text: string) => void;
    onDone?: (info: ConfigureDone) => void;
  },
  signal?: AbortSignal,
): Promise<void> {
  await postEventStream(
    '/ai/configure',
    req,
    (evt) => {
      switch (evt?.type) {
        case 'progress':
          handlers.onProgress?.(evt as ProgressEvent);
          break;
        case 'sources':
          handlers.onSources?.(evt.items ?? []);
          break;
        case 'summary':
          handlers.onSummary?.(evt.text);
          break;
        case 'proposal':
          if (evt.proposal) handlers.onProposal?.(evt.proposal as ValidatedProposal);
          break;
        case 'rejected':
          if (evt.rejected) handlers.onRejected?.(evt.rejected as RejectedProposal);
          break;
        case 'question':
          handlers.onQuestion?.(evt.text);
          break;
        case 'done':
          handlers.onDone?.(evt as ConfigureDone);
          break;
      }
    },
    signal,
  );
}
