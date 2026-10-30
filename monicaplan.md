# Monica Graph POC Implementation Plan

This plan is based on the POC notes in `Shared POC planner -Monica Graph use case.md` and the masked dependency data in `dependency-info_1_masked.csv`.

## Key findings

- 57,237 CSV rows
- 54,481 usable dependency relationships
- Approximately 17,824 graph entities
- 2,756 rows represent services with no dependency details
- Direction is expressed using `to` and `from`; it must be normalized before graph traversal.
- Main entity types: service, database, messaging, storage, and other.
- Main protocols: HTTP, JDBC, JMS, Kafka, custom, RMI, WCF, MongoDB, and S3.
- Masked identifiers have little semantic meaning. Vector search will require synthetic descriptions and business metadata; embedding values such as `N-34462833c1` alone would not produce a convincing demo.
- The nine security collections shown in the reference UI are from a broader security example and do not naturally correspond to this dependency CSV. The BNY version should retain the setup experience but use a service-dependency domain model.

## Proposed POC outcome

A user can search for an application or service, select a starting node, and answer:

- What breaks if this service becomes unavailable?
- Which applications, databases, queues, and storage systems are downstream?
- What upstream services depend on it?
- What are the shortest dependency paths?
- How does the impact change at one, two, or three hops?
- Which affected systems are critical, regulated, or externally owned?

The results should combine a graph visualization, impact summary, path evidence, and searchable affected-asset table.

## Recommended data model

Use four primary MongoDB collections:

1. `entities`

   Services, applications, databases, queues, and storage systems. Each entity receives a stable composite ID derived from MNE, service name, and service type.

2. `dependencies`

   Normalized directed edges containing source, target, protocol, original direction, and data source.

3. `imports`

   Import status, validation results, row counts, errors, and seed-run history.

4. `scenarios`

   Saved blast-radius queries and optional demo narratives.

Enrich entities with clearly labeled synthetic fields absent from the CSV:

- Business service and owner
- Criticality and resilience tier
- Environment and region
- Data classification
- Regulatory relevance
- Recovery objective
- Synthetic description and keywords

Do not force the data into unrelated users, credentials, devices, or login-event collections unless BNY confirms those are part of the desired story.

## Search and graph design

- `$graphLookup` for upstream and downstream traversal
- Regular indexes for identifiers, types, protocols, and edge endpoints
- Atlas Search for exact, partial, and fuzzy service discovery
- Voyage AI embeddings generated from meaningful synthetic descriptions
- Vector Search for questions such as “payment services using messaging and customer data”
- Hybrid search using lexical and vector results with rank fusion
- Provider/index dimension validation during setup
- Configurable hop limit, direction, entity type, protocol, and criticality filters

Atlas version, cluster tier, and support for the desired rank-fusion stage should be confirmed before implementation.

## User experience

### Setup page

Follow the reference UI with a guarded sequence:

1. Enter Atlas URI and database name.
2. Enter Voyage AI credentials.
3. Test both connections.
4. Choose seed mode:
   - Curated 30-asset demo
   - Full masked CSV import
5. Validate and normalize the data.
6. Seed entities and dependencies.
7. Create regular, Atlas Search, and Vector Search indexes.
8. Generate embeddings.
9. Display completion status and record counts.

OpenAI can remain an optional provider, but Voyage AI should be the primary BNY demo path.

### Blast Radius Explorer

- Unified search bar with lexical, semantic, and hybrid modes
- Selected starting entity and metadata
- Upstream/downstream/both direction selector
- One-to-five-hop control
- Protocol, type, owner, criticality, and environment filters
- Interactive dependency graph
- Impact totals grouped by type and criticality
- Ranked affected-entity table
- Expandable dependency-path evidence
- “Why this matched” explanation for hybrid results
- Save or reset scenario

## Delivery phases

1. **Confirm the BNY scenario**

   Agree on the meaning of blast radius, traversal direction, maximum depth, and presentation criteria.

2. **Define the data contract**

   Document field semantics, normalize `to`/`from`, define entity identity, handle `_NA_`, and decide how isolated services appear.

3. **Design synthetic enrichment**

   Create believable but clearly synthetic descriptions, criticality, owners, environments, and business context.

4. **Design Atlas storage and indexes**

   Finalize collections, validation rules, graph indexes, Search mappings, Vector Search dimensions, and rank-fusion compatibility.

5. **Define traversal and impact scoring**

   Establish upstream/downstream algorithms, cycle handling, deduplication, path limits, and a transparent blast-radius score.

6. **Design the application screens**

   Produce detailed Setup and Explorer wireframes, loading/error states, graph interactions, and results presentation.

7. **Prepare the demo narrative**

   Select three scenarios: direct outage, multi-hop dependency failure, and semantic discovery followed by blast-radius analysis.

8. **Validate acceptance criteria**

   Confirm data counts, traversal correctness, search relevance, response time, explainability, repeatable setup, and secure credential handling.

## Confirmed implementation decisions

- `Mne` is an application identifier.
- A `to` record represents an application or service dependency on the named dependent service, including application-to-database dependencies. The ingestion process will retain the original direction and also store normalized `sourceEntityId` and `targetEntityId` fields.
- The demo will use a curated synthetic subgraph rather than all 54,481 valid CSV relationships.
- Blast-radius traversal will default to three hops and allow one through five hops. Five hops is the safety cap for the demo to limit graph explosion, response time, and visual noise.
- Synthetic metadata may extend the supplied fields with standard operational and audit fields. These include `createdAt`, `updatedAt`, `observedAt`, `firstSeenAt`, `lastSeenAt`, `lastAccessedAt`, rolling access counts, environment, region, owner, criticality, resilience tier, data classification, monitoring status, change reference, and source provenance.
- The demo will show reachability, criticality, and dependency distance as separate factors and as a combined explainable impact score.
- The first POC will use Voyage AI only for embeddings.
- The backend target is MongoDB Atlas M30, MongoDB 9.0.4, on Azure in one region with electable nodes.

## Build scope for the one-hour demo

The first implementation should prioritize a complete demo path over broad platform functionality:

1. Configure and test Atlas and Voyage connections without exposing secrets to the browser.
2. Seed a curated, structurally representative synthetic dependency graph.
3. Create regular, Atlas Search, and Vector Search indexes where supported.
4. Search for a starting service using lexical, semantic, or hybrid search.
5. Traverse upstream, downstream, or both directions for one through five hops.
6. Show an interactive graph, affected-system summary, evidence paths, and explainable impact scores.
7. Record scenario execution and timestamps for auditability.

Features outside that path, including authentication, multi-tenancy, production deployment automation, and ingestion of the complete CSV, are follow-on work.
