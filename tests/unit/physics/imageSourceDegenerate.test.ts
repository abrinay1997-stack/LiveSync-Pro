import { describe, it, expect } from 'vitest';
import { calculateImageSourceReflections } from '../../../utils/physics/acoustics';

/** H-10 (auditoría del inventario): con el oyente en la pared trasera la reflexión coincide con el sonido directo. */
describe('reflexiones de primer orden: geometría degenerada', () => {
  it('el oyente justo en la pared trasera no genera un eco con peine infinito ni un aviso «High» falso', () => {
    const r = calculateImageSourceReflections(30, 20, 10, 6, 30); // largo 30 m, oyente a 30 m
    expect(r.every((x) => Number.isFinite(x.combFilterFreq) && x.delayMs > 0)).toBe(true);
    expect(r.map((x) => x.surface)).not.toContain('Rear Wall');
    expect(r).toHaveLength(3);
  });

  it('con el oyente dentro de la sala hay las cuatro reflexiones', () => {
    const r = calculateImageSourceReflections(30, 20, 10, 6, 20);
    expect(r.map((x) => x.surface).sort()).toEqual(['Ceiling', 'Left Wall', 'Rear Wall', 'Right Wall']);
    expect(r.every((x) => Number.isFinite(x.combFilterFreq))).toBe(true);
  });
});
