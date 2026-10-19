/**
 * Precios por millón de tokens (USD) para control de costos.
 * Anthropic: tabla oficial (cache 2026-10). OpenAI y Workers AI: valores de referencia
 * configurables — VERIFICAR contra la página de precios del proveedor antes de producción.
 */
export interface Price {
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
}

export const PRICES: Record<string, Price> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2, cacheWrite: 5 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.2, cacheWrite: 2.5 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01, cacheWrite: 0.125 },
  // Referencias a verificar:
  'gpt-5': { input: 1.25, output: 10, cacheRead: 0.125 },
  '@cf/meta/llama-4-scout-17b-16e-instruct': { input: 0.27, output: 0.85 },
  // Meta Model API (2026-10-19; Meta for Developers anunció 0.10/0.20 USD para el tier contributor de
  // Muse Spark 1.3; el standard, 1.25/4.25 con caché 0.15, según guías de terceros — VERIFICAR en dev.meta.ai).
  'muse-spark-1.3': { input: 1.25, output: 4.25, cacheRead: 0.15 },
  'muse-spark-1.3-contributor': { input: 0.1, output: 0.2 },
};

const FALLBACK_PRICE: Price = { input: 5, output: 25 }; // conservador si el modelo no está en la tabla

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number;
  cacheWriteTokens?: number;
}

/** Costo en millonésimas de USD (entero) para guardar en `ai_usage.cost_micro_usd`. */
export function costMicroUsd(model: string, u: Usage): number {
  const p = PRICES[model] ?? FALLBACK_PRICE;
  const usd =
    (u.inputTokens * p.input +
      u.outputTokens * p.output +
      (u.cacheReadTokens ?? 0) * (p.cacheRead ?? p.input) +
      (u.cacheWriteTokens ?? 0) * (p.cacheWrite ?? p.input)) /
    1_000_000;
  return Math.ceil(usd * 1_000_000);
}

/**
 * Cota SUPERIOR del costo (micro-USD) de una llamada: los tokens de entrada se acotan por los bytes
 * UTF-8 del texto (un token ocupa al menos un byte) y se cobran al precio unitario más caro de la
 * entrada (normal, escritura o lectura de caché). Sirve para reservar sin poder quedarse corto.
 */
export function maxCostMicroUsd(model: string, inputTokensUpper: number, outputTokens: number): number {
  const p = PRICES[model] ?? FALLBACK_PRICE;
  const inPrice = Math.max(p.input, p.cacheWrite ?? 0, p.cacheRead ?? 0);
  return Math.ceil(((inputTokensUpper * inPrice + outputTokens * p.output) / 1_000_000) * 1_000_000);
}
