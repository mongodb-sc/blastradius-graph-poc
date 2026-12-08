import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, type GraphOnlyStatus, type GraphOrigin } from '../api/client';
import BlastRadiusView from '../components/BlastRadiusView';

const KINDS = [
  ['svc', 'Services'], ['app', 'Applications'], ['dev', 'Devices'], ['srv', 'Servers'], ['user', 'Users'],
  ['net', 'Networks'], ['cve', 'Vulnerabilities'], ['ds', 'Data stores'], ['alert', 'Alerts'], ['asset', 'Assets'],
] as const;

export default function GraphLookupPage({ active }: { active: boolean }) {
  const [status, setStatus] = useState<GraphOnlyStatus | null>(null);
  const [mongoUri, setMongoUri] = useState('');
  const [dbName, setDbName] = useState('monica_graph_only');
  const [kind, setKind] = useState('svc');
  const [origins, setOrigins] = useState<GraphOrigin[]>([]);
  const [selected, setSelected] = useState<GraphOrigin | null>(null);
  const [manualNode, setManualNode] = useState('');
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const refresh = useCallback(async () => setStatus(await api.graphOnlyStatus()), []);
  useEffect(() => { if (active) void refresh().catch((e) => setError((e as Error).message)); }, [active, refresh]);
  useEffect(() => {
    if (!active || !status?.initialized) return;
    api.graphOnlyOrigins(kind).then(setOrigins).catch((e: Error) => setError(e.message));
  }, [active, status?.initialized, kind]);

  async function connect() {
    setBusy('Connecting to Atlas…'); setError('');
    try { await api.graphOnlyConnect({ mongoUri, dbName }); setMongoUri(''); await refresh(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  }

  async function initialize() {
    setBusy('Loading the graph dataset and creating regular indexes…'); setError('');
    try { await api.graphOnlyInitialize(); await refresh(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  }

  const graphClient = useMemo(() => ({ blastRadius: api.graphOnlyBlastRadius, neighbors: api.graphOnlyNeighbors }), []);

  return (
    <div className="graph-lookup-page">
      <section className="card graph-only-hero">
        <div><div className="eyebrow">NATIVE MONGODB GRAPH TRAVERSAL</div><h1>GraphLookup Blast Radius</h1><p>Choose an exact graph node and calculate its connected impact using ordinary indexes and <code>$graphLookup</code>.</p></div>
        <div className="graph-only-proof"><b>Zero Search dependencies</b><span>No Atlas Search indexes</span><span>No vectors or embeddings</span><span>No model API key</span></div>
      </section>

      {!status?.connected && <section className="card"><h2>Graph-only Atlas connection</h2><p className="muted">Copy the Node.js driver URI from Atlas. It must begin with <code>mongodb+srv://</code>.</p><div className="graph-connect"><label>Atlas driver URI<input type="password" autoComplete="off" value={mongoUri} onChange={(e) => setMongoUri(e.target.value)} placeholder="mongodb+srv://…" /></label><label>Database<input value={dbName} onChange={(e) => setDbName(e.target.value)} /></label><button className="primary" onClick={() => void connect()} disabled={!mongoUri || !!busy}>Connect</button></div></section>}

      {status?.connected && !status.initialized && <section className="card graph-init"><h2>Initialize the graph-only dataset</h2><p>Loads the same application, service, identity, infrastructure, vulnerability, and data topology used by the Search demo—without producing embeddings or Search indexes.</p><button className="primary" onClick={() => void initialize()} disabled={!!busy}>Build Graph Dataset</button></section>}
      {error && <div className="notice error">{error}</div>}{busy && <div className="notice ok">{busy}</div>}

      {status?.initialized && <>
        <section className="card graph-origin-picker">
          <div className="graph-status"><div><span className="status-dot" /> Connected to <b>{status.dbName}</b></div><div><b>{status.counts?.edges.toLocaleString()}</b> graph edges · <b>{status.counts?.applications.toLocaleString()}</b> apps · <b>{status.counts?.services.toLocaleString()}</b> services</div><div>MongoDB {status.serverVersion}</div></div>
          <div className="scenarios"><span className="muted">Start with:</span>{origins.slice(0, 5).map((o) => <button className="chip-btn" key={o.nodeId} onClick={() => setSelected(o)}>{o.label}</button>)}</div>
          <div className="origin-controls"><label>Node type<select value={kind} onChange={(e) => setKind(e.target.value)}>{KINDS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>Indexed node list<select value="" onChange={(e) => setSelected(origins.find((o) => o.nodeId === e.target.value) ?? null)}><option value="">Select a node…</option>{origins.map((o) => <option key={o.nodeId} value={o.nodeId}>{o.label} · {o.subtitle}</option>)}</select></label><form onSubmit={(e) => { e.preventDefault(); const id = manualNode.trim(); if (id) setSelected({ nodeId: id, label: id, subtitle: 'Exact node ID', attrs: {} }); }}><label>Exact node ID<div className="manual-inline"><input value={manualNode} onChange={(e) => setManualNode(e.target.value)} placeholder="svc:N-b29570cad8"/><button className="secondary">Run</button></div></label></form></div>
          <p className="muted small">Origin selection uses normal <code>find()</code> operations and <code>_id</code> indexes—not Search.</p>
        </section>
        {selected ? <BlastRadiusView key={selected.nodeId} origin={selected} graphClient={graphClient} onClose={() => setSelected(null)} /> : <section className="card graph-placeholder"><h2>Select an origin to calculate blast radius</h2><p className="muted">The graph will show upstream, downstream, or all connected impact paths.</p></section>}
      </>}
    </div>
  );
}
