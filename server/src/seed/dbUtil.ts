import type { AnyBulkWriteOperation, Db, Document } from 'mongodb';
import { C } from '../model.js';

export async function replaceAll(db: Db, name: string, docs: Document[], chunk = 2000): Promise<void> {
  const coll = db.collection(name);
  await coll.deleteMany({});
  for (let i = 0; i < docs.length; i += chunk) {
    await coll.insertMany(docs.slice(i, i + chunk), { ordered: false });
  }
}

export async function setEmbeddings(db: Db, name: string, ids: string[], vectors: number[][]): Promise<void> {
  const ops: AnyBulkWriteOperation<Document>[] = ids.map((id, i) => ({
    updateOne: { filter: { _id: id as unknown as Document['_id'] }, update: { $set: { embedding: vectors[i] } } },
  }));
  for (let i = 0; i < ops.length; i += 500) await db.collection(name).bulkWrite(ops.slice(i, i + 500), { ordered: false });
}

export interface MetaDoc {
  _id: 'config';
  embeddingProvider?: string;
  embeddingModel?: string;
  embeddingDims?: number;
  subset?: Record<string, unknown>;
  seededDatabaseAt?: Date;
  seededCollectionsAt?: Date;
  indexesCreatedAt?: Date;
  eventEmbeddingsAt?: Date;
  counts?: Record<string, number>;
}

export async function getMeta(db: Db): Promise<MetaDoc | null> {
  return db.collection<MetaDoc>(C.meta).findOne({ _id: 'config' });
}

export async function updateMeta(db: Db, set: Partial<MetaDoc>, unset: (keyof MetaDoc)[] = []): Promise<void> {
  const update: Document = { $set: set };
  if (unset.length) update.$unset = Object.fromEntries(unset.map((k) => [k, '']));
  await db.collection<MetaDoc>(C.meta).updateOne({ _id: 'config' }, update, { upsert: true });
}
