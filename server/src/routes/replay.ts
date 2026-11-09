import { Router } from 'express';
import { MongoClient } from 'mongodb';
import { errorMessage, HttpError, registerSecret } from '../errors.js';
import { MAX_GRAPH_DEPTH } from '../config.js';
import { compareReplay, replayCheckpoints, replayGraph } from '../queries/replay.js';
import type { Direction } from '../queries/graph.js';
import { getReplaySession, peekReplaySession, setReplaySession } from '../temporal/session.js';
import { seedTemporalDemo } from '../temporal/seed.js';
import { T } from '../temporal/model.js';
import { int, oneOf, str } from '../validate.js';

export const replayRouter = Router();

const parseDate = (value: unknown, name: string) => {
  const date = new Date(str(value, name, { max: 40 }));
  if (Number.isNaN(date.getTime())) throw new HttpError(400, `${name} must be a valid ISO timestamp.`);
  return date;
};

replayRouter.post('/connect', async (req, res) => {
  const mongoUri = str(req.body?.mongoUri, 'MongoDB URI', { max: 2000 });
  const dbName = str(req.body?.dbName, 'Database name', { max: 63 });
  if (!/^mongodb(\+srv)?:\/\//.test(mongoUri)) throw new HttpError(400, 'MongoDB URI must start with mongodb+srv:// or mongodb://');
  if (!/^[A-Za-z0-9_-]{1,63}$/.test(dbName)) throw new HttpError(400, 'Database name may only contain letters, digits, "_" and "-".');
  registerSecret(mongoUri);
  try { const pw = new URL(mongoUri).password; registerSecret(pw); registerSecret(decodeURIComponent(pw)); } catch { /* driver validates */ }
  const client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 10_000, appName: 'monica-temporal-graph-poc' });
  try {
    await client.connect();
    const admin = client.db('admin');
    await admin.command({ ping: 1 });
    const serverVersion = String((await admin.command({ buildInfo: 1 })).version ?? '');
    await setReplaySession({ client, db: client.db(dbName), dbName, embed: null, serverVersion, isAtlas: /\.mongodb\.net/i.test(mongoUri) });
    res.json({ ok: true, dbName, serverVersion, graphOnly: true });
  } catch (err) {
    await client.close().catch(() => undefined);
    throw new HttpError(400, `MongoDB connection failed: ${errorMessage(err)}`);
  }
});

replayRouter.get('/status', async (_req, res) => {
  const s = peekReplaySession();
  if (!s) { res.json({ connected: false, initialized: false, checkpoints: replayCheckpoints }); return; }
  const [nodes, edges] = await Promise.all([s.db.collection(T.nodes).estimatedDocumentCount(), s.db.collection(T.edges).estimatedDocumentCount()]);
  res.json({ connected: true, dbName: s.dbName, serverVersion: s.serverVersion, isAtlas: s.isAtlas, initialized: nodes > 0 && edges > 0, counts: { nodes, edges }, checkpoints: replayCheckpoints });
});

replayRouter.post('/initialize', async (_req, res) => res.json(await seedTemporalDemo(getReplaySession().db)));

replayRouter.get('/graph', async (req, res) => {
  const nodeId = str(req.query.nodeId, 'nodeId', { max: 100 });
  const asOf = parseDate(req.query.asOf, 'asOf');
  const direction = oneOf<Direction>(req.query.direction, 'direction', ['downstream', 'upstream', 'both'], 'both');
  const depth = int(req.query.depth, 'depth', 1, MAX_GRAPH_DEPTH, 4);
  res.json(await replayGraph(getReplaySession(), nodeId, asOf, direction, depth));
});

replayRouter.get('/compare', async (req, res) => {
  const nodeId = str(req.query.nodeId, 'nodeId', { max: 100 });
  const direction = oneOf<Direction>(req.query.direction, 'direction', ['downstream', 'upstream', 'both'], 'both');
  const depth = int(req.query.depth, 'depth', 1, MAX_GRAPH_DEPTH, 4);
  res.json(await compareReplay(getReplaySession(), nodeId, parseDate(req.query.from, 'from'), parseDate(req.query.to, 'to'), direction, depth));
});
