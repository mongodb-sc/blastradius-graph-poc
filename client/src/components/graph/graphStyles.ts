import * as d3 from 'd3';
import type { GraphNode } from '../../api/client';

export interface NodeCategory {
  key: string;
  label: string;
  color: string;
  symbol: d3.SymbolType;
}

export const NODE_CATEGORIES: NodeCategory[] = [
  { key: 'app', label: 'Application', color: '#3b82f6', symbol: d3.symbolSquare },
  { key: 'svc:SERVICE', label: 'Service', color: '#22d3ee', symbol: d3.symbolCircle },
  { key: 'svc:DATABASE', label: 'Database', color: '#ef4444', symbol: d3.symbolCircle },
  { key: 'svc:MESSAGING', label: 'Messaging', color: '#f97316', symbol: d3.symbolCircle },
  { key: 'svc:STORAGE', label: 'Storage', color: '#a16207', symbol: d3.symbolCircle },
  { key: 'svc:OTHER', label: 'Other component', color: '#94a3b8', symbol: d3.symbolCircle },
  { key: 'svc:EXTERNAL', label: 'External (_NA_)', color: '#64748b', symbol: d3.symbolCircle },
  { key: 'asset', label: 'Asset', color: '#fdba74', symbol: d3.symbolStar },
  { key: 'user', label: 'User', color: '#22c55e', symbol: d3.symbolStar },
  { key: 'role', label: 'Role', color: '#bef264', symbol: d3.symbolWye },
  { key: 'dev', label: 'Device', color: '#86efac', symbol: d3.symbolTriangle },
  { key: 'srv', label: 'Server', color: '#a78bfa', symbol: d3.symbolDiamond },
  { key: 'net', label: 'Network', color: '#e9d5ff', symbol: d3.symbolSquare },
  { key: 'cve', label: 'Vulnerability', color: '#f472b6', symbol: d3.symbolTriangle },
  { key: 'ds', label: 'Data store', color: '#dc2626', symbol: d3.symbolDiamond },
  { key: 'alert', label: 'Alert', color: '#fb7185', symbol: d3.symbolCross },
];

const CATEGORY_BY_KEY = new Map(NODE_CATEGORIES.map((c) => [c.key, c]));

export function categoryKey(n: Pick<GraphNode, 'kind' | 'subtype'>): string {
  if (n.kind !== 'svc') return n.kind;
  return CATEGORY_BY_KEY.has(`svc:${n.subtype}`) ? `svc:${n.subtype}` : 'svc:OTHER';
}

export function categoryOf(n: Pick<GraphNode, 'kind' | 'subtype'>): NodeCategory {
  return CATEGORY_BY_KEY.get(categoryKey(n)) ?? NODE_CATEGORIES[0];
}

export interface RelStyle {
  key: string;
  color: string;
  dash: string;
  width: number;
  distance: number;
  description: string;
}

export const REL_STYLES: RelStyle[] = [
  { key: 'CALLS', color: '#60a5fa', dash: '', width: 1.4, distance: 60, description: 'service → service' },
  { key: 'READS_WRITES', color: '#f87171', dash: '', width: 1.8, distance: 55, description: 'service → database / storage' },
  { key: 'PUBLISHES_TO', color: '#fb923c', dash: '6 3', width: 1.6, distance: 55, description: 'service → messaging' },
  { key: 'USES_EXTERNAL', color: '#94a3b8', dash: '2 3', width: 1.2, distance: 60, description: 'service → external / other' },
  { key: 'BELONGS_TO', color: '#93c5fd', dash: '1 3', width: 1, distance: 70, description: 'service → application' },
  { key: 'DEPENDS_ON', color: '#2563eb', dash: '', width: 2.6, distance: 120, description: 'application → application' },
  { key: 'HOSTED_ON', color: '#c084fc', dash: '4 2', width: 1.2, distance: 45, description: 'service → server' },
  { key: 'IN_NETWORK', color: '#ddd6fe', dash: '1 2', width: 1, distance: 90, description: 'server / device → network' },
  { key: 'ROUTES_TO', color: '#2dd4bf', dash: '8 4', width: 2, distance: 140, description: 'network → network' },
  { key: 'HAS_ROLE', color: '#4ade80', dash: '', width: 1.6, distance: 55, description: 'user → role' },
  { key: 'GRANTS_ACCESS', color: '#a3e635', dash: '5 3', width: 1.6, distance: 70, description: 'role → application / service' },
  { key: 'OWNS', color: '#34d399', dash: '3 3', width: 1.2, distance: 80, description: 'user → application' },
  { key: 'USES_DEVICE', color: '#86efac', dash: '1 2', width: 1, distance: 40, description: 'user → device' },
  { key: 'LOGGED_INTO', color: '#facc15', dash: '', width: 1.6, distance: 80, description: 'user → server' },
  { key: 'AFFECTS', color: '#f472b6', dash: '', width: 2.4, distance: 60, description: 'vulnerability → server / service' },
  { key: 'STORES', color: '#b91c1c', dash: '6 2', width: 2, distance: 40, description: 'database → data store' },
  { key: 'ALERT_ON', color: '#fb7185', dash: '2 2', width: 1.4, distance: 50, description: 'alert → user / server / service / CVE' },
  { key: 'REPRESENTS', color: '#fdba74', dash: '1 3', width: 1.2, distance: 40, description: 'asset → application / service' },
];

export const REL_BY_KEY = new Map(REL_STYLES.map((r) => [r.key, r]));
export const ALL_REL_TYPES = REL_STYLES.map((r) => r.key);

export const REL_PRESETS: { key: string; label: string; relTypes: string[] }[] = [
  { key: 'all', label: 'All relationships', relTypes: ALL_REL_TYPES },
  { key: 'service', label: 'Service dependencies', relTypes: ['CALLS', 'READS_WRITES', 'PUBLISHES_TO', 'USES_EXTERNAL'] },
  { key: 'app', label: 'Application level', relTypes: ['DEPENDS_ON', 'BELONGS_TO', 'REPRESENTS'] },
  { key: 'identity', label: 'Identity & access', relTypes: ['HAS_ROLE', 'GRANTS_ACCESS', 'OWNS', 'USES_DEVICE', 'LOGGED_INTO', 'BELONGS_TO', 'READS_WRITES', 'STORES'] },
  { key: 'infra', label: 'Infrastructure & CVEs', relTypes: ['HOSTED_ON', 'IN_NETWORK', 'ROUTES_TO', 'AFFECTS', 'ALERT_ON'] },
  { key: 'data', label: 'Data exposure', relTypes: ['CALLS', 'READS_WRITES', 'STORES', 'HOSTED_ON', 'AFFECTS', 'LOGGED_INTO'] },
];

export const CRITICALITY_SIZE: Record<string, number> = { 'Tier 0': 4, 'Tier 1': 3, 'Tier 2': 2, 'Tier 3': 1 };
