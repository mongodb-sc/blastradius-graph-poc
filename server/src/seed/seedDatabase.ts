import { embedTexts } from '../embeddings.js';
import type { Reporter } from '../jobs.js';
import { C, edge } from '../model.js';
import { requireEmbedConfig, type Session } from '../session.js';
import { buildAssets } from './assets.js';
import { loadCsvSubset, type SubsetOptions } from './csvSubset.js';
import { replaceAll, setEmbeddings, updateMeta } from './dbUtil.js';

const SECURITY_COLLECTIONS = [C.users, C.roles, C.devices, C.servers, C.networks, C.vulnerabilities, C.loginEvents, C.alerts, C.dataStores];

export async function seedDatabase(s: Session, opts: SubsetOptions, report: Reporter) {
  const { db } = s;
  const embed = requireEmbedConfig(s);
  report('Reading CSV and selecting subset…', 0.05);
  const subset = loadCsvSubset(opts);
  const assets = buildAssets(subset.applications, subset.services);
  const assetEdges = assets.map((a) =>
    edge('asset', a._id, a.refCollection === 'applications' ? 'app' : 'svc', a.refId, 'REPRESENTS', 'synthetic'),
  );

  report(`Writing ${subset.stats.services} services, ${subset.stats.dependencies} dependencies…`, 0.15);
  await replaceAll(db, C.applications, subset.applications);
  await replaceAll(db, C.services, subset.services);
  await replaceAll(db, C.dependencies, subset.dependencies);
  await replaceAll(db, C.appDependencies, subset.appDependencies);
  await replaceAll(db, C.graphEdges, [...subset.graphEdges, ...assetEdges]);
  await replaceAll(db, C.assets, assets);
  // Synthetic security data references the old graph; clear it so Seed Collections rebuilds consistently.
  for (const name of SECURITY_COLLECTIONS) await db.collection(name).deleteMany({});

  const texts = [...subset.applications.map((a) => a.description), ...assets.map((a) => `${a.name}. ${a.description}`)];
  report(`Embedding ${texts.length} descriptions with ${embed.model}…`, 0.3);
  const vectors = await embedTexts(embed, texts, 'document', (done, total) =>
    report(`Embedding descriptions (${done}/${total}) with ${embed.model}…`, 0.3 + 0.6 * (done / total)),
  );
  const appCount = subset.applications.length;
  await setEmbeddings(db, C.applications, subset.applications.map((a) => a._id), vectors.slice(0, appCount));
  await setEmbeddings(db, C.assets, assets.map((a) => a._id), vectors.slice(appCount));

  const counts = { ...subset.stats, assets: assets.length, embedded: vectors.length };
  await updateMeta(
    db,
    {
      embeddingProvider: embed.provider,
      embeddingModel: embed.model,
      embeddingDims: embed.dims,
      subset: { ...opts, ...counts },
      seededDatabaseAt: new Date(),
    },
    ['seededCollectionsAt', 'eventEmbeddingsAt'],
  );
  return counts;
}
