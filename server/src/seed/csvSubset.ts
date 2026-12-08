import fs from 'node:fs';
import { parse } from 'csv-parse/sync';
import { CSV_PATH } from '../config.js';
import { edge, type GraphEdge } from '../model.js';
import { hashString, pickBy } from '../rng.js';
import {
  APP_DOMAINS,
  APP_SUFFIXES,
  BU_SLUG,
  BUSINESS_UNITS,
  CRITICALITY_LABEL,
  DATA_CLASSIFICATIONS,
  SERVICE_NOUNS,
  SERVICE_SUFFIXES,
} from '../terminology.js';

const NA = '_NA_';

interface CsvRow {
  Mne: string;
  ServiceName: string;
  ServiceType: string;
  DependentServiceName: string;
  DependentMne: string;
  DependentServiceType: string;
  Protocol: string;
  FlowDirection: string;
  SourcedFrom: string;
}

export interface SubsetOptions {
  topApps: number;
  maxEdges: number;
  includeIsolated: boolean;
}

export interface AppDoc {
  _id: string;
  key: string;
  name: string;
  businessUnit: string;
  domain: string;
  criticality: string;
  criticalityLabel: string;
  dataClassification: string;
  environment: string;
  inSubset: boolean;
  serviceCount: number;
  databaseCount: number;
  messagingCount: number;
  protocols: string[];
  upstreamApps: number;
  downstreamApps: number;
  description: string;
  owner?: string;
  ownerUserId?: string;
  embedding?: number[];
}

export interface SvcDoc {
  _id: string;
  key: string;
  displayName: string;
  appId: string | null;
  appName: string | null;
  type: string;
  isExternal: boolean;
  environment: string;
  protocols: string[];
  engine: string | null;
  inbound: number;
  outbound: number;
  description: string;
}

export interface DependencyDoc {
  source: string;
  target: string;
  sourceApp: string | null;
  targetApp: string | null;
  sourceType: string;
  targetType: string;
  protocol: string;
  originalDirection: string;
  crossApp: boolean;
  sourcedFrom: string;
}

export interface AppDependencyDoc {
  source: string;
  target: string;
  edgeCount: number;
  protocols: string[];
}

export interface SubsetResult {
  applications: AppDoc[];
  services: SvcDoc[];
  dependencies: DependencyDoc[];
  appDependencies: AppDependencyDoc[];
  graphEdges: GraphEdge[];
  stats: {
    csvRows: number;
    csvApps: number;
    selectedApps: string[];
    rowsSelected: number;
    applications: number;
    services: number;
    dependencies: number;
    appDependencies: number;
    graphEdges: number;
  };
}

interface NodeAcc {
  id: string;
  appId: string | null;
  type: string;
  protocols: Set<string>;
  inbound: number;
  outbound: number;
}

const appOf = (mne: string): string | null => (mne && mne !== NA ? mne : null);

function engineFor(type: string, protocols: Set<string>, id: string): string | null {
  if (type === 'DATABASE') {
    if (protocols.has('Mongo DB')) return 'MongoDB 7.0';
    if (protocols.has('ADODOTNET')) return 'Microsoft SQL Server 2019';
    return pickBy(id, ['Oracle 19c', 'Oracle 19c', 'IBM Db2 11.5', 'PostgreSQL 15']);
  }
  if (type === 'MESSAGING') {
    if (protocols.has('Kafka')) return 'Apache Kafka 3.6';
    return pickBy(id, ['IBM MQ 9.3', 'IBM MQ 9.3', 'Apache ActiveMQ 5.18']);
  }
  if (type === 'STORAGE') return 'Amazon S3';
  return null;
}

function serviceDisplayName(n: NodeAcc, app: AppDoc | undefined, engine: string | null): string {
  const slug = app ? BU_SLUG[app.businessUnit] : 'ext';
  const noun = pickBy(n.id, SERVICE_NOUNS);
  const short = n.id.slice(-4);
  switch (n.type) {
    case 'DATABASE':
      return `${slug}_${noun}_db_${short}`;
    case 'MESSAGING':
      return engine?.startsWith('Apache Kafka') ? `${slug}.${noun}.events.${short}` : `${slug.toUpperCase()}.${noun.toUpperCase()}.QUEUE.${short}`;
    case 'STORAGE':
      return `${slug}-${noun}-archive-${short}`;
    case 'OTHER':
      return `ext-${noun}-feed-${short}`;
    default:
      return `${slug}-${noun}-${pickBy(n.id, SERVICE_SUFFIXES)}-${short}`;
  }
}

function buildApp(id: string, inSubset: boolean): AppDoc {
  const bu = pickBy(id, BUSINESS_UNITS);
  const domain = pickBy(id, APP_DOMAINS[bu], 'd');
  const h = hashString(id + 'crit') % 100;
  const criticality = inSubset
    ? h < 30 ? 'Tier 0' : h < 70 ? 'Tier 1' : 'Tier 2'
    : h < 20 ? 'Tier 1' : h < 60 ? 'Tier 2' : 'Tier 3';
  const cls = ['Treasury Services', 'Markets & Trading', 'Clearance & Collateral'].includes(bu)
    ? pickBy(id, ['Highly Confidential', 'Restricted (MNPI)', 'Confidential'], 'c')
    : pickBy(id, DATA_CLASSIFICATIONS.slice(1), 'c');
  return {
    _id: id,
    key: id,
    name: `${domain} ${pickBy(id, APP_SUFFIXES, 's')}`,
    businessUnit: bu,
    domain,
    criticality,
    criticalityLabel: CRITICALITY_LABEL[criticality],
    dataClassification: cls,
    environment: 'PROD',
    inSubset,
    serviceCount: 0,
    databaseCount: 0,
    messagingCount: 0,
    protocols: [],
    upstreamApps: 0,
    downstreamApps: 0,
    description: '',
  };
}

export function loadCsvSubset(opts: SubsetOptions): SubsetResult {
  const rows = parse(fs.readFileSync(CSV_PATH), { columns: true, skip_empty_lines: true, trim: true, bom: true }) as CsvRow[];
  const depRows = rows.filter((r) => r.DependentServiceName);

  // Rank applications by cross-app connectivity, then by total rows.
  const score = new Map<string, { cross: number; total: number }>();
  for (const r of depRows) {
    const s = score.get(r.Mne) ?? { cross: 0, total: 0 };
    s.total++;
    if (appOf(r.DependentMne) && r.DependentMne !== r.Mne) s.cross++;
    score.set(r.Mne, s);
  }
  const selected = [...score.entries()]
    .sort((a, b) => b[1].cross - a[1].cross || b[1].total - a[1].total || a[0].localeCompare(b[0]))
    .slice(0, opts.topApps)
    .map(([id]) => id);
  const selectedSet = new Set(selected);

  // Take an even share per app (cross-app and data-tier rows first), then fill up to maxEdges.
  const priority = (r: CsvRow) =>
    appOf(r.DependentMne) && r.DependentMne !== r.Mne ? 0 : r.DependentServiceType !== 'SERVICE' ? 1 : 2;
  const byApp = new Map<string, CsvRow[]>();
  for (const r of depRows) {
    if (!selectedSet.has(r.Mne)) continue;
    const list = byApp.get(r.Mne) ?? [];
    list.push(r);
    byApp.set(r.Mne, list);
  }
  const quota = Math.max(1, Math.floor(opts.maxEdges / Math.max(1, selected.length)));
  const chosen: CsvRow[] = [];
  const leftovers: CsvRow[] = [];
  for (const id of selected) {
    const list = [...(byApp.get(id) ?? [])].sort((a, b) => priority(a) - priority(b));
    chosen.push(...list.slice(0, quota));
    leftovers.push(...list.slice(quota));
  }
  leftovers.sort((a, b) => priority(a) - priority(b));
  for (const r of leftovers) {
    if (chosen.length >= opts.maxEdges) break;
    chosen.push(r);
  }
  const subsetRows = chosen.slice(0, opts.maxEdges);

  const nodes = new Map<string, NodeAcc>();
  const touch = (id: string, appId: string | null, type: string): NodeAcc => {
    let n = nodes.get(id);
    if (!n) {
      n = { id, appId, type: type || 'OTHER', protocols: new Set(), inbound: 0, outbound: 0 };
      nodes.set(id, n);
    } else if (!n.appId && appId) {
      n.appId = appId;
    }
    return n;
  };

  const dependencies: DependencyDoc[] = [];
  const seen = new Set<string>();
  for (const r of subsetRows) {
    const src = { id: r.ServiceName, app: appOf(r.Mne), type: r.ServiceType || 'SERVICE' };
    const dst = { id: r.DependentServiceName, app: appOf(r.DependentMne), type: r.DependentServiceType || 'OTHER' };
    const [caller, callee] = r.FlowDirection === 'from' ? [dst, src] : [src, dst];
    if (caller.id === callee.id) continue;
    const protocol = r.Protocol || 'UNKNOWN';
    const k = `${caller.id}|${callee.id}|${protocol}`;
    if (seen.has(k)) continue;
    seen.add(k);

    const a = touch(caller.id, caller.app, caller.type);
    const b = touch(callee.id, callee.app, callee.type);
    a.outbound++;
    b.inbound++;
    a.protocols.add(protocol);
    b.protocols.add(protocol);
    dependencies.push({
      source: caller.id,
      target: callee.id,
      sourceApp: caller.app,
      targetApp: callee.app,
      sourceType: caller.type,
      targetType: callee.type,
      protocol,
      originalDirection: r.FlowDirection,
      crossApp: !!caller.app && !!callee.app && caller.app !== callee.app,
      sourcedFrom: r.SourcedFrom,
    });
  }

  if (opts.includeIsolated) {
    for (const r of rows) {
      if (!r.DependentServiceName && selectedSet.has(r.Mne)) touch(r.ServiceName, appOf(r.Mne), r.ServiceType || 'SERVICE');
    }
  }

  // Applications referenced by the subset.
  const apps = new Map<string, AppDoc>();
  for (const id of selected) apps.set(id, buildApp(id, true));
  for (const n of nodes.values()) if (n.appId && !apps.has(n.appId)) apps.set(n.appId, buildApp(n.appId, false));

  // App-level aggregation.
  const appDeps = new Map<string, AppDependencyDoc>();
  const upstream = new Map<string, Set<string>>();
  const downstream = new Map<string, Set<string>>();
  for (const d of dependencies) {
    if (!d.crossApp || !d.sourceApp || !d.targetApp) continue;
    const k = `${d.sourceApp}|${d.targetApp}`;
    const ad = appDeps.get(k) ?? { source: d.sourceApp, target: d.targetApp, edgeCount: 0, protocols: [] };
    ad.edgeCount++;
    if (!ad.protocols.includes(d.protocol)) ad.protocols.push(d.protocol);
    appDeps.set(k, ad);
    if (!downstream.has(d.sourceApp)) downstream.set(d.sourceApp, new Set());
    if (!upstream.has(d.targetApp)) upstream.set(d.targetApp, new Set());
    downstream.get(d.sourceApp)!.add(d.targetApp);
    upstream.get(d.targetApp)!.add(d.sourceApp);
  }

  const services: SvcDoc[] = [];
  for (const n of nodes.values()) {
    const app = n.appId ? apps.get(n.appId) : undefined;
    const engine = engineFor(n.type, n.protocols, n.id);
    if (app) {
      app.serviceCount++;
      if (n.type === 'DATABASE') app.databaseCount++;
      if (n.type === 'MESSAGING') app.messagingCount++;
      for (const p of n.protocols) if (!app.protocols.includes(p)) app.protocols.push(p);
    }
    const displayName = serviceDisplayName(n, app, engine);
    const envRoll = hashString(n.id + 'env') % 100;
    const protocols = [...n.protocols];
    const typeLabel = n.type === 'SERVICE' ? 'service' : n.type.toLowerCase();
    const what = `${engine ? `${engine} ` : ''}${typeLabel}`;
    services.push({
      _id: n.id,
      key: n.id,
      displayName,
      appId: n.appId,
      appName: app?.name ?? null,
      type: n.type,
      isExternal: !n.appId,
      environment: envRoll < 85 ? 'PROD' : envRoll < 95 ? 'UAT' : 'DR',
      protocols,
      engine,
      inbound: n.inbound,
      outbound: n.outbound,
      description:
        `${displayName} (${n.id}) is ${/^[aeiou]/i.test(what) ? 'an' : 'a'} ${what} ` +
        (app ? `owned by application ${app.name} (${app._id}) in ${app.businessUnit}. ` : 'with no owning application (external / unmanaged dependency). ') +
        `It communicates over ${protocols.join(', ') || 'unknown protocols'}, is called by ${n.inbound} and calls ${n.outbound} other components.`,
    });
  }

  for (const app of apps.values()) {
    app.upstreamApps = upstream.get(app._id)?.size ?? 0;
    app.downstreamApps = downstream.get(app._id)?.size ?? 0;
    app.description =
      `${app.name} (${app._id}) is a ${app.criticality} ${app.criticalityLabel.toLowerCase()} ${app.domain.toLowerCase()} application ` +
      `in the ${app.businessUnit} business unit handling ${app.dataClassification} data. ` +
      `It runs ${app.serviceCount} components including ${app.databaseCount} databases and ${app.messagingCount} messaging endpoints, ` +
      `communicating via ${app.protocols.join(', ') || 'no observed protocols'}. ` +
      `It depends on ${app.downstreamApps} downstream applications and is called by ${app.upstreamApps} upstream applications.`;
  }

  const graphEdges: GraphEdge[] = [];
  for (const d of dependencies) {
    const external = !d.targetApp;
    const rel =
      d.targetType === 'DATABASE' || d.targetType === 'STORAGE'
        ? 'READS_WRITES'
        : d.targetType === 'MESSAGING'
          ? 'PUBLISHES_TO'
          : d.targetType === 'OTHER' || external
            ? 'USES_EXTERNAL'
            : 'CALLS';
    graphEdges.push(edge('svc', d.source, 'svc', d.target, rel, 'csv', { protocol: d.protocol, attrs: { crossApp: d.crossApp } }));
  }
  for (const s of services) if (s.appId) graphEdges.push(edge('svc', s._id, 'app', s.appId, 'BELONGS_TO', 'csv'));
  for (const ad of appDeps.values()) {
    graphEdges.push(edge('app', ad.source, 'app', ad.target, 'DEPENDS_ON', 'csv', { attrs: { edgeCount: ad.edgeCount, protocols: ad.protocols } }));
  }

  return {
    applications: [...apps.values()],
    services,
    dependencies,
    appDependencies: [...appDeps.values()],
    graphEdges,
    stats: {
      csvRows: rows.length,
      csvApps: score.size,
      selectedApps: selected,
      rowsSelected: subsetRows.length,
      applications: apps.size,
      services: services.length,
      dependencies: dependencies.length,
      appDependencies: appDeps.size,
      graphEdges: graphEdges.length,
    },
  };
}
