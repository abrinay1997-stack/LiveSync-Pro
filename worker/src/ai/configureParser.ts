/**
 * Parser incremental y tolerante de la salida del modelo en /api/ai/configure.
 *
 * Formato pedido al modelo (NDJSON): un objeto JSON por línea, sin texto fuera de ellos:
 *   {"type":"summary","text":"…"}                                   una vez
 *   {"type":"proposal","path":"…","value":…,"rationale":"…","basis":[…],"confidence":"high|medium|low","sourceRefs":[1]}
 *   {"type":"question","text":"…"}
 *
 * Un modelo real no siempre lo respeta, por eso el parser:
 *  - acumula texto y entrega cada objeto en cuanto se cierra (una línea completa en NDJSON), sin esperar al final;
 *  - ignora las cercas ``` y cualquier texto suelto entre objetos;
 *  - tolera objetos repartidos en varias líneas, separados por comas o dentro de un array, y comas finales;
 *  - acepta también un único objeto {summary, proposals[], questions[]} (respaldo);
 *  - nunca lanza: lo que no se entiende se descarta.
 *
 * Solo extrae y acota (máx. propuestas/preguntas/longitudes); NO valida contra el inventario: eso lo hace
 * validateProposal (shared/schema/validate.ts) en la ruta.
 */
import type { ConfigProposal, ProposalBasis, RejectedProposal } from '../../../shared/schema/types';

export const MAX_PROPOSALS = 20;
export const MAX_QUESTIONS = 5;
const MAX_SUMMARY_CHARS = 1500;
const MAX_QUESTION_CHARS = 300;
const MAX_RATIONALE_CHARS = 600;
/** Un objeto que no se cierra en tantos caracteres se abandona (llave suelta en un texto). */
const MAX_OBJECT_CHARS = 20_000;
/**
 * Topes de trabajo (auditoría 2026-10-21, B2): con llaves sin cerrar el escaneo se reanuda tras cada `{` y es cuadrático
 * (60.000 `{` ≈ 5,6 s de CPU, que bloquean el isolate). La respuesta legítima mide ~16 kB (4.000 tokens como máximo) y se
 * escanea una vez; este presupuesto la cubre con holgura y corta lo patológico: el resto se descarta y la ruta lo
 * trata como formato no reconocido.
 */
const MAX_TEXT_CHARS = 200_000;
const MAX_SCAN_STEPS = 1_500_000;

export interface RawProposal {
  path: unknown;
  hasValue: boolean;
  value: unknown;
  rationale: unknown;
  basis: unknown;
  confidence: unknown;
  sourceRefs: unknown;
}

export type ParsedItem =
  | { kind: 'summary'; text: string }
  | { kind: 'question'; text: string }
  | { kind: 'proposal'; proposal: RawProposal };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function tryParse(s: string): unknown {
  try {
    return JSON.parse(s);
  } catch {
    // Coma final antes de } o ] (error habitual de los modelos).
    try {
      return JSON.parse(s.replace(/,\s*([}\]])/g, '$1'));
    } catch {
      return undefined;
    }
  }
}

export class ConfigureOutputParser {
  private text = '';
  private pos = 0;
  /** Índice de la `{` del objeto en curso, o -1. */
  private start = -1;
  private depth = 0;
  private inStr = false;
  private esc = false;
  /** Pasos de escaneo gastados y señal de corte por presupuesto agotado. */
  private steps = 0;
  private dead = false;
  private summarySeen = false;
  private proposals = 0;
  private questions = 0;
  /** Propuestas descartadas por exceder MAX_PROPOSALS. */
  dropped = 0;
  /** Todo lo entregado hasta ahora. */
  readonly items: ParsedItem[] = [];

  /** Añade texto del modelo y devuelve los elementos que se completaron con él. */
  feed(chunk: string): ParsedItem[] {
    if (this.dead) return [];
    this.text += chunk;
    if (this.text.length > MAX_TEXT_CHARS) return this.cutOff();
    return this.scan();
  }

  /** Fin del flujo: recupera lo pendiente y, si no hubo nada utilizable, intenta leer todo como un único objeto. */
  finish(): ParsedItem[] {
    const out: ParsedItem[] = [];
    if (this.dead) return out;
    if (this.start !== -1) {
      // Llave sin cerrar: se reanuda justo después de ella por si había objetos válidos dentro.
      this.pos = this.start + 1;
      this.start = -1;
      out.push(...this.scan());
    }
    if (this.items.length === 0) {
      const whole = tryParse(this.stripFences(this.text).trim());
      if (whole !== undefined) out.push(...this.handle(whole));
    }
    return out;
  }

  private cutOff(): ParsedItem[] {
    this.dead = true;
    this.start = -1;
    this.pos = this.text.length;
    return [];
  }

  private stripFences(s: string): string {
    return s.replace(/^\s*```[a-zA-Z0-9_-]*\s*$/gm, '');
  }

  private scan(): ParsedItem[] {
    const out: ParsedItem[] = [];
    const t = this.text;
    let i = this.pos;
    while (i < t.length) {
      if (++this.steps > MAX_SCAN_STEPS) {
        this.cutOff();
        return out;
      }
      if (this.start === -1) {
        const open = t.indexOf('{', i);
        if (open === -1) {
          i = t.length;
          break;
        }
        this.start = open;
        this.depth = 1;
        this.inStr = false;
        this.esc = false;
        i = open + 1;
        continue;
      }
      const c = t[i];
      if (this.inStr) {
        if (this.esc) this.esc = false;
        else if (c === '\\') this.esc = true;
        else if (c === '"') this.inStr = false;
      } else if (c === '"') {
        this.inStr = true;
      } else if (c === '{') {
        this.depth++;
      } else if (c === '}') {
        this.depth--;
        if (this.depth === 0) {
          this.steps += i - this.start; // JSON.parse también cuesta: se cuenta lo que se intenta leer
          const parsed = tryParse(t.slice(this.start, i + 1));
          if (parsed !== undefined) {
            out.push(...this.handle(parsed));
            this.start = -1;
            i++;
            continue;
          }
          // No era JSON: se reanuda tras esa llave por si había un objeto válido más adentro.
          i = this.start + 1;
          this.start = -1;
          continue;
        }
      }
      if (i - this.start > MAX_OBJECT_CHARS) {
        i = this.start + 1;
        this.start = -1;
        continue;
      }
      i++;
    }
    this.pos = i;
    return out;
  }

  private handle(obj: unknown): ParsedItem[] {
    if (Array.isArray(obj)) return obj.flatMap((o) => this.handle(o));
    if (!isObj(obj)) return [];
    const out: ParsedItem[] = [];
    const push = (it: ParsedItem | null) => {
      if (!it) return;
      out.push(it);
      this.items.push(it);
    };
    const type = obj.type;
    // Forma agregada: {summary, proposals[], questions[]}
    if (type === undefined && (typeof obj.summary === 'string' || Array.isArray(obj.proposals) || Array.isArray(obj.questions))) {
      if (typeof obj.summary === 'string') push(this.summary(obj.summary));
      if (Array.isArray(obj.proposals)) for (const p of obj.proposals) push(this.proposal(p));
      if (Array.isArray(obj.questions)) for (const q of obj.questions) push(this.question(typeof q === 'string' ? q : isObj(q) ? q.text : undefined));
      return out;
    }
    if (type === 'summary') push(this.summary(obj.text));
    else if (type === 'question') push(this.question(obj.text));
    else if (type === 'proposal' || (type === undefined && typeof obj.path === 'string' && 'value' in obj)) push(this.proposal(obj));
    return out;
  }

  private summary(text: unknown): ParsedItem | null {
    if (this.summarySeen || typeof text !== 'string' || !text.trim()) return null;
    this.summarySeen = true;
    return { kind: 'summary', text: text.trim().slice(0, MAX_SUMMARY_CHARS) };
  }

  private question(text: unknown): ParsedItem | null {
    if (typeof text !== 'string' || !text.trim() || this.questions >= MAX_QUESTIONS) return null;
    this.questions++;
    return { kind: 'question', text: text.trim().slice(0, MAX_QUESTION_CHARS) };
  }

  private proposal(p: unknown): ParsedItem | null {
    if (!isObj(p)) return null;
    if (this.proposals >= MAX_PROPOSALS) {
      this.dropped++;
      return null;
    }
    this.proposals++;
    return {
      kind: 'proposal',
      proposal: { path: p.path, hasValue: 'value' in p, value: p.value, rationale: p.rationale, basis: p.basis, confidence: p.confidence, sourceRefs: p.sourceRefs },
    };
  }
}

// ---------------------------------------------------------------------------
// De lo que dijo el modelo a ConfigProposal (todavía sin validar contra el inventario)
// ---------------------------------------------------------------------------

const BASIS: readonly ProposalBasis[] = ['user_request', 'project_state', 'engine_rule', 'documentation', 'assumption'];

export type NormalizedProposal = { proposal: ConfigProposal } | { rejected: RejectedProposal };

/**
 * Normaliza una propuesta cruda: ruta obligatoria y con valor; `basis` solo con valores conocidos (si falta, 'assumption');
 * `confidence` inválida pasa a 'low'; `sourceRefs` solo con números de fuentes realmente entregadas (1..maxRef).
 * El id ('p1'…) lo asigna la ruta al aceptarla.
 */
export function normalizeProposal(raw: RawProposal, maxRef: number): NormalizedProposal {
  const path = typeof raw.path === 'string' ? raw.path.trim() : '';
  if (!path || path.length > 200) {
    return { rejected: { path: String(typeof raw.path === 'string' ? raw.path : '').slice(0, 200), value: raw.value, reason: 'malformed', message: 'La propuesta no indica la ruta del parámetro' } };
  }
  if (!raw.hasValue) {
    return { rejected: { path, value: undefined, reason: 'malformed', message: 'La propuesta no incluye el valor' } };
  }
  const basis = Array.isArray(raw.basis) ? [...new Set(raw.basis.filter((b): b is ProposalBasis => BASIS.includes(b as ProposalBasis)))] : [];
  const confidence = raw.confidence === 'high' || raw.confidence === 'medium' || raw.confidence === 'low' ? raw.confidence : 'low';
  const refs = Array.isArray(raw.sourceRefs)
    ? [...new Set(raw.sourceRefs.filter((n): n is number => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= maxRef))]
    : [];
  return {
    proposal: {
      id: '',
      path,
      value: raw.value,
      rationale: typeof raw.rationale === 'string' ? raw.rationale.trim().slice(0, MAX_RATIONALE_CHARS) : '',
      basis: basis.length ? basis : ['assumption'],
      confidence,
      ...(refs.length ? { sourceRefs: refs } : {}),
    },
  };
}
