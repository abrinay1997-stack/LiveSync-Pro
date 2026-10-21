import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { ConfigWizard } from '../../../components/wizard/ConfigWizard';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { progressEvent } from '../../../shared/schema/progress';
import type { AppInventory, ParamSpec, ValidatedProposal } from '../../../shared/schema/types';
import type { WizardServices } from '../../../lib/wizard/types';
import type { AppState } from '../../../types';

// Inventario mínimo: el asistente solo muestra los campos que existen en el registro.
const p = (o: Partial<ParamSpec> & Pick<ParamSpec, 'path' | 'kind' | 'label'>): ParamSpec => ({ description: o.label, section: 'main', usedBy: [], aiAccess: 'propose', ...o });
const inventory: AppInventory = {
  schemaVersion: '1', sourceHash: 't', sections: [], rules: [], actions: [], modules: [], results: [], catalogs: [], limitations: [],
  params: [
    p({ path: 'venueType', kind: 'enum', label: 'Tipo de recinto', options: [{ value: 'outdoor', label: 'Exterior', explanation: 'Aire libre' }, { value: 'indoor', label: 'Interior', explanation: 'Sala cerrada' }, { value: 'semi-outdoor', label: 'Carpa', explanation: 'Cubierto' }] }),
    p({ path: 'targetSPL', kind: 'number', label: 'Nivel objetivo', unit: 'dB(A)', min: 60, max: 130 }),
    p({ path: 'targetDistance', kind: 'number', label: 'Distancia objetivo', unit: 'm', min: 3, max: 250 }),
    p({ path: 'temperature', kind: 'number', label: 'Temperatura', unit: '°C', min: -40, max: 60, section: 'env' }),
    p({ path: 'paBoxCount', kind: 'integer', label: 'Cajas por lado', min: 1, max: 24, aiAccess: 'confirm' }),
    p({ path: 'riggingCapPerPoint', kind: 'number', label: 'Capacidad por punto', unit: 'kg', min: 50, max: 10000, aiAccess: 'confirm', section: 'infra' }),
    p({ path: 'precedenceMs', kind: 'number', label: 'Precedencia', unit: 'ms', min: 0, max: 50 }),
    p({ path: 'fohDistance', kind: 'number', label: 'Distancia FOH', unit: 'm', min: 3, max: 250 }),
  ],
};

const base = { ...REFERENCE_STATE } as AppState;
const mkServices = (over: Partial<WizardServices> = {}): WizardServices => ({
  inventory,
  rules: [{ id: 'r1', severity: 'warning', kind: 'consistency' }],
  runRules: (s) => ((s as AppState).targetSPL > 120 ? [{ ruleId: 'r1', severity: 'warning', paths: ['targetSPL'], message: 'Nivel objetivo muy alto' }] : []),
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

const next = () => fireEvent.click(screen.getByRole('button', { name: /Siguiente/ }));
const back = () => fireEvent.click(screen.getByRole('button', { name: /Atrás/ }));
const toReview = () => { for (let i = 0; i < 12 && !screen.queryByText('Revisión de la configuración'); i++) next(); };

beforeEach(() => {
  sessionStorage.clear();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

describe('asistente de configuración guiada', () => {
  it('muestra el progreso y una pregunta por paso, y conserva las respuestas al retroceder', () => {
    mount();
    expect(screen.getByText(/Paso 1 de/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Interior/ }));
    next();
    expect(screen.getByText(/Paso 2 de/)).toBeInTheDocument();
    const temp = screen.getByLabelText(/Temperatura/) as HTMLInputElement;
    fireEvent.change(temp, { target: { value: '31' } });
    next();
    back();
    expect((screen.getByLabelText(/Temperatura/) as HTMLInputElement).value).toBe('31');
    back();
    expect(screen.getByRole('radio', { name: /Interior/ })).toHaveAttribute('aria-checked', 'true');
  });

  it('la secuencia se adapta: la sala solo aparece en interior', () => {
    mount();
    const nav = screen.getByRole('navigation', { name: 'Pasos' });
    expect(within(nav).queryByText('Dimensiones del recinto')).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: /Interior/ }));
    expect(within(nav).getByText('Dimensiones del recinto')).toBeInTheDocument();
  });

  it('valida antes de continuar: un valor fuera de rango bloquea el avance', () => {
    mount();
    next();
    fireEvent.change(screen.getByLabelText(/Temperatura/), { target: { value: '300' } });
    next();
    expect(screen.getByText(/Paso 2 de/)).toBeInTheDocument();
    expect(screen.getAllByRole('alert').some((a) => /máximo admitido/.test(a.textContent ?? ''))).toBe(true);
    fireEvent.change(screen.getByLabelText(/Temperatura/), { target: { value: '25' } });
    next();
    expect(screen.queryByText(/Paso 2 de/)).toBeNull();
  });

  it('los pasos opcionales se pueden omitir', () => {
    mount();
    next();
    expect(screen.getByRole('heading', { name: 'Condiciones del lugar' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Omitir este paso' }));
    expect(screen.queryByRole('heading', { name: 'Condiciones del lugar' })).toBeNull();
    expect(screen.getByText(/Paso 3 de/)).toBeInTheDocument();
  });

  it('el tipo de evento aplica los presets del manual y la revisión muestra los cambios', () => {
    mount();
    fireEvent.click(screen.getByRole('radio', { name: /Festival/ }));
    toReview();
    expect(screen.getByText(/Cambios respecto al proyecto actual \(\d+\)/)).toBeInTheDocument();
    // REFERENCE_STATE ya tiene 105/40/15; el preset de festival es 105/50/15: solo cambia FOH
    expect(screen.getByText('Distancia FOH')).toBeInTheDocument();
  });

  it('comprueba con el motor real, muestra antes/después y progreso con operaciones ejecutadas', async () => {
    mount();
    fireEvent.click(screen.getByRole('radio', { name: /Concierto/ }));
    toReview();
    fireEvent.click(screen.getByRole('button', { name: /Comprobar con el motor/ }));
    await waitFor(() => expect(screen.getByText('Resultado del motor')).toBeInTheDocument(), { timeout: 15000 });
    expect(screen.getByText('Margen sobre el objetivo')).toBeInTheDocument();
    const progress = screen.getByLabelText('Progreso del análisis');
    expect(within(progress).getByText(/Calculando|Cálculo completado/)).toBeInTheDocument();
    expect(within(progress).getByText(/Resultados comparados|Los resultados empeoran/)).toBeInTheDocument();
    expect(screen.getByText('Hallazgos y pruebas')).toBeInTheDocument();
  }, 20000);

  it('aplica con historial de cambios y permite deshacer', async () => {
    const onApply = vi.fn();
    mount({ onApply });
    fireEvent.click(screen.getByRole('radio', { name: /Corporativo/ }));
    toReview();
    fireEvent.click(screen.getByRole('button', { name: /Aplicar \d+ cambio/ }));
    await waitFor(() => expect(onApply).toHaveBeenCalledTimes(1));
    const applied = onApply.mock.calls[0][0] as AppState;
    expect(applied.targetSPL).toBe(95);
    expect(applied.configHistory).toHaveLength(1);
    expect(applied.configHistory![0].changes.map((c) => c.path).sort()).toEqual(['fohDistance', 'precedenceMs', 'targetSPL']);
    expect(await screen.findByText('Configuración aplicada')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Deshacer/ }));
    const reverted = onApply.mock.calls[1][0] as AppState;
    expect(reverted.targetSPL).toBe(105);
    expect(reverted.configHistory).toHaveLength(2); // la reversión queda registrada como un conjunto nuevo
    expect(reverted.configHistory!.find((h) => h.id === applied.configHistory![0].id)!.undone).toBe(true);
  });

  it('un cambio de seguridad exige confirmación explícita antes de aplicar', async () => {
    const onApply = vi.fn();
    mount({ onApply });
    // Se llega al paso de seguridad avanzando; allí se cambia la capacidad por punto
    for (let i = 0; i < 12 && !screen.queryByLabelText(/Capacidad por punto/); i++) next();
    fireEvent.change(screen.getByLabelText(/Capacidad por punto/), { target: { value: '800' } });
    toReview();
    const apply = screen.getByRole('button', { name: /Aplicar \d+ cambio/ });
    expect(apply).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: /He verificado|Confirmo que los he verificado/ }));
    expect(apply).not.toBeDisabled();
    fireEvent.click(apply);
    await waitFor(() => expect(onApply).toHaveBeenCalled());
  });

  it('conserva el borrador al cerrar y reabrir', () => {
    const first = mount();
    fireEvent.click(screen.getByRole('radio', { name: /Interior/ }));
    next();
    fireEvent.change(screen.getByLabelText(/Temperatura/), { target: { value: '28' } });
    first.unmount();
    mount();
    expect((screen.getByLabelText(/Temperatura/) as HTMLInputElement).value).toBe('28');
  });
});

describe('asistente con IA', () => {
  const proposal = (over: Partial<ValidatedProposal> = {}): ValidatedProposal => ({
    id: 'p1', path: 'targetSPL', value: 108, rationale: 'Un festival de esa dimensión requiere más nivel.', basis: ['user_request'], confidence: 'high', requiresConfirmation: false, warnings: [], ...over,
  });

  it('sin servicio de IA no se ofrece el paso de IA (el asistente sigue funcionando)', () => {
    mount();
    expect(screen.queryByLabelText('Describe tu evento')).toBeNull();
  });

  it('muestra el progreso, las propuestas validadas y las descartadas; aceptar las pasa al borrador marcadas', async () => {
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
    fireEvent.change(screen.getByLabelText('Describe tu evento'), { target: { value: 'Festival al aire libre para 10.000 personas' } });
    fireEvent.click(screen.getByRole('button', { name: /Pedir sugerencias/ }));
    await screen.findByText('Propongo subir el nivel.');
    expect(configure).toHaveBeenCalledTimes(1);
    expect(configure.mock.calls[0][0]).toMatchObject({ intent: 'prefill', request: 'Festival al aire libre para 10.000 personas' });
    expect(configure.mock.calls[0][0].config).not.toHaveProperty('configHistory');
    expect(screen.getByText('3 fuentes', { exact: false })).toBeInTheDocument();
    expect(screen.getByText(/¿Cuántas personas esperas\?/)).toBeInTheDocument();
    expect(screen.getByText(/1 propuesta\(s\) descartada\(s\)/)).toBeInTheDocument();
    // la propuesta no se aplica sola: el valor sigue siendo el del proyecto hasta que el usuario la acepta
    next(); next();
    expect((screen.getByLabelText(/Nivel objetivo/) as HTMLInputElement).value).toBe('105');
    back(); back();
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));
    fireEvent.click(screen.getByRole('button', { name: /Pasar al borrador \(1\)/ }));
    next(); next();
    expect((screen.getByLabelText(/Nivel objetivo/) as HTMLInputElement).value).toBe('108');
    expect(screen.getAllByText('IA').length).toBeGreaterThan(0);
  });

  it('una propuesta que afecta a la seguridad no se pasa sin su confirmación', async () => {
    const configure = vi.fn(async (_req, h) => {
      h.onProposal?.(proposal({ id: 'p2', path: 'riggingCapPerPoint', value: 1500, requiresConfirmation: true }));
      h.onDone?.({ ms: 10 });
    });
    mount({ services: { configure } });
    fireEvent.change(screen.getByLabelText('Describe tu evento'), { target: { value: 'Concierto en un estadio mediano' } });
    fireEvent.click(screen.getByRole('button', { name: /Pedir sugerencias/ }));
    await screen.findByText(/Capacidad por punto/);
    fireEvent.click(screen.getByRole('button', { name: 'Aceptar' }));
    expect(screen.getByRole('button', { name: /Pasar al borrador \(0\)/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: /Afecta a la seguridad/ }));
    expect(screen.getByRole('button', { name: /Pasar al borrador \(1\)/ })).not.toBeDisabled();
  });

  it('si la IA falla lo comunica y permite continuar', async () => {
    const configure = vi.fn(async () => { throw Object.assign(new Error('El asistente no pudo completar la solicitud (código 502). Inténtalo de nuevo.'), { code: 'AI_PROVIDER_ERROR' }); });
    mount({ services: { configure } });
    fireEvent.change(screen.getByLabelText('Describe tu evento'), { target: { value: 'Evento de prueba con texto suficiente' } });
    fireEvent.click(screen.getByRole('button', { name: /Pedir sugerencias/ }));
    expect(await screen.findByText(/no pudo completar la solicitud/)).toBeInTheDocument();
    expect(screen.getByText(/continuar con los pasos manuales/)).toBeInTheDocument();
    next();
    expect(screen.getByText(/Paso 2 de/)).toBeInTheDocument();
  });
});
