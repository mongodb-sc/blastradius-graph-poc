import "dotenv/config";
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MongoClient } from "mongodb";
import { createDemoData, demoSummary } from "./data/demoData.js";

const app = express();
const port = Number(process.env.PORT || 8787);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

app.use(express.json({ limit: "1mb" }));

const runtime = {
  client: null,
  db: null,
  databaseName: process.env.MONGODB_DATABASE || "monica_blast_radius",
  voyageApiKey: process.env.VOYAGE_API_KEY || "",
  voyageModel: process.env.VOYAGE_MODEL || "voyage-3-lite",
  voyageDimensions: Number(process.env.VOYAGE_DIMENSIONS || 512),
  atlasConnected: false,
  voyageConnected: false,
  lastError: null
};

const localData = createDemoData();

function publicStatus() {
  return {
    atlasConnected: runtime.atlasConnected,
    voyageConnected: runtime.voyageConnected,
    databaseName: runtime.databaseName,
    voyageModel: runtime.voyageModel,
    mode: runtime.atlasConnected ? "atlas" : "local-demo",
    demoSummary,
    lastError: runtime.lastError
  };
}

async function connectAtlas(uri, databaseName) {
  if (!uri) throw new Error("A MongoDB Atlas connection URI is required.");
  if (runtime.client) await runtime.client.close();
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 8_000, appName: "monica-blast-radius-poc" });
  await client.connect();
  await client.db("admin").command({ ping: 1 });
  runtime.client = client;
  runtime.databaseName = databaseName || "monica_blast_radius";
  runtime.db = client.db(runtime.databaseName);
  runtime.atlasConnected = true;
  return runtime.db;
}

async function embedTexts(texts, apiKey = runtime.voyageApiKey) {
  if (!apiKey) throw new Error("A Voyage AI API key is required.");
  const response = await fetch("https://api.voyageai.com/v1/embeddings", {
    method: "POST",
    headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
    body: JSON.stringify({ input: texts, model: runtime.voyageModel, input_type: "document" })
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Voyage AI returned ${response.status}: ${detail.slice(0, 240)}`);
  }
  const payload = await response.json();
  return payload.data.map((item) => item.embedding);
}

function escapedRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function localSearch(query, limit = 10) {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  return localData.entities
    .map((entity) => {
      const haystack = `${entity.displayName} ${entity.serviceName} ${entity.mne} ${entity.description} ${entity.owner} ${entity.type}`.toLowerCase();
      const score = terms.reduce((total, term) => total + (haystack.includes(term) ? (entity.displayName.toLowerCase().includes(term) ? 5 : 2) : 0), 0);
      return { ...entity, score };
    })
    .filter((entity) => !query || entity.score > 0)
    .sort((a, b) => b.score - a.score || b.criticalityWeight - a.criticalityWeight)
    .slice(0, limit);
}

function calculateImpactScore(entity, distance) {
  const proximity = Math.max(0, 6 - distance) * 9;
  const criticality = entity.criticalityWeight * 11;
  const usage = Math.min(12, Math.round(Math.log10(Math.max(10, entity.accessCount24h)) * 3));
  return Math.min(100, proximity + criticality + usage);
}

function traverseGraph(startId, direction = "downstream", maxDepth = 3, source = localData) {
  const entitiesById = new Map(source.entities.map((entity) => [entity._id, entity]));
  const outgoing = new Map();
  const incoming = new Map();
  for (const dependency of source.dependencies) {
    if (!outgoing.has(dependency.sourceEntityId)) outgoing.set(dependency.sourceEntityId, []);
    if (!incoming.has(dependency.targetEntityId)) incoming.set(dependency.targetEntityId, []);
    outgoing.get(dependency.sourceEntityId).push(dependency);
    incoming.get(dependency.targetEntityId).push(dependency);
  }

  const queue = [{ id: startId, distance: 0, path: [startId], traversalDirection: "origin" }];
  const bestDistance = new Map([[startId, 0]]);
  const paths = new Map([[startId, [startId]]]);
  const traversalDirection = new Map([[startId, "origin"]]);
  const traversedEdges = new Map();

  while (queue.length) {
    const current = queue.shift();
    if (current.distance >= maxDepth) continue;
    const candidates = [];
    if (direction === "downstream" || direction === "both") {
      for (const edge of outgoing.get(current.id) || []) candidates.push({ edge, nextId: edge.targetEntityId, label: "downstream" });
    }
    if (direction === "upstream" || direction === "both") {
      for (const edge of incoming.get(current.id) || []) candidates.push({ edge, nextId: edge.sourceEntityId, label: "upstream" });
    }
    for (const { edge, nextId, label } of candidates) {
      traversedEdges.set(edge._id, edge);
      const nextDistance = current.distance + 1;
      if (!bestDistance.has(nextId) || nextDistance < bestDistance.get(nextId)) {
        bestDistance.set(nextId, nextDistance);
        paths.set(nextId, [...current.path, nextId]);
        traversalDirection.set(nextId, label);
        queue.push({ id: nextId, distance: nextDistance, path: paths.get(nextId), traversalDirection: label });
      }
    }
  }

  const nodes = [...bestDistance.entries()].map(([id, distance]) => {
    const entity = entitiesById.get(id);
    return {
      ...entity,
      distance,
      traversalDirection: traversalDirection.get(id),
      impactScore: distance === 0 ? 100 : calculateImpactScore(entity, distance),
      evidencePath: paths.get(id).map((pathId) => entitiesById.get(pathId)?.displayName || pathId)
    };
  }).sort((a, b) => a.distance - b.distance || b.impactScore - a.impactScore);

  const includedIds = new Set(nodes.map((node) => node._id));
  const edges = [...traversedEdges.values()].filter((edge) => includedIds.has(edge.sourceEntityId) && includedIds.has(edge.targetEntityId));
  return { nodes, edges };
}

async function atlasTraversal(startId, direction, maxDepth) {
  const graphLookups = [];
  if (direction === "downstream" || direction === "both") {
    graphLookups.push({ $graphLookup: { from: "entities", startWith: "$outboundIds", connectFromField: "outboundIds", connectToField: "_id", as: "downstream", maxDepth: maxDepth - 1, depthField: "graphDepth", restrictSearchWithMatch: { active: true } } });
  }
  if (direction === "upstream" || direction === "both") {
    graphLookups.push({ $graphLookup: { from: "entities", startWith: "$inboundIds", connectFromField: "inboundIds", connectToField: "_id", as: "upstream", maxDepth: maxDepth - 1, depthField: "graphDepth", restrictSearchWithMatch: { active: true } } });
  }
  const [root] = await runtime.db.collection("entities").aggregate([{ $match: { _id: startId } }, ...graphLookups]).toArray();
  if (!root) throw new Error("The selected entity was not found.");
  const nodeMap = new Map([[root._id, { ...root, distance: 0, traversalDirection: "origin" }]]);
  for (const label of ["downstream", "upstream"]) {
    for (const node of root[label] || []) {
      const distance = Number(node.graphDepth) + 1;
      if (!nodeMap.has(node._id) || distance < nodeMap.get(node._id).distance) nodeMap.set(node._id, { ...node, distance, traversalDirection: label });
    }
  }
  const ids = [...nodeMap.keys()];
  const dependencies = await runtime.db.collection("dependencies").find({ sourceEntityId: { $in: ids }, targetEntityId: { $in: ids }, active: true }).toArray();
  const source = { entities: [...nodeMap.values()], dependencies };
  return traverseGraph(startId, direction, maxDepth, source);
}

app.get("/api/status", (_request, response) => response.json(publicStatus()));

app.post("/api/setup/test", async (request, response, next) => {
  try {
    const { uri, databaseName, voyageApiKey } = request.body;
    const results = { atlas: { ok: false }, voyage: { ok: false } };
    if (uri || process.env.MONGODB_URI) {
      await connectAtlas(uri || process.env.MONGODB_URI, databaseName || runtime.databaseName);
      results.atlas = { ok: true, databaseName: runtime.databaseName };
    }
    if (voyageApiKey || runtime.voyageApiKey) {
      runtime.voyageApiKey = voyageApiKey || runtime.voyageApiKey;
      await embedTexts(["Monica blast radius connection test"]);
      runtime.voyageConnected = true;
      results.voyage = { ok: true, model: runtime.voyageModel };
    }
    runtime.lastError = null;
    response.json({ ...results, status: publicStatus() });
  } catch (error) {
    runtime.lastError = error.message;
    next(error);
  }
});

app.post("/api/setup/seed", async (_request, response, next) => {
  try {
    if (!runtime.db) throw new Error("Connect to Atlas before seeding the database.");
    const data = createDemoData();
    await runtime.db.collection("entities").bulkWrite(data.entities.map((entity) => ({ replaceOne: { filter: { _id: entity._id }, replacement: entity, upsert: true } })));
    await runtime.db.collection("dependencies").bulkWrite(data.dependencies.map((dependency) => ({ replaceOne: { filter: { _id: dependency._id }, replacement: dependency, upsert: true } })));
    await runtime.db.collection("imports").insertOne({ type: "curated-seed", status: "completed", entityCount: data.entities.length, dependencyCount: data.dependencies.length, createdAt: new Date() });
    response.json({ ok: true, entityCount: data.entities.length, dependencyCount: data.dependencies.length });
  } catch (error) { next(error); }
});

app.post("/api/setup/indexes", async (_request, response, next) => {
  try {
    if (!runtime.db) throw new Error("Connect to Atlas before creating indexes.");
    const entities = runtime.db.collection("entities");
    const dependencies = runtime.db.collection("dependencies");
    await Promise.all([
      entities.createIndex({ mne: 1 }), entities.createIndex({ serviceName: 1 }), entities.createIndex({ type: 1, criticality: 1 }),
      dependencies.createIndex({ sourceEntityId: 1, active: 1 }), dependencies.createIndex({ targetEntityId: 1, active: 1 }),
      dependencies.createIndex({ sourceEntityId: 1, targetEntityId: 1 }, { unique: true })
    ]);
    const searchResults = [];
    try {
      searchResults.push(await entities.createSearchIndex({ name: "entity_text_search", definition: { mappings: { dynamic: false, fields: { displayName: [{ type: "string" }, { type: "autocomplete" }], serviceName: { type: "string" }, mne: { type: "string" }, description: { type: "string" }, owner: { type: "string" }, searchableText: { type: "string" } } } } }));
    } catch (error) { if (!/already exists/i.test(error.message)) searchResults.push(`Text index: ${error.message}`); }
    try {
      searchResults.push(await entities.createSearchIndex({ name: "entity_vector_search", type: "vectorSearch", definition: { fields: [{ type: "vector", path: "embedding", numDimensions: runtime.voyageDimensions, similarity: "cosine" }, { type: "filter", path: "active" }] } }));
    } catch (error) { if (!/already exists/i.test(error.message)) searchResults.push(`Vector index: ${error.message}`); }
    response.json({ ok: true, regularIndexes: 6, searchResults });
  } catch (error) { next(error); }
});

app.post("/api/setup/embeddings", async (_request, response, next) => {
  try {
    if (!runtime.db) throw new Error("Connect to Atlas before generating embeddings.");
    if (!runtime.voyageApiKey) throw new Error("Test a Voyage AI key before generating embeddings.");
    const entities = await runtime.db.collection("entities").find({ active: true }).toArray();
    let updated = 0;
    for (let offset = 0; offset < entities.length; offset += 32) {
      const batch = entities.slice(offset, offset + 32);
      const vectors = await embedTexts(batch.map((entity) => entity.searchableText));
      await runtime.db.collection("entities").bulkWrite(batch.map((entity, index) => ({ updateOne: { filter: { _id: entity._id }, update: { $set: { embedding: vectors[index], embeddingModel: runtime.voyageModel, embeddedAt: new Date() } } } })));
      updated += batch.length;
    }
    response.json({ ok: true, updated, model: runtime.voyageModel, dimensions: runtime.voyageDimensions });
  } catch (error) { next(error); }
});

app.get("/api/entities", async (request, response, next) => {
  try {
    const query = String(request.query.q || "").trim();
    const mode = String(request.query.mode || "lexical");
    if (!runtime.db || !query) return response.json({ mode: runtime.db ? mode : "local-demo", results: localSearch(query, 12) });
    let results;
    if (mode === "semantic" || mode === "hybrid") {
      const [queryVector] = await embedTexts([query]);
      if (mode === "semantic") {
        results = await runtime.db.collection("entities").aggregate([{ $vectorSearch: { index: "entity_vector_search", path: "embedding", queryVector, numCandidates: 100, limit: 12, filter: { active: true } } }, { $set: { score: { $meta: "vectorSearchScore" } } }, { $unset: "embedding" }]).toArray();
      } else {
        results = await runtime.db.collection("entities").aggregate([{ $rankFusion: { input: { pipelines: {
          lexical: [{ $search: { index: "entity_text_search", text: { query, path: ["displayName", "serviceName", "mne", "description", "owner", "searchableText"], fuzzy: { maxEdits: 1 } } } }, { $limit: 30 }],
          semantic: [{ $vectorSearch: { index: "entity_vector_search", path: "embedding", queryVector, numCandidates: 100, limit: 30, filter: { active: true } } }]
        } } } }, { $limit: 12 }, { $unset: "embedding" }]).toArray();
      }
    } else {
      results = await runtime.db.collection("entities").aggregate([{ $search: { index: "entity_text_search", compound: { should: [{ text: { query, path: ["displayName", "description", "owner", "searchableText"], fuzzy: { maxEdits: 1 } } }, { autocomplete: { query, path: "displayName" } }], minimumShouldMatch: 1 } } }, { $limit: 12 }, { $set: { score: { $meta: "searchScore" } } }, { $unset: "embedding" }]).toArray();
    }
    response.json({ mode, results });
  } catch (error) {
    const fallback = localSearch(String(request.query.q || ""), 12);
    response.json({ mode: "local-fallback", warning: error.message, results: fallback });
  }
});

app.post("/api/blast-radius", async (request, response, next) => {
  try {
    const startId = String(request.body.startId || "payments");
    const direction = ["upstream", "downstream", "both"].includes(request.body.direction) ? request.body.direction : "downstream";
    const maxDepth = Math.max(1, Math.min(5, Number(request.body.maxDepth || 3)));
    const graph = runtime.db ? await atlasTraversal(startId, direction, maxDepth) : traverseGraph(startId, direction, maxDepth);
    const impacted = graph.nodes.filter((node) => node.distance > 0);
    const summary = {
      impactedCount: impacted.length,
      criticalCount: impacted.filter((node) => node.criticality === "critical").length,
      maxDepth: Math.max(0, ...impacted.map((node) => node.distance)),
      protocols: [...new Set(graph.edges.map((edge) => edge.protocol))],
      byType: Object.groupBy(impacted, (node) => node.type)
    };
    if (runtime.db) {
      await runtime.db.collection("scenarios").insertOne({ startId, direction, maxDepth, impactedCount: impacted.length, criticalCount: summary.criticalCount, executedAt: new Date(), source: "web-demo" });
    }
    response.json({ mode: runtime.db ? "atlas-graphLookup" : "local-demo", startId, direction, maxDepth, summary, ...graph });
  } catch (error) { next(error); }
});

app.use((error, _request, response, _next) => {
  console.error(error);
  response.status(400).json({ error: error.message || "Unexpected server error" });
});

app.use(express.static(path.join(rootDir, "dist")));
app.get("/*splat", (_request, response) => response.sendFile(path.join(rootDir, "dist", "index.html")));

app.listen(port, async () => {
  console.log(`Monica API listening on http://localhost:${port}`);
  if (process.env.MONGODB_URI) {
    try { await connectAtlas(process.env.MONGODB_URI, runtime.databaseName); }
    catch (error) { runtime.lastError = error.message; console.warn(`Atlas startup connection skipped: ${error.message}`); }
  }
});

process.on("SIGTERM", async () => { if (runtime.client) await runtime.client.close(); process.exit(0); });
