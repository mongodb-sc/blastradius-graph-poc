import { RNG_SEED } from '../config.js';
import { edge, type GraphEdge } from '../model.js';
import { chance, hashString, int, mulberry32, pad, pick, pickBy, sample, type Rng } from '../rng.js';
import {
  BU_SLUG,
  FIRST_NAMES,
  LAST_NAMES,
  OFFICE_LOCATIONS,
  SITES,
  SUSPICIOUS_LOCATIONS,
  TITLES,
} from '../terminology.js';
import type { AppDoc, SvcDoc } from './csvSubset.js';

// ---------- document shapes ----------

export interface NetworkDoc {
  _id: string;
  key: string;
  name: string;
  zone: string;
  cidr: string;
  securityLevel: string;
  adjacentNetworkIds: string[];
  description: string;
}

export interface ServerDoc {
  _id: string;
  key: string;
  hostname: string;
  role: 'app' | 'db' | 'mq';
  os: string;
  ipAddress: string;
  environment: string;
  networkId: string;
  networkName: string;
  appId: string;
  appName: string;
  businessUnit: string;
  criticality: string;
  serviceIds: string[];
  software: string[];
  internetFacing: boolean;
  patchLevel: string;
  vulnerabilityIds: string[];
}

export interface VulnerabilityDoc {
  _id: string;
  key: string;
  cveId: string;
  title: string;
  component: string;
  cvss: number;
  severity: string;
  exploitAvailable: boolean;
  attackVector: string;
  publishedDate: Date;
  serverIds: string[];
  serviceIds: string[];
  appIds: string[];
  description: string;
  embedding?: number[];
}

export interface RoleDoc {
  _id: string;
  key: string;
  name: string;
  privilegeLevel: 'read' | 'write' | 'admin' | 'break-glass';
  appIds: string[];
  serviceIds: string[];
  description: string;
}

export interface UserDoc {
  _id: string;
  key: string;
  displayName: string;
  username: string;
  email: string;
  title: string;
  department: string;
  city: string;
  country: string;
  type: 'employee' | 'contractor' | 'service_account';
  roleIds: string[];
  deviceIds: string[];
  ownedAppIds: string[];
  privileged: boolean;
  mfaEnabled: boolean;
  riskScore: number;
  status: string;
}

export interface DeviceDoc {
  _id: string;
  key: string;
  hostname: string;
  deviceType: string;
  os: string;
  userId: string;
  networkId: string;
  managed: boolean;
  compliant: boolean;
  edrInstalled: boolean;
  lastSeen: Date;
}

export interface LoginEventDoc {
  _id: string;
  key: string;
  userId: string;
  username: string;
  userDisplayName: string;
  deviceId: string | null;
  deviceHostname: string | null;
  serverId: string;
  serverHostname: string;
  appId: string;
  appName: string;
  networkName: string;
  timestamp: Date;
  outcome: 'SUCCESS' | 'FAILURE';
  success: boolean;
  authMethod: string;
  mfaUsed: boolean;
  sourceIp: string;
  country: string;
  city: string;
  anomalyFlags: string[];
  riskScore: number;
  scenario: string | null;
  narrative: string;
  embedding?: number[];
}

export interface AlertDoc {
  _id: string;
  key: string;
  title: string;
  severity: string;
  status: string;
  category: string;
  source: string;
  detectedAt: Date;
  relatedUserId: string | null;
  relatedServerId: string | null;
  relatedServiceId: string | null;
  relatedCveId: string | null;
  summary: string;
}

export interface DataStoreDoc {
  _id: string;
  key: string;
  name: string;
  serviceId: string;
  serviceName: string;
  appId: string;
  appName: string;
  engine: string | null;
  classification: string;
  dataCategories: string[];
  regulatoryScope: string[];
  recordCount: number;
  encryptedAtRest: boolean;
  description: string;
}

export interface SecurityData {
  networks: NetworkDoc[];
  servers: ServerDoc[];
  vulnerabilities: VulnerabilityDoc[];
  roles: RoleDoc[];
  users: UserDoc[];
  devices: DeviceDoc[];
  loginEvents: LoginEventDoc[];
  alerts: AlertDoc[];
  dataStores: DataStoreDoc[];
  edges: GraphEdge[];
  serviceServer: Map<string, string>;
  appOwners: Map<string, { userId: string; name: string }>;
}

// ---------- reference data ----------

const NETWORKS: Omit<NetworkDoc, 'key' | 'description'>[] = [
  { _id: 'NET-01', name: 'DMZ-EXTERNAL', zone: 'DMZ', cidr: '203.0.113.0/24', securityLevel: 'Untrusted Edge', adjacentNetworkIds: ['NET-03', 'NET-04'] },
  { _id: 'NET-02', name: 'DMZ-PARTNER', zone: 'DMZ', cidr: '198.51.100.0/24', securityLevel: 'Partner', adjacentNetworkIds: ['NET-03'] },
  { _id: 'NET-03', name: 'CORE-APP-A', zone: 'Core', cidr: '10.10.0.0/16', securityLevel: 'Internal', adjacentNetworkIds: ['NET-04', 'NET-05', 'NET-06', 'NET-07', 'NET-08'] },
  { _id: 'NET-04', name: 'CORE-APP-B', zone: 'Core', cidr: '10.11.0.0/16', securityLevel: 'Internal', adjacentNetworkIds: ['NET-03', 'NET-05', 'NET-06'] },
  { _id: 'NET-05', name: 'CORE-DATA', zone: 'Data', cidr: '10.20.0.0/16', securityLevel: 'Restricted', adjacentNetworkIds: [] },
  { _id: 'NET-06', name: 'CORE-MESSAGING', zone: 'Core', cidr: '10.30.0.0/16', securityLevel: 'Internal', adjacentNetworkIds: ['NET-03', 'NET-04'] },
  { _id: 'NET-07', name: 'PCI-CDE', zone: 'PCI', cidr: '10.40.0.0/16', securityLevel: 'Restricted (PCI)', adjacentNetworkIds: ['NET-05'] },
  { _id: 'NET-08', name: 'CLOUD-VPC-EAST', zone: 'Cloud', cidr: '10.50.0.0/16', securityLevel: 'Internal', adjacentNetworkIds: ['NET-03', 'NET-06'] },
  { _id: 'NET-09', name: 'MGMT-JUMPHOST', zone: 'Management', cidr: '10.90.0.0/24', securityLevel: 'Privileged', adjacentNetworkIds: ['NET-03', 'NET-04', 'NET-05', 'NET-06', 'NET-07'] },
  { _id: 'NET-10', name: 'USER-CAMPUS-US', zone: 'User', cidr: '10.100.0.0/16', securityLevel: 'Corporate', adjacentNetworkIds: ['NET-03', 'NET-04', 'NET-09'] },
  { _id: 'NET-11', name: 'USER-CAMPUS-APAC', zone: 'User', cidr: '10.101.0.0/16', securityLevel: 'Corporate', adjacentNetworkIds: ['NET-03', 'NET-04', 'NET-09'] },
  { _id: 'NET-12', name: 'VPN-REMOTE', zone: 'Remote', cidr: '10.200.0.0/16', securityLevel: 'Corporate', adjacentNetworkIds: ['NET-03', 'NET-09'] },
];

interface CveTemplate {
  match: string;
  component: string;
  title: string;
  cvss: number;
  exploit: boolean;
  scope: 'server' | 'service';
  vector?: 'Network' | 'Local';
}

const CVE_TEMPLATES: CveTemplate[] = [
  { match: 'Kafka', component: 'Apache Kafka', title: 'Remote code execution via unsafe deserialization in message broker connector', cvss: 9.8, exploit: true, scope: 'server' },
  { match: 'IBM MQ', component: 'IBM MQ', title: 'Authentication bypass in message queue channel listener', cvss: 8.8, exploit: false, scope: 'server' },
  { match: 'ActiveMQ', component: 'Apache ActiveMQ', title: 'OpenWire protocol remote code execution in message broker', cvss: 10, exploit: true, scope: 'server' },
  { match: 'Tomcat', component: 'Apache Tomcat', title: 'Request smuggling in HTTP connector allows session hijacking', cvss: 7.5, exploit: false, scope: 'server' },
  { match: 'Tomcat', component: 'Apache Tomcat', title: 'Partial PUT path traversal leading to remote code execution', cvss: 9.8, exploit: true, scope: 'server' },
  { match: 'Spring Boot', component: 'Spring Framework', title: 'Data binding flaw enabling remote code execution in Java web services', cvss: 9.8, exploit: true, scope: 'service' },
  { match: 'Java', component: 'Java logging library', title: 'JNDI lookup injection in logging library allows remote code execution', cvss: 10, exploit: true, scope: 'service' },
  { match: 'Java', component: 'JSON databind library', title: 'Polymorphic deserialization gadget chain in JSON processing library', cvss: 8.1, exploit: false, scope: 'service' },
  { match: 'Oracle 19c', component: 'Oracle Database', title: 'Privilege escalation in database Java VM component', cvss: 8.8, exploit: false, scope: 'server' },
  { match: 'Oracle 19c', component: 'Oracle Database', title: 'TNS listener poisoning allows interception of JDBC sessions', cvss: 7.4, exploit: false, scope: 'server' },
  { match: 'MongoDB', component: 'MongoDB Server', title: 'Out-of-bounds read in compressed wire protocol leaks heap memory', cvss: 7.5, exploit: true, scope: 'server' },
  { match: 'SQL Server', component: 'Microsoft SQL Server', title: 'Remote code execution in OLE DB provider for SQL Server', cvss: 8.8, exploit: false, scope: 'server' },
  { match: 'Db2', component: 'IBM Db2', title: 'Denial of service via crafted federated query', cvss: 6.5, exploit: false, scope: 'server' },
  { match: 'PostgreSQL', component: 'PostgreSQL', title: 'SQL injection via quoting API misuse in client library', cvss: 8.1, exploit: false, scope: 'server' },
  { match: 'IIS', component: 'Microsoft IIS', title: 'HTTP protocol stack remote code execution in web server kernel driver', cvss: 9.8, exploit: false, scope: 'server' },
  { match: '.NET', component: '.NET Framework', title: 'Deserialization of untrusted data in WCF service host', cvss: 8.1, exploit: false, scope: 'service' },
  { match: 'WebLogic', component: 'Oracle WebLogic', title: 'Unauthenticated remote code execution via T3/IIOP protocol', cvss: 9.8, exploit: true, scope: 'server' },
  { match: 'WebSphere', component: 'IBM WebSphere', title: 'XML external entity injection in administrative console', cvss: 7.1, exploit: false, scope: 'server' },
  { match: 'OpenSSH', component: 'OpenSSH', title: 'Signal handler race condition allows unauthenticated remote code execution', cvss: 8.1, exploit: true, scope: 'server' },
  { match: 'Node.js', component: 'Node.js', title: 'HTTP request smuggling via malformed chunked encoding', cvss: 6.5, exploit: false, scope: 'server' },
  { match: 'nginx', component: 'nginx', title: 'Memory corruption in HTTP/3 module', cvss: 7.7, exploit: false, scope: 'server' },
  { match: 'Windows Server', component: 'Windows Server', title: 'Remote Desktop Services pre-authentication remote code execution', cvss: 9.8, exploit: true, scope: 'server' },
  { match: 'RHEL', component: 'Linux kernel', title: 'Local privilege escalation via netfilter use-after-free', cvss: 7.8, exploit: true, scope: 'server', vector: 'Local' },
];

const BU_DATA: Record<string, string[]> = {
  'Asset Servicing': ['Positions & Holdings', 'Client PII', 'Account Balances'],
  'Clearance & Collateral': ['Trade Settlement', 'Positions & Holdings', 'MNPI'],
  'Treasury Services': ['Payment Instructions', 'Account Balances', 'Card Data (PCI)', 'Client PII'],
  'Wealth Management': ['Client PII', 'Positions & Holdings', 'Account Balances'],
  'Markets & Trading': ['MNPI', 'Trade Settlement', 'Reference Data'],
  'Corporate Trust': ['Client PII', 'Payment Instructions'],
  'Digital Assets': ['Positions & Holdings', 'Client PII'],
  'Enterprise Technology': ['Employee Data', 'Reference Data'],
  'Risk & Compliance': ['Client PII', 'MNPI', 'Employee Data'],
  'Finance & Controllership': ['General Ledger', 'Account Balances'],
};

const REG_BY_CATEGORY: Record<string, string[]> = {
  'Card Data (PCI)': ['PCI-DSS'],
  'Client PII': ['GDPR', 'GLBA'],
  'General Ledger': ['SOX'],
  'Account Balances': ['SOX', 'GLBA'],
  MNPI: ['SEC 17a-4'],
  'Trade Settlement': ['SEC 17a-4', 'DORA'],
  'Payment Instructions': ['DORA', 'FFIEC'],
};

const FLAG_TEXT: Record<string, string> = {
  impossible_travel: 'impossible travel from the previous login location',
  new_country: 'first login from this country',
  brute_force: 'repeated failed password attempts (possible brute force)',
  off_hours: 'login outside normal working hours',
  privileged_access: 'privileged account accessing restricted data tier',
  service_account_interactive: 'service account used for an interactive session',
  mfa_push_denied: 'MFA push notification denied',
  mfa_fatigue: 'MFA approved after a burst of denied pushes (possible MFA fatigue)',
  unmanaged_device: 'login from an unmanaged, non-compliant device',
};

// ---------- helpers ----------

function severityOf(cvss: number): string {
  return cvss >= 9 ? 'Critical' : cvss >= 7 ? 'High' : cvss >= 4 ? 'Medium' : 'Low';
}

function ip(rng: Rng, prefix: string): string {
  return `${prefix}.${int(rng, 1, 254)}.${int(rng, 1, 254)}`;
}

function publicIp(rng: Rng): string {
  return `${pick(rng, ['203.0.113', '198.51.100', '192.0.2'])}.${int(rng, 1, 254)}`;
}

function appSoftware(protocols: Set<string>, key: string): { os: string; software: string[] } {
  if (protocols.has('WCF') || protocols.has('ADODOTNET')) {
    const os = pickBy(key, ['Windows Server 2019', 'Windows Server 2022']);
    return { os, software: [os, 'Microsoft IIS 10', '.NET Framework 4.8'] };
  }
  const os = pickBy(key, ['RHEL 8.8', 'RHEL 9.2']);
  const stack = protocols.has('RMI')
    ? pickBy(key, [['Oracle WebLogic 14c', 'Java 11'], ['IBM WebSphere 9.0', 'Java 8']], 'rmi')
    : pickBy(key, [['Apache Tomcat 9.0', 'Java 17'], ['Spring Boot 3.2', 'Java 17'], ['Node.js 20'], ['nginx 1.24', 'Spring Boot 3.2', 'Java 17']], 'stk');
  return { os, software: [os, 'OpenSSH 8.7', ...stack] };
}

// ---------- generator ----------

export function generateSecurityData(apps: AppDoc[], services: SvcDoc[], now = new Date()): SecurityData {
  const rng = mulberry32(RNG_SEED);
  const edges: GraphEdge[] = [];
  const appById = new Map(apps.map((a) => [a._id, a]));
  const svcById = new Map(services.map((s) => [s._id, s]));
  const subsetApps = apps.filter((a) => a.inSubset);

  // Networks
  const networks: NetworkDoc[] = NETWORKS.map((n) => ({
    ...n,
    key: n._id,
    description: `${n.name} (${n.cidr}) is a ${n.securityLevel} ${n.zone} network segment that can route to ${n.adjacentNetworkIds.length} other segments.`,
  }));
  const netById = new Map(networks.map((n) => [n._id, n]));
  for (const n of networks) for (const t of n.adjacentNetworkIds) edges.push(edge('net', n._id, 'net', t, 'ROUTES_TO', 'synthetic'));

  // Servers
  const servers: ServerDoc[] = [];
  const serviceServer = new Map<string, string>();
  const svcsByApp = new Map<string, SvcDoc[]>();
  for (const s of services) {
    if (!s.appId || s.type === 'STORAGE') continue;
    const list = svcsByApp.get(s.appId) ?? [];
    list.push(s);
    svcsByApp.set(s.appId, list);
  }
  for (const [appId, list] of svcsByApp) {
    const app = appById.get(appId)!;
    const slug = BU_SLUG[app.businessUnit];
    const site = pickBy(appId, SITES);
    const buckets: ['app' | 'db' | 'mq', SvcDoc[], number, number][] = [
      ['app', list.filter((s) => s.type === 'SERVICE' || s.type === 'OTHER'), 8, 6],
      ['db', list.filter((s) => s.type === 'DATABASE'), 4, 3],
      ['mq', list.filter((s) => s.type === 'MESSAGING'), 6, 2],
    ];
    for (const [role, members, per, max] of buckets) {
      if (!members.length) continue;
      const count = Math.min(max, Math.max(1, Math.ceil(members.length / per)));
      const group: ServerDoc[] = [];
      for (let i = 0; i < count; i++) {
        const id = `SRV-${pad(servers.length + 1, 4)}`;
        const roll = hashString(id) % 100;
        const networkId =
          role === 'mq'
            ? 'NET-06'
            : role === 'db'
              ? (app.businessUnit === 'Treasury Services' || app.dataClassification === 'Restricted (MNPI)') && roll < 50
                ? 'NET-07'
                : 'NET-05'
              : app.inSubset && roll < 15
                ? 'NET-01'
                : app.businessUnit === 'Digital Assets' || roll > 88
                  ? 'NET-08'
                  : roll % 2
                    ? 'NET-03'
                    : 'NET-04';
        const net = netById.get(networkId)!;
        const env = chance(rng, 0.9) ? 'PROD' : 'DR';
        const doc: ServerDoc = {
          _id: id,
          key: id,
          hostname: `${site}-${slug}-${role}-${env === 'PROD' ? 'p' : 'd'}${pad(servers.length + 1, 4)}`,
          role,
          os: '',
          ipAddress: ip(rng, net.cidr.split('.').slice(0, 2).join('.')),
          environment: env,
          networkId,
          networkName: net.name,
          appId,
          appName: app.name,
          businessUnit: app.businessUnit,
          criticality: app.criticality,
          serviceIds: [],
          software: [],
          internetFacing: networkId === 'NET-01',
          patchLevel: pickBy(id, ['Current', 'Current', 'N-1', 'N-1', 'N-2', 'Unsupported']),
          vulnerabilityIds: [],
        };
        group.push(doc);
        servers.push(doc);
      }
      members.forEach((s, i) => {
        const srv = group[i % group.length];
        srv.serviceIds.push(s._id);
        serviceServer.set(s._id, srv._id);
      });
      for (const srv of group) {
        const members = srv.serviceIds.map((id) => svcById.get(id)!);
        if (role === 'app') {
          const protocols = new Set(members.flatMap((m) => m.protocols));
          const { os, software } = appSoftware(protocols, srv._id);
          srv.os = os;
          srv.software = software;
        } else {
          srv.os = pickBy(srv._id, ['RHEL 8.8', 'RHEL 9.2']);
          srv.software = [srv.os, 'OpenSSH 8.7', ...new Set(members.map((m) => m.engine ?? 'Unknown'))];
        }
      }
    }
  }
  for (const srv of servers) {
    edges.push(edge('srv', srv._id, 'net', srv.networkId, 'IN_NETWORK', 'synthetic'));
    for (const sid of srv.serviceIds) edges.push(edge('svc', sid, 'srv', srv._id, 'HOSTED_ON', 'synthetic'));
  }
  const srvById = new Map(servers.map((s) => [s._id, s]));
  const serversByApp = new Map<string, ServerDoc[]>();
  for (const s of servers) {
    const list = serversByApp.get(s.appId) ?? [];
    list.push(s);
    serversByApp.set(s.appId, list);
  }

  // Vulnerabilities
  const vulnerabilities: VulnerabilityDoc[] = [];
  for (const t of CVE_TEMPLATES) {
    const candidates = servers.filter((s) => s.software.some((sw) => sw.includes(t.match)));
    if (!candidates.length) continue;
    const id = `CVE-SYN-2026-${pad(vulnerabilities.length + 1, 4)}`;
    const hit = sample(rng, candidates, int(rng, 3, 18));
    let serverIds: string[] = [];
    let serviceIds: string[] = [];
    if (t.scope === 'service') {
      const svcIds = hit.flatMap((s) => s.serviceIds).filter((sid) => svcById.get(sid)?.type === 'SERVICE');
      serviceIds = sample(rng, svcIds, Math.min(svcIds.length, int(rng, 4, 14)));
      for (const sid of serviceIds) edges.push(edge('cve', id, 'svc', sid, 'AFFECTS', 'synthetic'));
      serverIds = [...new Set(serviceIds.map((sid) => serviceServer.get(sid)!))];
    } else {
      serverIds = hit.map((s) => s._id);
      for (const sid of serverIds) edges.push(edge('cve', id, 'srv', sid, 'AFFECTS', 'synthetic'));
    }
    for (const sid of serverIds) srvById.get(sid)!.vulnerabilityIds.push(id);
    const appIds = [...new Set(serverIds.map((sid) => srvById.get(sid)!.appId))];
    const appNames = appIds.slice(0, 4).map((a) => appById.get(a)!.name);
    const severity = severityOf(t.cvss);
    const published = new Date(now.getTime() - int(rng, 5, 400) * 86_400_000);
    vulnerabilities.push({
      _id: id,
      key: id,
      cveId: id,
      title: t.title,
      component: t.component,
      cvss: t.cvss,
      severity,
      exploitAvailable: t.exploit,
      attackVector: t.vector ?? 'Network',
      publishedDate: published,
      serverIds,
      serviceIds,
      appIds,
      description:
        `${t.title} in ${t.component}. CVSS ${t.cvss} (${severity}), attack vector ${t.vector ?? 'Network'}. ` +
        (t.exploit ? 'A public exploit is available and active exploitation has been observed in the wild. ' : 'No public exploit is currently known. ') +
        `Affects ${serverIds.length} servers${serviceIds.length ? ` and ${serviceIds.length} services` : ''} supporting ${appNames.join(', ')}${appIds.length > 4 ? ` and ${appIds.length - 4} more applications` : ''}. ` +
        `Remediation: upgrade ${t.component} to the latest patched release.`,
    });
  }

  // Roles
  const roles: RoleDoc[] = [];
  const addRole = (name: string, privilegeLevel: RoleDoc['privilegeLevel'], appIds: string[], serviceIds: string[], description: string) => {
    if (!appIds.length && !serviceIds.length) return;
    const id = `R-${pad(roles.length + 1, 3)}`;
    roles.push({ _id: id, key: id, name, privilegeLevel, appIds, serviceIds, description });
    for (const a of appIds) edges.push(edge('role', id, 'app', a, 'GRANTS_ACCESS', 'synthetic', { attrs: { privilegeLevel } }));
    for (const s of serviceIds) edges.push(edge('role', id, 'svc', s, 'GRANTS_ACCESS', 'synthetic', { attrs: { privilegeLevel } }));
  };
  for (const app of subsetApps) {
    const code = `${BU_SLUG[app.businessUnit].toUpperCase()}-${app._id.slice(-4).toUpperCase()}`;
    addRole(`${code}-READ`, 'read', [app._id], [], `Read-only access to ${app.name}.`);
    addRole(`${code}-SUPPORT`, 'write', [app._id], [], `Production support access to ${app.name}.`);
    addRole(`${code}-ADMIN`, 'admin', [app._id], [], `Administrative access to ${app.name}.`);
  }
  const internal = services.filter((s) => !s.isExternal);
  const byEngine = (m: string) => internal.filter((s) => s.engine?.includes(m)).slice(0, 25).map((s) => s._id);
  addRole('DBA-ORACLE-PROD', 'admin', [], byEngine('Oracle'), 'DBA access to production Oracle databases.');
  addRole('DBA-MONGODB-PROD', 'admin', [], byEngine('MongoDB'), 'DBA access to production MongoDB clusters.');
  addRole('DBA-SQLSERVER-PROD', 'admin', [], byEngine('SQL Server'), 'DBA access to production SQL Server instances.');
  addRole('DBA-DB2-POSTGRES-PROD', 'admin', [], [...byEngine('Db2'), ...byEngine('PostgreSQL')], 'DBA access to Db2 and PostgreSQL.');
  addRole('MQ-KAFKA-ADMIN', 'admin', [], byEngine('Kafka'), 'Administration of Kafka topics and brokers.');
  addRole('MQ-IBMMQ-ADMIN', 'admin', [], [...byEngine('IBM MQ'), ...byEngine('ActiveMQ')], 'Administration of IBM MQ / ActiveMQ queues.');
  addRole('CLOUD-STORAGE-ADMIN', 'admin', [], byEngine('S3'), 'Administration of object storage buckets.');
  addRole('SRE-PROD-BREAKGLASS', 'break-glass', subsetApps.map((a) => a._id), [], 'Emergency break-glass access to all mission-critical production applications.');
  addRole('SOC-ANALYST-READ', 'read', sample(rng, subsetApps, 5).map((a) => a._id), [], 'Security operations read access for investigations.');
  const roleById = new Map(roles.map((r) => [r._id, r]));
  const rolesByName = (suffix: string) => roles.filter((r) => r.name.endsWith(suffix));
  const appRoles = (appId: string) => roles.filter((r) => r.appIds.length === 1 && r.appIds[0] === appId);

  // Users + devices
  const users: UserDoc[] = [];
  const devices: DeviceDoc[] = [];
  const usernames = new Set<string>();
  const makeUsername = (base: string) => {
    let u = base;
    for (let n = 2; usernames.has(u); n++) u = `${base}${n}`;
    usernames.add(u);
    return u;
  };
  const addDevice = (user: UserDoc, deviceType: string, managed: boolean) => {
    const id = `D-${pad(devices.length + 1, 4)}`;
    const site = user.city.slice(0, 3).toLowerCase();
    const networkId = deviceType === 'VDI' ? 'NET-10' : user.country === 'US' ? 'NET-10' : ['IN', 'SG'].includes(user.country) ? 'NET-11' : 'NET-12';
    devices.push({
      _id: id,
      key: id,
      hostname: `${site}-${deviceType === 'VDI' ? 'vdi' : 'lt'}-${pad(devices.length + 1, 5)}`,
      deviceType,
      os: deviceType === 'VDI' ? 'Windows 11 Enterprise (VDI)' : pickBy(id, ['Windows 11 23H2', 'Windows 11 23H2', 'macOS 14']),
      userId: user._id,
      networkId,
      managed,
      compliant: managed && chance(rng, 0.92),
      edrInstalled: managed && chance(rng, 0.96),
      lastSeen: new Date(now.getTime() - int(rng, 0, 72) * 3_600_000),
    });
    user.deviceIds.push(id);
    edges.push(edge('user', user._id, 'dev', id, 'USES_DEVICE', 'synthetic'));
    edges.push(edge('dev', id, 'net', networkId, 'IN_NETWORK', 'synthetic'));
  };

  const humanCount = 125;
  for (let i = 0; i < humanCount; i++) {
    const id = `U-${pad(users.length + 1, 4)}`;
    const first = FIRST_NAMES[i % FIRST_NAMES.length];
    const last = LAST_NAMES[(i * 7 + Math.floor(i / FIRST_NAMES.length)) % LAST_NAMES.length];
    const contractor = i >= 110;
    const loc = pick(rng, OFFICE_LOCATIONS);
    const title = i < 20 ? 'Application Owner' : pick(rng, TITLES);
    const homeApp = pick(rng, subsetApps);
    const username = makeUsername(`${first[0]}${last}`.toLowerCase());
    const user: UserDoc = {
      _id: id,
      key: id,
      displayName: `${first} ${last}`,
      username,
      email: `${username}@corp.example`,
      title: contractor ? `Contractor – ${title}` : title,
      department: homeApp.businessUnit,
      city: loc.city,
      country: loc.country,
      type: contractor ? 'contractor' : 'employee',
      roleIds: [],
      deviceIds: [],
      ownedAppIds: [],
      privileged: false,
      mfaEnabled: chance(rng, contractor ? 0.8 : 0.96),
      riskScore: 10,
      status: 'active',
    };
    const grant = (r: RoleDoc | undefined) => {
      if (r && !user.roleIds.includes(r._id)) user.roleIds.push(r._id);
    };
    if (title === 'Database Administrator') {
      grant(pick(rng, roles.filter((r) => r.name.startsWith('DBA-'))));
      grant(appRoles(homeApp._id).find((r) => r.name.endsWith('-SUPPORT')));
    } else if (title === 'Site Reliability Engineer' || title === 'Production Support Lead' || title === 'Platform Engineer') {
      for (const a of sample(rng, subsetApps, int(rng, 2, 3))) grant(appRoles(a._id).find((r) => r.name.endsWith('-SUPPORT')));
      if (title === 'Platform Engineer') grant(pick(rng, roles.filter((r) => r.name.startsWith('MQ-') || r.name.startsWith('CLOUD-'))));
      if (chance(rng, 0.15)) grant(rolesByName('BREAKGLASS')[0]);
    } else if (title === 'Security Analyst') {
      grant(rolesByName('SOC-ANALYST-READ')[0]);
    } else if (title === 'Application Owner') {
      grant(appRoles(homeApp._id).find((r) => r.name.endsWith('-ADMIN')));
    } else {
      for (const a of [homeApp, ...sample(rng, subsetApps, int(rng, 0, 2))]) {
        grant(appRoles(a._id).find((r) => r.name.endsWith(chance(rng, 0.6) ? '-READ' : '-SUPPORT')));
      }
    }
    user.privileged = user.roleIds.some((r) => ['admin', 'break-glass'].includes(roleById.get(r)!.privilegeLevel));
    users.push(user);
    addDevice(user, 'Laptop', !contractor || chance(rng, 0.5));
    if (!contractor && chance(rng, 0.2)) addDevice(user, 'VDI', true);
  }

  const svcAccountApps = [...subsetApps, ...sample(rng, apps.filter((a) => !a.inSubset && serversByApp.has(a._id)), 10)];
  for (const app of svcAccountApps) {
    const id = `U-${pad(users.length + 1, 4)}`;
    const username = makeUsername(`svc_${BU_SLUG[app.businessUnit]}_${app._id.slice(-4)}`);
    const support = appRoles(app._id).find((r) => r.name.endsWith('-SUPPORT'));
    users.push({
      _id: id,
      key: id,
      displayName: `Service account for ${app.name}`,
      username,
      email: `${username}@svc.corp.example`,
      title: 'Service Account',
      department: app.businessUnit,
      city: 'Data Center',
      country: 'US',
      type: 'service_account',
      roleIds: support ? [support._id] : [],
      deviceIds: [],
      ownedAppIds: [],
      privileged: false,
      mfaEnabled: false,
      riskScore: 10,
      status: 'active',
    });
  }
  for (const u of users) for (const r of u.roleIds) edges.push(edge('user', u._id, 'role', r, 'HAS_ROLE', 'synthetic'));

  // Application ownership
  const owners = users.filter((u) => u.title === 'Application Owner');
  const appOwners = new Map<string, { userId: string; name: string }>();
  for (const app of apps) {
    const owner = pickBy(app._id, owners, 'own');
    owner.ownedAppIds.push(app._id);
    appOwners.set(app._id, { userId: owner._id, name: owner.displayName });
    edges.push(edge('user', owner._id, 'app', app._id, 'OWNS', 'synthetic'));
  }

  // Login events
  const userById = new Map(users.map((u) => [u._id, u]));
  const devById = new Map(devices.map((d) => [d._id, d]));
  const reachable = (u: UserDoc): ServerDoc[] => {
    const out = new Set<ServerDoc>();
    for (const rid of u.roleIds) {
      const r = roleById.get(rid)!;
      for (const a of r.appIds) for (const s of serversByApp.get(a) ?? []) out.add(s);
      for (const sid of r.serviceIds) {
        const srv = serviceServer.get(sid);
        if (srv) out.add(srvById.get(srv)!);
      }
    }
    return out.size ? [...out] : serversByApp.get(pick(rng, subsetApps)._id) ?? [servers[0]];
  };
  const loginEvents: LoginEventDoc[] = [];
  const addEvent = (
    u: UserDoc,
    srv: ServerDoc,
    ts: Date,
    opts: Partial<Pick<LoginEventDoc, 'outcome' | 'authMethod' | 'mfaUsed' | 'anomalyFlags' | 'riskScore' | 'scenario'>> & {
      device?: DeviceDoc | null;
      geo?: { city: string; country: string };
      ip?: string;
    } = {},
  ): LoginEventDoc => {
    const id = `LE-${pad(loginEvents.length + 1, 5)}`;
    const device = opts.device === undefined ? (u.deviceIds.length ? devById.get(pick(rng, u.deviceIds))! : null) : opts.device;
    const geo = opts.geo ?? { city: u.city, country: u.country };
    const outcome = opts.outcome ?? (chance(rng, 0.96) ? 'SUCCESS' : 'FAILURE');
    const windows = srv.os.startsWith('Windows');
    const authMethod =
      opts.authMethod ?? (u.type === 'service_account' ? pick(rng, ['Kerberos', 'Certificate']) : windows ? pick(rng, ['RDP', 'SSO-SAML']) : pick(rng, ['SSH-Key', 'SSO-SAML']));
    const mfaUsed = opts.mfaUsed ?? (u.mfaEnabled && authMethod !== 'Kerberos' && authMethod !== 'Certificate');
    const flags = opts.anomalyFlags ?? [];
    const riskScore = opts.riskScore ?? int(rng, 3, 25);
    const sourceIp = opts.ip ?? (u.type === 'service_account' ? ip(rng, '10.10') : ip(rng, '10.100'));
    const narrative =
      `${outcome === 'SUCCESS' ? 'Successful' : 'Failed'} ${authMethod} login by ${u.displayName} (${u.username}, ${u.title}, ${u.department}) ` +
      `from ${geo.city}, ${geo.country} (${sourceIp}) ` +
      `${device ? `on ${device.managed ? 'managed' : 'unmanaged'} ${device.deviceType.toLowerCase()} ${device.hostname}` : 'with no registered device'} ` +
      `to ${srv.role === 'db' ? 'database' : srv.role === 'mq' ? 'messaging' : 'application'} server ${srv.hostname} ` +
      `supporting ${srv.appName} in network ${srv.networkName}. MFA ${mfaUsed ? 'used' : 'not used'}. ` +
      (flags.length ? `Anomalies: ${flags.map((f) => FLAG_TEXT[f] ?? f).join('; ')}.` : 'No anomalies detected.');
    const ev: LoginEventDoc = {
      _id: id,
      key: id,
      userId: u._id,
      username: u.username,
      userDisplayName: u.displayName,
      deviceId: device?._id ?? null,
      deviceHostname: device?.hostname ?? null,
      serverId: srv._id,
      serverHostname: srv.hostname,
      appId: srv.appId,
      appName: srv.appName,
      networkName: srv.networkName,
      timestamp: ts,
      outcome,
      success: outcome === 'SUCCESS',
      authMethod,
      mfaUsed,
      sourceIp,
      country: geo.country,
      city: geo.city,
      anomalyFlags: flags,
      riskScore,
      scenario: opts.scenario ?? null,
      narrative,
    };
    loginEvents.push(ev);
    u.riskScore = Math.max(u.riskScore, riskScore);
    return ev;
  };
  const workHours = (daysAgo: number) => {
    const d = new Date(now.getTime() - daysAgo * 86_400_000);
    d.setUTCHours(int(rng, 8, 19), int(rng, 0, 59), int(rng, 0, 59), 0);
    return d;
  };

  const humans = users.filter((u) => u.type !== 'service_account');
  const svcAccounts = users.filter((u) => u.type === 'service_account');
  for (let i = 0; i < 600; i++) {
    const u = chance(rng, 0.8) ? pick(rng, humans) : pick(rng, svcAccounts);
    addEvent(u, pick(rng, reachable(u)), workHours(int(rng, 0, 30)));
  }

  const scenarioEvents: { scenario: string; events: LoginEventDoc[] }[] = [];
  const dataServers = servers.filter((s) => s.role === 'db');
  const privileged = humans.filter((u) => u.privileged);
  // Impossible travel
  for (const u of sample(rng, humans.filter((h) => h.type === 'employee'), 4)) {
    const srv = pick(rng, dataServers.length ? dataServers : servers);
    const t0 = workHours(int(rng, 0, 7));
    const geo = pick(rng, SUSPICIOUS_LOCATIONS);
    const a = addEvent(u, pick(rng, reachable(u)), t0, { outcome: 'SUCCESS' });
    const b = addEvent(u, srv, new Date(t0.getTime() + 40 * 60_000), {
      outcome: 'SUCCESS',
      geo,
      ip: publicIp(rng),
      anomalyFlags: ['impossible_travel', 'new_country'],
      riskScore: int(rng, 85, 95),
      scenario: 'impossible_travel',
    });
    scenarioEvents.push({ scenario: 'impossible_travel', events: [a, b] });
  }
  // Brute force then success
  for (const u of sample(rng, humans, 3)) {
    const srv = pick(rng, reachable(u));
    const geo = pick(rng, SUSPICIOUS_LOCATIONS);
    const src = publicIp(rng);
    const t0 = workHours(int(rng, 0, 10));
    const evs: LoginEventDoc[] = [];
    const tries = int(rng, 6, 10);
    for (let k = 0; k < tries; k++) {
      evs.push(
        addEvent(u, srv, new Date(t0.getTime() + k * 20_000), {
          outcome: 'FAILURE',
          authMethod: 'Password',
          mfaUsed: false,
          geo,
          ip: src,
          anomalyFlags: ['brute_force'],
          riskScore: 60,
          scenario: 'brute_force',
        }),
      );
    }
    evs.push(
      addEvent(u, srv, new Date(t0.getTime() + tries * 20_000), {
        outcome: 'SUCCESS',
        authMethod: 'Password',
        mfaUsed: false,
        geo,
        ip: src,
        anomalyFlags: ['brute_force', 'new_country'],
        riskScore: 92,
        scenario: 'brute_force',
      }),
    );
    scenarioEvents.push({ scenario: 'brute_force', events: evs });
  }
  // Off-hours privileged access to data tier
  for (const u of sample(rng, privileged, 3)) {
    const targets = reachable(u).filter((s) => s.role === 'db');
    const srv = pick(rng, targets.length ? targets : dataServers);
    const ts = new Date(now.getTime() - int(rng, 0, 14) * 86_400_000);
    ts.setUTCHours(3, int(rng, 0, 59), 0, 0);
    const ev = addEvent(u, srv, ts, { outcome: 'SUCCESS', anomalyFlags: ['off_hours', 'privileged_access'], riskScore: int(rng, 68, 78), scenario: 'off_hours_privileged' });
    scenarioEvents.push({ scenario: 'off_hours_privileged', events: [ev] });
  }
  // Service account used interactively
  for (const u of sample(rng, svcAccounts, 3)) {
    const host = pick(rng, humans.filter((h) => h.deviceIds.length));
    const ev = addEvent(u, pick(rng, reachable(u)), workHours(int(rng, 0, 10)), {
      outcome: 'SUCCESS',
      authMethod: 'RDP',
      mfaUsed: false,
      device: devById.get(host.deviceIds[0])!,
      geo: { city: host.city, country: host.country },
      anomalyFlags: ['service_account_interactive'],
      riskScore: int(rng, 78, 86),
      scenario: 'service_account_interactive',
    });
    scenarioEvents.push({ scenario: 'service_account_interactive', events: [ev] });
  }
  // MFA fatigue
  for (const u of sample(rng, humans.filter((h) => h.mfaEnabled), 2)) {
    const srv = pick(rng, reachable(u));
    const geo = pick(rng, SUSPICIOUS_LOCATIONS);
    const src = publicIp(rng);
    const t0 = workHours(int(rng, 0, 10));
    const evs: LoginEventDoc[] = [];
    for (let k = 0; k < 5; k++) {
      evs.push(
        addEvent(u, srv, new Date(t0.getTime() + k * 45_000), {
          outcome: 'FAILURE',
          authMethod: 'SSO-SAML',
          mfaUsed: true,
          geo,
          ip: src,
          anomalyFlags: ['mfa_push_denied'],
          riskScore: 55,
          scenario: 'mfa_fatigue',
        }),
      );
    }
    evs.push(
      addEvent(u, srv, new Date(t0.getTime() + 5 * 45_000), {
        outcome: 'SUCCESS',
        authMethod: 'SSO-SAML',
        mfaUsed: true,
        geo,
        ip: src,
        anomalyFlags: ['mfa_fatigue', 'new_country'],
        riskScore: 88,
        scenario: 'mfa_fatigue',
      }),
    );
    scenarioEvents.push({ scenario: 'mfa_fatigue', events: evs });
  }
  // Unmanaged contractor device
  const unmanaged = devices.filter((d) => !d.managed);
  for (const d of sample(rng, unmanaged, 3)) {
    const u = userById.get(d.userId)!;
    const ev = addEvent(u, pick(rng, reachable(u)), workHours(int(rng, 0, 10)), {
      outcome: 'SUCCESS',
      device: d,
      anomalyFlags: ['unmanaged_device'],
      riskScore: int(rng, 50, 60),
      scenario: 'unmanaged_device',
    });
    scenarioEvents.push({ scenario: 'unmanaged_device', events: [ev] });
  }
  loginEvents.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

  const loginAgg = new Map<string, { userId: string; serverId: string; count: number; failures: number; anomalous: boolean; lastSeen: Date }>();
  for (const e of loginEvents) {
    const k = `${e.userId}|${e.serverId}`;
    const a = loginAgg.get(k) ?? { userId: e.userId, serverId: e.serverId, count: 0, failures: 0, anomalous: false, lastSeen: e.timestamp };
    a.count++;
    if (!e.success) a.failures++;
    if (e.anomalyFlags.length) a.anomalous = true;
    if (e.timestamp > a.lastSeen) a.lastSeen = e.timestamp;
    loginAgg.set(k, a);
  }
  for (const a of loginAgg.values()) {
    edges.push(edge('user', a.userId, 'srv', a.serverId, 'LOGGED_INTO', 'synthetic', { attrs: { count: a.count, failures: a.failures, anomalous: a.anomalous, lastSeen: a.lastSeen } }));
  }

  // Data stores
  const dataStores: DataStoreDoc[] = [];
  for (const s of internal.filter((x) => x.type === 'DATABASE' || x.type === 'STORAGE')) {
    const app = appById.get(s.appId!)!;
    const id = `DS-${pad(dataStores.length + 1, 4)}`;
    const cats = sample(rng, BU_DATA[app.businessUnit], int(rng, 1, 3));
    const regs = [...new Set(cats.flatMap((c) => REG_BY_CATEGORY[c] ?? []))];
    const classification = cats.includes('MNPI') ? 'Restricted (MNPI)' : cats.some((c) => c.includes('PCI') || c === 'Client PII') ? 'Highly Confidential' : app.dataClassification;
    const recordCount = int(rng, 10, 5000) * 1000;
    const encryptedAtRest = chance(rng, 0.88);
    dataStores.push({
      _id: id,
      key: id,
      name: `${s.displayName} dataset`,
      serviceId: s._id,
      serviceName: s.displayName,
      appId: app._id,
      appName: app.name,
      engine: s.engine,
      classification,
      dataCategories: cats,
      regulatoryScope: regs,
      recordCount,
      encryptedAtRest,
      description:
        `${classification} data store on ${s.engine ?? s.type} for ${app.name} holding ${cats.join(', ')} ` +
        `(~${recordCount.toLocaleString('en-US')} records)${regs.length ? `, in scope for ${regs.join(', ')}` : ''}. ` +
        `${encryptedAtRest ? 'Encrypted at rest.' : 'NOT encrypted at rest.'}`,
    });
    edges.push(edge('svc', s._id, 'ds', id, 'STORES', 'synthetic', { attrs: { classification } }));
  }

  // Alerts
  const alerts: AlertDoc[] = [];
  const addAlert = (a: Omit<AlertDoc, '_id' | 'key'>) => {
    const id = `AL-${pad(alerts.length + 1, 4)}`;
    alerts.push({ _id: id, key: id, ...a });
    if (a.relatedUserId) edges.push(edge('alert', id, 'user', a.relatedUserId, 'ALERT_ON', 'synthetic'));
    if (a.relatedServerId) edges.push(edge('alert', id, 'srv', a.relatedServerId, 'ALERT_ON', 'synthetic'));
    if (a.relatedServiceId) edges.push(edge('alert', id, 'svc', a.relatedServiceId, 'ALERT_ON', 'synthetic'));
    if (a.relatedCveId) edges.push(edge('alert', id, 'cve', a.relatedCveId, 'ALERT_ON', 'synthetic'));
  };
  const scenarioTitles: Record<string, [string, string]> = {
    impossible_travel: ['Impossible travel login to production server', 'Critical'],
    brute_force: ['Successful login after password brute force', 'Critical'],
    off_hours_privileged: ['Off-hours privileged access to data tier', 'High'],
    service_account_interactive: ['Service account used for interactive login', 'High'],
    mfa_fatigue: ['Possible MFA fatigue attack', 'Critical'],
    unmanaged_device: ['Production access from unmanaged device', 'Medium'],
  };
  for (const { scenario, events } of scenarioEvents) {
    const last = events[events.length - 1];
    const srv = srvById.get(last.serverId)!;
    const [title, severity] = scenarioTitles[scenario];
    addAlert({
      title,
      severity,
      status: pick(rng, ['Open', 'Investigating']),
      category: 'Identity',
      source: 'UEBA',
      detectedAt: new Date(last.timestamp.getTime() + 5 * 60_000),
      relatedUserId: last.userId,
      relatedServerId: srv._id,
      relatedServiceId: srv.serviceIds[0] ?? null,
      relatedCveId: null,
      summary: `${title}: ${last.narrative}`,
    });
  }
  for (const v of vulnerabilities.filter((x) => x.exploitAvailable)) {
    for (const sid of sample(rng, v.serverIds, Math.min(2, v.serverIds.length))) {
      const srv = srvById.get(sid)!;
      addAlert({
        title: `Exploit attempt detected: ${v.component}`,
        severity: v.severity === 'Critical' ? 'Critical' : 'High',
        status: pick(rng, ['Open', 'Investigating', 'Contained']),
        category: 'Vulnerability',
        source: 'IDS',
        detectedAt: new Date(now.getTime() - int(rng, 1, 20) * 86_400_000),
        relatedUserId: null,
        relatedServerId: sid,
        relatedServiceId: v.serviceIds.find((x) => srv.serviceIds.includes(x)) ?? srv.serviceIds[0] ?? null,
        relatedCveId: v._id,
        summary: `Network IDS observed exploitation attempts matching ${v._id} (${v.title}) against ${srv.hostname} supporting ${srv.appName}.`,
      });
    }
  }
  const dbas = humans.filter((u) => u.roleIds.some((r) => roleById.get(r)!.name.startsWith('DBA-')));
  for (const ds of sample(rng, dataStores.filter((d) => d.classification !== 'Internal'), 5)) {
    const u = dbas.length ? pick(rng, dbas) : pick(rng, humans);
    addAlert({
      title: `Bulk data export from ${ds.classification} data store`,
      severity: 'High',
      status: 'Open',
      category: 'Data Loss',
      source: 'DLP',
      detectedAt: new Date(now.getTime() - int(rng, 0, 10) * 86_400_000),
      relatedUserId: u._id,
      relatedServerId: serviceServer.get(ds.serviceId) ?? null,
      relatedServiceId: ds.serviceId,
      relatedCveId: null,
      summary: `${u.displayName} exported an unusually large volume of ${ds.dataCategories.join(', ')} from ${ds.name} (${ds.appName}).`,
    });
  }
  for (const srv of sample(rng, servers.filter((s) => s.role === 'app'), 6)) {
    addAlert({
      title: pick(rng, ['Suspicious reverse shell process', 'Credential dumping tool detected', 'Unsigned binary executed from temp directory']),
      severity: pick(rng, ['High', 'Medium']),
      status: pick(rng, ['Open', 'Investigating', 'Closed']),
      category: 'Endpoint',
      source: 'EDR',
      detectedAt: new Date(now.getTime() - int(rng, 0, 25) * 86_400_000),
      relatedUserId: null,
      relatedServerId: srv._id,
      relatedServiceId: srv.serviceIds[0] ?? null,
      relatedCveId: null,
      summary: `EDR flagged suspicious activity on ${srv.hostname} (${srv.os}) supporting ${srv.appName} in ${srv.networkName}.`,
    });
  }

  return { networks, servers, vulnerabilities, roles, users, devices, loginEvents, alerts, dataStores, edges, serviceServer, appOwners };
}
