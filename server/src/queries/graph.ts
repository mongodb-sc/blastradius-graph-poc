import type { Document } from 'mongodb';
import { MAX_GRAPH_NODES } from '../config.js';
import { C, NODE_COLLECTION, REL_TYPES, type NodeKind, type RelType } from '../model.js';
import type { Session } from '../session.js';
import { CLASSIFICATION_WEIGHT, CRITICALITY_WEIGHT } from '../terminology.js';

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
  relType: RelType;
  protocol?: string;
  hop?: number;
  attrs?: Record<string, unknown>;
}

interface EdgeDoc {
  from: string;
  to: string;
  relType: RelType;
  protocol?: string;
  hop?: number;
  attrs?: Record<string, unknown>;
}

function summarize(doc: Document): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc)) {
    if (k === 'embedding' || k === 'key') continue;
    if (Array.isArray(v) && v.length > 8) out[k] = [...v.slice(0, 8), `… +${v.length - 8} more`];
    else out[k] = v;
  }
  return out;
}

function describe(kind: NodeKind, d: Document | undefined, id: string): Pick<GraphNode, 'label' | 'subtype' | 'criticality'> {
  if (!d) return { label: id, subtype: kind.toUpperCase() };
  switch (kind) {
    case 'app':
      return { label: d.name, subtype: 'APPLICATION', criticality: d.criticality };
    case 'svc':
      return { label: d.displayName, subtype: d.isExternal ? 'EXTERNAL' : d.type };
    case 'user':
      return { label: d.displayName, subtype: d.type };
    case 'role':
      return { label: d.name, subtype: d.privilegeLevel };
    case 'dev':
      return { label: d.hostname, subtype: d.deviceType };
    case 'srv':
      return { label: d.hostname, subtype: d.role, criticality: d.criticality };
    case 'net':
      return { label: d.name, subtype: d.zone };
    case 'cve':
      return { label: d._id, subtype: d.severity };
    case 'ds':
      return { label: d.name, subtype: d.classification };
    case 'alert':
      return { label: d.title, subtype: d.severity };
    case 'asset':
      return { label: d.name, subtype: d.assetType, criticality: d.criticality };
  }
}

async function hydrate(s: Session, ids: string[], hops: Map<string, number>): Promise<GraphNode[]> {
  const byKind = new Map<NodeKind, string[]>();
  for (const id of ids) {
    const [kind, raw] = id.split(/:(.+)/) as [NodeKind, string];
    if (!byKind.has(kind)) byKind.set(kind, []);
    byKind.get(kind)!.push(raw);
  }
  const docs = new Map<string, Document>();
  await Promise.all(
    [...byKind].map(async ([kind, rawIds]) => {
      const found = await s.db
        .collection<{ _id: string } & Document>(NODE_COLLECTION[kind])
        .find({ _id: { $in: rawIds } }, { projection: { embedding: 0, description: 0, narrative: 0 } })
        .toArray();
      for (const d of found) docs.set(`${kind}:${String(d._id)}`, d);
    }),
  );
  return ids.map((id) => {
    const kind = id.split(':')[0] as NodeKind;
    const d = docs.get(id);
    return { id, kind, hop: hops.get(id) ?? null, ...describe(kind, d, id), attrs: d ? summarize(d) : {} };
  });
}

function bfs(start: string, edges: EdgeDoc[], direction: Direction): Map<string, number> {
  const adj = new Map<string, string[]>();
  const link = (a: string, b: string) => {
    if (!adj.has(a)) adj.set(a, []);
    adj.get(a)!.push(b);
  };
  for (const e of edges) {
    if (direction !== 'upstream') link(e.from, e.to);
    if (direction !== 'downstream') link(e.to, e.from);
  }
  const dist = new Map<string, number>([[start, 0]]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const nxt of adj.get(cur) ?? []) {
      if (!dist.has(nxt)) {
        dist.set(nxt, dist.get(cur)! + 1);
        queue.push(nxt);
      }
    }
  }
  return dist;
}

function score(nodes: GraphNode[]): { score: number; rating: string } {
  let raw = 0;
  for (const n of nodes) {
    if (!n.hop) continue;
    const a = n.attrs;
    let w = 1;
    switch (n.kind) {
      case 'app':
        w = 5;
        break;
      case 'svc':
        w = n.subtype === 'DATABASE' || n.subtype === 'STORAGE' ? 3 : n.subtype === 'MESSAGING' ? 2 : 1;
        break;
      case 'ds':
        w = 4 + (CLASSIFICATION_WEIGHT[String(a.classification)] ?? 0);
        break;
      case 'user':
        w = a.privileged ? 3 : 1;
        break;
      case 'cve':
        w = Number(a.cvss ?? 5) / 2;
        break;
      case 'srv':
      case 'net':
      case 'role':
        w = 2;
        break;
      case 'asset':
        w = 3;
        break;
    }
    raw += (w * (CRITICALITY_WEIGHT[n.criticality ?? ''] ?? 1)) / n.hop;
  }
  const value = Math.round(100 * (1 - Math.exp(-raw / 250)));
  return { score: value, rating: value >= 75 ? 'Critical' : value >= 50 ? 'High' : value >= 25 ? 'Medium' : 'Low' };
}

function stats(start: string, nodes: GraphNode[], links: GraphLink[]) {
  const byKind: Record<string, number> = {};
  const bySubtype: Record<string, number> = {};
  const byHop: Record<string, number> = {};
  const byRelType: Record<string, number> = {};
  const apps = new Set<string>();
  for (const n of nodes) {
    if (n.id === start) continue;
    byKind[n.kind] = (byKind[n.kind] ?? 0) + 1;
    bySubtype[`${n.kind}:${n.subtype}`] = (bySubtype[`${n.kind}:${n.subtype}`] ?? 0) + 1;
    if (n.hop !== null) byHop[n.hop] = (byHop[n.hop] ?? 0) + 1;
    if (n.kind === 'app') apps.add(n.id.slice(4));
    if (typeof n.attrs.appId === 'string') apps.add(n.attrs.appId);
  }
  for (const l of links) byRelType[l.relType] = (byRelType[l.relType] ?? 0) + 1;
  return {
    impactedNodes: nodes.length - 1,
    links: links.length,
    byKind,
    bySubtype,
    byHop,
    byRelType,
    impactedApplications: apps.size,
    crossAppLinks: links.filter((l) => l.attrs?.crossApp).length,
    externalDependencies: nodes.filter((n) => n.kind === 'svc' && n.subtype === 'EXTERNAL').length,
    sensitiveDataStores: nodes.filter((n) => n.kind === 'ds' && ['Highly Confidential', 'Restricted (MNPI)'].includes(n.subtype)).length,
    privilegedUsers: nodes.filter((n) => n.kind === 'user' && n.attrs.privileged).length,
    criticalVulnerabilities: nodes.filter((n) => n.kind === 'cve' && n.subtype === 'Critical').length,
    ...score(nodes),
  };
}

export async function blastRadius(s: Session, nodeId: string, direction: Direction, depth: number, relTypes: RelType[]) {
  const connect =
    direction === 'downstream'
      ? { connectFromField: 'to', connectToField: 'from' }
      : direction === 'upstream'
        ? { connectFromField: 'from', connectToField: 'to' }
        : { connectFromField: 'nodes', connectToField: 'nodes' };
  const restrict = relTypes.length < REL_TYPES.length ? { restrictSearchWithMatch: { relType: { $in: relTypes } } } : {};
  const pipeline: Document[] = [
    { $documents: [{ start: nodeId }] },
    {
      $graphLookup: {
        from: C.graphEdges,
        startWith: '$start',
        ...connect,
        as: 'edges',
        maxDepth: depth - 1,
        depthField: 'hop',
        ...restrict,
      },
    },
    { $project: { _id: 0, edges: { from: 1, to: 1, relType: 1, protocol: 1, hop: 1, attrs: 1 } } },
  ];
  const started = Date.now();
  const [res] = await s.db.aggregate<{ edges: EdgeDoc[] }>(pipeline).toArray();
  const queryMs = Date.now() - started;
  const edges = res?.edges ?? [];

  const dist = bfs(nodeId, edges, direction);
  const ordered = [...dist.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id);
  const truncated = ordered.length > MAX_GRAPH_NODES;
  const keep = new Set(ordered.slice(0, MAX_GRAPH_NODES));
  const links: GraphLink[] = edges
    .filter((e) => keep.has(e.from) && keep.has(e.to))
    .map((e) => ({ source: e.from, target: e.to, relType: e.relType, protocol: e.protocol, hop: e.hop, attrs: e.attrs }));
  const nodes = await hydrate(s, [...keep], dist);

  return { start: nodeId, direction, depth, relTypes, nodes, links, truncated, totalReached: ordered.length, queryMs, stats: stats(nodeId, nodes, links), pipeline };
}

export async function neighbors(s: Session, nodeId: string, relTypes: RelType[]) {
  const filter: Document = { nodes: nodeId };
  if (relTypes.length < REL_TYPES.length) filter.relType = { $in: relTypes };
  const edges = await s.db
    .collection<EdgeDoc>(C.graphEdges)
    .find(filter, { projection: { _id: 0, from: 1, to: 1, relType: 1, protocol: 1, attrs: 1 } })
    .limit(300)
    .toArray();
  const ids = new Set<string>([nodeId]);
  for (const e of edges) {
    ids.add(e.from);
    ids.add(e.to);
  }
  const nodes = await hydrate(s, [...ids], new Map());
  const links: GraphLink[] = edges.map((e) => ({ source: e.from, target: e.to, relType: e.relType, protocol: e.protocol, attrs: e.attrs }));
  return { nodeId, nodes, links };
}

export async function nodeDetails(s: Session, nodeId: string) {
  const [kind, raw] = nodeId.split(/:(.+)/) as [NodeKind, string];
  const doc = await s.db.collection<{ _id: string } & Document>(NODE_COLLECTION[kind]).findOne({ _id: raw }, { projection: { embedding: 0 } });
  return { nodeId, kind, doc };
}
