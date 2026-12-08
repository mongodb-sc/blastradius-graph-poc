import { Router } from 'express';
import { MAX_GRAPH_DEPTH } from '../config.js';
import { HttpError } from '../errors.js';
import { NODE_ID_RE, REL_TYPES, type RelType } from '../model.js';
import { blastRadius, neighbors, nodeDetails, type Direction } from '../queries/graph.js';
import { getSession } from '../session.js';
import { int, oneOf, str } from '../validate.js';

export const graphRouter = Router();

function nodeIdParam(v: unknown): string {
  const id = str(v, 'nodeId', { max: 80 });
  if (!NODE_ID_RE.test(id)) throw new HttpError(400, 'nodeId must look like "<kind>:<id>", e.g. svc:N-b29570cad8.');
  return id;
}

function relTypesParam(v: unknown): RelType[] {
  if (v === undefined || v === '') return [...REL_TYPES];
  const list = String(v).split(',').map((x) => x.trim()).filter(Boolean);
  for (const r of list) if (!REL_TYPES.includes(r as RelType)) throw new HttpError(400, `Unknown relationship type: ${r}`);
  if (!list.length) throw new HttpError(400, 'Select at least one relationship type.');
  return list as RelType[];
}

graphRouter.get('/blast-radius', async (req, res) => {
  const nodeId = nodeIdParam(req.query.nodeId);
  const direction = oneOf<Direction>(req.query.direction, 'direction', ['downstream', 'upstream', 'both'], 'both');
  const depth = int(req.query.depth, 'depth', 1, MAX_GRAPH_DEPTH, 3);
  res.json(await blastRadius(getSession(), nodeId, direction, depth, relTypesParam(req.query.relTypes)));
});

graphRouter.get('/neighbors', async (req, res) => {
  res.json(await neighbors(getSession(), nodeIdParam(req.query.nodeId), relTypesParam(req.query.relTypes)));
});

graphRouter.get('/node', async (req, res) => {
  res.json(await nodeDetails(getSession(), nodeIdParam(req.query.nodeId)));
});

graphRouter.get('/rel-types', (_req, res) => {
  res.json(REL_TYPES);
});
