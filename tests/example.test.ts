import { describe, it, expect } from 'vitest';

describe('Example Suite', () => {
  it('should pass this simple test', () => {
    expect(true).toBe(true);
  });

  it('should calculate basic math', () => {
    expect(2 + 2).toBe(4);
  });
});