import { describe, it, expect } from 'vitest';
import {
  calculateRoomAcoustics,
  calculateRT60ByBand,
  eyringRT60,
  airIntensityAttenuation,
  STANDING_PERSON_ABSORPTION_M2,
  STANDING_AUDIENCE_DENSITY
} from '../../../utils/physics/acoustics';
import { generateRoomEQCorrection } from '../../../utils/physics/roomEQ';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { AppState } from '../../../types';

/**
 * Auditoría física 2026-10, hallazgo HIGH (acoustics.ts ~246-281, roomEQ.ts ~22):
 * RT60 sin absorción del público ni del aire; Sabine/Eyring conmutando en
 * ᾱ = 0.3 (salto del ~16–19 %). Sala de referencia indoor: 12.4 s con o sin
 * público → STI 0.13 y EQ absurdo.
 *
 * Modelo: T = 0.161·V/(−S·ln(1−ᾱ) + 4mV) (Eyring con aire, Kuttruff, Room
 * Acoustics), público de pie 2 p/m² × A_persona(f), m de ISO 9613-1,
 * T_mid = (T500 + T1k)/2 (ISO 3382-1).
 */
const indoor = (occupancy: number) =>
  ({ ...REFERENCE_STATE, venueType: 'indoor', venueOccupancy: occupancy } as AppState);

describe('RT60: público, aire y Eyring continuo', () => {
  it('sala de referencia indoor con público de pie (100 %) → RT60 plausible 1.0–2.0 s (antes 12.4 s)', () => {
    const { rt60 } = calculateRoomAcoustics(indoor(100), 12, REFERENCE_STATE.splayAngles);
    expect(rt60).toBeGreaterThan(1.0);
    expect(rt60).toBeLessThan(2.0);
    expect(rt60).toBeCloseTo(1.29, 1);
  });

  it('el público reduce el RT60 de forma monótona con la ocupación', () => {
    const t0 = calculateRoomAcoustics(indoor(0), 12, '').rt60;
    const t50 = calculateRoomAcoustics(indoor(50), 12, '').rt60;
    const t100 = calculateRoomAcoustics(indoor(100), 12, '').rt60;
    expect(t0).toBeGreaterThan(t50);
    expect(t50).toBeGreaterThan(t100);
    // Sala vacía de hormigón/metal: sigue siendo muy reverberante
    expect(t0).toBeGreaterThan(8);
  });

  it('Eyring sin conmutación: continuidad en ᾱ = 0.3 (antes salto Sabine→Eyring de ~19 %)', () => {
    const below = eyringRT60(6000, 2200, 0.2999);
    const above = eyringRT60(6000, 2200, 0.3001);
    expect(Math.abs(below / above - 1)).toBeLessThan(0.002);
    const oldBelow = (0.161 * 6000) / (2200 * 0.2999);            // Sabine
    const oldAbove = (0.161 * 6000) / (-2200 * Math.log(1 - 0.3001)); // Eyring
    expect(oldBelow / oldAbove).toBeGreaterThan(1.15);
  });

  it('Eyring → Sabine para ᾱ pequeño y sin aire', () => {
    const V = 6000, S = 2200, a = 0.01;
    // −ln(1−0.01) = 0.01005 → diferencia del 0.5 %
    expect(Math.abs(eyringRT60(V, S, a) / ((0.161 * V) / (S * a)) - 1)).toBeLessThan(0.01);
  });

  it('absorción del aire 4mV (ISO 9613-1): m(1 kHz, 20 °C, 50 %) = 4.665 dB/km / 4.343', () => {
    expect(airIntensityAttenuation(1000, 20, 50) * 10 * Math.LOG10E * 1000).toBeCloseTo(4.665, 2);
    // En la banda de 8 kHz el aire domina en salas grandes: RT(8k) < RT(4k)
    const bands = calculateRT60ByBand({
      length: 30, width: 20, height: 10, wallMaterial: 'concrete', ceilingMaterial: 'metal', floorMaterial: 'concrete'
    });
    expect(bands[8000]).toBeLessThan(bands[4000]);
  });

  it('valores de público documentados: 2 p/m² × ~0.5 m² en medios', () => {
    expect(STANDING_AUDIENCE_DENSITY).toBe(2);
    expect(STANDING_PERSON_ABSORPTION_M2[1000]).toBe(0.5);
    expect(STANDING_PERSON_ABSORPTION_M2[125]).toBeLessThan(STANDING_PERSON_ABSORPTION_M2[1000]);
  });

  it('roomEQ usa el mismo modelo: con público, corte en medios más suave que la sala vacía', () => {
    const full = generateRoomEQCorrection(indoor(100), calculateRoomAcoustics(indoor(100), 12, '').rt60, [], [], null, 10)!;
    const empty = generateRoomEQCorrection(indoor(0), calculateRoomAcoustics(indoor(0), 12, '').rt60, [], [], null, 10)!;
    const bell = (r: typeof full) => r.points.find(p => p.filterType === 'Bell')?.gain ?? 0;
    expect(bell(full)).toBeGreaterThan(bell(empty)); // menos corte con público
    expect(bell(full)).toBeGreaterThanOrEqual(-4);
  });
});
