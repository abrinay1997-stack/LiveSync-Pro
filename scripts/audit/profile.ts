/**
 * Perfilado del motor (cuellos de botella): ejecuta un estado con el perfilador de V8 (módulo `inspector`) y agrega el
 * tiempo propio por función y por archivo. Mide solo la llamada al motor (no la carga de módulos).
 */
import inspector from 'node:inspector';
import { relative } from 'node:path';
import type { AppState } from '../../types';
import { runSystemSimulation } from '../../utils/systemEngine';

export interface ProfileRow { name: string; file: string; selfMs: number; pct: number }
export interface ProfileResult { totalMs: number; byFunction: ProfileRow[]; byFile: { file: string; selfMs: number; pct: number }[] }

export function profileEngine(state: AppState, root = process.cwd()): ProfileResult {
  const session = new inspector.Session();
  session.connect();
  let profile: any = null;
  session.post('Profiler.enable');
  session.post('Profiler.setSamplingInterval', { interval: 200 });
  session.post('Profiler.start');
  runSystemSimulation(state);
  session.post('Profiler.stop', (err, res) => { if (!err) profile = res.profile; });
  session.disconnect();
  if (!profile) return { totalMs: 0, byFunction: [], byFile: [] };

  const nodes = new Map<number, { name: string; file: string }>();
  for (const n of profile.nodes) {
    const url: string = n.callFrame.url || '';
    const file = url.startsWith('file://') ? relative(root, new URL(url).pathname) : url || '(nativo)';
    nodes.set(n.id, { name: n.callFrame.functionName || '(anónima)', file });
  }
  const fn = new Map<string, number>();
  const files = new Map<string, number>();
  let total = 0;
  profile.samples.forEach((id: number, i: number) => {
    const dt = (profile.timeDeltas[i] ?? 0) / 1000; // µs → ms
    const n = nodes.get(id);
    // El propio perfilador (Profiler.stop, node:inspector) y los marcadores de V8 no son del motor.
    if (!n || n.file.startsWith('node:') || /^\((program|idle|root)\)$/.test(n.name)) return;
    total += dt;
    fn.set(`${n.file}::${n.name}`, (fn.get(`${n.file}::${n.name}`) ?? 0) + dt);
    files.set(n.file, (files.get(n.file) ?? 0) + dt);
  });
  const pct = (v: number) => Math.round((v / (total || 1)) * 1000) / 10;
  return {
    totalMs: Math.round(total),
    byFunction: [...fn.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => { const [file, name] = k.split('::'); return { name, file, selfMs: Math.round(v), pct: pct(v) }; }),
    byFile: [...files.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([file, v]) => ({ file, selfMs: Math.round(v), pct: pct(v) })),
  };
}
