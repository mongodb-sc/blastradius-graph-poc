# Monica Enterprise Blast Radius POC

A focused MongoDB Atlas demonstration for exploring the upstream and downstream impact of enterprise service failures.

## Included in the first build

- Curated graph containing 30 entities and 46 directed dependencies
- Local demo mode that works before Atlas is configured
- Atlas setup workflow and idempotent data seeding
- Regular, Atlas Search, and Vector Search index creation
- Voyage AI document embeddings using `voyage-3-lite`
- Lexical, semantic, and hybrid search with rank fusion
- One-to-five-hop upstream, downstream, or bidirectional blast-radius traversal
- Atlas `$graphLookup` execution when connected
- Explainable impact scoring based on proximity, criticality, and activity
- Timestamped scenario audit records

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:5173`. The Explorer works immediately with curated local data. The API runs on `http://localhost:8787`.

To run the production build locally:

```bash
npm run build
npm start
```

Then open `http://localhost:8787`.

## Atlas and Voyage configuration

Configuration can be entered on the Setup screen. For repeatable local use, copy `.env.example` to `.env` and provide:

- `MONGODB_URI`
- `MONGODB_DATABASE`
- `VOYAGE_API_KEY`
- `VOYAGE_MODEL`
- `VOYAGE_DIMENSIONS`

Credentials are used only by the Express server. They are not stored in browser storage or returned by the API.

Run the Setup operations in this order:

1. Test connections.
2. Seed the curated graph.
3. Create indexes.
4. Generate embeddings.

Atlas Search indexes can take a few minutes to become queryable after creation. Until they are ready, the Explorer returns curated fallback results.

## Important POC boundaries

This is a demonstration, not a production deployment. Authentication, authorization, secret management, rate limiting, multi-tenancy, complete CSV ingestion, and deployment automation remain follow-on work.
