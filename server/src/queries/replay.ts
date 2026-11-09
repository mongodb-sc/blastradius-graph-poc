import type { Document } from 'mongodb';
import { MAX_GRAPH_NODES } from '../config.js';
import type { Direction, GraphLink, GraphNode } from './graph.js';
import type { Session } from '../session.js';
import { CHECKPOINTS, T, type TemporalEdge, type TemporalNode } from '../temporal/model.js';

function validAt(asOf: Date): Document {
  return { validFrom: { $lte: asOf }, $or: [{ validTo: null }, { validTo: { $gt: asOf } }] };
}

function bfs(start: string, edges: TemporalEdge[], direction: Direction) {
  const adj = new Map<string, string[]>();
  const add = (a: string, b: string) => adj.set(a, [...(adj.get(a) ?? []), b]);
  for (const e of edges) {
    if (direction !== 'upstream') add(e.from, e.to);
    if (direction !== 'downstream') add(e.to, e.from);
  }
  const hops = new Map<string, number>([[start, 0]]);
  const queue = [start];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const next of adj.get(cur) ?? []) if (!hops.has(next)) { hops.set(next, hops.get(cur)! + 1); queue.push(next); }
  }
  return hops;
}

export async function replayGraph(s: Session, nodeId: string, asOf: Date, direction: Direction, depth: number) {
  const connect = direction === 'downstream'
    ? { connectFromField: 'to', connectToField: 'from' }
    : direction === 'upstream'
      ? { connectFromField: 'from', connectToField: 'to' }
      : { connectFromField: 'nodes', connectToField: 'nodes' };
  const pipeline: Document[] = [
    { $documents: [{ start: nodeId }] },
    { $graphLookup: { from: T.edges, startWith: '$start', ...connect, as: 'edges', maxDepth: depth - 1, depthField: 'hop', restrictSearchWithMatch: validAt(asOf) } },
    { $project: { _id: 0, edges: 1 } },
  ];
  const started = Date.now();
  const [result] = await s.db.aggregate<{ edges: TemporalEdge[] }>(pipeline).toArray();
  const queryMs = Date.now() - started;
  const edges = result?.edges ?? [];
  const hops = bfs(nodeId, edges, direction);
  const ordered = [...hops].sort((a, b) => a[1] - b[1]);
  const truncated = ordered.length > MAX_GRAPH_NODES;
  const keep = new Set(ordered.slice(0, MAX_GRAPH_NODES).map(([id]) => id));
  const nodeDocs = await s.db.collection<TemporalNode>(T.nodes).find({ _id: { $in: [...keep] } }).toArray();
  const byId = new Map(nodeDocs.map((n) => [n._id, n]));
  const nodes: GraphNode[] = [...keep].map((id) => {
    const n = byId.get(id);
    return n ? { id, kind: n.kind, label: n.label, subtype: n.subtype, criticality: n.criticality, hop: hops.get(id) ?? null, attrs: n.attrs } : { id, kind: id.split(':')[0] as GraphNode['kind'], label: id, subtype: 'UNKNOWN', hop: hops.get(id) ?? null, attrs: {} };
  });
  const activeEdges = edges.filter((e) => keep.has(e.from) && keep.has(e.to));
  const links: GraphLink[] = activeEdges.map((e) => ({ source: e.from, target: e.to, relType: e.relType, protocol: e.protocol, hop: e.hop, attrs: { ...e.attrs, logicalId: e.logicalId, validFrom: e.validFrom, validTo: e.validTo, sourceSystem: e.sourceSystem, confidence: e.confidence, changeReference: e.changeReference } }));
  const byKind: Record<string, number> = {};
  for (const n of nodes) if (n.id !== nodeId) byKind[n.kind] = (byKind[n.kind] ?? 0) + 1;
  return { start: nodeId, asOf: asOf.toISOString(), direction, depth, nodes, links, evidence: activeEdges, truncated, totalReached: ordered.length, queryMs, pipeline, stats: { impactedNodes: Math.max(0, nodes.length - 1), links: links.length, applications: byKind.app ?? 0, services: byKind.svc ?? 0, infrastructure: (byKind.srv ?? 0) + (byKind.net ?? 0), identities: (byKind.user ?? 0) + (byKind.role ?? 0), riskSignals: (byKind.cve ?? 0) + (byKind.alert ?? 0) } };
}

export async function compareReplay(s: Session, nodeId: string, from: Date, to: Date, direction: Direction, depth: number) {
  const [before, after] = await Promise.all([replayGraph(s, nodeId, from, direction, depth), replayGraph(s, nodeId, to, direction, depth)]);
  const key = (e: { logicalId: string }) => e.logicalId;
  const a = new Map(before.evidence.map((e) => [key(e), e]));
  const b = new Map(after.evidence.map((e) => [key(e), e]));
  const added = [...b.values()].filter((e) => !a.has(key(e)));
  const removed = [...a.values()].filter((e) => !b.has(key(e)));
  const unchanged = [...b.values()].filter((e) => a.has(key(e)));
  return { from: before.asOf, to: after.asOf, added, removed, unchanged: unchanged.length, nodeGrowth: after.stats.impactedNodes - before.stats.impactedNodes, edgeGrowth: after.stats.links - before.stats.links, before: before.stats, after: after.stats };
}

export const replayCheckpoints = CHECKPOINTS;
