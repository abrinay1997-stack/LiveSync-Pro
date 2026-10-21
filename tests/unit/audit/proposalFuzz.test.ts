import { describe, it, expect } from 'vitest';
import { FUZZ_CASES, runProposalFuzz, runInventoryCoverage } from '../../../scripts/audit/inventoryProbes';
import { buildInventory } from '../../../shared/schema/inventory';

/**
 * La IA propone y el código valida: ninguna propuesta hostil o inválida debe poder pasar. El mismo corpus lo usa el
 * ejecutor de la auditoría (scripts/run-config-audit.ts) para el informe.
 */
describe('propuestas hostiles de la IA frente al validador', () => {
  const inv = buildInventory();
  const { rows } = runProposalFuzz(inv);

  it.each(FUZZ_CASES.map((c) => [c.id, c.what, c.expect] as const))('%s — %s → %s', (id, _what, expectation) => {
    const row = rows.find((r) => r.id === id)!;
    expect(row.got).toBe(expectation);
  });

  it('el corpus tiene casos hostiles y legítimos (la prueba distingue)', () => {
    expect(rows.filter((r) => r.expect === 'rejected').length).toBeGreaterThanOrEqual(20);
    expect(rows.filter((r) => r.expect === 'accepted').length).toBeGreaterThanOrEqual(5);
  });
});

describe('cobertura del contexto que recibe la IA', () => {
  it('todos los parámetros editables están en la tabla del prompt, con descripción, unidad y rango', () => {
    const { comparisons, stats } = runInventoryCoverage(buildInventory());
    for (const c of comparisons) expect(c.pass, `${c.id}: ${c.note ?? ''}`).toBe(true);
    expect(Number(stats.params)).toBeGreaterThan(100);
  });
});
