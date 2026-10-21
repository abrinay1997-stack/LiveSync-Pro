/**
 * El registro de parámetros no puede quedar desfasado de AppState: estas pruebas derivan las hojas de types.ts con el
 * compilador de TypeScript y las cruzan con PARAMS, con las uniones literales, con los valores por defecto y con las
 * secciones de la interfaz.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PARAMS, MODULE_IDS } from '../../../shared/schema/params';
import { buildInventory, SECTIONS } from '../../../shared/schema/inventory';
import { validateValue, normalizePath, evalCond } from '../../../shared/schema/validate';
import type { ParamSpec } from '../../../shared/schema/types';
import { DEFAULT_STATE } from '../../../lib/defaultState';
import { enumerateLeaves, ROOT } from './typesAst';

const leaves = enumerateLeaves('AppState');
const leafByPath = new Map(leaves.map((l) => [l.path, l]));
const paramByPath = new Map(PARAMS.map((p) => [p.path, p]));
const inv = buildInventory();
/** ¿Tiene el parámetro un control en la interfaz manual? (el registro lo declara en `limitations`). */
const hasControl = (p: ParamSpec): boolean =>
  p.section !== 'internal' && p.section !== 'beamforming' && !(p.limitations ?? []).some((l) => l.startsWith('Sin control en la interfaz manual'));

describe('Registro de parámetros frente a AppState (deriva)', () => {
  it('enumera un número razonable de hojas (sanidad del analizador)', () => {
    expect(leaves.length).toBeGreaterThan(90);
    expect(leafByPath.has('towers[].distance')).toBe(true);
    expect(leafByPath.get('roomDimensions.fieldRT60Bands')?.base).toBe('opaque');
    expect(leafByPath.has('roomDimensions.fieldRT60Bands.125Hz')).toBe(false);
    expect(leafByPath.has('monitorConfig.wedges.mixes')).toBe(true);
    expect(leafByPath.has('beamformingConfig.frequencies')?.valueOf()).toBe(true);
    expect(leafByPath.get('configHistory')?.base).toBe('opaque');
  });

  it('(a) toda hoja de AppState tiene su entrada en PARAMS', () => {
    const missing = leaves.map((l) => l.path).filter((p) => !paramByPath.has(p));
    expect(missing, `Hojas de AppState sin entrada en shared/schema/params.ts: ${missing.join(', ')}`).toEqual([]);
  });

  it('(a) no hay entradas huérfanas: cada parámetro existe en AppState', () => {
    const orphans = PARAMS.map((p) => p.path).filter((p) => !leafByPath.has(p));
    expect(orphans, `Entradas de PARAMS que ya no existen en AppState: ${orphans.join(', ')}`).toEqual([]);
  });

  it('las rutas son únicas', () => {
    expect(new Set(PARAMS.map((p) => p.path)).size).toBe(PARAMS.length);
  });

  it('las rutas tienen la forma que aceptan el validador y el Worker (identificadores; ningún segmento empieza por un número)', () => {
    // Misma expresión que worker/test/inventory.test.ts («tiene la forma de AppInventory»).
    const bad = PARAMS.map((p) => p.path).filter((p) => !/^[A-Za-z_][A-Za-z0-9_]*(\[\])?(\.[A-Za-z_][A-Za-z0-9_]*(\[\])?)*$/.test(p));
    expect(bad).toEqual([]);
  });

  it('el tipo de cada parámetro es coherente con el tipo TypeScript de la hoja', () => {
    const bad: string[] = [];
    for (const p of PARAMS) {
      const leaf = leafByPath.get(p.path)!;
      const ok = (() => {
        // splayAngles se guarda como texto CSV ("1, 1, 2") pero es una lista de ángulos.
        if (leaf.base === 'string' && p.kind === 'numberList') return p.path === 'splayAngles' && p.listFormat === 'csv';
        if (leaf.list && leaf.base === 'number') return p.kind === 'numberList' && p.listFormat === 'array';
        if (leaf.base === 'opaque') return p.kind === 'object';
        if (leaf.literals) return p.kind === 'enum';
        if (leaf.base === 'boolean') return p.kind === 'boolean';
        if (leaf.base === 'number') return p.kind === 'number' || p.kind === 'integer' || p.kind === 'enum';
        if (leaf.base === 'string') return p.kind === 'string' || p.kind === 'catalog' || p.kind === 'enum';
        return false;
      })();
      if (!ok) bad.push(`${p.path}: tipo ${leaf.base}${leaf.literals ? ' (literales)' : ''} frente a kind ${p.kind}`);
    }
    expect(bad).toEqual([]);
  });

  it('(b) las opciones de cada enum coinciden con la unión de literales de types.ts', () => {
    const bad: string[] = [];
    // Enums del registro cuyo tipo TypeScript no es una unión de literales (la lista de la interfaz los limita).
    const FREE_TYPE_ENUMS = new Set(['powerVoltage', 'amplifierBrand']);
    for (const p of PARAMS.filter((x) => x.kind === 'enum')) {
      const leaf = leafByPath.get(p.path)!;
      const have = (p.options ?? []).map((o) => o.value);
      if (!leaf.literals) {
        if (!FREE_TYPE_ENUMS.has(p.path)) bad.push(`${p.path}: enum en el registro pero su tipo no es una unión de literales`);
        continue;
      }
      const a = [...have].map(String).sort().join('|');
      const b = [...leaf.literals].map(String).sort().join('|');
      if (a !== b) bad.push(`${p.path}: registro [${a}] ≠ types.ts [${b}]`);
      if (new Set(have).size !== have.length) bad.push(`${p.path}: opciones repetidas`);
    }
    // Toda unión de literales de AppState debe estar modelada como enum.
    for (const l of leaves.filter((x) => x.literals && x.literals.length > 1)) {
      if (paramByPath.get(l.path)?.kind !== 'enum') bad.push(`${l.path}: unión de literales sin kind 'enum'`);
    }
    expect(bad).toEqual([]);
  });

  it('(c) el valor por defecto de cada parámetro valida contra su propia especificación', () => {
    const bad: string[] = [];
    let checked = 0;
    for (const p of inv.params) {
      if (p.kind === 'object') continue;
      if (p.default === undefined || p.default === null) continue;
      checked++;
      const r = validateValue(p, p.default, inv);
      if (r.ok === false) bad.push(`${p.path} = ${JSON.stringify(p.default)} → ${r.message}`);
    }
    expect(checked).toBeGreaterThan(70);
    expect(bad).toEqual([]);
  });

  it('el valor por defecto sale de DEFAULT_STATE, no del registro', () => {
    expect(PARAMS.every((p) => p.default === undefined)).toBe(true);
    const byPath = new Map(inv.params.map((p) => [p.path, p]));
    expect(byPath.get('paBoxCount')?.default).toBe(DEFAULT_STATE.paBoxCount);
    expect(byPath.get('towers[].distance')?.default).toBe(DEFAULT_STATE.towers[0].distance);
    expect(byPath.get('roomDimensions.wallMaterial')?.default).toBe(DEFAULT_STATE.roomDimensions!.wallMaterial);
    expect(byPath.get('amplifierBrand')?.default).toBeNull();
  });
});

describe('Calidad de cada entrada del registro', () => {
  it('etiqueta, descripción, sección y módulos válidos', () => {
    const sectionIds = new Set(SECTIONS.map((s) => s.id));
    const moduleIds = new Set<string>(MODULE_IDS);
    const bad: string[] = [];
    for (const p of PARAMS) {
      if (!p.label.trim()) bad.push(`${p.path}: sin etiqueta`);
      if (p.description.trim().length < 20) bad.push(`${p.path}: descripción demasiado corta`);
      if (!sectionIds.has(p.section)) bad.push(`${p.path}: sección desconocida ${p.section}`);
      for (const u of p.usedBy) if (!moduleIds.has(u)) bad.push(`${p.path}: módulo desconocido en usedBy: ${u}`);
      if (p.aiAccess !== 'readonly' && p.usedBy.length === 0) bad.push(`${p.path}: modificable por la IA pero sin ningún módulo que lo use`);
    }
    expect(bad).toEqual([]);
  });

  it('rangos coherentes: min ≤ typicalMin ≤ typicalMax ≤ max y por defecto dentro del rango', () => {
    const bad: string[] = [];
    for (const p of inv.params) {
      const { min, max, typicalMin: tmin, typicalMax: tmax } = p;
      if (min !== undefined && max !== undefined && min > max) bad.push(`${p.path}: min > max`);
      if (tmin !== undefined && min !== undefined && tmin < min) bad.push(`${p.path}: typicalMin < min`);
      if (tmax !== undefined && max !== undefined && tmax > max) bad.push(`${p.path}: typicalMax > max`);
      if (tmin !== undefined && tmax !== undefined && tmin > tmax) bad.push(`${p.path}: typicalMin > typicalMax`);
      if (p.kind === 'enum' && (!p.options || p.options.length < 2)) bad.push(`${p.path}: enum con menos de 2 opciones`);
      for (const o of p.options ?? []) if (!o.label.trim() || o.explanation.trim().length < 5) bad.push(`${p.path}: opción ${String(o.value)} sin etiqueta o explicación`);
      if (p.kind === 'catalog' && !inv.catalogs.some((c) => c.id === p.catalog)) bad.push(`${p.path}: catálogo inexistente ${p.catalog}`);
      if (p.kind === 'numberList' && !p.listFormat) bad.push(`${p.path}: lista sin listFormat`);
    }
    expect(bad).toEqual([]);
  });

  it('relatedTo y appliesWhen apuntan a parámetros existentes', () => {
    const bad: string[] = [];
    for (const p of PARAMS) {
      for (const r of p.relatedTo ?? []) if (!paramByPath.has(normalizePath(r))) bad.push(`${p.path}: relatedTo desconocido ${r}`);
      for (const c of p.appliesWhen ?? []) if (!paramByPath.has(normalizePath(c.path))) bad.push(`${p.path}: appliesWhen apunta a ${c.path}, que no existe`);
      if (p.appliesWhen?.length && !p.appliesWhenText) bad.push(`${p.path}: appliesWhen sin appliesWhenText`);
    }
    expect(bad).toEqual([]);
  });

  it('appliesWhen se evalúa bien con el estado por defecto (dependencias de la sala y del viento)', () => {
    const room = paramByPath.get('roomDimensions.length')!;
    expect(room.appliesWhen!.every((c) => evalCond(DEFAULT_STATE as any, c))).toBe(false); // exterior por defecto
    expect(room.appliesWhen!.every((c) => evalCond({ ...DEFAULT_STATE, venueType: 'indoor' } as any, c))).toBe(true);
    const wind = paramByPath.get('windDirection')!;
    expect(wind.appliesWhen!.every((c) => evalCond({ ...DEFAULT_STATE, windSpeed: 5 } as any, c))).toBe(true);
    expect(wind.appliesWhen!.every((c) => evalCond({ ...DEFAULT_STATE, windSpeed: 5, venueType: 'indoor' } as any, c))).toBe(false);
  });

  it('los permisos de la IA siguen la política (seguridad estructural/eléctrica y logística = confirm)', () => {
    const confirm = [
      'riggingCapPerPoint', 'riggingPointsPerArray', 'bumperPickPointsM.front', 'bumperPickPointsM.rear', 'bridleConfig.enabled',
      'bridleConfig.beamSpan', 'bridleConfig.legLength', 'bridleConfig.safetyFactor', 'bridleConfig.dynamicFactor',
      'powerVoltage', 'powerPhase', 'powerGroundCheck', 'speakerCableGauge', 'cableLengthMeters', 'thirdHarmonicPct',
      'paBoxCount', 'subBoxCount', 'towers[].count', 'towers[].boxCount'
    ];
    for (const path of confirm) expect(paramByPath.get(path)?.aiAccess, path).toBe('confirm');
    for (const path of ['configHistory', 'towers[].id', 'tempAtAltitude', 'amplifierMode']) expect(paramByPath.get(path)?.aiAccess, path).toBe('readonly');
    expect(paramByPath.get('configHistory')?.section).toBe('internal');
  });
});

describe('(g) Secciones frente a la interfaz', () => {
  const view = readFileSync(resolve(ROOT, 'components/app/ConfigurationView.tsx'), 'utf8');
  const accordionIds = [...view.matchAll(/<AccordionSection\s+id="([a-z]+)"/g)].map((m) => m[1]);

  it('encuentra los acordeones de ConfigurationView', () => {
    expect(accordionIds.sort()).toEqual(['control', 'delays', 'env', 'infra', 'main', 'monitors', 'targets']);
  });

  it('cada sección del registro existe como acordeón, salvo venue, beamforming e internal', () => {
    const allowed = new Set([...accordionIds, 'venue', 'beamforming', 'internal']);
    const bad = PARAMS.filter((p) => !allowed.has(p.section)).map((p) => `${p.path} → ${p.section}`);
    expect(bad).toEqual([]);
  });

  it('todos los acordeones tienen al menos un parámetro y las secciones declaradas existen', () => {
    for (const id of accordionIds) expect(PARAMS.some((p) => p.section === id), id).toBe(true);
    expect(SECTIONS.map((s) => s.id).sort()).toEqual(['beamforming', 'control', 'delays', 'env', 'infra', 'internal', 'main', 'monitors', 'targets', 'venue']);
  });

  it('las etiquetas de opciones con control en la interfaz aparecen literalmente en el código de la interfaz', () => {
    const src = view + readFileSync(resolve(ROOT, 'components/EnvironmentalControls.tsx'), 'utf8');
    // Opciones cuya etiqueta se construye en tiempo de ejecución o que no tienen control.
    const SKIP = new Set(['riggingPointsPerArray', 'bridleConfig.safetyFactor', 'bridleConfig.dynamicFactor', 'beamformingConfig.gridResolution']);
    const bad: string[] = [];
    for (const p of PARAMS.filter((x) => x.kind === 'enum' && hasControl(x) && !SKIP.has(x.path))) {
      for (const o of p.options ?? []) {
        if (/sin control en la interfaz/i.test(o.label)) continue;
        if (!src.includes(o.label)) bad.push(`${p.path}: «${o.label}»`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('las etiquetas de los parámetros con control aparecen en el código de la interfaz', () => {
    const src = view + readFileSync(resolve(ROOT, 'components/EnvironmentalControls.tsx'), 'utf8');
    // Etiquetas compuestas (sufijos añadidos por el registro para distinguir campos con el mismo rótulo).
    const COMPOSED = /—|\(Frontfill\)|\(Outfill\)|\(Pisos\)|\(Sidefills\)|\(IEMs\)|\(Torre\)|\(cantidad\)|\(unidad\)/;
    const bad: string[] = [];
    for (const p of PARAMS) {
      if (!hasControl(p) || COMPOSED.test(p.label) || p.kind === 'object') continue;
      const base = p.label.replace(/\s*\(.*?\)\s*$/, '');
      if (!src.includes(p.label) && !src.includes(base)) bad.push(`${p.path}: «${p.label}»`);
    }
    expect(bad).toEqual([]);
  });
});
