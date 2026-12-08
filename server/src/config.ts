import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const PORT = Number(process.env.PORT ?? 4000);
export const HOST = process.env.HOST ?? '127.0.0.1';
export const CLIENT_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];
export const CLIENT_DIST = path.resolve(here, '../../client/dist');
export const CSV_PATH = process.env.CSV_PATH ?? path.resolve(here, '../../dependency-info_1_masked.csv');

export type ProviderName = 'voyage' | 'openai';

export interface ProviderConfig {
  label: string;
  endpoint: string;
  model: string;
  defaultDims: number;
  allowedDims: number[];
}

export const PROVIDERS: Record<ProviderName, ProviderConfig> = {
  voyage: {
    label: 'VoyageAI (via MongoDB)',
    endpoint: process.env.VOYAGE_ENDPOINT ?? 'https://ai.mongodb.com/v1/embeddings',
    model: process.env.VOYAGE_MODEL ?? 'voyage-4',
    defaultDims: 1024,
    allowedDims: [256, 512, 1024, 2048],
  },
  openai: {
    label: 'OpenAI',
    endpoint: process.env.OPENAI_ENDPOINT ?? 'https://api.openai.com/v1/embeddings',
    model: process.env.OPENAI_MODEL ?? 'text-embedding-3-small',
    defaultDims: 1536,
    allowedDims: [512, 1024, 1536],
  },
};

export const SUBSET_DEFAULTS = { topApps: 15, maxEdges: 5000, includeIsolated: false };
export const SUBSET_LIMITS = { topApps: { min: 1, max: 954 }, maxEdges: { min: 100, max: 60000 } };

export const MAX_GRAPH_NODES = 1500;
export const MAX_GRAPH_DEPTH = 6;
export const RNG_SEED = 20261030;
