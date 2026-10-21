/**
 * Lector SSE común (fetch + ReadableStream) para las rutas de IA en streaming (/api/ai/chat y /api/ai/configure).
 *
 * Sin dependencias del navegador más allá de TextDecoder: se prueba con flujos simulados (tests/unit/sse.test.ts).
 * Entrega cada evento `data:` cuyo contenido sea JSON; ignora comentarios (`:`), otros campos (`event:`, `id:`,
 * `retry:`) y bloques con JSON inválido. Tolera CRLF, eventos troceados en cualquier punto, `data:` de varias líneas y
 * un último evento sin la línea en blanco final.
 */

/** Normaliza saltos de línea (CRLF y CR sueltos → LF). Un CR final se conserva: puede ser la mitad de un CRLF. */
function normalizeNewlines(s: string): string {
  return s.replace(/\r\n/g, '\n').replace(/\r(?!$)/g, '\n');
}

/** Datos JSON de un bloque SSE (líneas `data:` unidas con \n), o undefined si no hay o no son JSON válido. */
function blockData(block: string): unknown {
  const data: string[] = [];
  for (const line of block.split('\n')) {
    if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
  }
  if (data.length === 0) return undefined;
  try {
    return JSON.parse(data.join('\n'));
  } catch {
    return undefined;
  }
}

/**
 * Lee el flujo hasta el final llamando a `onEvent` por cada evento. Si `onEvent` lanza, se cancela la lectura y se
 * propaga el error (así `error` del servidor interrumpe el flujo). Si el flujo se aborta (`signal` o AbortError)
 * termina en silencio, como el aborto de la petición.
 */
export async function readSseStream(body: ReadableStream<Uint8Array>, onEvent: (event: any) => void, signal?: AbortSignal): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buf = '';
  const drain = (final: boolean) => {
    buf = normalizeNewlines(buf);
    let idx: number;
    while ((idx = buf.indexOf('\n\n')) >= 0) {
      const evt = blockData(buf.slice(0, idx));
      buf = buf.slice(idx + 2);
      if (evt !== undefined) onEvent(evt);
    }
    if (final && buf.trim()) {
      const evt = blockData(buf);
      buf = '';
      if (evt !== undefined) onEvent(evt);
    }
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      drain(false);
    }
    buf += decoder.decode();
    drain(true);
  } catch (e) {
    await reader.cancel().catch(() => undefined);
    if (signal?.aborted || (e as Error)?.name === 'AbortError') return;
    throw e;
  }
}
