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
      plan: 'free',
      ai: 'trial',
      trial_remaining: 3,
      available: true,
      shares_data: false,
      spent_today_usd: 0,
      daily_budget_usd: 0.5,
    });
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('muestra el distintivo "N preguntas gratis" y actualiza el contador con trial_remaining', async () => {
    mocks.streamAiChat.mockImplementation(async (_p, h) => {
      h.onDelta('Respuesta');
      h.onDone({ ms: 900, stop_reason: 'end_turn', cost_usd: 0.01, trial_remaining: 2 });
    });
    const { onAnswered, onTrialSync } = renderPanel(3);
    expect(screen.getAllByText('3 preguntas gratis').length).toBeGreaterThan(0);
    await waitFor(() => expect(onTrialSync).toHaveBeenCalledWith(3));
    await ask('¿Delay de las torres?');
    await waitFor(() => expect(onAnswered).toHaveBeenCalledWith(2));
    expect(await screen.findByText('Respuesta')).toBeInTheDocument();
  });

  // Staging, 2026-10-21: el flujo terminó sin una sola palabra y la burbuja quedó con el indicador de carga para siempre.
  it('un flujo que termina SIN texto muestra un mensaje, no un indicador de carga eterno', async () => {
    mocks.streamAiChat.mockImplementation(async (_p, h) => {
      h.onDone({ ms: 900, stop_reason: 'length', cost_usd: 0.001, trial_remaining: 3 });
    });
    const { container } = renderPanel(3);
    await ask('Revisa mi diseño y dime los 3 mayores riesgos, con números.');
    expect(await screen.findByText(/El asistente no devolvió respuesta/)).toBeInTheDocument();
    expect(container.ownerDocument.querySelector('.animate-spin')).toBeNull();
  });

  it('un error del servidor (p. ej. respuesta vacía del modelo) se muestra tal cual y sin indicador de carga', async () => {
    mocks.streamAiChat.mockRejectedValue(new ApiError(502, 'AI_EMPTY_RESPONSE', 'El asistente agotó su límite de respuesta sin llegar a escribirla.'));
    const { container } = renderPanel(3);
    await ask('Revisa mi diseño');
    expect(await screen.findByText(/agotó su límite de respuesta/)).toBeInTheDocument();
    expect(container.ownerDocument.querySelector('.animate-spin')).toBeNull();
  });

  it('sin trial_remaining en la respuesta, pide restar una en local', async () => {
    mocks.streamAiChat.mockImplementation(async (_p, h) => {
      h.onDelta('Ok');
      h.onDone({ ms: 900, stop_reason: 'end_turn', cost_usd: 0.01 });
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

  it('IA centralizada: sin selector de modelo ni nombres de proveedor, y la petición no envía proveedor', async () => {
    mocks.aiStatus.mockResolvedValue({ plan: 'core', ai: 'full', available: true, shares_data: true, spent_today_usd: 0, daily_budget_usd: 0.5 });
    mocks.streamAiChat.mockImplementation(async (_p, h) => {
      h.onDelta('Ok');
      h.onDone({ ms: 800, stop_reason: 'end_turn', cost_usd: 0.001 });
    });
    render(<AssistantPanel projectName="P" state={referenceState} result={null} features={featuresFor({ has_access: true })} />);
    fireEvent.click(screen.getByRole('button', { name: /Abrir asistente/ }));
    await ask('Hola');
    await waitFor(() => expect(mocks.streamAiChat).toHaveBeenCalled());
    expect(mocks.streamAiChat.mock.calls[0][0]).not.toHaveProperty('provider');
    expect(screen.queryByRole('combobox')).toBeNull();
    const text = document.body.textContent ?? '';
    for (const name of ['Claude', 'Anthropic', 'OpenAI', 'Llama', 'Muse', 'Meta', 'GPT']) expect(text).not.toContain(name);
    // el aviso de datos es neutro: dice qué pasa con los datos, no quién es el proveedor
    expect(await screen.findByText(/pueden usarse para mejorar el modelo del asistente/)).toBeInTheDocument();
  });

  it('muestra el progreso real que envía el servidor mientras responde', async () => {
    mocks.aiStatus.mockResolvedValue({ plan: 'core', ai: 'full', available: true, shares_data: false, spent_today_usd: 0, daily_budget_usd: 0.5 });
    let release: () => void = () => {};
    mocks.streamAiChat.mockImplementation(async (_p, h) => {
      h.onProgress({ step: 'knowledge', status: 'ok', label: 'Documentación consultada', detail: '3 fragmentos', ms: 12 });
      h.onProgress({ step: 'model', status: 'start', label: 'Esperando al modelo' });
      await new Promise<void>((r) => { release = r; });
      h.onDelta('Listo');
      h.onDone({ ms: 700, stop_reason: 'end_turn', cost_usd: 0.001 });
    });
    render(<AssistantPanel projectName="P" state={referenceState} result={null} features={featuresFor({ has_access: true })} />);
    fireEvent.click(screen.getByRole('button', { name: /Abrir asistente/ }));
    await ask('Hola');
    expect(await screen.findByText(/Documentación consultada/)).toBeInTheDocument();
    expect(screen.getByText(/Esperando al modelo/)).toBeInTheDocument();
    release();
    expect(await screen.findByText('Listo')).toBeInTheDocument();
    // al terminar, la línea de tiempo desaparece (no queda como si siguiera trabajando)
    await waitFor(() => expect(screen.queryByText(/Esperando al modelo/)).toBeNull());
  });

  it('plan de pago: sin distintivo ni bloque', async () => {
    render(<AssistantPanel projectName="P" state={referenceState} result={null} features={featuresFor({ has_access: true })} />);
    fireEvent.click(screen.getByRole('button', { name: /Abrir asistente/ }));
    expect(screen.queryByText(/preguntas gratis/)).toBeNull();
    expect(await screen.findByLabelText('Pregunta para el asistente')).toBeInTheDocument();
  });
});
