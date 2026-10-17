import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { call, setup, teardown, type TestCtx } from './helpers';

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

  it('rechaza cuerpos inválidos o demasiado grandes', async () => {
    expect((await call(t, 'POST', '/api/csp-report', { origin: null, body: '{roto' })).status).toBe(400);
    const big = JSON.stringify({ 'csp-report': { 'document-uri': 'x'.repeat(20_000) } });
    expect((await call(t, 'POST', '/api/csp-report', { origin: null, body: big })).status).toBe(413);
  });
});
