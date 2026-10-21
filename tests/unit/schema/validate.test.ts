import { describe, it, expect } from 'vitest';
import {
  applyChanges, diffStates, evalCond, getByPath, getParamSpec, normalizePath, parsePath, revertChanges, setByPath,
  validateProposal, validateValue,
} from '../../../shared/schema/validate';
import type { AppInventory, ConfigProposal, ParamSpec } from '../../../shared/schema/types';

const spec = (o: Partial<ParamSpec> & Pick<ParamSpec, 'path' | 'kind'>): ParamSpec => ({
  label: o.path, description: '', section: 'main', usedBy: [], aiAccess: 'propose', ...o,
});

const inv = {
  schemaVersion: '1', sourceHash: 'x', sections: [], rules: [], actions: [], modules: [], results: [], limitations: [],
  catalogs: [{ id: 'speakers.top', label: 'PA', entries: [{ id: 'lac_k2', name: 'L-Acoustics K2', specs: {} }] }],
  params: [
    spec({ path: 'paBoxCount', kind: 'integer', label: 'Cajas', min: 1, max: 24, typicalMin: 4, typicalMax: 16 }),
    spec({ path: 'temperature', kind: 'number', unit: '°C', min: -40, max: 60 }),
    spec({ path: 'venueType', kind: 'enum', options: [{ value: 'outdoor', label: 'Exterior', explanation: '' }, { value: 'indoor', label: 'Interior', explanation: '' }] }),
    spec({ path: 'paModel', kind: 'catalog', catalog: 'speakers.top' }),
    spec({ path: 'splayAngles', kind: 'numberList', listFormat: 'csv', min: 0, max: 15 }),
    spec({ path: 'roomDimensions.length', kind: 'number', unit: 'm', min: 2, max: 500, appliesWhen: [{ path: 'venueType', op: 'in', value: ['indoor', 'semi-outdoor'] }], appliesWhenText: 'solo en interior' }),
    spec({ path: 'towers[].distance', kind: 'number', unit: 'm', min: 1, max: 300 }),
    spec({ path: 'riggingCapPerPoint', kind: 'number', unit: 'kg', min: 50, max: 10000, aiAccess: 'confirm' }),
    spec({ path: 'projectId', kind: 'string', aiAccess: 'readonly' }),
    spec({ path: 'frontFill', kind: 'object' }),
  ],
} as AppInventory;

const state = {
  paBoxCount: 12, temperature: 20, venueType: 'outdoor', paModel: 'lac_k2', splayAngles: '1, 1, 2',
  roomDimensions: { length: 30 }, towers: [{ distance: 20 }, { distance: 40 }], riggingCapPerPoint: 1000,
  configHistory: [{ id: 'x' }],
};
const prop = (path: string, value: unknown): ConfigProposal => ({ id: 'p1', path, value, rationale: 'r', basis: ['user_request'], confidence: 'high' });

describe('rutas', () => {
  it('parsea y normaliza', () => {
    expect(parsePath('towers[1].distance')).toEqual(['towers', 1, 'distance']);
    expect(normalizePath('towers[12].distance')).toBe('towers[].distance');
    for (const bad of ['', 'a..b', '[0]', 'a[b]', '.a', 'a.', '__proto__.x', 'a.constructor', 'a b']) expect(parsePath(bad)).toBeNull();
  });
  it('get y set inmutable', () => {
    expect(getByPath(state, 'towers[1].distance')).toBe(40);
    const next = setByPath(state, 'towers[1].distance', 55);
    expect(next.towers[1].distance).toBe(55);
    expect(state.towers[1].distance).toBe(40);
    expect(next.towers).not.toBe(state.towers);
    expect(() => setByPath(state, 'towers[5].distance', 1)).toThrow();
    expect(setByPath(state, 'roomDimensions.width', 9).roomDimensions).toEqual({ length: 30, width: 9 });
    expect(() => setByPath(state, '__proto__.x', 1)).toThrow();
  });
  it('condiciones', () => {
    expect(evalCond(state, { path: 'venueType', op: 'in', value: ['indoor'] })).toBe(false);
    expect(evalCond(state, { path: 'paBoxCount', op: 'gte', value: 12 })).toBe(true);
  });
});

describe('valores', () => {
  const s = (p: string) => getParamSpec(inv, p)!;
  it('números: tipo, entero, rango duro y rango habitual', () => {
    expect(validateValue(s('paBoxCount'), '12')).toMatchObject({ ok: true, value: 12 });
    expect(validateValue(s('paBoxCount'), 12.5)).toMatchObject({ ok: false, reason: 'invalid_type' });
    expect(validateValue(s('paBoxCount'), 30)).toMatchObject({ ok: false, reason: 'out_of_range' });
    expect(validateValue(s('paBoxCount'), 'doce')).toMatchObject({ ok: false, reason: 'invalid_type' });
    expect(validateValue(s('paBoxCount'), 2)).toMatchObject({ ok: true, warnings: [expect.stringContaining('inferior al rango habitual')] });
    expect(validateValue(s('temperature'), NaN)).toMatchObject({ ok: false });
  });
  it('opciones y catálogo', () => {
    expect(validateValue(s('venueType'), 'indoor')).toMatchObject({ ok: true, value: 'indoor' });
    expect(validateValue(s('venueType'), 'stadium')).toMatchObject({ ok: false, reason: 'invalid_option' });
    expect(validateValue(s('paModel'), 'L-Acoustics K2', inv)).toMatchObject({ ok: true, value: 'lac_k2' });
    expect(validateValue(s('paModel'), 'Inventado X9', inv)).toMatchObject({ ok: false, reason: 'invalid_option' });
  });
  it('lista CSV', () => {
    expect(validateValue(s('splayAngles'), [1, 2, 3])).toMatchObject({ ok: true, value: '1, 2, 3' });
    expect(validateValue(s('splayAngles'), '1, x')).toMatchObject({ ok: false, reason: 'invalid_type' });
    expect(validateValue(s('splayAngles'), '1, 30')).toMatchObject({ ok: false, reason: 'out_of_range' });
  });
});

describe('propuestas de la IA', () => {
  it('acepta una propuesta válida y marca la que exige confirmación', () => {
    expect(validateProposal(inv, state, prop('paBoxCount', 14))).toMatchObject({ accepted: { value: 14, requiresConfirmation: false } });
    expect(validateProposal(inv, state, prop('riggingCapPerPoint', 800))).toMatchObject({ accepted: { requiresConfirmation: true } });
    expect(validateProposal(inv, state, prop('towers[1].distance', 45))).toMatchObject({ accepted: { value: 45 } });
  });
  it('descarta con motivo: ruta desconocida, solo lectura, grupo, fuera de rango, no aplicable, elemento inexistente', () => {
    const why = (p: ConfigProposal) => (validateProposal(inv, state, p) as any).rejected?.reason;
    expect(why(prop('inventado', 1))).toBe('unknown_path');
    expect(why(prop('projectId', 'x'))).toBe('readonly');
    expect(why(prop('frontFill', {}))).toBe('readonly');
    expect(why(prop('paBoxCount', 99))).toBe('out_of_range');
    expect(why(prop('roomDimensions.length', 40))).toBe('not_applicable');
    expect(why(prop('towers[7].distance', 40))).toBe('not_applicable');
    expect(why(prop('__proto__.polluted', 1))).toBe('malformed');
  });
  it('la sala sí aplica en interior', () => {
    expect(validateProposal(inv, { ...state, venueType: 'indoor' }, prop('roomDimensions.length', 40))).toMatchObject({ accepted: { value: 40 } });
  });
});

describe('diferencias, aplicar y deshacer', () => {
  it('diffStates ignora el historial y compara torres elemento a elemento', () => {
    const next = { ...state, paBoxCount: 14, towers: [{ distance: 20 }, { distance: 50 }], configHistory: [] };
    const d = diffStates(state, next, 'ai');
    expect(d.map((c) => c.path).sort()).toEqual(['paBoxCount', 'towers[1].distance']);
    expect(d.find((c) => c.path === 'paBoxCount')).toMatchObject({ before: 12, after: 14, source: 'ai' });
  });
  it('si cambia el número de torres, el cambio es sobre la lista completa', () => {
    const d = diffStates(state, { ...state, towers: [{ distance: 20 }] });
    expect(d).toEqual([{ path: 'towers', before: state.towers, after: [{ distance: 20 }], source: 'wizard' }]);
  });
  it('aplicar y revertir devuelven el estado original', () => {
    const next = { ...state, paBoxCount: 14, towers: [{ distance: 20 }, { distance: 50 }] };
    const d = diffStates(state, next);
    expect(applyChanges(state, d)).toMatchObject({ paBoxCount: 14 });
    expect(revertChanges(applyChanges(state, d), d)).toEqual(state);
  });

  it('«sin valor» (null) es válido solo si el valor por defecto del parámetro es null', () => {
    const brand = { path: 'amplifierBrand', kind: 'enum', label: 'Marca', description: '', section: 'infra', usedBy: [], aiAccess: 'propose', default: null, options: [{ value: 'Crown', label: 'Crown', explanation: '' }] } as any;
    expect(validateValue(brand, null).ok).toBe(true);
    const sinDefault = { ...brand, default: 'Crown' };
    expect(validateValue(sinDefault, null).ok).toBe(false);
    expect(validateValue(brand, 'Inventada').ok).toBe(false);
  });
});
