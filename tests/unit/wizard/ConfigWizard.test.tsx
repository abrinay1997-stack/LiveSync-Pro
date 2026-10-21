import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { ConfigWizard } from '../../../components/wizard/ConfigWizard';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { progressEvent } from '../../../shared/schema/progress';
import { buildInventory } from '../../../shared/schema/inventory';
import { runRules, ruleSpecs } from '../../../shared/schema/rules';
import type { ValidatedProposal } from '../../../shared/schema/types';
import type { WizardServices } from '../../../lib/wizard/types';
import type { AppState } from '../../../types';

// Inventario REAL (registro de parámetros + reglas generados desde el código): el asistente se prueba con lo que usa la app.
const inventory = buildInventory();

const base = { ...REFERENCE_STATE, venueType: 'outdoor' } as AppState;
const mkServices = (over: Partial<WizardServices> = {}): WizardServices => ({
  inventory,
  rules: ruleSpecs(),
  runRules: (s) => runRules(s as Record<string, unknown>, { catalogs: inventory.catalogs }),
  simulate: async (s) => runSystemSimulation(s),
  engineVersion: 'test',
  ...over,
});

const mount = (over: { services?: Partial<WizardServices>; state?: AppState; onApply?: (s: AppState) => void } = {}) => {
  const onApply = over.onApply ?? vi.fn();
  const onClose = vi.fn();
  const utils = render(<ConfigWizard projectId="p1" projectName="Prueba" state={over.state ?? base} services={mkServices(over.services)} onApply={onApply} onClose={onClose} />);
  return { ...utils, onApply, onClose };
};

const cont = () => fireEvent.click(screen.getByRole('button', { name: 'Continuar' }));
const back = () => fireEvent.click(screen.getByRole('button', { name: 'Atrás' }));
const question = (name: RegExp | string) => screen.getByRole('heading', { name });
const percent = () => Number(screen.getByRole('progressbar').getAttribute('aria-valuenow'));
/** Avanza hasta la revisión, sin afinar detalles. */
const toReview = () => {
  for (let i = 0; i < 25 && !screen.queryByRole('heading', { name: 'Revisemos los cambios' }); i++) {
    const gate = screen.queryByRole('button', { name: 'Revisar y aplicar' });
    if (gate) fireEvent.click(gate);
    else cont();
  }
};
/** Avanza hasta la pregunta indicada. */
const until = (title: RegExp) => {
  for (let i = 0; i < 25 && !screen.queryByRole('heading', { name: title }); i++) {
    const omit = screen.queryByRole('button', { name: 'Omitir' });
    if (omit && !screen.queryByRole('button', { name: 'Continuar' })) fireEvent.click(omit);
    else cont();
  }
  expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
};

beforeEach(() => {
  sessionStorage.clear();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

describe('asistente de configuración: una pregunta por pantalla', () => {
  it('muestra una sola pregunta, una barra de porcentaje que avanza y conserva las respuestas al retroceder', () => {
    mount();
    expect(question('¿Qué tipo de evento es?')).toBeInTheDocument();
    expect(percent()).toBe(0);
    fireEvent.click(screen.getByRole('radio', { name: 'Concierto' }));
    cont();
    expect(question('¿Dónde será?')).toBeInTheDocument();
    expect(percent()).toBeGreaterThan(0);
    expect(screen.getAllByRole('heading')).toHaveLength(1); // nada más compite con la pregunta
    fireEvent.click(screen.getByRole('radio', { name: 'Interior' }));
    cont();
    expect(question('¿Qué medidas tiene la sala?')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Largo'), { target: { value: '41' } });
    cont();
    back();
    expect((screen.getByLabelText('Largo') as HTMLInputElement).value).toBe('41');
    back();
    expect(screen.getByRole('radio', { name: 'Interior' })).toHaveAttribute('aria-checked', 'true');
    back();
    expect(screen.getByRole('radio', { name: 'Concierto' })).toHaveAttribute('aria-checked', 'true');
  });

  it('la secuencia se adapta: la sala solo se pregunta en interior', () => {
    mount();
    cont(); // evento
    fireEvent.click(screen.getByRole('radio', { name: 'Exterior' }));
    cont();
    expect(screen.queryByRole('heading', { name: '¿Qué medidas tiene la sala?' })).toBeNull();
    back();
    fireEvent.click(screen.getByRole('radio', { name: 'Interior' }));
    cont();
    expect(question('¿Qué medidas tiene la sala?')).toBeInTheDocument();
  });

  it('valida antes de continuar: un valor fuera de rango bloquea el avance y se explica', () => {
    mount();
    until(/¿Hasta qué distancia llega el público\?/);
    fireEvent.change(screen.getByLabelText('Distancia al punto objetivo (m)'), { target: { value: '9999' } });
    cont();
    expect(question(/¿Hasta qué distancia llega el público\?/)).toBeInTheDocument();
    expect(screen.getAllByRole('alert').some((a) => /máximo admitido/.test(a.textContent ?? ''))).toBe(true);
    fireEvent.change(screen.getByLabelText('Distancia al punto objetivo (m)'), { target: { value: '60' } });
    cont();
    expect(screen.queryByRole('heading', { name: /¿Hasta qué distancia llega el público\?/ })).toBeNull();
  });

  it('las preguntas opcionales se pueden omitir', () => {
    mount();
    until(/¿Cuánta gente esperas\?/);
    fireEvent.click(screen.getByRole('button', { name: 'Omitir' }));
    expect(screen.queryByRole('heading', { name: /¿Cuánta gente esperas\?/ })).toBeNull();
    expect(question(/¿Hasta qué distancia llega el público\?/)).toBeInTheDocument();
  });

  it('Enter continúa a la siguiente pregunta', () => {
    mount();
    fireEvent.click(screen.getByRole('radio', { name: 'Festival' }));
    fireEvent.keyDown(screen.getByRole('radio', { name: 'Festival' }), { key: 'Enter' });
    expect(question('¿Dónde será?')).toBeInTheDocument();
  });

  it('sin subgraves no se pregunta por su disposición; con subgraves sí', () => {
    mount();
    until(/¿Llevas subgraves\?/);
    fireEvent.click(screen.getByRole('radio', { name: 'No' }));
    cont();
    expect(screen.queryByRole('heading', { name: /¿Cuántos y cómo se colocan\?/ })).toBeNull();
    back();
    fireEvent.click(screen.getByRole('radio', { name: 'Sí' }));
    cont();
    expect(question(/¿Cuántos y cómo se colocan\?/)).toBeInTheDocument();
  });

  it('el detalle es opcional: tras lo básico se ofrece afinar o revisar directamente', () => {
    mount();
    until(/¿Quieres afinar más detalles\?/);
    expect(screen.getByRole('button', { name: 'Revisar y aplicar' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Afinar más detalles' }));
    expect(question(/¿Cómo es el escenario\?|¿Qué clima esperas\?/)).toBeInTheDocument();
  });

  it('el tipo de evento aplica los presets del manual y la revisión muestra los cambios', () => {
    mount();
    fireEvent.click(screen.getByRole('radio', { name: 'Corporativo' }));
    toReview();
    expect(screen.getByText(/Cambios respecto al proyecto actual \(\d+\)/)).toBeInTheDocument();
    expect(screen.getByText('SPL Objetivo (dB A-Weighted)')).toBeInTheDocument();
    expect(screen.getByText(/Distancia FOH/)).toBeInTheDocument();
  });

  it('comprueba con el motor real, muestra antes/después y el progreso de operaciones ejecutadas', async () => {
    mount();
    fireEvent.click(screen.getByRole('radio', { name: 'Concierto' }));
    toReview();
    fireEvent.click(screen.getByRole('button', { name: /Comprobar con el motor/ }));
    await waitFor(() => expect(screen.getByText('Resultado del motor')).toBeInTheDocument(), { timeout: 20000 });
    expect(screen.getByText('Margen sobre el objetivo')).toBeInTheDocument();
    const progress = screen.getByLabelText('Progreso del análisis');
    expect(within(progress).getByText(/Cálculo completado/)).toBeInTheDocument();
    expect(within(progress).getByText(/Resultados comparados|Los resultados empeoran/)).toBeInTheDocument();
    expect(screen.getByText(/Ver hallazgos y pruebas/)).toBeInTheDocument();
  }, 30000);

  it('aplica con historial de cambios y permite deshacer', async () => {
    const onApply = vi.fn();
    mount({ onApply });
    fireEvent.click(screen.getByRole('radio', { name: 'Corporativo' }));
    toReview();
    fireEvent.click(screen.getByRole('button', { name: /Aplicar \d+ cambio/ }));
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    const applied = onApply.mock.calls[0][0] as AppState;
    expect(applied.targetSPL).toBe(95);
    expect(applied.configHistory).toHaveLength(1);
    expect(applied.configHistory![0].changes.map((c) => c.path).sort()).toEqual(['fohDistance', 'precedenceMs', 'targetSPL']);
    expect(await screen.findByRole('heading', { name: 'Listo' })).toBeInTheDocument();
    expect(percent()).toBe(100);
    fireEvent.click(screen.getByRole('button', { name: /Deshacer/ }));
    const reverted = onApply.mock.calls[1][0] as AppState;
    expect(reverted.targetSPL).toBe(105);
    expect(reverted.configHistory).toHaveLength(2); // la reversión queda registrada como un conjunto nuevo
    expect(reverted.configHistory!.find((h) => h.id === applied.configHistory![0].id)!.undone).toBe(true);
  });

  it('un cambio de seguridad exige confirmación explícita antes de aplicar', async () => {
    const onApply = vi.fn();
    mount({ onApply });
    until(/¿Qué carga admite cada punto de colgado\?/);
    fireEvent.change(screen.getByLabelText('Capacidad Máx. por Punto (SWL, kg)'), { target: { value: '800' } });
    toReview();
    const apply = screen.getByRole('button', { name: /Aplicar \d+ cambio/ });
    expect(apply).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: /Confirmo que los verifiqué/ }));
    expect(apply).not.toBeDisabled();
    fireEvent.click(apply);
    await waitFor(() => expect(onApply).toHaveBeenCalled());
  });

  it('conserva el borrador al cerrar y reabrir', () => {
    const first = mount();
    cont();
    fireEvent.click(screen.getByRole('radio', { name: 'Interior' }));
    cont();
    fireEvent.change(screen.getByLabelText('Largo'), { target: { value: '33' } });
    first.unmount();
    mount();
    // reabre en la misma pregunta, con lo respondido
    expect((screen.getByLabelText('Largo') as HTMLInputElement).value).toBe('33');
  });
});

describe('asistente con IA', () => {
  const proposal = (over: Partial<ValidatedProposal> = {}): ValidatedProposal => ({
    id: 'p1', path: 'targetSPL', value: 108, rationale: 'Un festival de esa dimensión requiere más nivel.', basis: ['user_request'], confidence: 'high', requiresConfirmation: false, warnings: [], ...over,
  });
  const describeEvent = (text: string) => {
    fireEvent.change(screen.getByLabelText('Describe tu evento'), { target: { value: text } });
    fireEvent.click(screen.getByRole('button', { name: /Pedir sugerencias/ }));
  };

  it('sin servicio de IA no se ofrece la pantalla de IA (el asistente sigue funcionando)', () => {
    mount();
    expect(screen.queryByLabelText('Describe tu evento')).toBeNull();
    expect(question('¿Qué tipo de evento es?')).toBeInTheDocument();
  });

  it('con IA, la primera pantalla invita a contar el evento y permite ir paso a paso', () => {
    mount({ services: { configure: vi.fn() } });
    expect(question('Cuéntame tu evento')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pedir sugerencias/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Prefiero responder paso a paso' }));
    expect(question('¿Qué tipo de evento es?')).toBeInTheDocument();
  });

  it('muestra el progreso real, las sugerencias validadas y las descartadas; usarlas las pasa al borrador marcadas', async () => {
    const configure = vi.fn(async (_req, h) => {
      h.onProgress?.(progressEvent('request', 'ok', { ms: 2 }));
      h.onProgress?.(progressEvent('knowledge', 'ok', { detail: '3 fuentes', ms: 4 }));
      h.onSummary?.('Propongo subir el nivel.');
      h.onProposal?.(proposal());
      h.onRejected?.({ path: 'inventado', value: 1, reason: 'unknown_path', message: '«inventado» no es un parámetro configurable' });
      h.onQuestion?.('¿Cuántas personas esperas?');
      h.onDone?.({ ms: 800 });
    });
    mount({ services: { configure } });
    describeEvent('Festival al aire libre para 10.000 personas');
    await screen.findByText('Propongo subir el nivel.');
    expect(configure).toHaveBeenCalledTimes(1);
    expect(configure.mock.calls[0][0]).toMatchObject({ intent: 'prefill', request: 'Festival al aire libre para 10.000 personas' });
    expect(configure.mock.calls[0][0].config).not.toHaveProperty('configHistory');
    expect(screen.getByText(/¿Cuántas personas esperas\?/)).toBeInTheDocument();
    expect(screen.getByText(/1 sugerencia\(s\) descartada\(s\)/)).toBeInTheDocument();
    // la sugerencia viene marcada para usar, pero no se aplica sola: el nivel del proyecto sigue siendo 105 hasta confirmar
    expect(screen.getByRole('checkbox', { name: /Usar: SPL Objetivo/ })).toHaveAttribute('aria-checked', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Usar 1 sugerencia' }));
    until(/¿Qué nivel quieres en el público\?/);
    expect((screen.getByLabelText('SPL Objetivo (dB A-Weighted)') as HTMLInputElement).value).toBe('108');
    expect(screen.getByText(/Sugerido por la IA/)).toBeInTheDocument();
  });

  it('una sugerencia que afecta a la seguridad no se usa sin su confirmación', async () => {
    const configure = vi.fn(async (_req, h) => {
      h.onProposal?.(proposal({ id: 'p2', path: 'riggingCapPerPoint', value: 1500, requiresConfirmation: true }));
      h.onDone?.({ ms: 10 });
    });
    mount({ services: { configure } });
    describeEvent('Concierto en un estadio mediano');
    const box = await screen.findByRole('checkbox', { name: /Usar: Capacidad Máx\. por Punto/ });
    expect(box).toHaveAttribute('aria-checked', 'false'); // las de seguridad nunca vienen marcadas
    expect(screen.getByText(/requiere tu confirmación/)).toBeInTheDocument();
    fireEvent.click(box);
    expect(screen.getByRole('button', { name: 'Continuar sin sugerencias' })).toBeInTheDocument(); // sin confirmar no cuenta
    fireEvent.click(screen.getByRole('checkbox', { name: /Afecta a la seguridad|verifiqué con el recinto/ }));
    expect(screen.getByRole('button', { name: 'Usar 1 sugerencia' })).toBeInTheDocument();
  });

  it('«la última gana»: una sugerencia duplicada sustituye a la anterior', async () => {
    const configure = vi.fn(async (_req, h) => {
      h.onProposal?.(proposal({ id: 'a', value: 100 }));
      h.onRejected?.({ path: 'targetSPL', value: 100, reason: 'duplicate', message: 'sustituida', proposalId: 'a' });
      h.onProposal?.(proposal({ id: 'b', value: 99 }));
      h.onDone?.({ ms: 10 });
    });
    mount({ services: { configure } });
    describeEvent('Evento con dos propuestas para lo mismo');
    await screen.findAllByRole('checkbox', { name: /Usar: SPL Objetivo/ });
    expect(screen.getAllByRole('checkbox', { name: /Usar: SPL Objetivo/ })).toHaveLength(1);
    expect(screen.queryByText(/sustituida/)).toBeNull();
    expect(screen.getByText('99 dB(A) LEQ')).toBeInTheDocument();
  });

  it('si la IA falla lo comunica y permite continuar paso a paso', async () => {
    const configure = vi.fn(async () => { throw Object.assign(new Error('El asistente no pudo completar la solicitud (código 502). Inténtalo de nuevo.'), { code: 'AI_PROVIDER_ERROR' }); });
    mount({ services: { configure } });
    describeEvent('Evento de prueba con texto suficiente');
    expect(await screen.findByText(/no pudo completar la solicitud/)).toBeInTheDocument();
    expect(screen.getByText(/continuar paso a paso/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Prefiero responder paso a paso' }));
    expect(question('¿Qué tipo de evento es?')).toBeInTheDocument();
  });
});

describe('análisis guiado (entry="analyze"): el motor calcula, la IA lee los hallazgos y propone cambios', () => {
  const proposal = (over: Partial<ValidatedProposal> = {}): ValidatedProposal => ({
    id: 'p1', path: 'targetSPL', value: 100, rationale: 'Reduce la exigencia al sistema.', basis: ['engine_rule'], confidence: 'high', requiresConfirmation: false, warnings: [], ...over,
  });
  const mountAnalyze = (configure?: WizardServices['configure'], state: AppState = { ...base, riggingCapPerPoint: 200, paBoxCount: 20 } as AppState) => {
    const simulate = vi.fn(async (s: AppState) => runSystemSimulation(s));
    const onApply = vi.fn();
    const utils = render(
      <ConfigWizard projectId="p1" projectName="Prueba" state={state} services={mkServices({ configure, simulate })} onApply={onApply} onClose={vi.fn()} entry="analyze" />,
    );
    return { ...utils, simulate, onApply };
  };

  it('abre directamente el análisis (sin preguntas): calcula con el motor y pide la revisión con los hallazgos, no con resultados crudos', async () => {
    const configure = vi.fn(async (_req, h) => {
      h.onSummary?.('Hay un riesgo crítico de rigging.');
      h.onProposal?.(proposal({ id: 'p1', path: 'targetSPL', value: 100, rationale: 'Reduce la exigencia al sistema.' }));
      h.onDone?.({ ms: 100 });
    });
    const { simulate } = mountAnalyze(configure);
    expect(screen.getByRole('heading', { name: 'Análisis de tu diseño' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '¿Qué tipo de evento es?' })).toBeNull(); // sin preguntas
    await screen.findByText('Hay un riesgo crítico de rigging.');
    expect(simulate).toHaveBeenCalled(); // el cálculo lo hace el motor de la aplicación
    expect(configure).toHaveBeenCalledTimes(1);
    const req = configure.mock.calls[0][0];
    expect(req.intent).toBe('review');
    expect(req.request).toMatch(/resultados y hallazgos que calculó el motor/);
    // Lo que se envía son las métricas y hallazgos del motor, no el resultado completo
    expect(req.results).toMatchObject({ metricas: { riggingStatus: expect.any(String) }, hallazgos: expect.any(Array) });
    expect((req.results as { hallazgos: unknown[] }).hallazgos.length).toBeGreaterThan(0);
    expect(JSON.stringify(req.results).length).toBeLessThan(6000);
    expect(req.config).not.toHaveProperty('configHistory');
  });

  it('las sugerencias se eligen, aparecen como cambios (antes → después) y se vuelve a comprobar con el motor', async () => {
    const configure = vi.fn(async (_req, h) => {
      h.onProposal?.(proposal({ id: 'p1', path: 'targetSPL', value: 100, rationale: 'Reduce la exigencia al sistema.' }));
      h.onDone?.({ ms: 100 });
    });
    const { simulate } = mountAnalyze(configure);
    const use = await screen.findByRole('button', { name: 'Usar 1 sugerencia' });
    expect(screen.getByText(/Aún no hay cambios/)).toBeInTheDocument();
    const callsBefore = simulate.mock.calls.length;
    fireEvent.click(use);
    expect(await screen.findByText(/Cambios respecto al proyecto actual \(1\)/)).toBeInTheDocument();
    await waitFor(() => expect(simulate.mock.calls.length).toBeGreaterThan(callsBefore)); // antes → después con el motor
    expect(await screen.findByRole('button', { name: 'Aplicar 1 cambio' })).toBeInTheDocument();
  });

  it('aplicar entrega el proyecto con el cambio y su historial para deshacer', async () => {
    const configure = vi.fn(async (_req, h) => {
      h.onProposal?.(proposal({ id: 'p1', path: 'targetSPL', value: 100 }));
      h.onDone?.({ ms: 100 });
    });
    const { onApply } = mountAnalyze(configure);
    fireEvent.click(await screen.findByRole('button', { name: 'Usar 1 sugerencia' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Aplicar 1 cambio' }));
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    const next = onApply.mock.calls[0][0] as AppState;
    expect(next.targetSPL).toBe(100);
    expect(next.configHistory?.[0].changes.map((c) => c.path)).toContain('targetSPL');
  });

  it('sin IA disponible muestra igualmente lo que calcula el motor y no pide nada al servidor', async () => {
    const { simulate } = mountAnalyze(undefined);
    await waitFor(() => expect(simulate).toHaveBeenCalled());
    expect(screen.getByRole('heading', { name: 'Análisis de tu diseño' })).toBeInTheDocument();
    expect(await screen.findByText(/Ver hallazgos y pruebas/)).toBeInTheDocument();
  });

  it('no guarda borrador entre sesiones ni restaura el de un asistente anterior', async () => {
    sessionStorage.setItem('livesync_wizard_draft:p1', JSON.stringify({ draft: { ...base, targetSPL: 77 }, step: 'review' }));
    const { simulate } = mountAnalyze(vi.fn(async (_r, h) => h.onDone?.({ ms: 1 })));
    await waitFor(() => expect(simulate).toHaveBeenCalled());
    expect((simulate.mock.calls[0][0] as AppState).targetSPL).toBe(base.targetSPL);
    expect(JSON.parse(sessionStorage.getItem('livesync_wizard_draft:p1')!).draft.targetSPL).toBe(77); // el borrador anterior no se toca
  });
});

