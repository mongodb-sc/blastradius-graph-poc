import { Router } from 'express';
import { MongoClient, type Document } from 'mongodb';
import { MAX_GRAPH_DEPTH } from '../config.js';
import { errorMessage, HttpError, registerSecret } from '../errors.js';
import { getGraphOnlySession, peekGraphOnlySession, setGraphOnlySession } from '../graphOnly/session.js';
import { seedGraphOnly } from '../graphOnly/seed.js';
import { C, NODE_COLLECTION, NODE_ID_RE, REL_TYPES, type NodeKind, type RelType } from '../model.js';
import { blastRadius, neighbors, type Direction } from '../queries/graph.js';
import { int, oneOf, str } from '../validate.js';

export const graphOnlyRouter = Router();

const KINDS: NodeKind[] = ['app', 'svc', 'dev', 'user', 'srv', 'net', 'cve', 'ds', 'alert', 'role', 'asset'];

function nodeIdParam(value: unknown) {
  const id = str(value, 'nodeId', { max: 80 });
  if (!NODE_ID_RE.test(id)) throw new HttpError(400, 'nodeId must look like "<kind>:<id>", e.g. svc:N-b29570cad8.');
  return id;
}

function relTypesParam(value: unknown): RelType[] {
  if (value === undefined || value === '') return [...REL_TYPES];
  const list = String(value).split(',').map((v) => v.trim()).filter(Boolean);
  for (const rel of list) if (!REL_TYPES.includes(rel as RelType)) throw new HttpError(400, `Unknown relationship type: ${rel}`);
  return list as RelType[];
}

graphOnlyRouter.post('/connect', async (req, res) => {
  const mongoUri = str(req.body?.mongoUri, 'MongoDB URI', { max: 2000 });
  const dbName = str(req.body?.dbName, 'Database name', { max: 63 });
  if (!mongoUri.startsWith('mongodb+srv://')) throw new HttpError(400, 'Use the Atlas Drivers connection string beginning with mongodb+srv://.');
  if (!/^[A-Za-z0-9_-]{1,63}$/.test(dbName)) throw new HttpError(400, 'Database name may only contain letters, digits, "_" and "-".');
  registerSecret(mongoUri);
  try { const pw = new URL(mongoUri).password; registerSecret(pw); registerSecret(decodeURIComponent(pw)); } catch { /* driver validates */ }
  const client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 10_000, appName: 'monica-graphlookup-only-poc' });
  try {
    await client.connect();
    const admin = client.db('admin');
    await admin.command({ ping: 1 });
    const serverVersion = String((await admin.command({ buildInfo: 1 })).version ?? '');
    await setGraphOnlySession({ client, db: client.db(dbName), dbName, embed: null, serverVersion, isAtlas: true });
    res.json({ ok: true, dbName, serverVersion });
  } catch (err) {
    await client.close().catch(() => undefined);
    throw new HttpError(400, `MongoDB connection failed: ${errorMessage(err)}`);
  }
});

graphOnlyRouter.get('/status', async (_req, res) => {
  const session = peekGraphOnlySession();
  if (!session) { res.json({ connected: false, initialized: false }); return; }
  const [edges, applications, services] = await Promise.all([
    session.db.collection(C.graphEdges).estimatedDocumentCount(), session.db.collection(C.applications).estimatedDocumentCount(), session.db.collection(C.services).estimatedDocumentCount(),
  ]);
  res.json({ connected: true, initialized: edges > 0, dbName: session.dbName, serverVersion: session.serverVersion, counts: { edges, applications, services } });
});

graphOnlyRouter.post('/initialize', async (_req, res) => res.json(await seedGraphOnly(getGraphOnlySession())));

graphOnlyRouter.get('/origins', async (req, res) => {
  const kind = oneOf<NodeKind>(req.query.kind, 'kind', KINDS, 'svc');
  const limit = int(req.query.limit, 'limit', 1, 100, 24);
  const collection = getGraphOnlySession().db.collection<Document>(NODE_COLLECTION[kind]);
  const sort: Document = kind === 'app' ? { downstreamApps: -1, serviceCount: -1 } : kind === 'svc' ? { outbound: -1, inbound: -1 } : kind === 'user' ? { riskScore: -1 } : { _id: 1 };
  const docs = await collection.find({}, { projection: { embedding: 0, description: 0, narrative: 0 } }).sort(sort).limit(limit).toArray();
  const label = (d: Document) => String(d.name ?? d.displayName ?? d.hostname ?? d.title ?? d._id);
  res.json(docs.map((d) => ({ nodeId: `${kind}:${String(d._id)}`, label: label(d), subtitle: String(d.type ?? d.role ?? d.deviceType ?? d.environment ?? d.severity ?? d.zone ?? kind.toUpperCase()), criticality: d.criticality, attrs: d })));
});

graphOnlyRouter.get('/blast-radius', async (req, res) => {
  const direction = oneOf<Direction>(req.query.direction, 'direction', ['downstream', 'upstream', 'both'], 'both');
  const depth = int(req.query.depth, 'depth', 1, MAX_GRAPH_DEPTH, 2);
  res.json(await blastRadius(getGraphOnlySession(), nodeIdParam(req.query.nodeId), direction, depth, relTypesParam(req.query.relTypes)));
});

graphOnlyRouter.get('/neighbors', async (req, res) => {
  res.json(await neighbors(getGraphOnlySession(), nodeIdParam(req.query.nodeId), relTypesParam(req.query.relTypes)));
});
