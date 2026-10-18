import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

// Contrato §10 (docs/ESTRATEGIA_CRECIMIENTO.md): 403 FREE_PROJECT_LIMIT al crear el 4.º proyecto propio.
const apiMock = vi.hoisted(() => ({
  me: vi.fn(),
  listProjects: vi.fn(),
  saveProject: vi.fn(),
  myTeam: vi.fn(),
}));

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../../lib/api')>('../../lib/api');
  return { ...actual, api: { ...actual.api, ...apiMock } };
});

import { ApiError } from '../../lib/api';
import { useProjectManager } from '../../hooks/useProjectManager';

const FREE_USER = {
  id: 'u1',
  email: 'ingeniero@example.com',
  subscription_status: 'expired' as const,
  has_access: false,
  plan: 'free' as const,
  features: {
    cloud_projects_limit: 3,
    own_projects: 0,
    export_cad: false,
    export_clean_pdf: false,
    full_band_maps: false,
    ai: 'trial' as const,
    ai_trial_remaining: 3,
    teams: false,
  },
};

const apiProject = (id: string, userId = 'u1') => ({
  id,
  user_id: userId,
  team_id: null,
  name: `P ${id}`,
  data: {},
  version: 1,
  created_at: '2026-10-01T00:00:00Z',
  updated_at: '2026-10-01T00:00:00Z',
});

async function mountWith(projects: ReturnType<typeof apiProject>[]) {
  apiMock.me.mockResolvedValue(FREE_USER);
  apiMock.listProjects.mockResolvedValue(projects);
  const onUpgradeRequired = vi.fn();
  const hook = renderHook(() => useProjectManager({ onUpgradeRequired }));
  await waitFor(() => expect(hook.result.current.viewMode).toBe('app'));
  await waitFor(() => expect(hook.result.current.projects).toHaveLength(projects.length));
  return { hook, onUpgradeRequired };
}

describe('límite de proyectos del plan Gratis', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it('un usuario sin plan de pago entra a la app (no a una pantalla bloqueada)', async () => {
    const { hook } = await mountWith([]);
    expect(hook.result.current.plan).toBe('free');
    expect(hook.result.current.features.cloud_projects_limit).toBe(3);
  });

  it('con 3 proyectos propios, crear el 4.º abre el paywall sin crear nada en local', async () => {
    const { hook, onUpgradeRequired } = await mountWith([apiProject('a'), apiProject('b'), apiProject('c')]);
    let created: boolean | undefined;
    await act(async () => {
      created = await hook.result.current.actions.createProject('Nuevo', '', false);
    });
    expect(created).toBe(false);
    expect(onUpgradeRequired).toHaveBeenCalledWith('projects');
    expect(hook.result.current.projects).toHaveLength(3);
    expect(apiMock.saveProject).not.toHaveBeenCalled();
  });

  it('los proyectos de equipo creados por otros no cuentan para el límite', async () => {
    const { hook, onUpgradeRequired } = await mountWith([apiProject('a'), apiProject('b'), apiProject('t', 'otro')]);
    expect(hook.result.current.ownProjects).toBe(2);
    apiMock.saveProject.mockImplementation(async (id: string) => apiProject(id));
    await act(async () => {
      await hook.result.current.actions.createProject('Tercero', '', false);
    });
    expect(onUpgradeRequired).not.toHaveBeenCalled();
    expect(hook.result.current.projects).toHaveLength(4);
  });

  it('si el servidor responde FREE_PROJECT_LIMIT, revierte el proyecto local y abre el paywall', async () => {
    const { hook, onUpgradeRequired } = await mountWith([apiProject('a'), apiProject('b')]);
    apiMock.saveProject.mockRejectedValue(new ApiError(403, 'FREE_PROJECT_LIMIT', 'Límite del plan Gratis'));
    await act(async () => {
      await hook.result.current.actions.createProject('Tercero', '', false);
    });
    await waitFor(() => expect(onUpgradeRequired).toHaveBeenCalledWith('projects'));
    expect(hook.result.current.projects.map((p) => p.id).sort()).toEqual(['a', 'b']);
    expect(hook.result.current.activeProjectId).toBeNull();
    expect(hook.result.current.syncStatus).not.toBe('error');
  });

  it('los proyectos existentes se siguen editando aunque haya más de 3', async () => {
    const { hook, onUpgradeRequired } = await mountWith([apiProject('a'), apiProject('b'), apiProject('c'), apiProject('d')]);
    act(() => hook.result.current.actions.openProject('d'));
    act(() => hook.result.current.actions.updateProjectData({ targetSPL: 99 }));
    expect(hook.result.current.state.targetSPL).toBe(99);
    expect(onUpgradeRequired).not.toHaveBeenCalled();
  });

  it('duplicar también respeta el límite', async () => {
    const { hook, onUpgradeRequired } = await mountWith([apiProject('a'), apiProject('b'), apiProject('c')]);
    await act(async () => {
      await hook.result.current.actions.duplicateProject(hook.result.current.projects[0]);
    });
    expect(onUpgradeRequired).toHaveBeenCalledWith('projects');
    expect(hook.result.current.projects).toHaveLength(3);
  });

  it('cuenta las preguntas de bienvenida tras cada respuesta (valor del servidor si llega)', async () => {
    const { hook } = await mountWith([]);
    act(() => hook.result.current.actions.consumeAiTrial());
    expect(hook.result.current.features.ai_trial_remaining).toBe(2);
    act(() => hook.result.current.actions.consumeAiTrial(0));
    expect(hook.result.current.features.ai_trial_remaining).toBe(0);
  });
});
