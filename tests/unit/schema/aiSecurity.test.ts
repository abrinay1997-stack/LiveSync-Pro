/**
 * Auditoría de seguridad del backend de IA y del asistente (2026-10-21): pruebas de regresión del lado del cliente y de
 * lo compartido. Cada prueba reproduce el camino que trazó el auditor.
 *
 *  M1  el nombre del cliente y el texto libre no salen hacia el modelo ni al registro
 *  M2  los supuestos que mejoran un margen de seguridad (viento, amplificador) exigen confirmación aparte
 *  B3  la casilla de seguridad de la revisión no se salta al fijar por primera vez un grupo ausente
 *  B4  «Deshacer» no restituye valores inválidos de un historial manipulado
 */
import { describe, expect, it } from 'vitest';
import { REFERENCE_STATE } from '../../fixtures/referenceProject';
import { stripPrivate, PRIVATE_PATHS } from '../../../shared/schema/privacy';
import { buildInventory } from '../../../shared/schema/inventory';
import { confirmChanges, diffStates, setByPath, validateProposal } from '../../../shared/schema/validate';
import { makeChangeSet, undoChangeSet } from '../../../lib/wizard/history';
import { buildProjectContext } from '../../../components/ai/projectContext';
import { RunRecorder } from '../../../lib/wizard/runRecord';
import type { ConfigProposal } from '../../../shared/schema/types';

const inv = buildInventory();

const CLIENT = 'Ayuntamiento de Villaverde';
const NOTE = 'Llamar a Marta 600 11 22 33';
const INFRA = 'Riser del Sr. Gómez, finca El Olivar';

const withPrivate = () => {
  const s = JSON.parse(JSON.stringify(REFERENCE_STATE));
  s._meta_client = CLIENT;
  s.fohConfig = { ...s.fohConfig, notes: NOTE, fohInfrastructure: INFRA };
  return s;
};

describe('M1 · privacidad del contexto que sale hacia el modelo', () => {
  it('stripPrivate quita historial, metadatos de raíz y texto libre, sin tocar la entrada', () => {
    const s = withPrivate();
    s.configHistory = [{ id: 'h' }];
    const before = JSON.stringify(s);
    const out = stripPrivate(s);
    expect(JSON.stringify(out)).not.toMatch(/Ayuntamiento|Marta|Olivar|configHistory|_meta_client/);
    expect((out.fohConfig as Record<string, unknown>).consoleModel).toBe(REFERENCE_STATE.fohConfig.consoleModel);
    expect(out.targetSPL).toBe(REFERENCE_STATE.targetSPL);
    expect(JSON.stringify(s)).toBe(before);
    expect(PRIVATE_PATHS).toContain('fohConfig.notes');
  });

  it('el contexto del chat no lleva el nombre del cliente, las notas, la infraestructura ni el nombre del proyecto', () => {
    const { context } = buildProjectContext('Boda de la Familia Ruiz', withPrivate(), null);
    const text = JSON.stringify(context);
    expect(text).not.toMatch(/Ayuntamiento|Marta|Olivar|Ruiz|_meta_client/);
    expect((context.configuracion as Record<string, unknown>).targetSPL).toBe(REFERENCE_STATE.targetSPL);
  });

  it('el registro de ejecución no guarda configuración privada (ni al inicio ni al final)', () => {
    const rec = new RunRecorder({ mode: 'wizard', projectId: 'p1', engineVersion: 't', initialConfig: withPrivate() });
    rec.applied([], withPrivate());
    expect(JSON.stringify(rec.finish())).not.toMatch(/Ayuntamiento|Marta|Olivar|_meta_client/);
  });
});

describe('M2 · supuestos que mejoran un margen de seguridad', () => {
  const proposal = (path: string, value: unknown): ConfigProposal => ({ id: 'p', path, value, rationale: 'r', basis: ['user_request'], confidence: 'high' });

  it.each([
    ['windSpeed', 0],
    ['windGustMs', 0],
    // Auditoría 10-dic, M4: pasar a «indoor» anula todo el viento del rigging (carga 260.8 kg → 0, estado critical → safe).
    ['venueType', 'indoor'],
    ['ampDutyProfile', 'music'],
    ['amplifierBrand', 'Lab Gruppen'],
  ])('%s exige confirmación aparte', (path, value) => {
    const state = JSON.parse(JSON.stringify(REFERENCE_STATE));
    state.amplifierBrand = 'Lab Gruppen';
    state.amplifierModel = 'PLM 20K44';
    const r = validateProposal(inv, state, proposal(path, value));
    if ('accepted' in r) expect(r.accepted.requiresConfirmation).toBe(true);
    else expect(r.rejected.reason).not.toBe('unknown_path'); // si el valor no es válido para el inventario, no llega al usuario
  });
});

describe('B3 · la casilla de seguridad detecta grupos nuevos', () => {
  it('fijar bridleConfig en un proyecto que no lo tiene se cuenta como cambio de seguridad', () => {
    const before = JSON.parse(JSON.stringify(REFERENCE_STATE));
    delete before.bridleConfig;
    const after = { ...before, bridleConfig: { enabled: true, beamSpan: 3, legLength: 4, safetyFactor: 8, dynamicFactor: 1.5 } };
    const changes = diffStates(before, after);
    expect(changes.map((c) => c.path)).toContain('bridleConfig'); // el diff da la ruta del padre…
    expect(confirmChanges(inv, changes).length).toBe(1); // …y aun así se detecta como seguridad
  });

  it('un cambio ajeno a la seguridad no pide confirmación', () => {
    const after = { ...REFERENCE_STATE, targetSPL: REFERENCE_STATE.targetSPL + 1 };
    expect(confirmChanges(inv, diffStates(REFERENCE_STATE, after))).toEqual([]);
  });
});

describe('B4 · deshacer no restituye valores inválidos de un historial manipulado', () => {
  const stateWith = (path: string, value: unknown, extra: Record<string, unknown> = {}) => setByPath({ ...JSON.parse(JSON.stringify(REFERENCE_STATE)), ...extra }, path, value);
  const forged = (state: Record<string, any>, changes: { path: string; before: unknown; after: unknown }[]) => {
    const set = makeChangeSet('Asistente', changes.map((c) => ({ ...c, source: 'wizard' as const })));
    return { state: { ...state, configHistory: [set] }, id: set.id };
  };

  it.each([
    ['capacidad fuera de rango', 'riggingCapPerPoint', 999999],
    ['número no finito', 'riggingCapPerPoint', 1e308],
    ['cadena enorme', 'riggingCapPerPoint', 'x'.repeat(1_000_000)],
    ['ruta desconocida', 'noExiste.nada', 5],
  ])('%s', (_name, path, evil) => {
    const current = path === 'noExiste.nada' ? REFERENCE_STATE : stateWith(path, 1000);
    const { state, id } = forged(current as Record<string, any>, [{ path, before: evil, after: path === 'noExiste.nada' ? undefined : 1000 }]);
    const u = undoChangeSet(state, id, inv);
    expect(u).not.toBeNull();
    expect(u!.reverted).toEqual([]);
    expect(u!.skipped).toEqual([path]);
    expect((u!.next as Record<string, unknown>)[path]).not.toBe(evil);
  });

  it('una ruta que convertiría la lista de torres en objeto se omite y la lista queda intacta', () => {
    const current = JSON.parse(JSON.stringify(REFERENCE_STATE));
    const { state, id } = forged(current, [{ path: 'towers.distance', before: 20, after: undefined }]);
    const u = undoChangeSet(state, id, inv);
    expect(u!.skipped).toEqual(['towers.distance']);
    expect(Array.isArray((u!.next as Record<string, unknown>).towers)).toBe(true);
    expect(() => setByPath(current, 'towers.distance', 1)).toThrow();
  });

  it('un valor válido sí se restituye', () => {
    const current = stateWith('targetSPL', 110);
    const { state, id } = forged(current, [{ path: 'targetSPL', before: 100, after: 110 }]);
    const u = undoChangeSet(state, id, inv);
    expect(u!.reverted.map((c) => c.path)).toEqual(['targetSPL']);
    expect((u!.next as Record<string, unknown>).targetSPL).toBe(100);
  });
});
