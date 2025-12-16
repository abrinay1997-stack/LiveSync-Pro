import { describe, it, expect } from 'vitest';

describe('Vitest Configuration', () => {
  it('verifica que Vitest está funcionando correctamente', () => {
    expect(2 + 2).toBe(4);
  });

  it('verifica que las matemáticas básicas funcionan', () => {
    const sum = (a: number, b: number) => a + b;
    expect(sum(5, 3)).toBe(8);
  });

  it('verifica que los strings funcionan', () => {
    const greeting = 'LiveSync Pro';
    expect(greeting).toContain('LiveSync');
  });
});
