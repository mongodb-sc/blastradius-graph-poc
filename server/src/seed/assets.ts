import { pickBy, pad } from '../rng.js';
import type { AppDoc, SvcDoc } from './csvSubset.js';

export interface AssetDoc {
  _id: string;
  key: string;
  name: string;
  assetType: string;
  refNodeId: string;
  refId: string;
  refCollection: 'applications' | 'services';
  appId: string | null;
  appName: string | null;
  businessUnit: string;
  environment: string;
  criticality: string;
  ownerTeam: string;
  tags: string[];
  description: string;
  embedding?: number[];
}

const ASSET_TYPE: Record<string, string> = {
  SERVICE: 'Microservice',
  DATABASE: 'Database',
  MESSAGING: 'Message Broker',
  STORAGE: 'Object Storage',
  OTHER: 'External Integration',
};

const TAG_POOL = ['internet-facing', 'pci-scope', 'sox-relevant', 'real-time', 'batch', 'client-facing', 'mnpi', 'dr-tier-1', 'legacy', 'cloud-native'];

function tagsFor(id: string, base: string[]): string[] {
  const extra = [pickBy(id, TAG_POOL, 't1'), pickBy(id, TAG_POOL, 't2')];
  return [...new Set([...base, ...extra])];
}

/** 30 assets: a mix of the most-connected applications (15) and services (15) in the loaded subset. */
export function buildAssets(apps: AppDoc[], services: SvcDoc[]): AssetDoc[] {
  const appById = new Map(apps.map((a) => [a._id, a]));
  const topApps = apps
    .filter((a) => a.inSubset)
    .sort((a, b) => b.upstreamApps + b.downstreamApps + b.serviceCount - (a.upstreamApps + a.downstreamApps + a.serviceCount))
    .slice(0, 15);

  const internal = services.filter((s) => !s.isExternal).sort((a, b) => b.inbound + b.outbound - (a.inbound + a.outbound));
  const byType = (t: string, n: number) => internal.filter((s) => s.type === t).slice(0, n);
  const picked = [...byType('DATABASE', 4), ...byType('MESSAGING', 3), ...byType('STORAGE', 1)];
  const pickedIds = new Set(picked.map((s) => s._id));
  for (const s of internal) {
    if (picked.length >= 15) break;
    if (s.type === 'SERVICE' && !pickedIds.has(s._id)) {
      picked.push(s);
      pickedIds.add(s._id);
    }
  }

  const assets: AssetDoc[] = [];
  for (const a of topApps) {
    const tags = tagsFor(a._id, [a.businessUnit.toLowerCase().replace(/[^a-z]+/g, '-'), 'application']);
    assets.push({
      _id: `AS-${pad(assets.length + 1, 3)}`,
      key: `AS-${pad(assets.length + 1, 3)}`,
      name: a.name,
      assetType: 'Application',
      refNodeId: `app:${a._id}`,
      refId: a._id,
      refCollection: 'applications',
      appId: a._id,
      appName: a.name,
      businessUnit: a.businessUnit,
      environment: a.environment,
      criticality: a.criticality,
      ownerTeam: `${a.businessUnit} – ${a.domain} Team`,
      tags,
      description: `${a.description} Tags: ${tags.join(', ')}.`,
    });
  }
  for (const s of picked) {
    const app = s.appId ? appById.get(s.appId) : undefined;
    const tags = tagsFor(s._id, [ASSET_TYPE[s.type].toLowerCase().replace(/\s+/g, '-'), ...s.protocols.map((p) => p.toLowerCase())]);
    assets.push({
      _id: `AS-${pad(assets.length + 1, 3)}`,
      key: `AS-${pad(assets.length + 1, 3)}`,
      name: s.displayName,
      assetType: ASSET_TYPE[s.type] ?? 'Component',
      refNodeId: `svc:${s._id}`,
      refId: s._id,
      refCollection: 'services',
      appId: s.appId,
      appName: s.appName,
      businessUnit: app?.businessUnit ?? 'External',
      environment: s.environment,
      criticality: app?.criticality ?? 'Tier 3',
      ownerTeam: app ? `${app.businessUnit} – ${app.domain} Team` : 'Unassigned',
      tags,
      description: `${s.description}${app ? ` Supports the ${app.dataClassification} workloads of ${app.name}.` : ''} Tags: ${tags.join(', ')}.`,
    });
  }
  return assets;
}
