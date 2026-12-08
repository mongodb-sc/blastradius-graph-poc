import type { Document } from 'mongodb';
import { C } from './model.js';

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

export interface SearchCollectionConfig {
  collection: string;
  label: string;
  searchIndex: string;
  vectorIndex?: string;
  textPaths: string[];
  autocompletePaths: string[];
  facets: string[];
  toResult: (doc: Document) => Omit<SearchResult, 'collection' | 'score'>;
}

const s = (v: unknown) => (v === null || v === undefined ? '' : String(v));

export const SEARCH_COLLECTIONS: Record<string, SearchCollectionConfig> = {
  assets: {
    collection: C.assets,
    label: 'Assets',
    searchIndex: 'assets_search',
    vectorIndex: 'assets_vector',
    textPaths: ['name', 'description', 'tags', 'assetType'],
    autocompletePaths: ['name', 'key'],
    facets: ['assetType', 'environment', 'criticality', 'businessUnit'],
    toResult: (d) => ({
      id: s(d._id),
      nodeId: `asset:${s(d._id)}`,
      title: s(d.name),
      subtitle: `${s(d.assetType)} · ${s(d.businessUnit)} · ${s(d.refId)}`,
      description: s(d.description),
      badges: [s(d.criticality), s(d.environment), ...((d.tags as string[]) ?? []).slice(0, 3)],
    }),
  },
  applications: {
    collection: C.applications,
    label: 'Applications',
    searchIndex: 'applications_search',
    vectorIndex: 'applications_vector',
    textPaths: ['name', 'description', 'businessUnit', 'domain'],
    autocompletePaths: ['name', 'key'],
    facets: ['businessUnit', 'criticality', 'dataClassification'],
    toResult: (d) => ({
      id: s(d._id),
      nodeId: `app:${s(d._id)}`,
      title: `${s(d.name)} (${s(d._id)})`,
      subtitle: `${s(d.businessUnit)} · owner ${s(d.owner) || 'n/a'}`,
      description: s(d.description),
      badges: [s(d.criticality), s(d.dataClassification), d.inSubset ? 'in subset' : 'referenced'],
    }),
  },
  services: {
    collection: C.services,
    label: 'Services',
    searchIndex: 'services_search',
    textPaths: ['displayName', 'description', 'protocols', 'type'],
    autocompletePaths: ['displayName', 'key', 'appId'],
    facets: ['type', 'protocols', 'environment'],
    toResult: (d) => ({
      id: s(d._id),
      nodeId: `svc:${s(d._id)}`,
      title: `${s(d.displayName)} (${s(d._id)})`,
      subtitle: `${s(d.type)} · ${d.appName ? `${s(d.appName)} (${s(d.appId)})` : 'external / unmanaged'}`,
      description: s(d.description),
      badges: [s(d.type), s(d.environment), ...((d.protocols as string[]) ?? [])],
    }),
  },
  vulnerabilities: {
    collection: C.vulnerabilities,
    label: 'Vulnerabilities',
    searchIndex: 'vulnerabilities_search',
    vectorIndex: 'vulnerabilities_vector',
    textPaths: ['title', 'description', 'component'],
    autocompletePaths: ['title', 'key'],
    facets: ['severity', 'component'],
    toResult: (d) => ({
      id: s(d._id),
      nodeId: `cve:${s(d._id)}`,
      title: `${s(d._id)} – ${s(d.title)}`,
      subtitle: `${s(d.component)} · CVSS ${s(d.cvss)} · ${((d.serverIds as string[]) ?? []).length} servers`,
      description: s(d.description),
      badges: [s(d.severity), d.exploitAvailable ? 'exploit available' : 'no known exploit'],
    }),
  },
  login_events: {
    collection: C.loginEvents,
    label: 'Login Events',
    searchIndex: 'login_events_search',
    vectorIndex: 'login_events_vector',
    textPaths: ['narrative', 'username', 'city', 'anomalyFlags'],
    autocompletePaths: ['username', 'serverHostname'],
    facets: ['outcome', 'authMethod', 'country', 'anomalyFlags'],
    toResult: (d) => ({
      id: s(d._id),
      nodeId: `user:${s(d.userId)}`,
      title: `${s(d.userDisplayName)} → ${s(d.serverHostname)}`,
      subtitle: `${s(d.outcome)} · ${s(d.authMethod)} · ${s(d.city)}, ${s(d.country)} · risk ${s(d.riskScore)}`,
      description: s(d.narrative),
      badges: [s(d.outcome), ...((d.anomalyFlags as string[]) ?? [])],
    }),
  },
};

export function searchIndexDefinition(cfg: SearchCollectionConfig): Document {
  const fields: Record<string, Document[]> = {};
  const add = (path: string, def: Document) => (fields[path] ??= []).push(def);
  for (const p of cfg.textPaths) add(p, { type: 'string', analyzer: 'lucene.standard' });
  for (const p of cfg.autocompletePaths) add(p, { type: 'autocomplete', tokenization: 'edgeGram', minGrams: 2, maxGrams: 15, foldDiacritics: true });
  for (const p of cfg.facets) add(p, { type: 'token' });
  return {
    mappings: {
      dynamic: false,
      fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v.length === 1 ? v[0] : v])),
    },
  };
}

export function vectorIndexDefinition(cfg: SearchCollectionConfig, dims: number): Document {
  return {
    fields: [
      { type: 'vector', path: 'embedding', numDimensions: dims, similarity: 'cosine' },
      ...cfg.facets.map((p) => ({ type: 'filter', path: p })),
    ],
  };
}
