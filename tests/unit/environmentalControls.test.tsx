import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { EnvironmentalControls } from '../../components/EnvironmentalControls';
import { DEFAULT_STATE } from '../../lib/defaultState';
import { Tab, type AppState } from '../../types';

// «Detectar Clima Local & Altitud» de punta a punta con la geolocalización y la API simuladas (auditoría 29-nov, F8/F9): la URL pide el
// viento en m/s, la media va a «velocidad media» y la ráfaga a «ráfaga de diseño», y los dos campos se editan por separado.
const API = {
  elevation: 100,
  current_units: { wind_speed_10m: 'm/s', wind_gusts_10m: 'm/s' },
  current: { temperature_2m: 22, relative_humidity_2m: 55, wind_speed_10m: 4, wind_gusts_10m: 9.5, wind_direction_10m: 90, surface_pressure: 1000 },
  hourly: { time: ['2026-11-29T20:00'], temperature_2m: [21] },
};

const mount = (over: Partial<AppState> = {}, tab: Tab = Tab.BASIC) => {
  const onChange = vi.fn();
  render(<EnvironmentalControls state={{ ...DEFAULT_STATE, ...over } as AppState} onChange={onChange} activeTab={tab} setActiveTab={() => {}} onOpenHelp={() => {}} />);
  return onChange;
};

describe('EnvironmentalControls: viento medio y ráfaga', () => {
  const realGeo = Object.getOwnPropertyDescriptor(navigator, 'geolocation');
  const fetchMock = vi.fn();
  beforeEach(() => {
    fetchMock.mockReset().mockResolvedValue({ json: async () => API });
    vi.stubGlobal('fetch', fetchMock);
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: { getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { latitude: 4.6, longitude: -74.1 } }) },
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    if (realGeo) Object.defineProperty(navigator, 'geolocation', realGeo);
    else delete (navigator as unknown as { geolocation?: unknown }).geolocation;
  });

  it('«Detectar Clima» pide el viento en m/s y escribe la media en windSpeed y la ráfaga en windGustMs', async () => {
    const onChange = mount();
    fireEvent.click(screen.getByText(/Detectar Clima Local/));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain('wind_speed_unit=ms');
    expect(url).toContain('wind_speed_10m');
    expect(url).toContain('wind_gusts_10m');
    expect(onChange.mock.calls[0][0]).toMatchObject({ temperature: 22, humidity: 55, windSpeed: 4, windGustMs: 9.5, altitude: 100, windFromBearingDeg: 90 });
  });

  it('la pestaña de viento tiene los dos campos y cada uno escribe el suyo', () => {
    const onChange = mount({ windSpeed: 3, windGustMs: 7 }, Tab.ADVANCED);
    const mean = screen.getByDisplayValue('3') as HTMLInputElement;
    const gust = screen.getByDisplayValue('7') as HTMLInputElement;
    expect(screen.getByText('Viento: velocidad media (m/s)')).toBeInTheDocument();
    expect(screen.getByText('Viento: ráfaga de diseño (m/s)')).toBeInTheDocument();
    fireEvent.change(gust, { target: { value: '11' } });
    expect(onChange).toHaveBeenLastCalledWith({ windGustMs: 11 });
    fireEvent.change(mean, { target: { value: '4.5' } });
    expect(onChange).toHaveBeenLastCalledWith({ windSpeed: 4.5 });
  });

  it('un proyecto antiguo sin windGustMs muestra 0 («sin dato») en la ráfaga', () => {
    const state = { ...DEFAULT_STATE, windSpeed: 5 } as AppState;
    delete (state as { windGustMs?: number }).windGustMs;
    const onChange = vi.fn();
    render(<EnvironmentalControls state={state} onChange={onChange} activeTab={Tab.ADVANCED} setActiveTab={() => {}} onOpenHelp={() => {}} />);
    expect(screen.getByText(/0 = sin dato/)).toBeInTheDocument();
  });
});
