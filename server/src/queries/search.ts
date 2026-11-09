import type { Document } from 'mongodb';
import { embedQuery } from '../embeddings.js';
import { HttpError } from '../errors.js';
import { SEARCH_COLLECTIONS, type SearchCollectionConfig, type SearchResult } from '../searchConfig.js';
import { getMeta } from '../seed/dbUtil.js';
import { assertSameEmbedding } from '../seed/seedCollections.js';
import { requireEmbedConfig, type Session } from '../session.js';

export interface SearchResponse {
  results: SearchResult[];
  facets?: Record<string, { value: string; count: number }[]>;
  total?: number;
  pipeline: Document[];
}

export function getConfig(key: string): SearchCollectionConfig {
  const cfg = SEARCH_COLLECTIONS[key];
  if (!cfg) throw new HttpError(400, `Unknown collection: ${key}`);
  return cfg;
}

function compound(cfg: SearchCollectionConfig, q: string, filters: Record<string, string[]>): Document {
  const filter = Object.entries(filters).map(([path, value]) => ({ in: { path, value } }));
  const should = q
    ? [
        { text: { query: q, path: cfg.textPaths, fuzzy: { maxEdits: 1 } } },
        ...cfg.autocompletePaths.map((path) => ({ autocomplete: { query: q, path } })),
      ]
    : [{ exists: { path: cfg.textPaths[0] } }];
  return { should, minimumShouldMatch: 1, ...(filter.length ? { filter } : {}) };
}

function vectorFilter(filters: Record<string, string[]>): Document | undefined {
  const parts = Object.entries(filters).map(([path, values]) => ({ [path]: { $in: values } }));
  return parts.length ? (parts.length === 1 ? parts[0] : { $and: parts }) : undefined;
}

function toResults(cfg: SearchCollectionConfig, docs: Document[], scoreOf: (d: Document) => number | undefined): SearchResult[] {
  return docs.map((d) => ({ ...cfg.toResult(d), collection: cfg.collection, score: scoreOf(d) }));
}

function forDisplay(pipeline: Document[]): Document[] {
  return JSON.parse(
    JSON.stringify(pipeline, (k, v) => (k === 'queryVector' && Array.isArray(v) ? `[${v.length} floats from the query embedding]` : v)),
  ) as Document[];
}

async function vectorStage(s: Session, cfg: SearchCollectionConfig, q: string, filters: Record<string, string[]>, limit: number): Promise<Document> {
  if (!cfg.vectorIndex) throw new HttpError(400, `${cfg.label} do not have vector embeddings. Use text search.`);
  if (!q) throw new HttpError(400, 'A query is required for vector search.');
  const meta = await getMeta(s.db);
  const embed = requireEmbedConfig(s);
  if (meta) assertSameEmbedding(meta, embed);
  const queryVector = await embedQuery(embed, q);
  const filter = vectorFilter(filters);
  return {
    $vectorSearch: {
      index: cfg.vectorIndex,
      path: 'embedding',
      queryVector,
      numCandidates: Math.min(10_000, limit * 15),
      limit,
      ...(filter ? { filter } : {}),
    },
  };
}

export async function textSearch(s: Session, cfg: SearchCollectionConfig, q: string, filters: Record<string, string[]>, limit: number): Promise<SearchResponse> {
  const pipeline: Document[] = [
    { $search: { index: cfg.searchIndex, compound: compound(cfg, q, filters) } },
    { $limit: limit },
    { $set: { score: { $meta: 'searchScore' } } },
    { $unset: 'embedding' },
  ];
  const facetPipeline: Document[] = [
    {
      $searchMeta: {
        index: cfg.searchIndex,
        facet: {
          operator: { compound: compound(cfg, q, filters) },
          facets: Object.fromEntries(cfg.facets.map((f) => [f, { type: 'string', path: f, numBuckets: 12 }])),
        },
      },
    },
  ];
  const coll = s.db.collection(cfg.collection);
  const [docs, meta] = await Promise.all([coll.aggregate(pipeline).toArray(), coll.aggregate(facetPipeline).toArray()]);
  const facetData = (meta[0]?.facet ?? {}) as Record<string, { buckets: { _id: string; count: number }[] }>;
  return {
    results: toResults(cfg, docs, (d) => d.score as number),
    facets: Object.fromEntries(Object.entries(facetData).map(([k, v]) => [k, v.buckets.map((b) => ({ value: String(b._id), count: b.count }))])),
    total: meta[0]?.count?.lowerBound as number | undefined,
    pipeline,
  };
}

export async function vectorSearch(s: Session, cfg: SearchCollectionConfig, q: string, filters: Record<string, string[]>, limit: number): Promise<SearchResponse> {
  const pipeline: Document[] = [
    await vectorStage(s, cfg, q, filters, limit),
    { $set: { score: { $meta: 'vectorSearchScore' } } },
    { $unset: 'embedding' },
  ];
  const docs = await s.db.collection(cfg.collection).aggregate(pipeline).toArray();
  return { results: toResults(cfg, docs, (d) => d.score as number), pipeline: forDisplay(pipeline) };
}

export async function hybridSearch(
  s: Session,
  cfg: SearchCollectionConfig,
  q: string,
  filters: Record<string, string[]>,
  limit: number,
  vectorWeight: number,
): Promise<SearchResponse> {
  const candidates = limit * 2;
  const pipeline: Document[] = [
    {
      $rankFusion: {
        input: {
          pipelines: {
            vector: [await vectorStage(s, cfg, q, filters, candidates)],
            text: [{ $search: { index: cfg.searchIndex, compound: compound(cfg, q, filters) } }, { $limit: candidates }],
          },
        },
        combination: { weights: { vector: vectorWeight, text: 1 - vectorWeight } },
        scoreDetails: true,
      },
    },
    { $limit: limit },
    { $set: { scoreDetails: { $meta: 'scoreDetails' } } },
    { $unset: 'embedding' },
  ];
  const docs = await s.db.collection(cfg.collection).aggregate(pipeline).toArray();
  return {
    results: toResults(cfg, docs, (d) => (d.scoreDetails as { value?: number } | undefined)?.value),
    pipeline: forDisplay(pipeline),
  };
}
