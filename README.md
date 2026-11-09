# Monica Graph POC – Blast Radius Explorer

React + TypeScript (Vite) · Express (TypeScript) · MongoDB Node.js driver · MongoDB Atlas 9.0 · D3.js

Shows the blast radius of a compromised service, application, identity, server, network or CVE using
`$graphLookup`, Atlas Search, Vector Search (VoyageAI `voyage-4` via `ai.mongodb.com`, or OpenAI) and `$rankFusion` hybrid search.
See [Monica_POC_Plan.md](Monica_POC_Plan.md) for the design.

The additive **Graph Replay** page demonstrates the same blast-radius pattern without Atlas Search, Vector Search, or an embedding provider. It uses only regular compound indexes and an effective-dated `$graphLookup` traversal.

## Prerequisites

- Node.js 20+ (tested with Node 26)
- MongoDB **Atlas 9.0** cluster. The app creates 5 Atlas Search + 4 Vector Search indexes, so use a tier that allows ≥ 9 search indexes (Flex or M10+; M0 allows only 3).
- Your IP in the Atlas network access list and a database user with read/write on the target database.
- Atlas **Model API key** for VoyageAI (`https://ai.mongodb.com/v1/embeddings`), or an OpenAI API key.

## Run

```bash
npm install
npm run dev          # API on http://127.0.0.1:4000, UI on http://127.0.0.1:5173
```

Production-style: `npm run build && npm start` (Express serves the built UI at http://127.0.0.1:4000).

## Demo flow

1. **Setup** page → enter the Atlas URI, database name, provider (VoyageAI default) and API key.
   *Advanced* lets you change the CSV subset (`topApps` = 15, `maxEdges` = 5,000 by default) and embedding dimensions (1024 default).
2. **Test / Establish Connections** – pings Atlas, reads the server version and requests a test embedding.
3. **Seed Database** – loads the CSV subset into `applications`, `services`, `dependencies`, `app_dependencies`, `graph_edges` and 30 `assets`; embeds app + asset descriptions.
4. **Seed Collections** – generates `users`, `roles`, `devices`, `servers`, `networks`, `vulnerabilities`, `login_events`, `alerts`, `data_stores` and their relationships in `graph_edges`; embeds CVE descriptions.
5. **Create Indexes** – regular, Atlas Search and Vector Search indexes; waits until all are `READY`. Vector indexes are dropped and recreated if their dimensions differ from the data.
6. **Generate Event Embeddings** – embeds login event narratives.
7. **Search** page → Text / Vector / Hybrid search with facets, then **Show blast radius** on any result to open the D3 force-directed graph.

### Graph-only temporal replay

Open **Graph Replay** and reuse the existing Atlas connection, or connect with only a MongoDB URI and database name. **Initialize Graph Replay** creates four isolated collections—`temporal_graph_nodes`, `temporal_graph_edges`, `observation_runs`, and `dependency_changes`—plus eight regular indexes. It does not alter the Search demo collections or indexes.

Select any of the five audit checkpoints to replay device `DEV-NY-PAY-1042`. The page shows the point-in-time hierarchy, added and removed dependencies, growth metrics, source evidence, effective intervals, and the exact aggregation pipeline. The graph-only and Search connections are held separately, so either demo can remain live.

Re-running **Seed Database** with a different subset rebuilds everything consistently (run steps 4–6 again afterwards).

## Configuration (optional environment variables)

| Variable | Default |
|---|---|
| `PORT` / `HOST` | `4000` / `127.0.0.1` |
| `CSV_PATH` | `./dependency-info_1_masked.csv` |
| `VOYAGE_ENDPOINT` / `VOYAGE_MODEL` | `https://ai.mongodb.com/v1/embeddings` / `voyage-4` |
| `OPENAI_ENDPOINT` / `OPENAI_MODEL` | `https://api.openai.com/v1/embeddings` / `text-embedding-3-small` |

## Security notes

- The MongoDB URI and API keys are kept in server memory only for the session; they are never written to disk, logged, or returned to the browser, and are redacted from error messages.
- The API binds to `127.0.0.1` and only accepts CORS requests from the local Vite dev server.
- All query inputs are validated against allow-lists (collections, facet fields, relationship types, node-id format, depth limits); no user-supplied pipeline stages are executed.
- All security data (users, CVEs, logins, etc.) is synthetic. CVE IDs use the fictional `CVE-SYN-2026-*` prefix.

## Project layout

```
server/src/
  config.ts, session.ts, jobs.ts, errors.ts, validate.ts
  embeddings.ts              VoyageAI (ai.mongodb.com) / OpenAI client with batching + retry
  model.ts                   collection names, node kinds, relationship types
  terminology.ts             synthetic business units, tiers, data classifications
  seed/csvSubset.ts          CSV → subset graph (direction-normalised edges)
  seed/assets.ts             30 assets (15 apps + 15 services)
  seed/securityData.ts       9 synthetic security collections + graph edges
  indexes.ts, searchConfig.ts
  queries/search.ts          $search / $searchMeta / $vectorSearch / $rankFusion
  queries/graph.ts           $graphLookup blast radius, neighbours, scoring
  queries/replay.ts          effective-dated $graphLookup + timestamp comparison
  temporal/                  isolated temporal model, seed scenario and session
client/src/
  pages/Setup.tsx, pages/Search.tsx, pages/GraphReplay.tsx
  components/BlastRadiusView.tsx
  components/graph/          D3 ForceGraph, Legend, styles
```
