/**
 * Historial de cambios del asistente de configuración (deshacer). Se guarda en el propio proyecto
 * (AppState.configHistory) como diferencias —ruta, antes, después—, no como copias completas: pesa poco (el plan
 * Gratis limita el proyecto a 64 kB), sincroniza con la nube y permite revertir desde cualquier dispositivo.
 */
import { MAX_CHANGE_SETS, type ChangeSource, type ConfigChange, type ConfigChangeSet } from '../../shared/schema/types';
import type { AppInventory } from '../../shared/schema/types';
import { applyChanges, diffStates, getByPath, getParamSpec, revertChanges, setByPath, validateValue, type StateLike } from '../../shared/schema/validate';

let counter = 0;
const newId = () => `cs-${Date.now().toString(36)}-${(counter++).toString(36)}`;

export function makeChangeSet(label: string, changes: ConfigChange[], runId?: string, at: number = Date.now()): ConfigChangeSet {
  return { id: newId(), at, label, changes, ...(runId ? { runId } : {}) };
}

/** Añade un conjunto al historial (el más reciente primero) conservando como máximo MAX_CHANGE_SETS. */
export function pushHistory(history: ConfigChangeSet[] | undefined, set: ConfigChangeSet): ConfigChangeSet[] {
  return [set, ...(history ?? [])].slice(0, MAX_CHANGE_SETS);
}

/**
 * Cambios del borrador respecto al estado actual, listos para aplicar. Si no hay diferencias devuelve null.
 * `sourceFor` permite marcar qué cambios proceden de una propuesta de la IA (por ruta).
 */
export function buildChangeSet(
  current: StateLike,
  draft: StateLike,
  label: string,
  sourceFor: (path: string) => { source: ChangeSource; proposalId?: string } = () => ({ source: 'wizard' }),
  runId?: string,
): { set: ConfigChangeSet; next: StateLike } | null {
  const raw = diffStates(current, draft, 'wizard');
  if (raw.length === 0) return null;
  const changes = raw.map((c) => ({ ...c, ...sourceFor(c.path) }));
  const next = applyChanges(current, changes);
  const history = pushHistory(current.configHistory as ConfigChangeSet[] | undefined, makeChangeSet(label, changes, runId));
  return { set: history[0], next: { ...next, configHistory: history } };
}

/**
 * Deshace un conjunto: restituye los valores anteriores SOLO de las rutas cuyo valor actual sigue siendo el que puso
 * el conjunto (si el usuario las cambió después a mano, se respetan y se informa). Marca el conjunto como deshecho y
 * registra la reversión como un conjunto nuevo.
 *
 * El historial viaja dentro del proyecto (también el de un compañero de equipo): no es de fiar. Con `inv`, un valor
 * `before` solo se restituye si la ruta existe en el inventario y el valor es válido (rango, tipo, opción); lo demás se
 * omite y se informa en `skipped`. Una ruta que rompería la estructura (`towers.distance`) también se omite.
 * Auditoría 2026-10-21, B4.
 */
export function undoChangeSet(
  current: StateLike,
  setId: string,
  inv?: Pick<AppInventory, 'params' | 'catalogs'>,
): { next: StateLike; reverted: ConfigChange[]; skipped: string[] } | null {
  const history = (current.configHistory as ConfigChangeSet[] | undefined) ?? [];
  const target = history.find((h) => h.id === setId);
  if (!target || target.undone) return null;
  const reverted: ConfigChange[] = [];
  const skipped: string[] = [];
  const restorable = (c: ConfigChange): boolean => {
    if (inv) {
      const spec = getParamSpec(inv, c.path);
      if (!spec) return false;
      if (c.before !== undefined && spec.kind !== 'object' && validateValue(spec, c.before, inv).ok !== true) return false;
    }
    try {
      setByPath(current, c.path, c.before); // la ruta debe poder aplicarse sin romper la estructura
      return true;
    } catch {
      return false;
    }
  };
  for (const c of target.changes) {
    if (JSON.stringify(getByPath(current, c.path)) === JSON.stringify(c.after) && restorable(c)) reverted.push({ path: c.path, before: c.after, after: c.before, source: 'undo' });
    else skipped.push(c.path);
  }
  let next = reverted.length ? applyChanges(current, reverted) : { ...current };
  const marked = history.map((h) => (h.id === setId ? { ...h, undone: true } : h));
  const undoSet = reverted.length ? makeChangeSet(`Deshacer: ${target.label}`, reverted, target.runId) : null;
  next = { ...next, configHistory: undoSet ? pushHistory(marked, undoSet) : marked };
  return { next, reverted, skipped };
}

/** Todos los cambios de un conjunto en forma de "antes" (para revertir un estado a mano en pruebas). */
export const revertAll = revertChanges;
