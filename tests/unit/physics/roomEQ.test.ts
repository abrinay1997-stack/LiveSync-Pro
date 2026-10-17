import { describe, it, expect } from 'vitest';
import { generateRoomEQCorrection } from '../../../utils/physics/roomEQ';
import { AppState, RoomMode, ImageSourceReflection } from '../../../types';

describe('Room EQ Correction Module', () => {

  // Mock state for indoor venue
  const mockStateIndoor: Partial<AppState> = {
    venueType: 'indoor',
    temperature: 20,
    humidity: 50,
    altitude: 0,
    roomDimensions: {
      length: 30,
      width: 20,
      height: 6,
      wallMaterial: 'concrete',
      ceilingMaterial: 'concrete',
      floorMaterial: 'wood'
    },
    targetDistance: 20,
    paHeight: 4,
    crossoverFreq: 90,
    amplifierBrand: null,
    amplifierModel: null,
    amplifierMode: 'legacy_pfc'
  };

  // Mock room modes
  const mockModes: RoomMode[] = [
    { freq: 28.5, type: 'Axial', axis: 'L(1)', dangerLevel: 4 },
    { freq: 57.0, type: 'Axial', axis: 'L(2)', dangerLevel: 4 },
    { freq: 85.5, type: 'Axial', axis: 'L(3)', dangerLevel: 4 },
    { freq: 34.3, type: 'Tangential', axis: 'L(1) W(1)', dangerLevel: 2 },
    { freq: 62.5, type: 'Tangential', axis: 'W(1) H(1)', dangerLevel: 2 }
  ];

  // Mock reflections
  const mockReflections: ImageSourceReflection[] = [
    { surface: 'Ceiling', delayMs: 3.5, attenuationDb: 2.1, combFilterFreq: 142, intelligibilityImpact: 'High' },
    { surface: 'Rear Wall', delayMs: 87.4, attenuationDb: 6.3, combFilterFreq: 6, intelligibilityImpact: 'Low' }
  ];

  it('1. Should return null for outdoor venues', () => {
    const outdoorState = { ...mockStateIndoor, venueType: 'outdoor' } as AppState;
    const result = generateRoomEQCorrection(outdoorState, 0.8, mockModes, mockReflections, null, 10);

    expect(result).toBeNull();
  });

  it('2. Should return null when no room dimensions provided', () => {
    const noRoomState = { ...mockStateIndoor, roomDimensions: undefined } as AppState;
    const result = generateRoomEQCorrection(noRoomState, 0.8, mockModes, mockReflections, null, 10);

    expect(result).toBeNull();
  });

  it('3. Should generate EQ correction for problematic small room', () => {
    const smallRoom = {
      ...mockStateIndoor,
      roomDimensions: {
        length: 10,
        width: 8,
        height: 3,
        wallMaterial: 'concrete' as const,
        ceilingMaterial: 'metal' as const,
        floorMaterial: 'concrete' as const
      }
    } as AppState;

    const result = generateRoomEQCorrection(
      smallRoom,
      1.5, // High RT60
      mockModes,
      mockReflections,
      null,
      8 // Critical distance
    );

    expect(result).not.toBeNull();
    expect(result!.points.length).toBeGreaterThan(0);
    expect(result!.severity).toBe('Sala Muy Problemática'); // High RT60 + small volume
    expect(result!.recommendations.length).toBeGreaterThan(0);
  });

  it('4. Should include HPF for small rooms', () => {
    const tinyRoom = {
      ...mockStateIndoor,
      roomDimensions: {
        length: 8,
        width: 6,
        height: 2.5,
        wallMaterial: 'drywall' as const,
        ceilingMaterial: 'acoustic_tile' as const,
        floorMaterial: 'carpet' as const
      }
    } as AppState;

    const result = generateRoomEQCorrection(
      tinyRoom,
      0.6,
      mockModes,
      mockReflections,
      null,
      12
    );

    expect(result).not.toBeNull();

    // Should have HPF for small room (volume < 500m³)
    const hpf = result!.points.find(p => p.filterType === 'HPF');
    expect(hpf).toBeDefined();
    expect(hpf!.frequency).toBeGreaterThan(40); // Should be 45-50Hz
    expect(hpf!.slope).toBe(18); // 18dB/oct
    expect(hpf!.reason).toContain('Sala pequeña');
  });

  it('5. Should add notch filters for strong axial modes', () => {
    const result = generateRoomEQCorrection(
      mockStateIndoor as AppState,
      1.2,
      mockModes,
      mockReflections,
      null,
      15
    );

    expect(result).not.toBeNull();

    // Should have notch filters for axial modes
    const notches = result!.points.filter(p => p.filterType === 'Notch');
    expect(notches.length).toBeGreaterThan(0);

    // Check that notches target strong axial modes
    const axialNotch = notches.find(n => n.frequency < 100 && n.priority === 'Critical');
    expect(axialNotch).toBeDefined();
    expect(axialNotch!.Q).toBeGreaterThanOrEqual(2.0); // Narrow notch
  });

  it('6. Should reduce midrange for high RT60', () => {
    const result = generateRoomEQCorrection(
      mockStateIndoor as AppState,
      1.5, // High RT60
      mockModes,
      mockReflections,
      null,
      15
    );

    expect(result).not.toBeNull();

    // Should have bell cut in midrange (500-1000Hz) for intelligibility
    const midCut = result!.points.find(p =>
      p.filterType === 'Bell' && p.frequency >= 500 && p.frequency <= 1000
    );

    expect(midCut).toBeDefined();
    expect(midCut!.gain).toBeLessThan(0); // Cut, not boost
    expect(midCut!.reason).toContain('inteligibilidad');
  });

  it('7. Should apply high shelf for reflective materials', () => {
    const reflectiveRoom = {
      ...mockStateIndoor,
      roomDimensions: {
        length: 30,
        width: 20,
        height: 6,
        wallMaterial: 'concrete' as const,
        ceilingMaterial: 'metal' as const,
        floorMaterial: 'concrete' as const
      }
    } as AppState;

    const result = generateRoomEQCorrection(
      reflectiveRoom,
      0.8,
      mockModes,
      mockReflections,
      null,
      18
    );

    expect(result).not.toBeNull();

    // Should have high shelf for reflective ceiling
    const hiShelf = result!.points.find(p => p.filterType === 'High Shelf');

    if (hiShelf) {
      expect(hiShelf.frequency).toBeGreaterThan(4000);
      expect(hiShelf.gain).toBeLessThan(0);
      expect(hiShelf.reason).toContain('reflectiv');
    }
  });

  it('8. Should cut ground effect PEAKS and never cut NULLS', () => {
    const groundEffect = {
      notches: [
        { freq: 85, depthDb: -20, kind: 'null' as const },   // cancelación: NO cortar
        { freq: 170, depthDb: 5.8, kind: 'peak' as const },  // refuerzo: SÍ cortar
        { freq: 255, depthDb: -20, kind: 'null' as const }
      ],
      reflectionCoeff: 0.95
    };

    const result = generateRoomEQCorrection(
      mockStateIndoor as AppState,
      0.7,
      mockModes,
      mockReflections,
      groundEffect,
      15
    );

    expect(result).not.toBeNull();

    const groundCuts = result!.points.filter(p =>
      p.filterType === 'Notch' && p.reason.includes('suelo')
    );

    // Solo el peak (170 Hz) recibe corte; los nulls jamás
    expect(groundCuts.length).toBe(1);
    expect(groundCuts[0].frequency).toBe(170);
    expect(groundCuts[0].gain).toBeLessThan(0);
    expect(groundCuts[0].gain).toBeGreaterThanOrEqual(-6);

    // Los nulls generan recomendación informativa, no filtro
    const nullInfo = result!.recommendations.filter(r => r.includes('no puede corregir'));
    expect(nullInfo.length).toBeGreaterThan(0);
    expect(result!.points.some(p => p.frequency === 85 && p.filterType === 'Notch')).toBe(false);
  });

  it('9. Should generate frequency response curve', () => {
    const result = generateRoomEQCorrection(
      mockStateIndoor as AppState,
      1.0,
      mockModes,
      mockReflections,
      null,
      15
    );

    expect(result).not.toBeNull();
    expect(result!.frequencyResponse).toBeDefined();
    expect(result!.frequencyResponse.length).toBe(8); // EQ_BANDS has 8 frequencies

    // All frequency responses should be cuts (≤ 0dB)
    result!.frequencyResponse.forEach(point => {
      expect(point.db).toBeLessThanOrEqual(0);
      expect(point.freq).toBeGreaterThan(0);
    });
  });

  it('10. El EQ no fabrica mejora de STI (auditoría física 2026-10, MED)', () => {
    // Antes: STI "con EQ" = calculateSTI(RT, 15 dB + 0.5 dB por filtro, máx. 3 dB), una
    // suposición sin base física. El EQ escala por igual el campo directo y el
    // reverberante (D/R no cambia) y no cambia el ruido: la MTF de IEC 60268-16 es la
    // misma. Este test exigía stiImprovement definido con after ≥ before; ahora exige
    // que la salida no exista y que la explicación esté en las recomendaciones.
    const result = generateRoomEQCorrection(
      mockStateIndoor as AppState,
      1.2,
      mockModes,
      mockReflections,
      null,
      15
    );

    expect(result).not.toBeNull();
    expect((result as any).stiImprovement).toBeUndefined();
    expect(result!.recommendations.some(r => r.includes('no cambia la relación directo/reverberante'))).toBe(true);
  });

  it('11. Should assess severity correctly', () => {
    // Minor problems
    const goodRoom = {
      ...mockStateIndoor,
      roomDimensions: {
        length: 25,
        width: 15,
        height: 5,
        wallMaterial: 'drywall' as const,
        ceilingMaterial: 'acoustic_tile' as const,
        floorMaterial: 'carpet' as const
      }
    } as AppState;

    const goodResult = generateRoomEQCorrection(goodRoom, 0.5, [], [], null, 15);
    expect(goodResult).not.toBeNull();
    // RT60 = 0.5s está en rango 0.3-0.6s = 'Sala Ideal / Controlada'
    expect(goodResult!.severity).toBe('Sala Ideal / Controlada');

    // Major problems
    const badRoom = {
      ...mockStateIndoor,
      roomDimensions: {
        length: 50,
        width: 30,
        height: 8,
        wallMaterial: 'concrete' as const,
        ceilingMaterial: 'concrete' as const,
        floorMaterial: 'concrete' as const
      }
    } as AppState;

    const badResult = generateRoomEQCorrection(badRoom, 2.5, mockModes, mockReflections, null, 20);
    expect(badResult).not.toBeNull();
    expect(badResult!.severity).toBe('Sala Muy Problemática');
  });

  it('12. Should provide recommendations', () => {
    const result = generateRoomEQCorrection(
      mockStateIndoor as AppState,
      1.5,
      mockModes,
      mockReflections,
      null,
      15
    );

    expect(result).not.toBeNull();
    expect(result!.recommendations).toBeDefined();
    expect(result!.recommendations.length).toBeGreaterThan(0);

    // Should have at least one recommendation
    const hasWarning = result!.recommendations.some(rec =>
      rec.includes('(!)') || rec.includes('*') || rec.includes('(i)')
    );
    expect(hasWarning).toBe(true);
  });

  it('13. Should warn about reverberant field', () => {
    const farListener = {
      ...mockStateIndoor,
      targetDistance: 30 // Far beyond Dc
    } as AppState;

    const result = generateRoomEQCorrection(
      farListener,
      1.0,
      mockModes,
      mockReflections,
      null,
      10 // Dc = 10m, listener at 30m
    );

    expect(result).not.toBeNull();

    // Should warn about reverberant field
    const hasReverbWarning = result!.recommendations.some(rec =>
      rec.includes('campo reverberante') || rec.includes('Dc')
    );
    expect(hasReverbWarning).toBe(true);
  });

  it('14. Should use only cuts, never boosts', () => {
    const result = generateRoomEQCorrection(
      mockStateIndoor as AppState,
      1.2,
      mockModes,
      mockReflections,
      null,
      15
    );

    expect(result).not.toBeNull();

    // All gain values should be ≤ 0 (cuts only)
    result!.points.forEach(point => {
      if (point.filterType !== 'HPF' && point.filterType !== 'LPF') {
        expect(point.gain).toBeLessThanOrEqual(0);
      }
    });

    // Frequency response should never boost
    result!.frequencyResponse.forEach(point => {
      expect(point.db).toBeLessThanOrEqual(0);
    });
  });

  it('15. Should limit number of notches to avoid phase issues', () => {
    const manyModes: RoomMode[] = Array.from({ length: 20 }, (_, i) => ({
      freq: 30 + i * 10,
      type: 'Axial' as const,
      axis: `L(${i})`,
      dangerLevel: 4
    }));

    const result = generateRoomEQCorrection(
      mockStateIndoor as AppState,
      1.0,
      manyModes,
      mockReflections,
      null,
      15
    );

    expect(result).not.toBeNull();

    // Should limit total filters to avoid excessive phase distortion
    const totalFilters = result!.points.length;
    expect(totalFilters).toBeLessThan(15); // Reasonable limit

    // Should warn about phase issues if many filters
    if (totalFilters > 5) {
      const hasPhaseWarning = result!.recommendations.some(rec =>
        rec.includes('fase')
      );
      expect(hasPhaseWarning).toBe(true);
    }
  });
});