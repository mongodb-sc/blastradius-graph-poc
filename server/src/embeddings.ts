import { HttpError, redact } from './errors.js';
import type { EmbedConfig } from './session.js';

export type InputType = 'document' | 'query';

const BATCH_SIZE = 96;
const MAX_ATTEMPTS = 5;

interface EmbeddingResponse {
  data?: { embedding: number[]; index: number }[];
}

async function requestBatch(cfg: EmbedConfig, input: string[], inputType: InputType): Promise<number[][]> {
  const body =
    cfg.provider === 'voyage'
      ? { input, model: cfg.model, input_type: inputType, output_dimension: cfg.dims }
      : { input, model: cfg.model, dimensions: cfg.dims };

  for (let attempt = 1; ; attempt++) {
    const res = await fetch(cfg.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    if (res.ok) {
      const json = (await res.json()) as EmbeddingResponse;
      const data = [...(json.data ?? [])].sort((a, b) => a.index - b.index);
      if (data.length !== input.length) throw new HttpError(502, 'Embedding provider returned an unexpected number of vectors.');
      for (const d of data) {
        if (d.embedding.length !== cfg.dims) {
          throw new HttpError(502, `Embedding provider returned ${d.embedding.length} dimensions; expected ${cfg.dims}.`);
        }
      }
      return data.map((d) => d.embedding);
    }
    const retryable = res.status === 429 || res.status >= 500;
    if (!retryable || attempt >= MAX_ATTEMPTS) {
      const text = redact((await res.text()).slice(0, 300));
      throw new HttpError(res.status === 401 || res.status === 403 ? 400 : 502, `Embedding provider error ${res.status}: ${text}`);
    }
    await new Promise((r) => setTimeout(r, 1000 * 2 ** (attempt - 1)));
  }
}

export async function embedTexts(
  cfg: EmbedConfig,
  texts: string[],
  inputType: InputType,
  onProgress?: (done: number, total: number) => void,
): Promise<number[][]> {
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    out.push(...(await requestBatch(cfg, texts.slice(i, i + BATCH_SIZE), inputType)));
    onProgress?.(Math.min(i + BATCH_SIZE, texts.length), texts.length);
  }
  return out;
}

export async function embedQuery(cfg: EmbedConfig, text: string): Promise<number[]> {
  const [vec] = await requestBatch(cfg, [text], 'query');
  return vec;
}
