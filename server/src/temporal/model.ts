import type { NodeKind, RelType } from '../model.js';

export const T = {
  nodes: 'temporal_graph_nodes',
  edges: 'temporal_graph_edges',
  runs: 'observation_runs',
  changes: 'dependency_changes',
} as const;

export interface TemporalNode {
  _id: string;
  kind: NodeKind;
  label: string;
  subtype: string;
  criticality?: string;
  attrs: Record<string, unknown>;
}

export interface TemporalEdge {
  _id: string;
  logicalId: string;
  from: string;
  to: string;
  nodes: [string, string];
  relType: RelType;
  protocol?: string;
  hop?: number;
  validFrom: Date;
  validTo: Date | null;
  observedAt: Date;
  observationRunId: string;
  sourceSystem: string;
  changeReference: string;
  confidence: number;
  attrs: Record<string, unknown>;
}

export const CHECKPOINTS = [
  { id: 'baseline', label: 'Baseline', at: '2026-10-01T12:00:00.000Z', note: 'Known-good payment device topology' },
  { id: 'expansion', label: 'Dependency expansion', at: '2026-10-08T12:00:00.000Z', note: 'New vendor route and settlement dependencies appear' },
  { id: 'incident', label: 'Incident', at: '2026-10-15T12:00:00.000Z', note: 'Suspicious access expands the potential blast radius' },
  { id: 'remediation', label: 'Remediation', at: '2026-10-22T12:00:00.000Z', note: 'Risky vendor path removed and workload isolated' },
  { id: 'current', label: 'Current', at: '2026-11-01T12:00:00.000Z', note: 'Post-remediation operating state' },
] as const;
