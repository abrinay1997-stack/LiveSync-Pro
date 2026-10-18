import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// Ingeniero IA en el plan Gratis: 3 preguntas de bienvenida, contador tras cada respuesta y bloque de
// Pro con AI_TRIAL_USED / AI_FREE_CAPACITY (docs/ESTRATEGIA_CRECIMIENTO.md §9-§10).
const mocks = vi.hoisted(() => ({ aiStatus: vi.fn(), streamAiChat: vi.fn() }));

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../../lib/api')>('../../lib/api');
  return { ...actual, api: { ...actual.api, aiStatus: mocks.aiStatus }, streamAiChat: mocks.streamAiChat };
});

import { ApiError } from '../../lib/api';
import { AssistantPanel } from '../../components/ai/AssistantPanel';
import { featuresFor } from '../../lib/plan';
import { REFERENCE_STATE as referenceState } from '../fixtures/referenceProject';

const free = (remaining: number) => ({ ...featuresFor({ has_access: false }), ai_trial_remaining: remaining });

function renderPanel(remaining: number) {
  const onAnswered = vi.fn();
  const onTrialSync = vi.fn();
  const onUpgrade = vi.fn();
  const utils = render(
    <AssistantPanel
      projectName="Prueba"
      state={referenceState}
      result={null}
      features={free(remaining)}
      onAnswered={onAnswered}
      onTrialSync={onTrialSync}
      onUpgrade={onUpgrade}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /Abrir asistente/ }));
  return { ...utils, onAnswered, onTrialSync, onUpgrade };
}

async function ask(text: string) {
  const box = await screen.findByLabelText('Pregunta para el asistente');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Enviar pregunta' })).toBeDefined());
  fireEvent.change(box, { target: { value: text } });
  await waitFor(() => expect((screen.getByRole('button', { name: 'Enviar pregunta' }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: 'Enviar pregunta' }));
}

describe('Ingeniero IA en el plan Gratis', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.aiStatus.mockResolvedValue({
      ai: 'trial',
      trial_remaining: 3,
      providers: [{ id: 'anthropic', model: 'x' }],
      default_provider: 'anthropic',
      spent_today_usd: 0,
      daily_budget_usd: 0.5,
    });
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('muestra el distintivo "N preguntas gratis" y actualiza el contador con trial_remaining', async () => {
    mocks.streamAiChat.mockImplementation(async (_p, h) => {
      h.onDelta('Respuesta');
      h.onDone({ provider: 'anthropic', model: 'x', stop_reason: 'end_turn', cost_usd: 0.01, trial_remaining: 2 });
    });
    const { onAnswered, onTrialSync } = renderPanel(3);
    expect(screen.getAllByText('3 preguntas gratis').length).toBeGreaterThan(0);
    await waitFor(() => expect(onTrialSync).toHaveBeenCalledWith(3));
    await ask('¿Delay de las torres?');
    await waitFor(() => expect(onAnswered).toHaveBeenCalledWith(2));
    expect(await screen.findByText('Respuesta')).toBeInTheDocument();
  });

  it('sin trial_remaining en la respuesta, pide restar una en local', async () => {
    mocks.streamAiChat.mockImplementation(async (_p, h) => {
      h.onDelta('Ok');
      h.onDone({ provider: 'anthropic', model: 'x', stop_reason: 'end_turn', cost_usd: 0.01 });
    });
    const { onAnswered } = renderPanel(2);
    await ask('Hola');
    await waitFor(() => expect(onAnswered).toHaveBeenCalledWith(undefined));
  });

  it('con 0 preguntas muestra el bloque de Pro en lugar del campo de texto', async () => {
    renderPanel(0);
    expect(screen.getByText('Usaste tus 3 preguntas de bienvenida')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Desbloquear Pro/ })).toBeInTheDocument();
    expect(screen.queryByLabelText('Pregunta para el asistente')).toBeNull();
    expect(screen.getByText(/Pro incluye el Ingeniero IA completo/)).toBeInTheDocument();
  });

  it('AI_TRIAL_USED: bloque de Pro, contador a 0 y la pregunta vuelve al campo de texto', async () => {
    mocks.streamAiChat.mockRejectedValue(new ApiError(403, 'AI_TRIAL_USED', 'Ya usaste tus preguntas'));
    const { onTrialSync, onUpgrade } = renderPanel(1);
    await ask('Mi pregunta');
    expect(await screen.findByText('Usaste tus 3 preguntas de bienvenida')).toBeInTheDocument();
    expect(onTrialSync).toHaveBeenCalledWith(0);
    expect(screen.queryByText('Mi pregunta')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Comparar Gratis y Pro' }));
    expect(onUpgrade).toHaveBeenCalledWith('ai');
  });

  it('AI_FREE_CAPACITY: explica el cupo diario sin gastar preguntas', async () => {
    mocks.streamAiChat.mockRejectedValue(new ApiError(429, 'AI_FREE_CAPACITY', 'Cupo agotado'));
    const { onTrialSync } = renderPanel(3);
    await ask('Otra');
    expect(await screen.findByText('El cupo gratuito de hoy está completo')).toBeInTheDocument();
    expect(onTrialSync).not.toHaveBeenCalledWith(0);
  });

  it('plan de pago: sin distintivo ni bloque', async () => {
    render(<AssistantPanel projectName="P" state={referenceState} result={null} features={featuresFor({ has_access: true })} />);
    fireEvent.click(screen.getByRole('button', { name: /Abrir asistente/ }));
    expect(screen.queryByText(/preguntas gratis/)).toBeNull();
    expect(await screen.findByLabelText('Pregunta para el asistente')).toBeInTheDocument();
  });
});
