import { embedTexts } from '../embeddings.js';
import { HttpError } from '../errors.js';
import type { Reporter } from '../jobs.js';
import { C } from '../model.js';
import { requireEmbedConfig, type Session } from '../session.js';
import { getMeta, setEmbeddings, updateMeta } from './dbUtil.js';
import { assertSameEmbedding } from './seedCollections.js';

export async function generateEventEmbeddings(s: Session, report: Reporter) {
  const { db } = s;
  const embed = requireEmbedConfig(s);
  const meta = await getMeta(db);
  if (!meta?.seededCollectionsAt) throw new HttpError(400, 'Run "Seed Collections" first.');
  assertSameEmbedding(meta, embed);

  const events = await db
    .collection<{ _id: string; narrative: string }>(C.loginEvents)
    .find({}, { projection: { narrative: 1 } })
    .toArray();
  report(`Embedding ${events.length} login events with ${embed.model}…`, 0.05);
  const vectors = await embedTexts(embed, events.map((e) => e.narrative), 'document', (done, total) =>
    report(`Embedding login events (${done}/${total}) with ${embed.model}…`, 0.05 + 0.85 * (done / total)),
  );
  report('Saving embeddings…', 0.92);
  await setEmbeddings(db, C.loginEvents, events.map((e) => e._id), vectors);
  await updateMeta(db, { eventEmbeddingsAt: new Date() });
  return { embedded: vectors.length, provider: embed.provider, model: embed.model, dims: embed.dims };
}
