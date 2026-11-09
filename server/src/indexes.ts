import type { Collection, Db, Document, IndexDescription } from 'mongodb';
import { HttpError } from './errors.js';
import type { Reporter } from './jobs.js';
import { C } from './model.js';
import { SEARCH_COLLECTIONS, searchIndexDefinition, vectorIndexDefinition } from './searchConfig.js';
import { getMeta, updateMeta } from './seed/dbUtil.js';
import { requireEmbedConfig, type Session } from './session.js';

const REGULAR_INDEXES: Record<string, IndexDescription[]> = {
  [C.dependencies]: [{ key: { source: 1 } }, { key: { target: 1 } }, { key: { sourceApp: 1, targetApp: 1 } }],
  [C.appDependencies]: [{ key: { source: 1 } }, { key: { target: 1 } }],
  [C.services]: [{ key: { appId: 1 } }, { key: { type: 1 } }, { key: { hostId: 1 } }],
  [C.graphEdges]: [{ key: { from: 1, relType: 1 } }, { key: { to: 1, relType: 1 } }, { key: { nodes: 1, relType: 1 } }, { key: { origin: 1 } }],
  [C.loginEvents]: [{ key: { userId: 1, timestamp: -1 } }, { key: { serverId: 1 } }],
  [C.networks]: [{ key: { adjacentNetworkIds: 1 } }],
  [C.servers]: [{ key: { appId: 1 } }, { key: { networkId: 1 } }, { key: { serviceIds: 1 } }],
  [C.users]: [{ key: { roleIds: 1 } }],
  [C.devices]: [{ key: { userId: 1 } }],
  [C.vulnerabilities]: [{ key: { serverIds: 1 } }, { key: { serviceIds: 1 } }],
  [C.alerts]: [{ key: { relatedUserId: 1 } }, { key: { relatedServerId: 1 } }],
  [C.dataStores]: [{ key: { serviceId: 1 } }, { key: { appId: 1 } }],
  [C.assets]: [{ key: { refNodeId: 1 } }],
};

export async function createRegularIndexes(db: Db): Promise<number> {
  let created = 0;
  for (const [name, specs] of Object.entries(REGULAR_INDEXES)) {
    await db.collection(name).createIndexes(specs);
    created += specs.length;
  }
  return created;
}

interface SearchIndexInfo {
  name: string;
  type?: string;
  status?: string;
  queryable?: boolean;
  latestDefinition?: Document;
}

async function listSearch(coll: Collection, name?: string): Promise<SearchIndexInfo[]> {
  const cursor = name ? coll.listSearchIndexes(name) : coll.listSearchIndexes();
  return (await cursor.toArray()) as SearchIndexInfo[];
}

async function waitUntilGone(coll: Collection, name: string): Promise<void> {
  for (let i = 0; i < 120; i++) {
    if (!(await listSearch(coll, name)).length) return;
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new HttpError(504, `Timed out waiting for search index ${name} to be dropped.`);
}

async function ensureSearchIndex(coll: Collection, name: string, type: 'search' | 'vectorSearch', definition: Document): Promise<string> {
  const [existing] = await listSearch(coll, name);
  if (!existing) {
    await coll.createSearchIndex({ name, type, definition });
    return 'created';
  }
  if (type === 'vectorSearch') {
    const current = (existing.latestDefinition?.fields as Document[] | undefined)?.find((f) => f.type === 'vector')?.numDimensions;
    const wanted = (definition.fields as Document[]).find((f) => f.type === 'vector')?.numDimensions;
    if (current !== wanted) {
      await coll.dropSearchIndex(name);
      await waitUntilGone(coll, name);
      await coll.createSearchIndex({ name, type, definition });
      return `recreated (${current} → ${wanted} dims)`;
    }
  }
  await coll.updateSearchIndex(name, definition);
  return 'updated';
}

export async function createIndexes(s: Session, report: Reporter) {
  const { db } = s;
  const meta = await getMeta(db);
  if (!meta?.seededCollectionsAt) throw new HttpError(400, 'Run "Seed Database" and "Seed Collections" first.');
  const dims = meta.embeddingDims ?? requireEmbedConfig(s).dims;

  report('Creating regular indexes…', 0.05);
  await createRegularIndexes(db);

  const actions: Record<string, string> = {};
  const targets: [Collection, string][] = [];
  for (const cfg of Object.values(SEARCH_COLLECTIONS)) {
    const coll = db.collection(cfg.collection);
    report(`Atlas Search index ${cfg.searchIndex}…`, 0.15);
    actions[cfg.searchIndex] = await ensureSearchIndex(coll, cfg.searchIndex, 'search', searchIndexDefinition(cfg));
    targets.push([coll, cfg.searchIndex]);
    if (cfg.vectorIndex) {
      report(`Vector Search index ${cfg.vectorIndex} (${dims} dims)…`, 0.25);
      actions[cfg.vectorIndex] = await ensureSearchIndex(coll, cfg.vectorIndex, 'vectorSearch', vectorIndexDefinition(cfg, dims));
      targets.push([coll, cfg.vectorIndex]);
    }
  }

  // Search index builds are asynchronous on Atlas; wait until every index is queryable.
  const deadline = Date.now() + 15 * 60_000;
  for (;;) {
    let ready = 0;
    for (const [coll, name] of targets) {
      const [info] = await listSearch(coll, name);
      if (info?.queryable && info.status === 'READY') ready++;
      if (info?.status === 'FAILED') throw new HttpError(500, `Search index ${name} failed to build.`);
    }
    report(`Waiting for Atlas Search / Vector indexes: ${ready}/${targets.length} ready…`, 0.35 + 0.6 * (ready / targets.length));
    if (ready === targets.length) break;
    if (Date.now() > deadline) throw new HttpError(504, 'Timed out waiting for search indexes to become READY.');
    await new Promise((r) => setTimeout(r, 5000));
  }

  await updateMeta(db, { indexesCreatedAt: new Date() });
  return { dims, searchIndexes: actions };
}

export async function searchIndexStatus(db: Db): Promise<{ collection: string; name: string; type: string; status: string; queryable: boolean }[]> {
  const out: { collection: string; name: string; type: string; status: string; queryable: boolean }[] = [];
  const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
  for (const cfg of Object.values(SEARCH_COLLECTIONS)) {
    if (!existing.has(cfg.collection)) continue;
    for (const info of await listSearch(db.collection(cfg.collection))) {
      out.push({ collection: cfg.collection, name: info.name, type: info.type ?? 'search', status: info.status ?? 'UNKNOWN', queryable: !!info.queryable });
    }
  }
  return out;
}
