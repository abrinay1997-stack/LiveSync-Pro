/**
 * Parser incremental y tolerante de la salida del modelo en /api/ai/configure (sin servidor ni base de datos).
 */
import { describe, expect, it } from 'vitest';
import { ConfigureOutputParser, MAX_PROPOSALS, MAX_QUESTIONS, normalizeProposal, type ParsedItem } from '../src/ai/configureParser';

const summary = (text = 'Resumen') => JSON.stringify({ type: 'summary', text });
const prop = (path: string, value: unknown, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ type: 'proposal', path, value, rationale: 'porque sí', basis: ['user_request'], confidence: 'high', ...extra });
const question = (text = '¿Qué modelo?') => JSON.stringify({ type: 'question', text });

function parseAll(text: string, chunk = 7): ParsedItem[] {
  const p = new ConfigureOutputParser();
  const out: ParsedItem[] = [];
  for (let i = 0; i < text.length; i += chunk) out.push(...p.feed(text.slice(i, i + chunk)));
  out.push(...p.finish());
  return out;
}
const kinds = (items: ParsedItem[]) => items.map((i) => i.kind);
const paths = (items: ParsedItem[]) => items.flatMap((i) => (i.kind === 'proposal' ? [i.proposal.path] : []));

describe('ConfigureOutputParser: NDJSON', () => {
  const nd = [summary(), prop('paBoxCount', 12), prop('humidity', '65'), question()].join('\n');

  it('extrae resumen, propuestas y preguntas sea cual sea el troceado del flujo', () => {
    for (const chunk of [1, 3, 7, 50, 10_000]) {
      const items = parseAll(nd, chunk);
      expect(kinds(items)).toEqual(['summary', 'proposal', 'proposal', 'question']);
      expect(paths(items)).toEqual(['paBoxCount', 'humidity']);
    }
  });

  it('entrega cada objeto en cuanto se cierra, sin esperar al salto de línea ni al final', () => {
    const p = new ConfigureOutputParser();
    const line = prop('paBoxCount', 12);
    expect(p.feed(line.slice(0, 20))).toEqual([]);
    expect(p.feed(line.slice(20, -1))).toEqual([]); // falta la llave final
    const done = p.feed(line.slice(-1)); // sin '\n'
    expect(done).toHaveLength(1);
    expect(done[0]).toMatchObject({ kind: 'proposal', proposal: { path: 'paBoxCount', value: 12 } });
  });

  it('ignora cercas ```, texto suelto, líneas vacías y Markdown entre objetos', () => {
    const text = `Claro, aquí tienes:\n\n\`\`\`json\n${summary()}\n\n${prop('paBoxCount', 8)}\nEspero que ayude.\n\`\`\`\n${question()}\n`;
    const items = parseAll(text);
    expect(kinds(items)).toEqual(['summary', 'proposal', 'question']);
  });

  it('tolera objetos en varias líneas, separados por comas, dentro de un array y con comas finales', () => {
    const pretty = JSON.stringify({ type: 'proposal', path: 'humidity', value: 40, rationale: 'x', basis: [], confidence: 'low' }, null, 2);
    const arr = `[\n${prop('temperature', 25)},\n${prop('windSpeed', 3)},\n]`;
    expect(paths(parseAll(pretty))).toEqual(['humidity']);
    expect(paths(parseAll(arr))).toEqual(['temperature', 'windSpeed']);
    expect(paths(parseAll('{"type":"proposal","path":"humidity","value":40,}'))).toEqual(['humidity']);
  });

  it('llaves dentro de cadenas y comillas escapadas no rompen el análisis', () => {
    const tricky = JSON.stringify({ type: 'proposal', path: 'humidity', value: 50, rationale: 'usa "{a}" y \\ } { en el texto', basis: ['assumption'], confidence: 'low' });
    const items = parseAll(`${tricky}\n${prop('temperature', 20)}`, 5);
    expect(paths(items)).toEqual(['humidity', 'temperature']);
    expect((items[0] as any).proposal.rationale).toContain('"{a}"');
  });

  it('una llave suelta en texto libre no se traga los objetos siguientes', () => {
    const items = parseAll(`Nota: {esto no es JSON\n${prop('paBoxCount', 10)}\n${prop('humidity', 30)}`, 11);
    expect(paths(items)).toEqual(['paBoxCount', 'humidity']);
  });

  it('acepta propuestas sin "type" si tienen ruta y valor', () => {
    expect(paths(parseAll('{"path":"humidity","value":70,"rationale":"x"}'))).toEqual(['humidity']);
  });

  it('el resumen cuenta una sola vez (el primero)', () => {
    const items = parseAll(`${summary('uno')}\n${summary('dos')}`);
    expect(items).toEqual([{ kind: 'summary', text: 'uno' }]);
  });

  it('máx. 20 propuestas y 5 preguntas; el exceso se descarta y se cuenta', () => {
    const many = Array.from({ length: 25 }, (_, i) => prop(`p${i}`, i)).join('\n');
    const qs = Array.from({ length: 8 }, (_, i) => question(`¿${i}?`)).join('\n');
    const p = new ConfigureOutputParser();
    const out = [...p.feed(`${many}\n${qs}`), ...p.finish()];
    expect(out.filter((i) => i.kind === 'proposal')).toHaveLength(MAX_PROPOSALS);
    expect(out.filter((i) => i.kind === 'question')).toHaveLength(MAX_QUESTIONS);
    expect(p.dropped).toBe(5);
  });
});

describe('ConfigureOutputParser: respaldo de objeto único', () => {
  const agg = { summary: 'Todo en orden', proposals: [{ path: 'paBoxCount', value: 10, rationale: 'r', basis: ['project_state'], confidence: 'medium' }, { path: 'humidity', value: 55 }], questions: ['¿Aforo?', { text: '¿Fecha?' }] };

  it('{summary, proposals[], questions[]}', () => {
    const items = parseAll(JSON.stringify(agg));
    expect(kinds(items)).toEqual(['summary', 'proposal', 'proposal', 'question', 'question']);
  });
  it('con cercas y texto alrededor, o con formato bonito', () => {
    expect(kinds(parseAll(`\`\`\`json\n${JSON.stringify(agg, null, 2)}\n\`\`\``))).toHaveLength(5);
    expect(kinds(parseAll(`Respuesta:\n${JSON.stringify(agg, null, 2)}\nFin`))).toHaveLength(5);
  });
  it('un array de propuestas sueltas también sirve', () => {
    expect(paths(parseAll(JSON.stringify(agg.proposals)))).toEqual(['paBoxCount', 'humidity']);
  });
});

describe('ConfigureOutputParser: basura', () => {
  it('texto sin JSON no produce nada ni lanza', () => {
    expect(parseAll('Lo siento, no puedo ayudar con eso.')).toEqual([]);
    expect(parseAll('')).toEqual([]);
    expect(parseAll('{{{{ ]]]] }}}} "')).toEqual([]);
    expect(parseAll('{"type":"proposal"')).toEqual([]); // truncado
    expect(parseAll('{"type":"otra-cosa","x":1}\n{"foo":"bar"}\n[1,2,3]\n"texto"\n42')).toEqual([]);
  });
  it('fuzz: cualquier texto aleatorio se procesa sin lanzar', () => {
    let seed = 12345;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
    const alphabet = ['{', '}', '[', ']', '"', '\\', ',', ':', '\n', ' ', 'a', 'type', 'proposal', 'path', 'value', '```', '1'];
    for (let n = 0; n < 300; n++) {
      const text = Array.from({ length: 1 + Math.floor(rnd() * 200) }, () => alphabet[Math.floor(rnd() * alphabet.length)]).join('');
      expect(() => parseAll(text, 1 + Math.floor(rnd() * 9))).not.toThrow();
    }
  });
  it('un objeto enorme sin cerrar se abandona y se siguen leyendo los siguientes', () => {
    const huge = `{"type":"proposal","path":"x","value":"${'a'.repeat(25_000)}`;
    const items = parseAll(`${huge}\n${prop('humidity', 40)}`, 1000);
    expect(paths(items)).toContain('humidity');
  });
});

describe('normalizeProposal', () => {
  const raw = (o: Record<string, unknown>) => ({ path: o.path, hasValue: 'value' in o, value: o.value, rationale: o.rationale, basis: o.basis, confidence: o.confidence, sourceRefs: o.sourceRefs });

  it('completa por defecto: basis → assumption, confidence → low', () => {
    const n = normalizeProposal(raw({ path: 'humidity', value: 40 }), 3);
    expect(n).toEqual({ proposal: { id: '', path: 'humidity', value: 40, rationale: '', basis: ['assumption'], confidence: 'low' } });
  });
  it('filtra basis desconocidos y sourceRefs fuera de las fuentes entregadas', () => {
    const n = normalizeProposal(raw({ path: 'humidity', value: 40, basis: ['documentation', 'magia', 'documentation'], confidence: 'high', sourceRefs: [1, 2, 9, 0, -1, 1.5, '1'] }), 2);
    expect((n as any).proposal).toMatchObject({ basis: ['documentation'], confidence: 'high', sourceRefs: [1, 2] });
    const none = normalizeProposal(raw({ path: 'humidity', value: 40, sourceRefs: [1] }), 0);
    expect((none as any).proposal.sourceRefs).toBeUndefined();
  });
  it('sin ruta o sin valor → malformed', () => {
    expect(normalizeProposal(raw({ value: 1 }), 0)).toMatchObject({ rejected: { reason: 'malformed' } });
    expect(normalizeProposal(raw({ path: '   ', value: 1 }), 0)).toMatchObject({ rejected: { reason: 'malformed' } });
    expect(normalizeProposal(raw({ path: 'humidity' }), 0)).toMatchObject({ rejected: { path: 'humidity', reason: 'malformed' } });
    expect(normalizeProposal(raw({ path: 'x'.repeat(300), value: 1 }), 0)).toMatchObject({ rejected: { reason: 'malformed' } });
  });
  it('el motivo se recorta', () => {
    const n = normalizeProposal(raw({ path: 'humidity', value: 40, rationale: 'x'.repeat(5000) }), 0);
    expect((n as any).proposal.rationale).toHaveLength(600);
  });
});
