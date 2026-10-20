/**
 * Cliente de la API de LiveSync Pro (Cloudflare Worker, mismo origen: /api/*).
 * Reemplaza a supabase-js. La sesión viaja en una cookie HttpOnly que el
 * navegador envía sola; aquí nunca se manejan tokens ni secretos.
 */
import type { LaunchPromo, UserProfile } from '../types';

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

export interface AiStatus {
  /** Plan efectivo y modo de IA (servidores con el contrato de planes). */
  plan?: string;
  ai?: 'full' | 'trial';
  /** Plan Gratis: preguntas de bienvenida que quedan. */
  trial_remaining?: number;
  providers: { id: 'anthropic' | 'openai' | 'meta' | 'muse'; model: string; /** El proveedor puede usar las conversaciones para entrenar (Meta, tier contributor). */ trains_on_data?: boolean }[];
  default_provider: string | null;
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

  // Público (sin sesión): oferta de lanzamiento activa o null (docs/ESTRATEGIA_CRECIMIENTO.md §6).
  publicPromo: () => request<PublicPromoResponse>('GET', '/public/promo').then((r) => r?.promo ?? null),
};

// ---------------------------------------------------------------------------
// Chat de IA en streaming (SSE sobre fetch POST)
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

export interface ChatDone {
  provider: string;
  model: string;
  stop_reason: string;
  cost_usd: number;
  /** Plan Gratis: preguntas de bienvenida que quedan tras esta respuesta. */
  trial_remaining?: number;
}

export async function streamAiChat(
  params: { messages: ChatTurn[]; provider?: string; context?: unknown },
  handlers: { onDelta: (text: string) => void; onDone?: (info: ChatDone) => void; onSources?: (items: ChatSource[]) => void },
  signal?: AbortSignal,
): Promise<void> {
  let res: Response;
  try {
    res = await fetch('/api/ai/chat', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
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
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buf.indexOf('\n\n')) >= 0) {
      const raw = buf.slice(0, idx).trim();
      buf = buf.slice(idx + 2);
      if (!raw.startsWith('data:')) continue;
      let evt: any;
      try {
        evt = JSON.parse(raw.slice(5).trim());
      } catch {
        continue;
      }
      if (evt.type === 'delta') handlers.onDelta(evt.text);
      else if (evt.type === 'sources') handlers.onSources?.(evt.items ?? []);
      else if (evt.type === 'done') handlers.onDone?.(evt);
      else if (evt.type === 'error') throw new ApiError(502, evt.code, evt.message);
    }
  }
}
