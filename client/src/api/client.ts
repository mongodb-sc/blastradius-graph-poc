export type ProviderName = 'voyage' | 'openai';
export type JobName = 'seedDatabase' | 'seedCollections' | 'createIndexes' | 'eventEmbeddings';

export interface JobState {
  state: 'idle' | 'running' | 'done' | 'error';
  message: string;
  progress: number;
  startedAt?: string;
  finishedAt?: string;
  result?: unknown;
}

export interface ProviderInfo {
  label: string;
  model: string;
  defaultDims: number;
  allowedDims: number[];
  endpointHost: string;
}

export interface StatusResponse {
  connected: boolean;
  dbName?: string;
  serverVersion?: string;
  isAtlas?: boolean;
  embedding?: { provider: ProviderName; model: string; dims: number; endpointHost: string };
  meta?: {
    embeddingProvider?: string;
    embeddingModel?: string;
    embeddingDims?: number;
    subset?: Record<string, unknown>;
    seededDatabaseAt?: string;
    seededCollectionsAt?: string;
    indexesCreatedAt?: string;
    eventEmbeddingsAt?: string;
    counts?: Record<string, number>;
  } | null;
  counts?: Record<string, number>;
  searchIndexes?: { collection: string; name: string; type: string; status: string; queryable: boolean }[];
  searchIndexError?: string;
  jobs: Record<JobName, JobState>;
  defaults: {
    subset: { topApps: number; maxEdges: number; includeIsolated: boolean };
    subsetLimits: { topApps: { min: number; max: number }; maxEdges: { min: number; max: number } };
    providers: Record<ProviderName, ProviderInfo>;
  };
}

export interface TestConnectionResponse {
  ok: boolean;
  serverVersion: string;
  isAtlas: boolean;
  warnings: string[];
  embedding: { provider: ProviderName; model: string; dims: number; endpointHost: string };
}

export interface SearchCollectionInfo {
  key: string;
  label: string;
  facets: string[];
  vector: boolean;
}

export interface SearchResult {
  id: string;
  nodeId: string;
  collection: string;
  title: string;
  subtitle: string;
  description: string;
  badges: string[];
  score?: number;
}

export interface SearchResponse {
  results: SearchResult[];
  facets?: Record<string, { value: string; count: number }[]>;
  total?: number;
  pipeline: unknown[];
}

export type NodeKind = 'app' | 'svc' | 'user' | 'role' | 'dev' | 'srv' | 'net' | 'cve' | 'ds' | 'alert' | 'asset';
export type Direction = 'downstream' | 'upstream' | 'both';

export interface GraphNode {
  id: string;
  kind: NodeKind;
  label: string;
  subtype: string;
  hop: number | null;
  criticality?: string;
  attrs: Record<string, unknown>;
}

export interface GraphLink {
  source: string;
  target: string;
  relType: string;
  protocol?: string;
  hop?: number;
  attrs?: Record<string, unknown>;
}

export interface BlastRadiusResponse {
  start: string;
  direction: Direction;
  depth: number;
  relTypes: string[];
  nodes: GraphNode[];
  links: GraphLink[];
  truncated: boolean;
  totalReached: number;
  queryMs: number;
  pipeline: unknown[];
  stats: {
    impactedNodes: number;
    links: number;
    byKind: Record<string, number>;
    bySubtype: Record<string, number>;
    byHop: Record<string, number>;
    byRelType: Record<string, number>;
    impactedApplications: number;
    crossAppLinks: number;
    externalDependencies: number;
    sensitiveDataStores: number;
    privilegedUsers: number;
    criticalVulnerabilities: number;
    score: number;
    rating: string;
  };
}

export interface NeighborsResponse {
  nodeId: string;
  nodes: GraphNode[];
  links: GraphLink[];
}

export interface ReplayCheckpoint {
  id: string;
  label: string;
  at: string;
  note: string;
}

export interface ReplayStatus {
  connected: boolean;
  initialized: boolean;
  dbName?: string;
  serverVersion?: string;
  isAtlas?: boolean;
  counts?: { nodes: number; edges: number };
  checkpoints: ReplayCheckpoint[];
}

export interface ReplayEvidence {
  _id: string;
  logicalId: string;
  from: string;
  to: string;
  relType: string;
  protocol?: string;
  validFrom: string;
  validTo: string | null;
  observedAt: string;
  observationRunId: string;
  sourceSystem: string;
  changeReference: string;
  confidence: number;
}

export interface ReplayGraphResponse {
  start: string;
  asOf: string;
  direction: Direction;
  depth: number;
  nodes: GraphNode[];
  links: GraphLink[];
  evidence: ReplayEvidence[];
  truncated: boolean;
  totalReached: number;
  queryMs: number;
  pipeline: unknown[];
  stats: { impactedNodes: number; links: number; applications: number; services: number; infrastructure: number; identities: number; riskSignals: number };
}

export interface ReplayCompareResponse {
  from: string;
  to: string;
  added: ReplayEvidence[];
  removed: ReplayEvidence[];
  unchanged: number;
  nodeGrowth: number;
  edgeGrowth: number;
  before: ReplayGraphResponse['stats'];
  after: ReplayGraphResponse['stats'];
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `Request failed (${res.status})`);
  return body as T;
}

const post = <T>(url: string, body: unknown = {}) =>
  request<T>(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const qs = (params: Record<string, string | number | undefined>) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => [k, String(v)])).toString();

export const api = {
  status: () => request<StatusResponse>('/api/setup/status'),
  testConnection: (body: { mongoUri: string; dbName: string; provider: ProviderName; apiKey: string; dims: number }) =>
    post<TestConnectionResponse>('/api/setup/test-connection', body),
  seedDatabase: (body: { topApps: number; maxEdges: number; includeIsolated: boolean }) => post<JobState>('/api/setup/seed-database', body),
  seedCollections: () => post<JobState>('/api/setup/seed-collections'),
  createIndexes: () => post<JobState>('/api/setup/create-indexes'),
  generateEventEmbeddings: () => post<JobState>('/api/setup/generate-event-embeddings'),

  searchCollections: () => request<SearchCollectionInfo[]>('/api/search/collections'),
  search: (
    mode: 'text' | 'vector' | 'hybrid',
    p: { collection: string; q: string; filters: Record<string, string[]>; limit?: number; vectorWeight?: number },
  ) =>
    request<SearchResponse>(
      `/api/search/${mode}?${qs({
        collection: p.collection,
        q: p.q,
        filters: Object.keys(p.filters).length ? JSON.stringify(p.filters) : undefined,
        limit: p.limit,
        vectorWeight: mode === 'hybrid' ? p.vectorWeight : undefined,
      })}`,
    ),

  blastRadius: (p: { nodeId: string; direction: Direction; depth: number; relTypes: string[]; allRelTypes: number }) =>
    request<BlastRadiusResponse>(
      `/api/graph/blast-radius?${qs({
        nodeId: p.nodeId,
        direction: p.direction,
        depth: p.depth,
        relTypes: p.relTypes.length === p.allRelTypes ? undefined : p.relTypes.join(','),
      })}`,
    ),
  neighbors: (nodeId: string) => request<NeighborsResponse>(`/api/graph/neighbors?${qs({ nodeId })}`),

  replayStatus: () => request<ReplayStatus>('/api/replay/status'),
  replayConnect: (body: { mongoUri: string; dbName: string }) => post<{ ok: boolean; dbName: string; serverVersion: string; graphOnly: boolean }>('/api/replay/connect', body),
  replayInitialize: () => post<{ nodes: number; edges: number; checkpoints: number; indexes: number }>('/api/replay/initialize'),
  replayGraph: (p: { nodeId: string; asOf: string; direction: Direction; depth: number }) =>
    request<ReplayGraphResponse>(`/api/replay/graph?${qs(p)}`),
  replayCompare: (p: { nodeId: string; from: string; to: string; direction: Direction; depth: number }) =>
    request<ReplayCompareResponse>(`/api/replay/compare?${qs(p)}`),
};
