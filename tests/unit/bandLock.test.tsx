import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { BeamformingVisualizer } from '../../components/beamforming/BeamformingVisualizer';
import { PlanProvider } from '../../components/billing/PlanContext';
import { featuresFor } from '../../lib/plan';
import type { BeamformingAnalysis } from '../../types';

// Mapa por bandas en Gratis: solo 1 kHz (docs/ESTRATEGIA_CRECIMIENTO.md §3 y §4.3).
// El análisis empieza a propósito por 2 kHz: la vista no debe quedarse en una banda bloqueada.
const bands = [2000, 1000, 4000];
const analysis = {
  enabled: true,
  frequencies: bands,
  heatmaps: bands.map((frequency) => ({ frequency, grid: { xResolution: 10, yResolution: 10 } })),
  warnings: [],
} as unknown as BeamformingAnalysis;

function renderWith(paid: boolean) {
  const requireUpgrade = vi.fn();
  render(
    <PlanProvider value={{ plan: paid ? 'core' : 'free', features: featuresFor({ has_access: paid }), requireUpgrade }}>
      <BeamformingVisualizer analysis={analysis} targetSPL={100} />
    </PlanProvider>,
  );
  return requireUpgrade;
}

describe('selector de bandas del mapa de cobertura', () => {
  it('Gratis: 1 kHz elegible y seleccionada; el resto con candado abre el paywall "bands"', () => {
    const requireUpgrade = renderWith(false);
    const k1 = screen.getByRole('button', { name: '1kHz' });
    expect(k1.className).toContain('bg-cyan-500/30'); // seleccionada aunque el análisis empiece en 2 kHz
    const k2 = screen.getByRole('button', { name: '2kHz (incluida en Pro)' });
    fireEvent.click(k2);
    expect(requireUpgrade).toHaveBeenCalledWith('bands');
    expect(screen.getByRole('button', { name: '1kHz' }).className).toContain('bg-cyan-500/30');
    fireEvent.click(screen.getByRole('button', { name: /Comparar/ }));
    expect(requireUpgrade).toHaveBeenCalledTimes(2);
    expect(screen.getByText(/Plan Gratis: banda de 1 kHz/)).toBeInTheDocument();
  });

  it('Pro: todas las bandas elegibles, sin candados', () => {
    const requireUpgrade = renderWith(true);
    fireEvent.click(screen.getByRole('button', { name: '4kHz' }));
    expect(screen.getByRole('button', { name: '4kHz' }).className).toContain('bg-cyan-500/30');
    expect(requireUpgrade).not.toHaveBeenCalled();
    expect(screen.queryByText(/Plan Gratis/)).toBeNull();
  });

  it('sin proveedor de plan se comporta como antes (todas las bandas)', () => {
    render(<BeamformingVisualizer analysis={analysis} targetSPL={100} />);
    expect(screen.getByRole('button', { name: '2kHz' }).className).toContain('bg-cyan-500/30');
  });
});
