import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

// El motor calcula; la IA lee los hallazgos (decisión del dueño, 2026-10-21). El panel:
//  - calcula con el motor si aún no hay resultados (no lo hace la IA) y avisa mientras tanto,
//  - envía el RESUMEN del motor (métricas y hallazgos), nunca el resultado crudo,
//  - ofrece «Analizar mi diseño y proponer cambios» (el análisis guiado con propuestas aplicables).
const mocks = vi.hoisted(() => ({ aiStatus: vi.fn(), streamAiChat: vi.fn() }));

vi.mock('../../lib/api', async () => {
  const actual = await vi.importActual<typeof import('../../lib/api')>('../../lib/api');
  return { ...actual, api: { ...actual.api, aiStatus: mocks.aiStatus }, streamAiChat: mocks.streamAiChat };
});

import { AssistantPanel } from '../../components/ai/AssistantPanel';
import { featuresFor } from '../../lib/plan';
import { REFERENCE_STATE } from '../fixtures/referenceProject';
import { runSystemSimulation } from '../../utils/systemEngine';
import type { CalculationResult } from '../../types';

const pro = featuresFor({ has_access: true });
const heavy = { ...REFERENCE_STATE, paBoxCount: 24, riggingCapPerPoint: 200, windSpeed: 14 };

function renderPanel(props: Partial<React.ComponentProps<typeof AssistantPanel>> = {}) {
  render(<AssistantPanel projectName="Boda de Ana" state={heavy} result={null} features={pro} {...props} />);
  fireEvent.click(screen.getByRole('button', { name: /Abrir asistente/ }));
}

async function ask(text: string) {
  const box = await screen.findByLabelText('Pregunta para el asistente');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Enviar pregunta' })).toBeDefined());
  fireEvent.change(box, { target: { value: text } });
  await waitFor(() => expect((screen.getByRole('button', { name: 'Enviar pregunta' }) as HTMLButtonElement).disabled).toBe(false));
  fireEvent.click(screen.getByRole('button', { name: 'Enviar pregunta' }));
}

describe('Ingeniero IA: lee los resultados del motor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.aiStatus.mockResolvedValue({ plan: 'core', ai: 'full', trial_remaining: 0, available: true, shares_data: false, spent_today_usd: 0, daily_budget_usd: 0.5 });
    mocks.streamAiChat.mockImplementation(async (_p, h) => {
      h.onDelta('Ok');
      h.onDone({ ms: 10, stop_reason: 'stop', cost_usd: 0.001 });
    });
    Element.prototype.scrollIntoView = vi.fn();
  });

  it('sin resultados, el MOTOR calcula antes de preguntar y la IA recibe sus métricas y hallazgos', async () => {
    let finish!: (r: CalculationResult) => void;
    const onEnsureResult = vi.fn(() => new Promise<CalculationResult>((res) => { finish = res; }));
    renderPanel({ onEnsureResult });
    await ask('Revisa mi diseño y dime los 3 mayores riesgos, con números.');
    expect(await screen.findByText(/Calculando el sistema con el motor/)).toBeInTheDocument();
    expect(mocks.streamAiChat).not.toHaveBeenCalled(); // todavía no se pregunta: primero calcula el motor
    finish(runSystemSimulation(heavy));
    await waitFor(() => expect(mocks.streamAiChat).toHaveBeenCalledTimes(1));
    expect(onEnsureResult).toHaveBeenCalledTimes(1);
    const { context } = mocks.streamAiChat.mock.calls[0][0] as { context: Record<string, any> };
    expect(context.resultados.metricas).toMatchObject({ riggingStatus: 'critical' });
    expect(context.resultados.hallazgos.length).toBeGreaterThan(0);
    expect(context.resultados.hallazgos[0]).toMatchObject({ gravedad: 'crítico' });
    // Nada de resultado crudo ni del nombre del proyecto
    const text = JSON.stringify(context);
    expect(text).not.toMatch(/Boda de Ana|frequencyResponse|heatmap/i);
    expect(text.length).toBeLessThan(20000);
  });

  it('con resultados no vuelve a calcular y suma los avisos de las reglas del inventario', async () => {
    const onEnsureResult = vi.fn();
    renderPanel({ result: runSystemSimulation(heavy), onEnsureResult });
    await ask('¿Qué cambio es más urgente?');
    await waitFor(() => expect(mocks.streamAiChat).toHaveBeenCalledTimes(1));
    expect(onEnsureResult).not.toHaveBeenCalled();
    const { context } = mocks.streamAiChat.mock.calls[0][0] as { context: Record<string, any> };
    // «Hay 11 ángulos de splay para 24 cajas» sale de las reglas del inventario, no del motor
    expect(JSON.stringify(context.resultados.hallazgos)).toMatch(/splay/i);
  });

  it('si el motor no puede calcular, se pregunta igualmente indicando que no hay resultados', async () => {
    renderPanel({ onEnsureResult: vi.fn(async () => null) });
    await ask('Hola');
    await waitFor(() => expect(mocks.streamAiChat).toHaveBeenCalledTimes(1));
    const { context } = mocks.streamAiChat.mock.calls[0][0] as { context: Record<string, any> };
    expect(String(context.resultados)).toMatch(/no se ha calculado/);
  });

  it('«Analizar mi diseño y proponer cambios» abre el análisis guiado y cierra el panel', async () => {
    const onAnalyze = vi.fn();
    renderPanel({ onAnalyze });
    const btn = await screen.findByRole('button', { name: /Analizar mi diseño y proponer cambios/ });
    fireEvent.click(btn);
    expect(onAnalyze).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByLabelText('Pregunta para el asistente')).toBeNull());
  });

  it('sin la función de análisis no hay botón', async () => {
    renderPanel();
    await screen.findByLabelText('Pregunta para el asistente');
    expect(screen.queryByRole('button', { name: /Analizar mi diseño/ })).toBeNull();
  });
});
