import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { call, ORIGIN, setup, teardown, type TestCtx } from './helpers';
import { app } from '../src/index';
import { readTextLimited } from '../src/lib/http';

/** Stream de `total` bytes en trozos de 64 KB que cuenta cuántos bytes llegó a entregar. */
function countingStream(total: number) {
  const counter = { pulled: 0 };
  const chunk = new Uint8Array(64 * 1024).fill(120);
  const stream = new ReadableStream<Uint8Array>({
    pull(ctrl) {
      if (counter.pulled >= total) return ctrl.close();
      counter.pulled += chunk.byteLength;
      ctrl.enqueue(chunk);
    },
  });
  return { stream, counter };
}

let t: TestCtx;
beforeAll(async () => {
  t = await setup();
});
afterAll(async () => teardown(t));

describe('informes CSP (/api/csp-report)', () => {
  it('acepta report-uri sin Origin ni sesión y registra solo origen + ruta', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const res = await call(t, 'POST', '/api/csp-report', {
      origin: null,
      body: {
        'csp-report': {
          'document-uri': 'https://livesyncpro.com/?session_id=cs_live_secreto#x',
          'effective-directive': 'script-src-elem',
          'blocked-uri': 'https://evil.example/x.js?token=abc',
        },
      },
    });
    expect(res.status).toBe(204);
    const logged = warn.mock.calls.map((a) => a.join(' ')).join('\n');
    expect(logged).toContain('script-src-elem');
    expect(logged).toContain('https://evil.example/x.js');
    expect(logged).not.toContain('cs_live_secreto');
    expect(logged).not.toContain('token=abc');
    warn.mockRestore();
  });

  it('acepta el formato report-to (lista de informes)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const res = await call(t, 'POST', '/api/csp-report', {
      origin: null,
      body: [{ type: 'csp-violation', body: { documentURL: 'https://livesyncpro.com/manual/', effectiveDirective: 'img-src', blockedURL: 'inline' } }],
    });
    expect(res.status).toBe(204);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('corta un cuerpo troceado sin Content-Length en cuanto supera el tope (auditoría 2026-10-17, MEDIO 1)', async () => {
    const { stream, counter } = countingStream(8 * 1024 * 1024);
    const req = new Request(`${ORIGIN}/api/csp-report`, {
      method: 'POST',
      headers: { 'content-type': 'application/csp-report' },
      body: stream,
      // @ts-expect-error duplex es obligatorio para cuerpos en stream (undici)
      duplex: 'half',
    });
    expect(req.headers.get('content-length')).toBeNull();
    const ctx = { waitUntil: () => {}, passThroughOnException: () => {}, props: {} } as unknown as ExecutionContext;
    const res = await app.fetch(req, t.env, ctx);
    expect(res.status).toBe(413);
    expect(counter.pulled).toBeLessThan(256 * 1024); // antes leía los 8 MiB enteros
  });

  it('readTextLimited (readJson, webhook de Stripe) también corta streams grandes y rechaza Content-Length inválido', async () => {
    const { stream, counter } = countingStream(4 * 1024 * 1024);
    // @ts-expect-error duplex es obligatorio para cuerpos en stream (undici)
    const req = new Request('https://x.invalid/', { method: 'POST', body: stream, duplex: 'half' });
    await expect(readTextLimited(req, 100_000)).rejects.toMatchObject({ status: 413 });
    expect(counter.pulled).toBeLessThan(256 * 1024);
    const bad = new Request('https://x.invalid/', { method: 'POST', body: 'x', headers: { 'content-length': 'abc' } });
    await expect(readTextLimited(bad, 100)).rejects.toMatchObject({ status: 400 });
    expect(await readTextLimited(new Request('https://x.invalid/', { method: 'POST', body: 'hola ñ' }), 100)).toBe('hola ñ');
  });

  it('solo acepta tipos de informe CSP', async () => {
    const res = await call(t, 'POST', '/api/csp-report', {
      origin: null,
      body: '{}',
      headers: { 'content-type': 'text/plain' },
    });
    expect(res.status).toBe(415);
  });

  it('no repite en el log la misma violación (deduplicación por isolate)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const body = { 'csp-report': { 'document-uri': 'https://livesyncpro.com/', 'effective-directive': 'font-src', 'blocked-uri': 'https://dup.example/f.woff2' } };
    for (let i = 0; i < 5; i++) expect((await call(t, 'POST', '/api/csp-report', { origin: null, body })).status).toBe(204);
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('rechaza cuerpos inválidos o demasiado grandes', async () => {
    expect((await call(t, 'POST', '/api/csp-report', { origin: null, body: '{roto' })).status).toBe(400);
    const big = JSON.stringify({ 'csp-report': { 'document-uri': 'x'.repeat(20_000) } });
    expect((await call(t, 'POST', '/api/csp-report', { origin: null, body: big })).status).toBe(413);
  });
});
