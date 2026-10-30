export const C = {
  applications: 'applications',
  services: 'services',
  dependencies: 'dependencies',
  appDependencies: 'app_dependencies',
  graphEdges: 'graph_edges',
  assets: 'assets',
  users: 'users',
  roles: 'roles',
  devices: 'devices',
  servers: 'servers',
  networks: 'networks',
  vulnerabilities: 'vulnerabilities',
  loginEvents: 'login_events',
  alerts: 'alerts',
  dataStores: 'data_stores',
  meta: '_meta',
} as const;

export type NodeKind = 'app' | 'svc' | 'user' | 'role' | 'dev' | 'srv' | 'net' | 'cve' | 'ds' | 'alert' | 'asset';

export const NODE_COLLECTION: Record<NodeKind, string> = {
  app: C.applications,
  svc: C.services,
  user: C.users,
  role: C.roles,
  dev: C.devices,
  srv: C.servers,
  net: C.networks,
  cve: C.vulnerabilities,
  ds: C.dataStores,
  alert: C.alerts,
  asset: C.assets,
};

export const NODE_ID_RE = /^(app|svc|user|role|dev|srv|net|cve|ds|alert|asset):[A-Za-z0-9_-]{1,64}$/;

export const REL_TYPES = [
  'CALLS',
  'READS_WRITES',
  'PUBLISHES_TO',
  'USES_EXTERNAL',
  'BELONGS_TO',
  'DEPENDS_ON',
  'HOSTED_ON',
  'IN_NETWORK',
  'ROUTES_TO',
  'HAS_ROLE',
  'GRANTS_ACCESS',
  'OWNS',
  'USES_DEVICE',
  'LOGGED_INTO',
  'AFFECTS',
  'STORES',
  'ALERT_ON',
  'REPRESENTS',
] as const;

export type RelType = (typeof REL_TYPES)[number];

export interface GraphEdge {
  from: string;
  to: string;
  nodes: [string, string];
  fromType: NodeKind;
  toType: NodeKind;
  relType: RelType;
  origin: 'csv' | 'synthetic';
  protocol?: string;
  attrs?: Record<string, unknown>;
}

export function nodeId(kind: NodeKind, id: string): string {
  return `${kind}:${id}`;
}

export function edge(
  fromKind: NodeKind,
  fromId: string,
  toKind: NodeKind,
  toId: string,
  relType: RelType,
  origin: 'csv' | 'synthetic',
  extra: { protocol?: string; attrs?: Record<string, unknown> } = {},
): GraphEdge {
  const from = nodeId(fromKind, fromId);
  const to = nodeId(toKind, toId);
  return { from, to, nodes: [from, to], fromType: fromKind, toType: toKind, relType, origin, ...extra };
}
