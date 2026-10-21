/**
 * Recuperación de conocimiento para el asistente (RAG ligero, sin servicios externos).
 * Índice BM25 en memoria sobre knowledge/corpus.json (manual + base científica), construido
 * una vez por isolate. Con ~10² documentos es más barato y determinista que embeddings; si el
 * corpus crece a 10⁴+, migrar a Vectorize manteniendo esta interfaz.
 */
import corpusData from '../../knowledge/corpus.json';
import { escapeTags } from './systemPrompt';

export interface KnowledgeDoc {
  id: string;
  source: 'manual' | 'ciencia';
  title: string;
  text: string;
  /** Página interna de la plataforma (/manual/#id, /ciencia/#id). */
  url: string | null;
  citation: string | null;
  /** Fuente original (paper, norma, DOI) de los conceptos científicos. */
  source_url?: string | null;
}

export interface KnowledgeHit extends KnowledgeDoc {
  score: number;
}

const STOPWORDS = new Set(
  (
    'a al algo ante antes como con contra cual cuales cuando de del desde donde dos el ella ellas ellos en entre era es esa ' +
    'ese eso esta este esto estos fue ha hay la las le les lo los mas me mi mis mucho muy no nos o otra otro para pero ' +
    'por porque que quien se ser si sin sobre son su sus tambien te tiene tu tus un una uno unos y ya yo the of and to ' +
    'in is for on with what how cual cuanto debo puedo hago pongo mi mis necesito quiero sistema'
  ).split(' '),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
    .map((t) => (t.length > 4 && t.endsWith('es') ? t.slice(0, -2) : t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t));
}

/** Índice BM25 en memoria sobre una lista de elementos con título y texto (documentos, parámetros del inventario…). */
export interface Bm25Index<T = KnowledgeDoc> {
  docs: T[];
  tf: Map<string, number>[];
  len: number[];
  avgLen: number;
  df: Map<string, number>;
}
type Index = Bm25Index<KnowledgeDoc>;

let cached: Index | null = null;

/** Construye un índice BM25 genérico. `fields` da el título (pesa el doble) y el texto de cada elemento. */
export function buildBm25<T>(docs: T[], fields: (d: T) => { title: string; text: string }): Bm25Index<T> {
  const tf: Map<string, number>[] = [];
  const len: number[] = [];
  const df = new Map<string, number>();
  for (const d of docs) {
    const { title, text } = fields(d);
    // El título pesa el doble: suele contener el término técnico exacto.
    const tokens = [...tokenize(title), ...tokenize(title), ...tokenize(text)];
    const m = new Map<string, number>();
    for (const t of tokens) m.set(t, (m.get(t) ?? 0) + 1);
    for (const t of m.keys()) df.set(t, (df.get(t) ?? 0) + 1);
    tf.push(m);
    len.push(tokens.length);
  }
  const avgLen = len.reduce((a, b) => a + b, 0) / Math.max(1, len.length);
  return { docs, tf, len, avgLen, df };
}

export function buildIndex(docs: KnowledgeDoc[]): Index {
  return buildBm25(docs, (d) => ({ title: d.title, text: d.text }));
}

function index(): Index {
  if (!cached) cached = buildIndex(corpusData as KnowledgeDoc[]);
  return cached;
}

/** BM25 (k1=1.2, b=0.75) genérico. Devuelve los `k` elementos más relevantes con score > minScore. */
export function bm25Rank<T>(idx: Bm25Index<T>, query: string, k = 5, minScore = 1.5): { item: T; score: number }[] {
  const q = [...new Set(tokenize(query))];
  if (q.length === 0 || idx.docs.length === 0) return [];
  const N = idx.docs.length;
  const k1 = 1.2;
  const b = 0.75;
  const scores: { i: number; s: number }[] = [];
  for (let i = 0; i < N; i++) {
    let s = 0;
    for (const t of q) {
      const f = idx.tf[i].get(t);
      if (!f) continue;
      const n = idx.df.get(t) ?? 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      s += idf * ((f * (k1 + 1)) / (f + k1 * (1 - b + (b * idx.len[i]) / idx.avgLen)));
    }
    if (s > minScore) scores.push({ i, s });
  }
  scores.sort((a, c) => c.s - a.s);
  return scores.slice(0, k).map(({ i, s }) => ({ item: idx.docs[i], score: Math.round(s * 100) / 100 }));
}

/** Búsqueda en la documentación (manual + base científica). */
export function searchKnowledge(query: string, k = 5, minScore = 1.5, idx: Index = index()): KnowledgeHit[] {
  return bm25Rank(idx, query, k, minScore).map(({ item, score }) => ({ ...item, score }));
}

/** Bloque <knowledge> para el mensaje del usuario (fragmentos acotados, con su fuente). */
export function knowledgeBlock(hits: KnowledgeHit[], maxCharsPerDoc = 1800): string | null {
  if (hits.length === 0) return null;
  const parts = hits.map((h, n) => {
    const text = h.text.length > maxCharsPerDoc ? `${h.text.slice(0, maxCharsPerDoc)}…` : h.text;
    const src = [h.source === 'manual' ? 'Manual LiveSync Pro' : 'Base científica', h.citation].filter(Boolean).join(' | ');
    const link = h.source_url ?? h.url;
    return `[${n + 1}] ${h.title}\nFuente: ${src}${link ? ` (${link})` : ''}\n${text}`;
  });
  return `<knowledge>\n${escapeTags(parts.join('\n\n'))}\n</knowledge>`;
}
