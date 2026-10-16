import { describe, it, expect } from 'vitest';
import { generateRoomEQCorrection, schroederFrequency, paPassbandLowHz } from '../../../utils/physics/roomEQ';
import { runSystemSimulation } from '../../../utils/systemEngine';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { AppState } from '../../../types';

/**
 * Auditoría física 2026-10, hallazgo HIGH (roomEQ.ts ~145/167/184/201):
 * `Math.min(-6, x)` usado como tope → corte SIEMPRE ≥ 6 dB y sin límite inferior
 * (sala de referencia indoor: low shelf −67 dB, bell −35 dB, high shelf −34 dB,
 * notches a 6/9/11 Hz). Correcto: `Math.max(-cap, x)`; solo notches para modos
 * dentro de la banda de paso del PA y por debajo de f_S = 2000·√(T/V)
 * (Schroeder & Kuttruff 1962; Kuttruff, Room Acoustics, ec. 3.43).
 */
const CAPS: Record<string, number> = { 'Low Shelf': -6, Notch: -6, Bell: -4, 'High Shelf': -3 };

describe('Room EQ: topes de corte y modos ecualizables', () => {
  const indoor = { ...REFERENCE_STATE, venueType: 'indoor' } as AppState;
  const result = runSystemSimulation(indoor);
  const eq = result.acousticAnalysis.roomEQCorrection!;

  it('sala de referencia indoor: ningún filtro corta más que su tope', () => {
    expect(eq).not.toBeNull();
    for (const p of eq.points) {
      const cap = CAPS[p.filterType];
      if (cap !== undefined) {
        expect(p.gain).toBeGreaterThanOrEqual(cap);
        expect(p.gain).toBeLessThanOrEqual(0);
      }
    }
    // antes: −67.4 dB (low shelf), −35.4 dB (bell 800 Hz), −33.5 dB (high shelf)
    const lowShelf = eq.points.find(p => p.filterType === 'Low Shelf');
    if (lowShelf) expect(lowShelf.gain).toBeGreaterThanOrEqual(-6);
  });

  it('sala de referencia indoor: sin notches por debajo de ~20 Hz (banda de paso del PA)', () => {
    const notches = eq.points.filter(p => p.filterType === 'Notch' && p.priority === 'Critical');
    for (const n of notches) {
      expect(n.frequency).toBeGreaterThanOrEqual(20);
      expect(n.frequency).toBeGreaterThanOrEqual(paPassbandLowHz(indoor));
    }
    // Los modos axiales de 5.7/8.6/11.4 Hz (30×20×10 m) ya no reciben notch
    expect(eq.points.some(p => p.filterType === 'Notch' && p.frequency < 20)).toBe(false);
  });

  it('respuesta compuesta acotada (antes −67.5 dB a 63 Hz)', () => {
    for (const pt of eq.frequencyResponse) {
      expect(pt.db).toBeLessThanOrEqual(0);
      expect(pt.db).toBeGreaterThan(-15);
    }
  });

  it('Schroeder: f_S = 2000·√(T/V) — 2 s en 6000 m³ → 36.5 Hz', () => {
    expect(schroederFrequency(2, 6000)).toBeCloseTo(36.51, 1);
    expect(schroederFrequency(0.5, 100)).toBeCloseTo(141.4, 1);
  });

  it('banda de paso: borde inferior de la octava más baja (IEC 61260-1): 22.3 Hz con subs, 44.5 Hz sin', () => {
    expect(paPassbandLowHz({ subBoxCount: 12 })).toBeCloseTo(22.27, 1);
    expect(paPassbandLowHz({ subBoxCount: 0 })).toBeCloseTo(44.55, 1);
  });

  it('modos por encima de Schroeder no se ecualizan', () => {
    // Sala tratada (cortinas, techo acústico, alfombra), 30×20×6 m:
    // ᾱ(125 Hz) ≈ 0.13 → T ≈ 2.4 s → f_S = 2000·√(2.4/3600) ≈ 52 Hz.
    // Los modos axiales de 57 y 85.5 Hz quedan por encima → sin notch.
    const deadRoom = {
      ...indoor,
      roomDimensions: { length: 30, width: 20, height: 6, wallMaterial: 'curtain', ceilingMaterial: 'acoustic_tile', floorMaterial: 'carpet' }
    } as AppState;
    const modes = [
      { freq: 57.0, type: 'Axial' as const, axis: 'L(2)', dangerLevel: 4 },
      { freq: 85.5, type: 'Axial' as const, axis: 'L(3)', dangerLevel: 4 }
    ];
    const r = generateRoomEQCorrection(deadRoom, 0.5, modes, [], null, 15)!;
    expect(r.points.filter(p => p.filterType === 'Notch').length).toBe(0);
    // y en la sala de hormigón (T alto → f_S > 85 Hz) sí se ecualizan
    const live = generateRoomEQCorrection(indoor, 2, modes, [], null, 15)!;
    expect(live.points.filter(p => p.filterType === 'Notch').map(p => p.frequency)).toEqual([57.0, 85.5]);
  });
});
