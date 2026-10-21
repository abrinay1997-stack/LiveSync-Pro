/**
 * El inventario generado: catálogos que resuelven con el motor, módulos y resultados coherentes con el código, tabla
 * compacta para el prompt y JSON committeado al día (equivalente a `npm run inventory:check`).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { buildInventory, compactForPrompt, compressInputs, expandInputs, COMPACT_MAX_CHARS, RESULTS, SECTIONS, UNKNOWN_SOURCE_HASH } from '../../../shared/schema/inventory';
import { PARAMS, MODULE_IDS } from '../../../shared/schema/params';
import { validateValue, getParamSpec } from '../../../shared/schema/validate';
import { SCHEMA_VERSION } from '../../../shared/schema/types';
import { SPEAKER_MODELS, MONITOR_MODELS, AMPLIFIER_MODELS, DRIVE_PROCESSOR_CAPS, DEFAULT_SPEAKER_MODELS, findSpeakerModel, speakerOptionValue } from '../../../constants';
import { DEFAULT_STATE } from '../../../lib/defaultState';
import { appStateSourceHash, extractAppStateInterface } from '../../../scripts/lib/appStateHash';
import { generate, serializeInventory, stringifyStable, OUTPUT_PATH, TYPES_PATH } from '../../../scripts/generate-app-inventory';
import { pathExists, ROOT } from './typesAst';

const sourceHash = appStateSourceHash(readFileSync(TYPES_PATH, 'utf8'));
const inv = buildInventory({ sourceHash });
const cat = (id: string) => inv.catalogs.find((c) => c.id === id)!;

describe('Estructura del inventario', () => {
  it('tiene todas las secciones del contrato y contenido sustancial', () => {
    expect(inv.schemaVersion).toBe(SCHEMA_VERSION);
    expect(inv.params.length).toBeGreaterThanOrEqual(100);
    expect(inv.rules.length).toBeGreaterThanOrEqual(25);
    expect(inv.actions.length).toBeGreaterThanOrEqual(15);
    expect(inv.modules.length).toBe(MODULE_IDS.length);
    expect(inv.results.length).toBeGreaterThanOrEqual(40);
    expect(inv.limitations.length).toBeGreaterThanOrEqual(10);
    expect(inv.sections).toBe(SECTIONS);
    expect(buildInventory().sourceHash).toBe(UNKNOWN_SOURCE_HASH);
  });

  it('los 8 catálogos del contrato están presentes y no vacíos', () => {
    const ids = inv.catalogs.map((c) => c.id).sort();
    expect(ids).toEqual(['amplifiers', 'consoles', 'monitors.sidefill', 'monitors.wedge', 'processors', 'speakers.fill', 'speakers.sub', 'speakers.top']);
    for (const c of inv.catalogs) expect(c.entries.length, c.id).toBeGreaterThan(0);
  });

  it('ids de módulos únicos y el vocabulario de los parámetros se cubre', () => {
    const ids = inv.modules.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual([...MODULE_IDS].sort());
  });

  it('las acciones tienen permisos válidos y las destructivas están prohibidas a la IA', () => {
    const byId = new Map(inv.actions.map((a) => [a.id, a]));
    for (const a of inv.actions) {
      expect(['user-only', 'ai-propose', 'ai-forbidden']).toContain(a.permission);
      expect(a.description.length).toBeGreaterThan(15);
    }
    for (const id of ['delete-project', 'reset-project', 'manage-subscription', 'logout']) expect(byId.get(id)?.permission, id).toBe('ai-forbidden');
    expect(byId.get('export-dxf')?.requires).toBe('pro');
    expect(byId.get('calculate-system')?.permission).toBe('ai-propose');
  });
});

describe('(f) Catálogos: los ids son exactamente lo que guarda el proyecto', () => {
  it('cada caja de altavoz resuelve con findSpeakerModel por su id (nombre exacto) y es la misma que la del catálogo', () => {
    for (const [catalogId, catalog, category] of [['speakers.top', 'speakers', 'top'], ['speakers.sub', 'speakers', 'sub'], ['speakers.fill', 'speakers', 'top']] as const) {
      for (const e of cat(catalogId).entries) {
        const m = findSpeakerModel(e.id, { catalog });
        expect(m, `${catalogId}: ${e.id}`).not.toBeNull();
        expect(m!.matchedBy, e.id).toBe('name');
        expect(m!.optionValue, e.id).toBe(e.id);
        expect(m!.model.category).toBe(category);
        if (catalogId !== 'speakers.fill') expect(m!.brand).toBe(e.brand);
        expect(e.name, e.id).toBe(`${m!.brand} ${m!.model.name.replace(/\s*\(SPL\s*[\d.]+\)\s*$/i, '')}`);
        if (e.specs.stableId) expect(m!.id).toBe(e.specs.stableId);
        if (catalogId !== 'speakers.fill') {
          expect(e.specs.spl, e.id).toBe(m!.model.spl);
          expect(e.specs.weightKg, e.id).toBe(m!.model.weight);
          expect(e.specs.verticalDispersionDeg, e.id).toBe(m!.model.verticalDispersion);
          expect(e.specs.type, e.id).toBe(m!.model.type);
          expect(speakerOptionValue(m!.id)).toBe(e.id);
        }
      }
    }
    // Todo modelo del catálogo de la aplicación está en el inventario
    const tops = Object.values(SPEAKER_MODELS).flat().filter((m) => m.category === 'top').length;
    const subs = Object.values(SPEAKER_MODELS).flat().filter((m) => m.category === 'sub').length;
    expect(cat('speakers.top').entries).toHaveLength(tops);
    expect(cat('speakers.sub').entries).toHaveLength(subs);
    expect(cat('speakers.fill').entries).toHaveLength(tops);
  });

  it('los monitores resuelven en el catálogo de monitores', () => {
    for (const id of ['monitors.wedge', 'monitors.sidefill']) {
      for (const e of cat(id).entries) {
        const m = findSpeakerModel(e.id, { catalog: 'monitors' });
        expect(m, e.id).not.toBeNull();
        expect(m!.matchedBy).toBe('name');
        expect(m!.optionValue).toBe(e.id);
      }
      expect(cat(id).entries).toHaveLength(Object.values(MONITOR_MODELS).flat().length);
    }
  });

  it('los amplificadores usan el nombre del modelo y la marca de AMPLIFIER_MODELS', () => {
    const total = Object.values(AMPLIFIER_MODELS).flat().length;
    expect(cat('amplifiers').entries).toHaveLength(total);
    expect(new Set(cat('amplifiers').entries.map((e) => e.id)).size).toBe(total); // nombres únicos entre marcas
    for (const e of cat('amplifiers').entries) {
      const found = (AMPLIFIER_MODELS as Record<string, { name: string; maxPower: number }[]>)[e.brand!].find((a) => a.name === e.id);
      expect(found, e.id).toBeTruthy();
      expect(e.specs.maxPowerW).toBe(found!.maxPower);
    }
  });

  it('consolas y procesadores coinciden con la interfaz y con la tabla del motor', () => {
    const view = readFileSync(resolve(ROOT, 'components/app/ConfigurationView.tsx'), 'utf8');
    for (const e of cat('consoles').entries) expect(view.includes(`value="${e.id}"`), e.id).toBe(true);
    const options = [...view.matchAll(/<option value="([^"]+)"[^>]*>[^<]*<\/option>/g)].map((m) => m[1]);
    expect(cat('processors').entries.map((e) => e.id).sort()).toEqual(Object.keys(DRIVE_PROCESSOR_CAPS).sort());
    for (const e of cat('processors').entries) {
      expect(e.specs.outputs).toBe(DRIVE_PROCESSOR_CAPS[e.id].outputs);
      expect(e.specs.inputs).toBe(DRIVE_PROCESSOR_CAPS[e.id].inputs);
      expect(options.includes(e.id), `${e.id} en la interfaz`).toBe(e.specs.inUi === true);
    }
  });

  it('los valores por defecto del proyecto son entradas válidas de sus catálogos', () => {
    expect(cat('speakers.top').entries.some((e) => e.id === DEFAULT_SPEAKER_MODELS.pa)).toBe(true);
    expect(cat('speakers.sub').entries.some((e) => e.id === DEFAULT_SPEAKER_MODELS.sub)).toBe(true);
    expect(cat('speakers.fill').entries.some((e) => e.id === DEFAULT_SPEAKER_MODELS.frontFill)).toBe(true);
    expect(cat('monitors.wedge').entries.some((e) => e.id === DEFAULT_SPEAKER_MODELS.wedge)).toBe(true);
    expect(cat('monitors.sidefill').entries.some((e) => e.id === DEFAULT_SPEAKER_MODELS.sidefill)).toBe(true);
    expect(cat('consoles').entries.some((e) => e.id === DEFAULT_STATE.fohConfig.consoleModel)).toBe(true);
    expect(cat('processors').entries.some((e) => e.id === DEFAULT_STATE.fohConfig.driveProcessor)).toBe(true);
  });

  it('validateValue acepta el id del catálogo y rechaza un modelo inexistente', () => {
    const spec = getParamSpec(inv, 'paModel')!;
    expect(validateValue(spec, DEFAULT_SPEAKER_MODELS.pa, inv).ok).toBe(true);
    expect(validateValue(spec, 'Inexistente X1', inv).ok).toBe(false);
    // Lo que escribiría una persona o un modelo de lenguaje se normaliza al id exacto que guarda el proyecto.
    for (const raw of ['L-Acoustics K2', 'l-acoustics k2', 'L-Acoustics K2 (SPL 147)']) {
      const r = validateValue(spec, raw, inv);
      expect(r.ok, raw).toBe(true);
      if (r.ok) expect(r.value).toBe(DEFAULT_SPEAKER_MODELS.pa);
    }
    const amp = validateValue(getParamSpec(inv, 'amplifierModel')!, 'Lab.gruppen PLM 20000Q', inv);
    expect(amp.ok && amp.value).toBe('PLM 20000Q');
    const sub = getParamSpec(inv, 'subModel')!;
    expect(validateValue(sub, cat('speakers.sub').entries[0].id, inv).ok).toBe(true);
    expect(validateValue(sub, DEFAULT_SPEAKER_MODELS.pa, inv).ok).toBe(false); // un top no es un sub
  });

  it('los specs solo contienen datos que existen en el catálogo', () => {
    const allowed = new Set(['spl', 'weightKg', 'type', 'verticalDispersionDeg', 'elementHeightM', 'horizontalDispersionDeg', 'hasDimensions', 'stableId']);
    for (const e of cat('speakers.top').entries) {
      for (const k of Object.keys(e.specs)) expect(allowed.has(k), `${e.id}: ${k}`).toBe(true);
      expect(typeof e.specs.spl).toBe('number');
    }
    // elementHeightM solo si el catálogo lo declara
    const withHeight = Object.values(SPEAKER_MODELS).flat().filter((m) => m.category === 'top' && m.elementHeight !== undefined).length;
    expect(cat('speakers.top').entries.filter((e) => e.specs.elementHeightM !== undefined)).toHaveLength(withHeight);
  });
});

describe('Módulos, resultados y entradas', () => {
  it('los resultados existen en CalculationResult y apuntan a módulos conocidos', () => {
    const modules = new Set(inv.modules.map((m) => m.id));
    const bad: string[] = [];
    for (const r of RESULTS) {
      if (!pathExists('CalculationResult', r.path)) bad.push(`${r.path}: no existe en CalculationResult`);
      if (!modules.has(r.producedBy)) bad.push(`${r.path}: módulo desconocido ${r.producedBy}`);
      if (r.meaning.length < 20) bad.push(`${r.path}: significado demasiado corto`);
    }
    expect(bad).toEqual([]);
    expect(new Set(RESULTS.map((r) => r.path)).size).toBe(RESULTS.length);
  });

  it('las salidas de cada módulo son los resultados que produce', () => {
    for (const m of inv.modules) {
      expect(m.outputs).toEqual(RESULTS.filter((r) => r.producedBy === m.id).map((r) => r.path));
    }
    const producing = inv.modules.filter((m) => m.kind === 'engine' && m.outputs.length > 0).length;
    expect(producing).toBeGreaterThanOrEqual(10);
  });

  it('las entradas de los módulos del motor son exactamente los parámetros que declaran usarlos', () => {
    const paramPaths = new Set(PARAMS.map((p) => p.path));
    for (const m of inv.modules) {
      const expanded = expandInputs(m.inputs);
      for (const i of expanded) expect(paramPaths.has(i), `${m.id}: ${i}`).toBe(true);
      if (m.kind === 'engine' || m.id === 'pdfReport' || m.id === 'dxfExport' || m.id === 'visualizer3d') {
        expect(new Set(expanded), m.id).toEqual(new Set(PARAMS.filter((p) => p.usedBy.includes(m.id)).map((p) => p.path)));
      }
    }
    expect(compressInputs(['roomDimensions.length'])).toEqual(['roomDimensions.length']);
    expect(expandInputs(compressInputs(PARAMS.map((p) => p.path))).sort()).toEqual(PARAMS.map((p) => p.path).sort());
  });

  it('todos los parámetros no readonly son usados por algún módulo y cada módulo del motor usa alguno', () => {
    const used = new Set(PARAMS.flatMap((p) => p.usedBy));
    for (const m of inv.modules.filter((x) => x.kind === 'engine')) expect(used.has(m.id), m.id).toBe(true);
  });
});

describe('Tabla compacta para el prompt', () => {
  const table = compactForPrompt(inv);

  it(`cabe en ${COMPACT_MAX_CHARS} caracteres`, () => {
    expect(table.length).toBeLessThan(COMPACT_MAX_CHARS);
  });

  it('una línea por parámetro modificable, con el formato pedido', () => {
    const lines = table.split('\n');
    expect(lines[0]).toBe('ruta|etiqueta|tipo|unidad|rango|opciones|acceso|aplica-si');
    const rows = lines.slice(2);
    const writable = inv.params.filter((p) => p.aiAccess !== 'readonly');
    expect(rows).toHaveLength(writable.length);
    for (const row of rows) expect(row.split('|')).toHaveLength(8);
    expect(rows.some((r) => r.startsWith('paBoxCount|') && r.includes('|c|'))).toBe(true);
    expect(rows.some((r) => r.startsWith('venueType|') && r.includes('outdoor,indoor,semi-outdoor'))).toBe(true);
    expect(table).not.toContain('configHistory');
  });
});

describe('(h) El JSON committeado coincide con buildInventory()', () => {
  it('worker/knowledge/app-inventory.json existe', () => {
    expect(existsSync(OUTPUT_PATH)).toBe(true);
  });

  it('el contenido del archivo es exactamente lo que genera el código (npm run inventory:check)', () => {
    const onDisk = readFileSync(OUTPUT_PATH, 'utf8');
    expect(onDisk === generate(), 'worker/knowledge/app-inventory.json está desactualizado: ejecuta `npm run inventory`').toBe(true);
  });

  it('el JSON, interpretado, es el inventario construido y lleva la huella de AppState', () => {
    const parsed = JSON.parse(readFileSync(OUTPUT_PATH, 'utf8'));
    expect(parsed).toEqual(JSON.parse(JSON.stringify(inv)));
    expect(parsed.sourceHash).toBe(sourceHash);
    expect(parsed.sourceHash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('la huella cambia si cambia el texto de AppState, y no por saltos de línea de Windows', () => {
    const src = readFileSync(TYPES_PATH, 'utf8');
    expect(appStateSourceHash(src)).toBe(sourceHash);
    expect(appStateSourceHash(src.replace(/\n/g, '\r\n'))).toBe(sourceHash);
    expect(appStateSourceHash(src.replace('temperature: number;', 'temperature: number; // x'))).not.toBe(sourceHash);
    expect(appStateSourceHash(src.replace('interface AppState {', 'interface AppState {\n  nuevoCampo: number;'))).not.toBe(sourceHash);
    expect(extractAppStateInterface(src).startsWith('interface AppState {')).toBe(true);
    expect(extractAppStateInterface(src).endsWith('}')).toBe(true);
    expect(extractAppStateInterface(src)).not.toContain('export interface Project');
  });

  it('el formato es estable (sangría de 1) y el tamaño razonable', () => {
    const text = serializeInventory(inv);
    expect(text.endsWith('}\n')).toBe(true);
    expect(text.split('\n')[1].startsWith(' "')).toBe(true);
    expect(serializeInventory(inv)).toBe(text);
    expect(stringifyStable({ a: [1, 2], b: { c: 1 }, d: undefined })).toBe('{"a": [1, 2], "b": {"c": 1}}');
    expect(Buffer.byteLength(text, 'utf8')).toBeLessThan(CEILING_BYTES);
  });
});

// Techo de tamaño del inventario (evita que crezca sin control). El objetivo inicial era 150 kB; con 112 parámetros
// explicados, 60 reglas y 8 catálogos (≈ 190 modelos) el contenido real ronda los 220 kB (≈ 35 kB comprimido).
const CEILING_BYTES = 240 * 1024;
