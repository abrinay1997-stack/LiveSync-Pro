#!/usr/bin/env node
/**
 * Construye worker/knowledge/corpus.json (base de conocimiento del asistente de IA) a partir de:
 *   - Manual de usuario:        <manual>/knowledge/manual.jsonl     (repo Manual-LiveSync-PRO)
 *   - Conocimiento científico:  <dataset>/knowledge/concepts.jsonl  (repo LiveSync-PRO-Dataset-Explorer)
 *
 *   node scripts/sync-knowledge.mjs [rutaManual] [rutaDataset]
 * Por defecto busca los repos hermanos (../../Manual-LiveSync-PRO, ../../LiveSync-PRO-Dataset-Explorer).
 * El corpus se versiona: el Worker lo empaqueta en el deploy (sin base vectorial externa).
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const manualRepo = resolve(process.argv[2] ?? resolve(here, '../../../Manual-LiveSync-PRO'));
const datasetRepo = resolve(process.argv[3] ?? resolve(here, '../../../LiveSync-PRO-Dataset-Explorer'));

const readJsonl = (p) =>
  existsSync(p)
    ? readFileSync(p, 'utf8')
        .split('\n')
        .filter((l) => l.trim())
        .map((l) => JSON.parse(l))
    : null;

const corpus = [];

const manual = readJsonl(resolve(manualRepo, 'knowledge/manual.jsonl'));
if (manual) {
  for (const r of manual) {
    corpus.push({
      id: `manual:${r.id}`,
      source: 'manual',
      title: String(r.title ?? '').trim(),
      text: String(r.text ?? '').trim(),
      // Enlace interno de la plataforma unificada (mismo origen): /manual/#<ancla>.
      url: r.url ? `/manual/${new URL(r.url).hash}` : null,
      citation: `Manual de LiveSync Pro — ${r.part ?? ''}`.trim(),
    });
  }
}

const concepts = readJsonl(resolve(datasetRepo, 'knowledge/concepts.jsonl'));
if (concepts) {
  for (const c of concepts) {
    const vars = c.variables && typeof c.variables === 'object'
      ? Object.entries(c.variables).map(([k, v]) => `${k}: ${v}`).join('; ')
      : '';
    const src = c.source ?? {};
    const authors = Array.isArray(src.authors) ? src.authors.join(', ') : src.authors ?? '';
    const citation = [src.document, authors, src.year].filter(Boolean).join(' — ');
    corpus.push({
      id: `ciencia:${c.id}`,
      source: 'ciencia',
      title: String(c.title ?? '').trim(),
      text: [
        c.definition,
        c.formula_text ? `Fórmula: ${c.formula_text}` : c.formula_latex ? `Fórmula (LaTeX): ${c.formula_latex}` : '',
        vars ? `Variables: ${vars}` : '',
        c.constraints ? `Restricciones/ejemplo: ${c.constraints}` : '',
        c.verified === false ? '(Pendiente de verificación)' : '',
      ]
        .filter(Boolean)
        .join('\n'),
      // Ficha interna (/ciencia/#id) y, aparte, la fuente original (paper, norma, DOI).
      url: `/ciencia/#${encodeURIComponent(c.id)}`,
      source_url: src.url ?? (src.doi ? `https://doi.org/${src.doi}` : null),
      citation: citation || null,
    });
  }
}

// Enlaces seguros por construcción: páginas internas o https. Un esquema peligroso (javascript:,
// data:) en un repo de contenido no debe llegar nunca a un href (auditoría 2026-10-17, BAJO 2).
for (const d of corpus) {
  if (d.url && !/^\/(manual|ciencia)\/#[\w%-]+$/.test(d.url)) throw new Error(`url interna inválida en ${d.id}: ${d.url}`);
  if (d.source_url && new URL(d.source_url).protocol !== 'https:') throw new Error(`source_url no https en ${d.id}: ${d.source_url}`);
}

// Una entrada por línea: los diffs del corpus se pueden revisar.
writeFileSync(resolve(here, '../knowledge/corpus.json'), `[\n${corpus.map((d) => JSON.stringify(d)).join(',\n')}\n]\n`);
console.error(`corpus.json: ${corpus.length} documentos (manual: ${manual?.length ?? 0}, ciencia: ${concepts?.length ?? 0})`);
