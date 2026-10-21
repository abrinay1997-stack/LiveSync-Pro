import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ResultsFindings } from '../../../components/audit/ResultsFindings';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { makeChangeSet } from '../../../lib/wizard/history';
import type { AppState } from '../../../types';

const state0 = { ...REFERENCE_STATE } as AppState;

describe('ResultsFindings (panel de hallazgos en la vista de resultados)', () => {
  it('no pinta nada sin resultado', () => {
    const { container } = render(<ResultsFindings state={state0} result={null} unified={null} analyzing={false} />);
    expect(container.firstChild).toBeNull();
  });

  it('muestra los hallazgos reales del motor y el estado del análisis', () => {
    const state = { ...state0, windSpeed: 16, venueType: 'outdoor' } as AppState;
    const result = runSystemSimulation(state);
    render(<ResultsFindings state={state} result={result} unified={null} analyzing={true} />);
    expect(screen.getByText('Analizando el sistema…')).toBeTruthy();
    // el aviso crítico de viento llega como hallazgo crítico
    expect(screen.getAllByText(/DETENER SHOW/).length).toBeGreaterThan(0);
  });

  it('las reglas deterministas del inventario aportan sus hallazgos (se cargan bajo demanda)', async () => {
    const result = runSystemSimulation(state0);
    render(<ResultsFindings state={state0} result={result} unified={null} analyzing={false} />);
    // El proyecto de referencia tiene 11 ángulos de splay para 12 cajas y la tierra sin verificar.
    await waitFor(() => expect(screen.getAllByText(/ángulos de splay para 12 cajas/).length).toBeGreaterThan(0));
    expect(screen.getAllByText(/tierra física no está verificada/).length).toBeGreaterThan(0);
  });

  it('las pruebas de coherencia aparecen en su pestaña y todas superan el criterio con el proyecto de referencia', () => {
    const result = runSystemSimulation(state0);
    render(<ResultsFindings state={state0} result={result} unified={null} analyzing={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Pruebas/ }));
    expect(screen.getByText(/superadas/)).toBeTruthy();
    expect(screen.getByText(/0 fallidas/)).toBeTruthy();
  });

  it('deshace un cambio del asistente desde la pestaña Cambios (validado contra el inventario)', async () => {
    const changed = { ...state0, targetSPL: 110 } as AppState;
    const set = makeChangeSet('Asistente: nivel objetivo', [{ path: 'targetSPL', before: state0.targetSPL, after: 110, source: 'wizard' }]);
    const withHistory = { ...changed, configHistory: [set] } as AppState;
    const result = runSystemSimulation(withHistory);
    const onUpdate = vi.fn();
    render(<ResultsFindings state={withHistory} result={result} unified={null} analyzing={false} onUpdateState={onUpdate} />);
    fireEvent.click(screen.getByRole('button', { name: /Cambios/ }));
    fireEvent.click(screen.getByRole('button', { name: /Deshacer/ }));
    await waitFor(() => expect(onUpdate).toHaveBeenCalledTimes(1));
    const next = onUpdate.mock.calls[0][0] as AppState;
    expect(next.targetSPL).toBe(state0.targetSPL);
    // la reversión queda registrada y el original, marcado como deshecho
    expect(next.configHistory?.some((h) => h.undone)).toBe(true);
  });
});
