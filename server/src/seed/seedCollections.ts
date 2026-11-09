import type { AnyBulkWriteOperation, Document } from 'mongodb';
import { embedTexts } from '../embeddings.js';
import { HttpError } from '../errors.js';
import type { Reporter } from '../jobs.js';
import { C } from '../model.js';
import { requireEmbedConfig, type EmbedConfig, type Session } from '../session.js';
import type { AppDoc, SvcDoc } from './csvSubset.js';
import { getMeta, replaceAll, setEmbeddings, updateMeta } from './dbUtil.js';
import { generateSecurityData } from './securityData.js';

export async function seedCollections(s: Session, report: Reporter) {
  const { db } = s;
  const embed = requireEmbedConfig(s);
  const meta = await getMeta(db);
  if (!meta?.seededDatabaseAt) throw new HttpError(400, 'Run "Seed Database" first.');
  assertSameEmbedding(meta, embed);

  report('Loading applications and services…', 0.05);
  const apps = await db.collection<AppDoc>(C.applications).find({}, { projection: { embedding: 0 } }).toArray();
  const services = await db.collection<SvcDoc>(C.services).find({}).toArray();

  report('Generating synthetic security data…', 0.15);
  const data = generateSecurityData(apps, services);

  const writes: [string, Document[]][] = [
    [C.networks, data.networks],
    [C.servers, data.servers],
    [C.vulnerabilities, data.vulnerabilities],
    [C.roles, data.roles],
    [C.users, data.users],
    [C.devices, data.devices],
    [C.loginEvents, data.loginEvents],
    [C.alerts, data.alerts],
    [C.dataStores, data.dataStores],
  ];
  for (const [i, [name, docs]] of writes.entries()) {
    report(`Writing ${docs.length} ${name}…`, 0.2 + 0.4 * (i / writes.length));
    await replaceAll(db, name, docs);
  }

  report('Linking graph edges, owners and hosts…', 0.65);
  const edges = db.collection(C.graphEdges);
  await edges.deleteMany({ origin: 'synthetic', relType: { $ne: 'REPRESENTS' } });
  for (let i = 0; i < data.edges.length; i += 2000) await edges.insertMany(data.edges.slice(i, i + 2000), { ordered: false });

  const appOps: AnyBulkWriteOperation<Document>[] = [...data.appOwners].map(([appId, o]) => ({
    updateOne: { filter: { _id: appId as unknown as Document['_id'] }, update: { $set: { owner: o.name, ownerUserId: o.userId } } },
  }));
  if (appOps.length) await db.collection(C.applications).bulkWrite(appOps, { ordered: false });
  const svcOps: AnyBulkWriteOperation<Document>[] = [...data.serviceServer].map(([svcId, srvId]) => ({
    updateOne: { filter: { _id: svcId as unknown as Document['_id'] }, update: { $set: { hostId: srvId } } },
  }));
  if (svcOps.length) await db.collection(C.services).bulkWrite(svcOps, { ordered: false });

  report(`Embedding ${data.vulnerabilities.length} vulnerability descriptions…`, 0.8);
  const vectors = await embedTexts(embed, data.vulnerabilities.map((v) => `${v.title}. ${v.description}`), 'document');
  await setEmbeddings(db, C.vulnerabilities, data.vulnerabilities.map((v) => v._id), vectors);

  const counts = Object.fromEntries([...writes.map(([n, d]) => [n, d.length]), ['graphEdgesAdded', data.edges.length]]);
  await updateMeta(db, { seededCollectionsAt: new Date(), counts }, ['eventEmbeddingsAt']);
  return counts;
}

export function assertSameEmbedding(meta: { embeddingProvider?: string; embeddingModel?: string; embeddingDims?: number }, embed: EmbedConfig): void {
  if (meta.embeddingProvider && (meta.embeddingProvider !== embed.provider || meta.embeddingModel !== embed.model || meta.embeddingDims !== embed.dims)) {
    throw new HttpError(
      409,
      `Data was embedded with ${meta.embeddingProvider}/${meta.embeddingModel} (${meta.embeddingDims} dims) but the current session uses ` +
        `${embed.provider}/${embed.model} (${embed.dims} dims). Re-run "Seed Database" or switch the provider back.`,
    );
  }
}
