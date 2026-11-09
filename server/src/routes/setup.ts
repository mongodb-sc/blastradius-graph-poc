import { Router } from 'express';
import { MongoClient } from 'mongodb';
import { PROVIDERS, SUBSET_DEFAULTS, SUBSET_LIMITS, type ProviderName } from '../config.js';
import { embedQuery } from '../embeddings.js';
import { errorMessage, HttpError, registerSecret } from '../errors.js';
import { createIndexes, searchIndexStatus } from '../indexes.js';
import { getJobs, startJob } from '../jobs.js';
import { C } from '../model.js';
import { getMeta } from '../seed/dbUtil.js';
import { generateEventEmbeddings } from '../seed/eventEmbeddings.js';
import { seedCollections } from '../seed/seedCollections.js';
import { seedDatabase } from '../seed/seedDatabase.js';
import { getSession, peekSession, setSession, type EmbedConfig } from '../session.js';
import { bool, int, oneOf, str } from '../validate.js';

export const setupRouter = Router();

const hostOf = (url: string) => new URL(url).host;

setupRouter.post('/test-connection', async (req, res) => {
  const body = req.body ?? {};
  const mongoUri = str(body.mongoUri, 'MongoDB URI', { max: 2000 });
  const dbName = str(body.dbName, 'Database name', { max: 63 });
  const provider = oneOf<ProviderName>(body.provider, 'provider', ['voyage', 'openai']);
  const apiKey = str(body.apiKey, 'API key', { max: 500 });
  const p = PROVIDERS[provider];
  const dims = int(body.dims, 'dims', 64, 4096, p.defaultDims);

  if (!/^mongodb(\+srv)?:\/\//.test(mongoUri)) throw new HttpError(400, 'MongoDB URI must start with mongodb+srv:// or mongodb://');
  if (!/^[A-Za-z0-9_-]{1,63}$/.test(dbName)) throw new HttpError(400, 'Database name may only contain letters, digits, "_" and "-".');
  if (!p.allowedDims.includes(dims)) throw new HttpError(400, `${p.label} supports ${p.allowedDims.join(', ')} dimensions.`);

  registerSecret(mongoUri);
  registerSecret(apiKey);
  try {
    const pw = new URL(mongoUri).password;
    registerSecret(pw);
    registerSecret(decodeURIComponent(pw));
  } catch {
    // URI parsing is best-effort; the driver validates the URI below.
  }

  const warnings: string[] = [];
  const client = new MongoClient(mongoUri, { serverSelectionTimeoutMS: 10_000, appName: 'monica-blast-radius-poc' });
  let serverVersion = '';
  try {
    await client.connect();
    const admin = client.db('admin');
    await admin.command({ ping: 1 });
    serverVersion = String((await admin.command({ buildInfo: 1 })).version ?? '');
  } catch (err) {
    await client.close().catch(() => undefined);
    throw new HttpError(400, `MongoDB connection failed: ${errorMessage(err)}`);
  }
  const isAtlas = /\.mongodb\.net/i.test(mongoUri);
  if (!isAtlas) warnings.push('The URI does not look like an Atlas cluster (*.mongodb.net). Atlas Search and Vector Search require Atlas.');
  if (Number(serverVersion.split('.')[0]) < 9) warnings.push(`Cluster version ${serverVersion} detected; this POC targets Atlas 9.0.`);

  const embed: EmbedConfig = { provider, apiKey, model: p.model, dims, endpoint: p.endpoint };
  try {
    await embedQuery(embed, 'connection test');
  } catch (err) {
    await client.close().catch(() => undefined);
    throw new HttpError(400, `Embedding API check failed (${p.label}, ${p.model}): ${errorMessage(err)}`);
  }

  await setSession({ client, db: client.db(dbName), dbName, embed, serverVersion, isAtlas });
  res.json({ ok: true, serverVersion, isAtlas, warnings, embedding: { provider, model: p.model, dims, endpointHost: hostOf(p.endpoint) } });
});

setupRouter.post('/seed-database', (req, res) => {
  const s = getSession();
  const body = req.body ?? {};
  const opts = {
    topApps: int(body.topApps, 'topApps', SUBSET_LIMITS.topApps.min, SUBSET_LIMITS.topApps.max, SUBSET_DEFAULTS.topApps),
    maxEdges: int(body.maxEdges, 'maxEdges', SUBSET_LIMITS.maxEdges.min, SUBSET_LIMITS.maxEdges.max, SUBSET_DEFAULTS.maxEdges),
    includeIsolated: bool(body.includeIsolated, SUBSET_DEFAULTS.includeIsolated),
  };
  res.status(202).json(startJob('seedDatabase', (report) => seedDatabase(s, opts, report)));
});

setupRouter.post('/seed-collections', (_req, res) => {
  const s = getSession();
  res.status(202).json(startJob('seedCollections', (report) => seedCollections(s, report)));
});

setupRouter.post('/create-indexes', (_req, res) => {
  const s = getSession();
  res.status(202).json(startJob('createIndexes', (report) => createIndexes(s, report)));
});

setupRouter.post('/generate-event-embeddings', (_req, res) => {
  const s = getSession();
  res.status(202).json(startJob('eventEmbeddings', (report) => generateEventEmbeddings(s, report)));
});

setupRouter.get('/status', async (_req, res) => {
  const s = peekSession();
  const defaults = {
    subset: SUBSET_DEFAULTS,
    subsetLimits: SUBSET_LIMITS,
    providers: Object.fromEntries(
      Object.entries(PROVIDERS).map(([k, p]) => [k, { label: p.label, model: p.model, defaultDims: p.defaultDims, allowedDims: p.allowedDims, endpointHost: hostOf(p.endpoint) }]),
    ),
  };
  if (!s) {
    res.json({ connected: false, jobs: getJobs(), defaults });
    return;
  }
  const counts: Record<string, number> = {};
  await Promise.all(Object.values(C).map(async (name) => (counts[name] = await s.db.collection(name).estimatedDocumentCount())));
  const meta = await getMeta(s.db);
  let searchIndexes: Awaited<ReturnType<typeof searchIndexStatus>> = [];
  let searchIndexError: string | undefined;
  try {
    searchIndexes = await searchIndexStatus(s.db);
  } catch (err) {
    searchIndexError = errorMessage(err);
  }
  res.json({
    connected: true,
    dbName: s.dbName,
    serverVersion: s.serverVersion,
    isAtlas: s.isAtlas,
    embedding: s.embed
      ? { provider: s.embed.provider, model: s.embed.model, dims: s.embed.dims, endpointHost: hostOf(s.embed.endpoint) }
      : undefined,
    meta,
    counts,
    searchIndexes,
    searchIndexError,
    jobs: getJobs(),
    defaults,
  });
});
