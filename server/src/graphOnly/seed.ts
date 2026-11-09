import type { AnyBulkWriteOperation, Document } from 'mongodb';
import { SUBSET_DEFAULTS } from '../config.js';
import { createRegularIndexes } from '../indexes.js';
import { C, edge } from '../model.js';
import type { Session } from '../session.js';
import { buildAssets } from '../seed/assets.js';
import { loadCsvSubset } from '../seed/csvSubset.js';
import { replaceAll, updateMeta } from '../seed/dbUtil.js';
import { generateSecurityData } from '../seed/securityData.js';

export async function seedGraphOnly(s: Session) {
  const { db } = s;
  const subset = loadCsvSubset(SUBSET_DEFAULTS);
  const assets = buildAssets(subset.applications, subset.services);
  const assetEdges = assets.map((a) => edge('asset', a._id, a.refCollection === 'applications' ? 'app' : 'svc', a.refId, 'REPRESENTS', 'synthetic'));
  const security = generateSecurityData(subset.applications, subset.services);

  const collections: [string, Document[]][] = [
    [C.applications, subset.applications], [C.services, subset.services], [C.dependencies, subset.dependencies],
    [C.appDependencies, subset.appDependencies], [C.assets, assets], [C.networks, security.networks],
    [C.servers, security.servers], [C.vulnerabilities, security.vulnerabilities], [C.roles, security.roles],
    [C.users, security.users], [C.devices, security.devices], [C.loginEvents, security.loginEvents],
    [C.alerts, security.alerts], [C.dataStores, security.dataStores],
    [C.graphEdges, [...subset.graphEdges, ...assetEdges, ...security.edges]],
  ];
  for (const [name, docs] of collections) await replaceAll(db, name, docs);

  const appOps: AnyBulkWriteOperation<Document>[] = [...security.appOwners].map(([appId, owner]) => ({
    updateOne: { filter: { _id: appId as unknown as Document['_id'] }, update: { $set: { owner: owner.name, ownerUserId: owner.userId } } },
  }));
  if (appOps.length) await db.collection(C.applications).bulkWrite(appOps, { ordered: false });
  const serviceOps: AnyBulkWriteOperation<Document>[] = [...security.serviceServer].map(([serviceId, serverId]) => ({
    updateOne: { filter: { _id: serviceId as unknown as Document['_id'] }, update: { $set: { hostId: serverId } } },
  }));
  if (serviceOps.length) await db.collection(C.services).bulkWrite(serviceOps, { ordered: false });

  const indexCount = await createRegularIndexes(db);
  const counts = Object.fromEntries(collections.map(([name, docs]) => [name, docs.length]));
  await updateMeta(db, { subset: { ...SUBSET_DEFAULTS, graphOnly: true }, seededDatabaseAt: new Date(), seededCollectionsAt: new Date(), indexesCreatedAt: new Date(), counts }, ['embeddingProvider', 'embeddingModel', 'embeddingDims', 'eventEmbeddingsAt']);
  return { counts, regularIndexes: indexCount, searchIndexes: 0, embeddings: 0 };
}
