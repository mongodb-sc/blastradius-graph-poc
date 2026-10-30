# Monica Graph POC – Blast Radius Explorer: Implementation Plan

## 1. Objective

Build a demo application that shows the **blast radius** of a single point of compromise (identity, server, service, or CVE) across an enterprise infrastructure model, using MongoDB Atlas capabilities:

- `$graphLookup` – multi-hop dependency / impact traversal
- Atlas Search – full-text, autocomplete, faceted search
- Vector Search – semantic search using VoyageAI or OpenAI embeddings
- Hybrid Search – `$rankFusion` combining Atlas Search + Vector Search

**Stack:** React + TypeScript (Vite) front end, Express (TypeScript) back end, MongoDB Node.js driver, MongoDB Atlas cluster, D3.js visualization.

### 1.1 Confirmed Decisions

| Area | Decision |
|---|---|
| Database | **MongoDB Atlas 9.0 (cloud)** – no local/self-managed deployment |
| Embedding endpoint | VoyageAI via MongoDB: **`https://ai.mongodb.com/v1/embeddings`** (Atlas Model API key) |
| Embedding model | **`voyage-4`** (OpenAI remains a selectable alternative) |
| Initial data load | **Subset of the CSV** (configurable), expandable to the full file later |
| Visualization | **D3.js force-directed graph** showing all node types and **all relationship types** (not just parent → child) |

---

## 2. Source Data Analysis – `dependency-info_1_masked.csv`

| Column | Meaning (inferred) | Observed values |
|---|---|---|
| `Mne` | Application mnemonic (owning app of the source service) | 954 distinct (e.g. `A-9955772095`) |
| `ServiceName` | Source service node | `N-xxxxxxxxxx` |
| `ServiceType` | Source node type | `SERVICE` (or blank) |
| `DependentServiceName` | Target node | `N-xxxxxxxxxx` |
| `DependentMne` | Application owning the target | App ID or `_NA_` (external / unmapped, ~45%) |
| `DependentServiceType` | Target node type | `SERVICE`, `DATABASE`, `MESSAGING`, `OTHER`, `STORAGE` |
| `Protocol` | Communication protocol | `HTTP`, `JDBC`, `JMS`, `Kafka`, `CUSTOM`, `RMI`, `WCF`, `ADODOTNET`, `WEB_SERVICE`, `Mongo DB`, `Amazon S3`, … |
| `FlowDirection` | Call direction relative to source | `to` (~46k), `from` (~8.6k) |
| `SourcedFrom` | Discovery tool | `APP_DYNAMICS` (all rows) |

**Key stats:** ~57.2k rows, ~19.4k distinct service nodes, 954 applications, 2,756 rows are isolated services (no dependency fields).

**Graph interpretation:**
- Nodes = services / databases / queues / storage (`N-*`), grouped by application (`A-*`).
- Edges = dependency calls. Normalize direction so every edge is `caller → callee`:
  - `FlowDirection = to` → `ServiceName → DependentServiceName`
  - `FlowDirection = from` → `DependentServiceName → ServiceName`
- Blast radius directions:
  - **Upstream impact (availability):** who breaks if node X is compromised/down → traverse reverse edges (callers of X).
  - **Downstream reach (lateral movement / data exposure):** what an attacker on X can reach → traverse forward edges (callees of X, especially `DATABASE`, `STORAGE`, `MESSAGING`).
- Cross-application edges (`Mne != DependentMne`) represent inter-app blast spread.
- `_NA_` targets are external/unowned dependencies – flag as "unmanaged" risk.

### 2.1 Initial Subset Strategy

The first load uses a **connected subset** of the CSV so the model, queries, and visualization can be tuned before scaling up.

- **Selection:** top **N applications** (`Mne`) ranked by cross-app connectivity (default `N = 15`), plus all rows where those apps are the source.
- **Edge cap:** stop at **`maxEdges`** (default `5,000`) to keep the graph readable in D3 and seeding fast.
- **Referential closure:** any target service/app referenced by a selected edge is created as a node (target apps outside the subset are flagged `inSubset: false`), so no dangling references.
- **Skip** the 2,756 blank-dependency rows in the initial load (optionally include as isolated nodes).
- **Configurable** via Setup page "Advanced" options (`topApps`, `maxEdges`, `includeIsolated`) and server defaults; a **"Full load"** option is available later.
- Subset parameters and row/node/edge counts are recorded in `_meta` so results are reproducible.
- Re-seeding is idempotent (drop and rebuild the CSV-derived collections), so the subset can be adjusted without manual cleanup.

---

## 3. Data Model (MongoDB Collections)

### 3.1 Core graph collections (derived from CSV)

| Collection | Description | Key fields |
|---|---|---|
| `applications` | One doc per `Mne` | `_id` (Mne), `name`, `businessUnit`, `criticality`, `owner`, `dataClassification`, `serviceCount`, `description`, `embedding` |
| `services` | One doc per `N-*` node | `_id` (service name), `appId`, `type`, `protocols[]`, `isExternal`, `environment`, `hostId`, `description` |
| `dependencies` | One doc per normalized edge | `source`, `target`, `sourceApp`, `targetApp`, `targetType`, `protocol`, `originalDirection`, `crossApp` (bool), `sourcedFrom` |
| `app_dependencies` | Aggregated app → app edges (excludes `_NA_`) | `source`, `target`, `edgeCount`, `protocols[]` |

### 3.1.1 Unified relationship collection – `graph_edges`

To traverse and visualize **all relationship types** (not just service calls), every relationship from every collection is also written to a single edge collection. This powers both cross-domain `$graphLookup` and the D3 graph.

- Node IDs are type-prefixed to stay unambiguous: `app:A-…`, `svc:N-…`, `user:U-…`, `role:R-…`, `dev:D-…`, `srv:S-…`, `net:NET-…`, `cve:CVE-…`, `ds:DS-…`, `alert:AL-…`, `asset:AS-…`
- Document shape: `{ from, to, fromType, toType, relType, protocol?, weight?, attrs }`

| `relType` | From → To | Source |
|---|---|---|
| `CALLS` | service → service (with `protocol`) | CSV |
| `READS_WRITES` | service → DATABASE / STORAGE node | CSV |
| `PUBLISHES_TO` | service → MESSAGING node (Kafka, JMS) | CSV |
| `USES_EXTERNAL` | service → `_NA_` / OTHER node | CSV |
| `BELONGS_TO` | service → application | CSV |
| `DEPENDS_ON` | application → application (aggregated) | CSV |
| `HOSTED_ON` | service → server | Synthetic |
| `IN_NETWORK` | server / device → network | Synthetic |
| `ROUTES_TO` | network → network | Synthetic |
| `HAS_ROLE` | user → role | Synthetic |
| `GRANTS_ACCESS` | role → application / service | Synthetic |
| `OWNS` | user → application | Synthetic |
| `USES_DEVICE` | user → device | Synthetic |
| `LOGGED_INTO` | user → server (from `login_events`) | Synthetic |
| `AFFECTS` | vulnerability → server / service | Synthetic |
| `STORES` | DATABASE / STORAGE node → data store | Synthetic |
| `ALERT_ON` | alert → user / server / service | Synthetic |
| `REPRESENTS` | asset → application / service | Synthetic |

### 3.2 "Seed Database" – infrastructure assets (step 5)

| Collection | Description |
|---|---|
| `assets` | **30 sample infrastructure assets** chosen from the most-connected applications/services in the loaded CSV subset. Enriched with synthetic fields (name, type, environment, criticality, owner, tags, narrative `description`) and a vector `embedding` of the description. Each asset links to real `services`/`applications` IDs so it anchors the graph. |

### 3.3 "Seed Collections" – 9 interlinked security collections (step 6)

All synthetic, generated deterministically (seeded RNG) and linked back to CSV-derived IDs.

| # | Collection | Purpose | Links to |
|---|---|---|---|
| 1 | `users` | Employees / service accounts | `roles`, `devices`, `applications` (owner/access) |
| 2 | `roles` | IAM roles / entitlements | `applications`, `services` |
| 3 | `devices` | Workstations / laptops | `users`, `networks` |
| 4 | `servers` | Hosts running services | `services`, `networks`, `vulnerabilities` |
| 5 | `networks` | Network segments / VLANs / zones (DMZ, core, PCI) | `servers`, `devices`, adjacent `networks` (graph) |
| 6 | `vulnerabilities` | CVE records (id, CVSS, description) | `servers`, `services` |
| 7 | `login_events` | Authentication events (success/failure, geo, MFA, anomaly flags, narrative text) + `embedding` | `users`, `devices`, `servers` |
| 8 | `alerts` | Security alerts / incidents | `users`, `servers`, `services`, `vulnerabilities` |
| 9 | `data_stores` | Sensitive data inventory (PII, PCI, MNPI) mapped to `DATABASE`/`STORAGE` nodes | `services`, `applications` |

### 3.4 Config / metadata

| Collection | Purpose |
|---|---|
| `_meta` | Stores embedding provider, model, dimensions, seed timestamp, CSV subset parameters and counts – used to detect provider switches and vector index dimension mismatch |

---

## 4. Embeddings Strategy

| Provider | Endpoint | Default model | Dimensions |
|---|---|---|---|
| VoyageAI (via MongoDB) – **primary** | `https://ai.mongodb.com/v1/embeddings` | **`voyage-4`** | 1024 (default; `output_dimension` configurable) |
| OpenAI – alternative | `https://api.openai.com/v1/embeddings` | `text-embedding-3-small` | 1536 |

- VoyageAI calls use a MongoDB Atlas **Model API key** (Bearer auth) against `ai.mongodb.com`, not the standalone `api.voyageai.com` endpoint.
- Use `input_type: "document"` when embedding seeded data and `input_type: "query"` for search queries.
- Endpoint base URL and model name are server-side config values (not hard-coded in queries) so they can be changed without code edits.
- Test Connection sends a single short test embedding to validate the key, endpoint, model, and returned dimension count.
- Embed only narrative text fields to control cost: `assets.description`, `applications.description`, `login_events.narrative` (optionally `vulnerabilities.description`, `alerts.summary`).
- Do **not** embed all ~19k services by default (optional toggle).
- Batch requests (provider batch limits), retry with backoff on rate limits, progress reported to UI.
- Store `embeddingProvider`, `embeddingModel`, `embeddingDims` in `_meta`.

---

## 5. Indexes

### 5.1 Regular indexes
- `dependencies`: `{ source: 1 }`, `{ target: 1 }`, `{ sourceApp: 1, targetApp: 1 }` – required for efficient `$graphLookup`
- `app_dependencies`: `{ source: 1 }`, `{ target: 1 }`
- `services`: `{ appId: 1 }`, `{ type: 1 }`
- `login_events`: `{ userId: 1, timestamp: -1 }`
- `networks`: `{ adjacentNetworkIds: 1 }`
- `graph_edges`: `{ from: 1, relType: 1 }`, `{ to: 1, relType: 1 }` – supports cross-domain `$graphLookup` in both directions
- FK fields on security collections (`userId`, `serverId`, `serviceId`, etc.)

### 5.2 Atlas Search indexes
- `assets_search`, `services_search`, `applications_search`, `vulnerabilities_search`, `login_events_search`
- Dynamic + explicit mappings: `autocomplete` on IDs/names, `string` on descriptions, `stringFacet` on `type`, `protocol`, `criticality`, `environment`

### 5.3 Vector Search indexes
- `assets_vector`, `applications_vector`, `login_events_vector`
- `numDimensions` from `_meta`; `similarity: cosine`; filter fields (`type`, `criticality`, `environment`, `success`)
- **Auto-detect dimension mismatch:** on "Create Indexes", read existing vector index definition; if `numDimensions` ≠ current provider dims → drop and recreate; poll until status `READY`.

---

## 6. Core Queries (to be implemented)

1. **Service blast radius (upstream impact)** – `$graphLookup` on `dependencies` from a compromised service, `connectFromField: source`, `connectToField: target`, `maxDepth` configurable (default 3), `depthField: hops`.
2. **Service reach (downstream lateral movement)** – reverse of above; highlight reached `DATABASE`/`STORAGE` nodes joined to `data_stores` (sensitive data exposure).
3. **Application-level blast radius** – `$graphLookup` on `app_dependencies` for a coarser, faster view.
4. **Identity compromise** – user → roles → applications/services → `$graphLookup` across dependencies.
5. **CVE compromise** – vulnerability → affected servers → hosted services → `$graphLookup`.
6. **Network spread** – `$graphLookup` on `networks.adjacentNetworkIds`.
6a. **Cross-domain blast radius (all relationship types)** – `$graphLookup` on `graph_edges` from any node ID, with optional `restrictSearchWithMatch: { relType: { $in: [...] } }` so the user can include/exclude relationship types; returns `{ nodes, links }` for D3.
7. **Blast radius score** – aggregate impacted nodes by hop, type, criticality, data classification, cross-app count → weighted score.
8. **Atlas Search** – keyword / autocomplete / faceted search across assets, services, CVEs.
9. **Vector Search** – semantic search (e.g. "suspicious login from new country to payments DB").
10. **Hybrid Search** – `$rankFusion` combining `$search` + `$vectorSearch` pipelines with tunable weights.

**Constraints to handle:**
- `$graphLookup` has a 100 MB memory limit – use `maxDepth`, `restrictSearchWithMatch` (e.g. by type/protocol), and cap result size.
- Target cluster is **Atlas 9.0**, which supports `$rankFusion`, `$vectorSearch`, and Atlas Search natively. Test Connection still reports the server version and confirms it is Atlas (not local) as a safety check.
- Search / Vector Search indexes are created through the driver (`createSearchIndex`) against the Atlas cluster; index builds are asynchronous, so poll until `READY`.

---

## 7. Application Architecture

```
MonicaPOC/
├── server/                 # Express + TypeScript
│   ├── src/
│   │   ├── index.ts
│   │   ├── config/         # in-memory connection/session config
│   │   ├── db/             # MongoClient lifecycle
│   │   ├── embeddings/     # provider abstraction (voyage via ai.mongodb.com, openai)
│   │   ├── seed/           # CSV parser, assets, security collections
│   │   ├── indexes/        # regular, search, vector index builders
│   │   ├── routes/         # setup, search, graph APIs
│   │   └── queries/        # aggregation pipelines
├── client/                 # React + TypeScript (Vite)
│   ├── src/
│   │   ├── pages/Setup.tsx
│   │   ├── pages/Search.tsx
│   │   ├── components/
│   │   │   ├── graph/      # D3 force-directed graph (ForceGraph, Legend, Tooltip)
│   │   │   └── ...         # result tables, facets
│   │   └── api/            # typed API client
├── data/dependency-info_1_masked.csv
└── README.md
```

### 7.1 API endpoints (planned)

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/setup/test-connection` | Ping Atlas, check server version, validate embedding API key with a test embedding |
| POST | `/api/setup/seed-database` | Load CSV **subset** (`topApps`, `maxEdges`, `includeIsolated`) → `applications`, `services`, `dependencies`, `app_dependencies`, `graph_edges`; create 30 `assets` with embeddings |
| POST | `/api/setup/seed-collections` | Generate 9 security collections and append their relationships to `graph_edges` |
| POST | `/api/setup/create-indexes` | Build regular, Atlas Search, Vector Search indexes (with dimension-mismatch handling) |
| POST | `/api/setup/generate-event-embeddings` | Embed `login_events` with selected provider/model |
| GET | `/api/setup/status` | Progress / collection counts / index status |
| GET | `/api/search/text` | Atlas Search (+ facets, autocomplete) |
| GET | `/api/search/vector` | Vector Search |
| GET | `/api/search/hybrid` | `$rankFusion` |
| GET | `/api/graph/blast-radius` | `$graphLookup` by entity type (service, app, user, CVE, network), depth, direction, `relTypes[]`; returns `{ nodes, links, stats, pipeline }` |
| GET | `/api/graph/neighbors` | 1-hop expansion of a node (all relationship types) for click-to-expand in D3 |

Long-running steps report progress (polling `/status` or Server-Sent Events).

---

## 8. UI Plan

### 8.1 Setup page
- **MongoDB URI** (password-masked input with show/hide toggle)
- **Database Name**
- **Embedding Provider** selector: VoyageAI (default, `voyage-4` via `ai.mongodb.com`) | OpenAI
- **Embedding API Key** (password-masked) – Atlas Model API key for VoyageAI
- **Advanced (collapsible):** CSV subset size (`topApps`, `maxEdges`, include isolated services), embedding dimensions
- Buttons (enabled sequentially, each with status/progress indicator):
  1. Test / Establish Connections & API Keys
  2. Seed Database (CSV subset graph + 30 assets with embeddings)
  3. Seed Collections (9 security collections)
  4. Create Indexes (regular + Atlas Search + Vector Search)
  5. Generate Event Embeddings
- Status panel: collection counts, CSV subset stats (apps / services / edges loaded vs. total), index build status, cluster version (expect 9.0, Atlas).

### 8.2 Search page
- Search bar with mode toggle: **Text | Vector | Hybrid**; hybrid weight slider.
- Facet filters: type, protocol, criticality, environment.
- Results list (entity type badge, score, key fields).
- **"Show Blast Radius"** action on any result → opens graph view:
  - **D3.js force-directed graph** (see 8.3).
  - Controls: direction (upstream / downstream / both), max depth, relationship-type and node-type filters, protocol filter.
  - Summary panel: impacted apps/services/databases/users/data stores per hop, cross-app edges, `_NA_` external dependencies, blast radius score.
  - "Show query" panel displaying the executed aggregation pipeline (demo transparency).

### 8.3 D3.js Force-Directed Graph

- Built with `d3-force`, `d3-zoom`, `d3-drag`, `d3-selection` inside a React component (`useRef` + `useEffect`; React owns the data, D3 owns the SVG).
- **All nodes:** applications, services, databases, messaging, storage, external (`_NA_`), assets, users, roles, devices, servers, networks, vulnerabilities, data stores, alerts.
- **All relationship types** from `graph_edges` (Section 3.1.1) are drawn – not just parent → child:
  - Each `relType` has a distinct color and line style (solid / dashed / dotted); directed arrowheads show flow.
  - Optional link labels (relationship type / protocol) on hover or toggle.
  - Multiple edges between the same pair are drawn as curved arcs so they don't overlap.
- **Node encoding:** color/shape by node type, size by criticality or degree, ring/opacity by hop distance from the compromised node; compromised node pinned at the center and highlighted.
- **Forces:** `forceLink` (distance varies by `relType`), `forceManyBody`, `forceCollide`, `forceCenter`; optional radial force by hop count to produce "blast rings".
- **Interaction:** zoom/pan, drag to pin/unpin, hover tooltip (node attributes, edge protocol), click to select and show details, double-click to expand 1-hop neighbors (`/api/graph/neighbors`).
- **Legend with toggles** for every node type and relationship type – toggling hides/shows elements without re-querying.
- **Performance:** SVG for the initial subset; server caps nodes returned (e.g. 1,500) and returns a `truncated` flag; switch to canvas rendering if larger graphs are needed after scaling the CSV load.

---

## 9. Security Considerations

- MongoDB URI and API keys entered in the UI are held **in server memory only** for the session – never written to disk, logs, or the database, never returned to the client.
- Password-type inputs; mask secrets in any error messages.
- Validate/sanitize all query parameters (depth limits, allowed entity types, allowed collection names) – no user-supplied pipeline stages.
- Use TLS (`mongodb+srv://`) and `certifi`-equivalent CA handling if needed.
- Bind Express to localhost by default; CORS restricted to the client origin.
- Synthetic data only – the masked CSV contains no real names.

---

## 10. Phased Delivery

| Phase | Scope | Deliverable |
|---|---|---|
| 0 | Confirm requirements & open questions (Section 13) | Signed-off plan |
| 1 | Project scaffolding (client + server, TS config, lint) | Running skeleton |
| 2 | Setup page + Test Connection (Atlas 9.0 ping/version check, `voyage-4` key validation via `ai.mongodb.com`) | Working connection flow |
| 3 | CSV **subset** ingestion & graph model (`applications`, `services`, `dependencies`, `app_dependencies`, `graph_edges`) + 30 `assets` with embeddings | Seed Database button |
| 4 | Synthetic generator for 9 security collections, linked to graph IDs and written to `graph_edges` | Seed Collections button |
| 5 | Index creation (regular, Search, Vector with dimension-mismatch recreate) | Create Indexes button |
| 6 | Login event embeddings | Generate Event Embeddings button |
| 7 | Search APIs: text, vector, hybrid (`$rankFusion`) + Search page UI | Search page |
| 8 | Blast radius APIs (`$graphLookup` variants, scoring) + **D3.js force-directed graph** with all relationship types | Blast radius view |
| 9 | Demo scenarios, polish, README, run script | Demo-ready POC |
| 10 | Tune subset → scale to larger subset / full CSV; re-check query and rendering performance | Scaled dataset |

---

## 11. Demo Scenarios

1. **Compromised high-fan-in service** – pick the most-depended-on `N-*` service; show upstream impact across apps by hop.
2. **Compromised identity** – suspicious login (found via vector search on `login_events`) → user → roles → services → downstream databases with PII/PCI.
3. **Critical CVE** – search "remote code execution in messaging broker" (hybrid) → affected servers → Kafka/JMS services → consumers impacted.
4. **External dependency risk** – show services reaching `_NA_` (unmanaged) targets.
5. **Provider switch** – switch VoyageAI ↔ OpenAI, recreate indexes automatically, re-run semantic search.
6. **Full relationship view** – from a compromised user, show in D3 every relationship type touched (roles, devices, logins, servers, networks, services, data stores, alerts) and toggle types on/off in the legend.

## 12. Success Criteria

- End-to-end setup flow completes from a blank Atlas 9.0 database.
- Blast radius query (depth 3) on the initial subset returns in < 1 s; re-validated (< 2 s) when scaling toward the full ~57k-edge graph.
- D3 graph renders all node and relationship types for the subset and stays interactive (smooth zoom/drag).
- `voyage-4` embeddings are generated via `ai.mongodb.com` and used by vector and hybrid search.
- Text, vector, and hybrid searches return relevant results for demo queries.
- Switching embedding provider correctly rebuilds vector indexes.
- No secrets persisted or logged.

---

## 13. Open Questions / Assumptions

**Resolved:**
- ~~CSV load scope~~ → initial **subset** (configurable), scale later.
- ~~MongoDB version~~ → **Atlas 9.0, cloud**.
- ~~VoyageAI model / endpoint~~ → **`voyage-4`** via **`ai.mongodb.com`**.
- ~~Visualization library~~ → **D3.js force-directed graph**, all relationship types.

**Still open:**
1. Confirm interpretation of `FlowDirection` (`to` = source calls dependent; `from` = dependent calls source).
2. Atlas cluster tier (affects Search/Vector index count limits and index build time). Atlas Cluster is 9.0
3. `voyage-4` output dimension – keep default 1024 or use 256/512/2048? OpenAI model if used as fallback. Default to 1024 dimensions
4. Default subset size – are `topApps = 15` / `maxEdges = 5,000` reasonable, or should specific applications be included? That's resonable default size
5. Should the 30 "assets" map to top-connected applications, top-connected services, or a mix? Mix
6. Any BNY-specific terminology (e.g. MNE naming, business units, data classifications) to use in synthetic data. Make some terminolgy.
7. Hosting: local laptop demo only, or deployed (affects auth/secret handling)? Local demo
