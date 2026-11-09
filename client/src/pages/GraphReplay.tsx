import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, type Direction, type GraphNode, type ReplayCompareResponse, type ReplayGraphResponse, type ReplayStatus } from '../api/client';
import ForceGraph from '../components/graph/ForceGraph';

const DEVICE_NODE = 'dev:DEV-NY-PAY-1042';

export default function GraphReplayPage({ active }: { active: boolean }) {
  const [status, setStatus] = useState<ReplayStatus | null>(null);
  const [mongoUri, setMongoUri] = useState('');
  const [dbName, setDbName] = useState('monica_graph_poc');
  const [asOf, setAsOf] = useState('');
  const [compareFrom, setCompareFrom] = useState('');
  const [direction, setDirection] = useState<Direction>('both');
  const [depth, setDepth] = useState(4);
  const [data, setData] = useState<ReplayGraphResponse | null>(null);
  const [compare, setCompare] = useState<ReplayCompareResponse | null>(null);
  const [selected, setSelected] = useState<GraphNode | null>(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [showPipeline, setShowPipeline] = useState(false);
  const [showEvidence, setShowEvidence] = useState(false);

  const refresh = useCallback(async () => {
    const next = await api.replayStatus();
    setStatus(next);
    if (!asOf && next.checkpoints.length) setAsOf(next.checkpoints[next.checkpoints.length - 1].at);
    if (!compareFrom && next.checkpoints.length) setCompareFrom(next.checkpoints[0].at);
  }, [asOf, compareFrom]);

  useEffect(() => { if (active) void refresh().catch((e) => setError((e as Error).message)); }, [active, refresh]);

  const run = useCallback(async () => {
    if (!asOf) return;
    setBusy('Running point-in-time $graphLookup…'); setError('');
    try {
      const result = await api.replayGraph({ nodeId: DEVICE_NODE, asOf, direction, depth });
      setData(result); setSelected(null);
      if (compareFrom && compareFrom !== asOf) setCompare(await api.replayCompare({ nodeId: DEVICE_NODE, from: compareFrom, to: asOf, direction, depth }));
      else setCompare(null);
    } catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  }, [asOf, compareFrom, direction, depth]);

  useEffect(() => { if (active && status?.initialized && asOf) void run(); }, [active, status?.initialized, asOf, direction, depth, compareFrom, run]);

  async function connect() {
    setBusy('Connecting to Atlas without Search…'); setError('');
    try { await api.replayConnect({ mongoUri, dbName }); setMongoUri(''); await refresh(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  }

  async function initialize() {
    setBusy('Creating temporal collections and regular indexes…'); setError('');
    try { await api.replayInitialize(); await refresh(); }
    catch (e) { setError((e as Error).message); } finally { setBusy(''); }
  }

  const checkpoint = status?.checkpoints.find((c) => c.at === asOf);
  const evidence = useMemo(() => [...(data?.evidence ?? [])].sort((a, b) => a.relType.localeCompare(b.relType)), [data]);

  return (
    <div className="replay-page">
      <section className="card replay-hero">
        <div>
          <div className="eyebrow">GRAPH-ONLY · NO SEARCH INDEX</div>
          <h1>Temporal Device Blast Radius</h1>
          <p>Replay the dependency hierarchy for <b>DEV-NY-PAY-1042</b> exactly as it was observed at a selected timestamp.</p>
        </div>
        <div className="replay-proof">
          <b>MongoDB primitives only</b>
          <span>Regular compound indexes</span><span>$graphLookup traversal</span><span>Effective-dated evidence</span>
        </div>
      </section>

      {!status?.connected && (
        <section className="card">
          <h2>Graph-only Atlas connection</h2>
          <p className="muted">No Voyage key and no Atlas Search or Vector Search index is required.</p>
          <div className="replay-connect">
            <label>MongoDB URI<input type="password" autoComplete="off" value={mongoUri} onChange={(e) => setMongoUri(e.target.value)} placeholder="mongodb+srv://…" /></label>
            <label>Database<input value={dbName} onChange={(e) => setDbName(e.target.value)} /></label>
            <button className="primary" onClick={() => void connect()} disabled={!mongoUri || !!busy}>Connect</button>
          </div>
        </section>
      )}

      {status?.connected && !status.initialized && (
        <section className="card replay-empty">
          <h2>Initialize the isolated replay scenario</h2>
          <p>This creates four namespaced collections and eight regular indexes. Existing Search demo collections and indexes remain untouched.</p>
          <button className="primary" onClick={() => void initialize()} disabled={!!busy}>Initialize Graph Replay</button>
        </section>
      )}

      {error && <div className="notice error">{error}</div>}
      {busy && <div className="notice ok">{busy}</div>}

      {status?.initialized && (
        <>
          <section className="card replay-controls">
            <div className="timeline-head"><div><b>Device history</b><span className="muted"> {status.counts?.edges} effective-dated relationships · Atlas {status.serverVersion}</span></div><code>{DEVICE_NODE}</code></div>
            <div className="timeline">
              {status.checkpoints.map((c, i) => (
                <button key={c.id} className={asOf === c.at ? 'active' : ''} onClick={() => setAsOf(c.at)}>
                  <span className="timeline-dot">{i + 1}</span><b>{c.label}</b><small>{new Date(c.at).toLocaleDateString()}</small>
                </button>
              ))}
            </div>
            <div className="replay-options">
              <label>Compare with<select value={compareFrom} onChange={(e) => setCompareFrom(e.target.value)}>{status.checkpoints.map((c) => <option key={c.id} value={c.at}>{c.label}</option>)}</select></label>
              <label>Direction<select value={direction} onChange={(e) => setDirection(e.target.value as Direction)}><option value="both">All through graph</option><option value="downstream">Downstream</option><option value="upstream">Upstream</option></select></label>
              <label>Maximum depth: {depth}<input type="range" min="1" max="6" value={depth} onChange={(e) => setDepth(Number(e.target.value))} /></label>
              <button className="primary" onClick={() => void run()} disabled={!!busy}>Replay timestamp</button>
            </div>
            {checkpoint && <div className="notice ok"><b>{checkpoint.label}:</b> {checkpoint.note} · {new Date(checkpoint.at).toLocaleString()}</div>}
          </section>

          {data && (
            <section className="card replay-result">
              <div className="replay-metrics">
                <Metric label="Impacted nodes" value={data.stats.impactedNodes} />
                <Metric label="Dependencies" value={data.stats.links} />
                <Metric label="Applications" value={data.stats.applications} />
                <Metric label="Infrastructure" value={data.stats.infrastructure} />
                <Metric label="Risk signals" value={data.stats.riskSignals} />
                <Metric label="$graphLookup" value={`${data.queryMs} ms`} />
              </div>
              {compare && (
                <div className="compare-strip">
                  <b>Change since {new Date(compare.from).toLocaleDateString()}</b>
                  <span className="delta added">+{compare.added.length} added</span><span className="delta removed">−{compare.removed.length} removed</span><span>{compare.unchanged} unchanged</span><span>{compare.nodeGrowth >= 0 ? '+' : ''}{compare.nodeGrowth} impacted nodes</span>
                </div>
              )}
              <div className="replay-graph-layout">
                <div className="graph-area replay-graph">
                  <ForceGraph nodes={data.nodes} links={data.links} startId={DEVICE_NODE} hiddenCategories={new Set()} hiddenRelTypes={new Set()} allLabels edgeLabels radial selectedId={selected?.id ?? null} onSelect={setSelected} onExpand={setSelected} />
                </div>
                <aside className="replay-side">
                  <h3>Point-in-time evidence</h3>
                  <p className="muted">Every visible edge passed <code>validFrom ≤ timestamp &lt; validTo</code>.</p>
                  {compare && <ChangeList title="Added" items={compare.added} kind="added" />}
                  {compare && <ChangeList title="Removed" items={compare.removed} kind="removed" />}
                  {selected && <div className="node-detail"><h4>{selected.label}</h4><div className="muted"><code>{selected.id}</code> · hop {selected.hop}</div><dl>{Object.entries(selected.attrs).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{String(v)}</dd></div>)}</dl></div>}
                </aside>
              </div>
              <div className="replay-disclosure">
                <button className="link" onClick={() => setShowPipeline((v) => !v)}>{showPipeline ? '▾' : '▸'} Show exact aggregation pipeline</button>
                <button className="link" onClick={() => setShowEvidence((v) => !v)}>{showEvidence ? '▾' : '▸'} Show audit evidence ({evidence.length})</button>
              </div>
              {showPipeline && <pre className="code">{JSON.stringify(data.pipeline, null, 2)}</pre>}
              {showEvidence && <div className="table-wrap"><table className="table"><thead><tr><th>Relationship</th><th>From → To</th><th>Effective interval</th><th>Source</th><th>Confidence</th><th>Change ref</th></tr></thead><tbody>{evidence.map((e) => <tr key={e._id}><td>{e.relType}</td><td><code>{e.from}</code><br/><code>{e.to}</code></td><td>{new Date(e.validFrom).toLocaleDateString()} → {e.validTo ? new Date(e.validTo).toLocaleDateString() : 'current'}</td><td>{e.sourceSystem}<br/><small>{e.observationRunId}</small></td><td>{Math.round(e.confidence * 100)}%</td><td><code>{e.changeReference}</code></td></tr>)}</tbody></table></div>}
            </section>
          )}
        </>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string | number }) { return <div className="replay-metric"><span>{label}</span><b>{value}</b></div>; }

function ChangeList({ title, items, kind }: { title: string; items: ReplayCompareResponse['added']; kind: 'added' | 'removed' }) {
  return <div className="change-list"><h4>{title} ({items.length})</h4>{items.slice(0, 6).map((e) => <div key={e._id} className={kind}><b>{e.relType}</b><span>{e.from.replace(/^\w+:/, '')} → {e.to.replace(/^\w+:/, '')}</span></div>)}{!items.length && <span className="muted small">None</span>}</div>;
}
