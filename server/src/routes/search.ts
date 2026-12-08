import { Router } from 'express';
import { getConfig, hybridSearch, textSearch, vectorSearch } from '../queries/search.js';
import { SEARCH_COLLECTIONS } from '../searchConfig.js';
import { getSession } from '../session.js';
import { filters, int, num, oneOf, str } from '../validate.js';

export const searchRouter = Router();

const COLLECTION_KEYS = Object.keys(SEARCH_COLLECTIONS);

function params(query: Record<string, unknown>) {
  const cfg = getConfig(oneOf(query.collection, 'collection', COLLECTION_KEYS));
  return {
    cfg,
    q: str(query.q, 'q', { required: false }),
    filters: filters(query.filters, cfg.facets),
    limit: int(query.limit, 'limit', 1, 100, 20),
  };
}

searchRouter.get('/collections', (_req, res) => {
  res.json(
    Object.entries(SEARCH_COLLECTIONS).map(([key, c]) => ({ key, label: c.label, facets: c.facets, vector: !!c.vectorIndex })),
  );
});

searchRouter.get('/text', async (req, res) => {
  const p = params(req.query);
  res.json(await textSearch(getSession(), p.cfg, p.q, p.filters, p.limit));
});

searchRouter.get('/vector', async (req, res) => {
  const p = params(req.query);
  res.json(await vectorSearch(getSession(), p.cfg, p.q, p.filters, p.limit));
});

searchRouter.get('/hybrid', async (req, res) => {
  const p = params(req.query);
  const vectorWeight = num(req.query.vectorWeight, 'vectorWeight', 0.05, 0.95, 0.5);
  res.json(await hybridSearch(getSession(), p.cfg, p.q, p.filters, p.limit, vectorWeight));
});
