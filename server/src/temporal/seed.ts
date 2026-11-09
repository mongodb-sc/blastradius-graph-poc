import type { Db, Document } from 'mongodb';
import type { NodeKind, RelType } from '../model.js';
import { CHECKPOINTS, T, type TemporalEdge, type TemporalNode } from './model.js';

const at = (id: (typeof CHECKPOINTS)[number]['id']) => new Date(CHECKPOINTS.find((c) => c.id === id)!.at);

const nodes: TemporalNode[] = [
  { _id: 'dev:DEV-NY-PAY-1042', kind: 'dev', label: 'DEV-NY-PAY-1042', subtype: 'Workstation', criticality: 'Tier 1', attrs: { location: 'New York', owner: 'Payments Operations', os: 'Windows 11', status: 'Monitored' } },
  { _id: 'user:U-PAY-ANALYST', kind: 'user', label: 'Payment Operations Analyst', subtype: 'EMPLOYEE', attrs: { privileged: false, businessUnit: 'Payments' } },
  { _id: 'role:R-PAY-OPS', kind: 'role', label: 'Payment Operations', subtype: 'ELEVATED', attrs: { privilegeLevel: 'Elevated' } },
  { _id: 'net:NET-NY-CORP', kind: 'net', label: 'NY Corporate Network', subtype: 'CORPORATE', attrs: { zone: 'Corporate', cidr: '10.42.0.0/16' } },
  { _id: 'net:NET-PAY-PROD', kind: 'net', label: 'Payments Production Zone', subtype: 'PROD', criticality: 'Tier 0', attrs: { zone: 'Restricted', cidr: '10.80.0.0/20' } },
  { _id: 'net:NET-VENDOR', kind: 'net', label: 'Vendor Integration Zone', subtype: 'EXTERNAL', attrs: { zone: 'Third Party' } },
  { _id: 'srv:SRV-PAY-API-01', kind: 'srv', label: 'pay-api-01', subtype: 'APPLICATION', criticality: 'Tier 0', attrs: { region: 'eastus', environment: 'PROD' } },
  { _id: 'srv:SRV-SETTLE-01', kind: 'srv', label: 'settlement-01', subtype: 'APPLICATION', criticality: 'Tier 1', attrs: { region: 'eastus', environment: 'PROD' } },
  { _id: 'app:APP-PAYMENTS', kind: 'app', label: 'Payments Engine', subtype: 'APPLICATION', criticality: 'Tier 0', attrs: { owner: 'Transaction Banking', environment: 'PROD' } },
  { _id: 'app:APP-SETTLEMENT', kind: 'app', label: 'Settlement Gateway', subtype: 'APPLICATION', criticality: 'Tier 1', attrs: { owner: 'Treasury Services', environment: 'PROD' } },
  { _id: 'svc:SVC-PAY-API', kind: 'svc', label: 'Payment API', subtype: 'SERVICE', criticality: 'Tier 0', attrs: { protocol: 'HTTPS', environment: 'PROD' } },
  { _id: 'svc:SVC-SETTLEMENT', kind: 'svc', label: 'Settlement Adapter', subtype: 'SERVICE', criticality: 'Tier 1', attrs: { protocol: 'Kafka', environment: 'PROD' } },
  { _id: 'svc:SVC-VENDOR-FX', kind: 'svc', label: 'External FX Provider', subtype: 'EXTERNAL', attrs: { vendor: 'Synthetic FX Network' } },
  { _id: 'svc:DB-PAYMENTS', kind: 'svc', label: 'Payments Ledger', subtype: 'DATABASE', criticality: 'Tier 0', attrs: { engine: 'MongoDB', classification: 'Restricted (MNPI)' } },
  { _id: 'svc:MSG-PAYMENTS', kind: 'svc', label: 'Payment Events', subtype: 'MESSAGING', criticality: 'Tier 1', attrs: { engine: 'Kafka' } },
  { _id: 'ds:DS-CUSTOMER-PAY', kind: 'ds', label: 'Customer Payment Records', subtype: 'Restricted (MNPI)', criticality: 'Tier 0', attrs: { classification: 'Restricted (MNPI)', retention: '7 years' } },
  { _id: 'cve:CVE-2026-1042', kind: 'cve', label: 'CVE-2026-1042', subtype: 'Critical', attrs: { cvss: 9.4, state: 'Detected' } },
  { _id: 'alert:ALT-1042', kind: 'alert', label: 'Suspicious device route', subtype: 'High', attrs: { severity: 'High', detector: 'Network Analytics' } },
];

type EdgeInput = [string, string, RelType, string, string, string | null, string?];
const edgeInputs: EdgeInput[] = [
  ['user:U-PAY-ANALYST', 'dev:DEV-NY-PAY-1042', 'USES_DEVICE', 'identity-device', 'baseline', null],
  ['user:U-PAY-ANALYST', 'role:R-PAY-OPS', 'HAS_ROLE', 'identity-role', 'baseline', null],
  ['role:R-PAY-OPS', 'app:APP-PAYMENTS', 'GRANTS_ACCESS', 'role-access', 'baseline', null],
  ['dev:DEV-NY-PAY-1042', 'net:NET-NY-CORP', 'IN_NETWORK', 'device-network', 'baseline', null],
  ['net:NET-NY-CORP', 'net:NET-PAY-PROD', 'ROUTES_TO', 'corp-prod-route', 'baseline', 'remediation', 'TLS'],
  ['svc:SVC-PAY-API', 'srv:SRV-PAY-API-01', 'HOSTED_ON', 'pay-host', 'baseline', null],
  ['srv:SRV-PAY-API-01', 'net:NET-PAY-PROD', 'IN_NETWORK', 'pay-network', 'baseline', null],
  ['svc:SVC-PAY-API', 'app:APP-PAYMENTS', 'BELONGS_TO', 'pay-app', 'baseline', null],
  ['svc:SVC-PAY-API', 'svc:DB-PAYMENTS', 'READS_WRITES', 'pay-ledger', 'baseline', null, 'JDBC'],
  ['svc:SVC-PAY-API', 'svc:MSG-PAYMENTS', 'PUBLISHES_TO', 'pay-events', 'baseline', null, 'Kafka'],
  ['svc:DB-PAYMENTS', 'ds:DS-CUSTOMER-PAY', 'STORES', 'ledger-data', 'baseline', null],
  ['net:NET-PAY-PROD', 'net:NET-VENDOR', 'ROUTES_TO', 'vendor-route', 'expansion', 'remediation', 'TLS'],
  ['svc:SVC-PAY-API', 'svc:SVC-SETTLEMENT', 'CALLS', 'pay-settlement', 'expansion', null, 'HTTPS'],
  ['svc:SVC-SETTLEMENT', 'app:APP-SETTLEMENT', 'BELONGS_TO', 'settle-app', 'expansion', null],
  ['svc:SVC-SETTLEMENT', 'srv:SRV-SETTLE-01', 'HOSTED_ON', 'settle-host', 'expansion', null],
  ['srv:SRV-SETTLE-01', 'net:NET-PAY-PROD', 'IN_NETWORK', 'settle-network', 'expansion', null],
  ['svc:SVC-SETTLEMENT', 'svc:SVC-VENDOR-FX', 'USES_EXTERNAL', 'settle-vendor', 'expansion', 'remediation', 'HTTPS'],
  ['cve:CVE-2026-1042', 'srv:SRV-PAY-API-01', 'AFFECTS', 'cve-pay-server', 'incident', 'remediation'],
  ['alert:ALT-1042', 'dev:DEV-NY-PAY-1042', 'ALERT_ON', 'alert-device', 'incident', null],
  ['alert:ALT-1042', 'cve:CVE-2026-1042', 'ALERT_ON', 'alert-cve', 'incident', 'remediation'],
  ['dev:DEV-NY-PAY-1042', 'net:NET-PAY-PROD', 'IN_NETWORK', 'isolated-device-route', 'remediation', null],
];

function temporalEdges(): TemporalEdge[] {
  return edgeInputs.map(([from, to, relType, logicalId, start, end, protocol], i) => ({
    _id: `${logicalId}:v1`, logicalId, from, to, nodes: [from, to], relType, protocol,
    validFrom: at(start as (typeof CHECKPOINTS)[number]['id']),
    validTo: end ? at(end as (typeof CHECKPOINTS)[number]['id']) : null,
    observedAt: at(start as (typeof CHECKPOINTS)[number]['id']),
    observationRunId: `RUN-${String(i + 1).padStart(3, '0')}`,
    sourceSystem: i < 11 ? 'CMDB' : i < 17 ? 'Service Mapping' : 'Security Telemetry',
    changeReference: start === 'baseline' ? 'INITIAL-BASELINE' : `${String(start).toUpperCase()}-${String(i + 1).padStart(3, '0')}`,
    confidence: i < 11 ? 0.99 : 0.94,
    attrs: { auditStatus: 'Observed', crossApp: from.includes('SETTLEMENT') !== to.includes('SETTLEMENT') },
  }));
}

export async function seedTemporalDemo(db: Db) {
  const edgeDocs = temporalEdges();
  await Promise.all([T.nodes, T.edges, T.runs, T.changes].map((name) => db.collection(name).deleteMany({})));
  await db.collection<TemporalNode>(T.nodes).insertMany(nodes);
  await db.collection<TemporalEdge>(T.edges).insertMany(edgeDocs);
  await db.collection<{ _id: string } & Document>(T.runs).insertMany(CHECKPOINTS.map((c, i) => ({ _id: `RUN-CHECKPOINT-${i + 1}`, ...c, observedAt: new Date(c.at), deviceId: 'DEV-NY-PAY-1042', sourceSystem: i === 2 ? 'Security Telemetry' : 'Enterprise Discovery', status: 'COMPLETE' })));
  await db.collection(T.changes).insertMany(edgeDocs.filter((e) => e.validFrom > at('baseline') || e.validTo).map((e) => ({ edgeId: e.logicalId, from: e.from, to: e.to, relType: e.relType, detectedAt: e.validTo ?? e.validFrom, operation: e.validTo ? 'REMOVED' : 'ADDED', observationRunId: e.observationRunId, changeReference: e.changeReference })));
  await Promise.all([
    db.collection(T.nodes).createIndex({ kind: 1, _id: 1 }, { name: 'kind_id' }),
    db.collection(T.edges).createIndex({ from: 1, validFrom: 1, validTo: 1 }, { name: 'from_validity' }),
    db.collection(T.edges).createIndex({ to: 1, validFrom: 1, validTo: 1 }, { name: 'to_validity' }),
    db.collection(T.edges).createIndex({ nodes: 1, validFrom: 1, validTo: 1 }, { name: 'nodes_validity' }),
    db.collection(T.edges).createIndex({ relType: 1, validFrom: 1, validTo: 1 }, { name: 'relationship_validity' }),
    db.collection(T.edges).createIndex({ observationRunId: 1 }, { name: 'observation_run' }),
    db.collection(T.runs).createIndex({ deviceId: 1, observedAt: 1 }, { name: 'device_timeline' }),
    db.collection(T.changes).createIndex({ detectedAt: 1, edgeId: 1 }, { name: 'change_timeline' }),
  ]);
  return { nodes: nodes.length, edges: edgeDocs.length, checkpoints: CHECKPOINTS.length, indexes: 8 };
}
