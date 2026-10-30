import { useEffect, useMemo, useState } from "react";

const typeColors = {
  APPLICATION: "#a78bfa",
  SERVICE: "#27d3bd",
  DATABASE: "#55a7ff",
  MESSAGING: "#f7b955",
  STORAGE: "#ec78a8",
  EXTERNAL: "#ff806b"
};

async function api(path, options) {
  const response = await fetch(path, { headers: { "Content-Type": "application/json" }, ...options });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || "Request failed");
  return payload;
}

function StatusPill({ connected, children }) {
  return <span className={`status-pill ${connected ? "connected" : "offline"}`}><i />{children}</span>;
}

function App() {
  const [page, setPage] = useState("explorer");
  const [status, setStatus] = useState(null);

  const refreshStatus = () => api("/api/status").then(setStatus).catch(() => null);
  useEffect(() => { refreshStatus(); }, []);

  return (
    <div className="app-shell">
      <header className="topbar">
        <button className="brand" onClick={() => setPage("explorer")}>
          <span className="brand-mark"><span /></span>
          <span><strong>MONICA</strong><small>Enterprise Blast Radius</small></span>
        </button>
        <nav>
          <button className={page === "explorer" ? "active" : ""} onClick={() => setPage("explorer")}>Explore</button>
          <button className={page === "setup" ? "active" : ""} onClick={() => setPage("setup")}>Setup</button>
        </nav>
        <div className="header-status">
          <StatusPill connected={status?.atlasConnected}>{status?.atlasConnected ? "Atlas connected" : "Curated demo"}</StatusPill>
          <div className="avatar">SK</div>
        </div>
      </header>
      {page === "setup"
        ? <Setup status={status} onStatusChange={refreshStatus} />
        : <Explorer status={status} />}
    </div>
  );
}

function Setup({ status, onStatusChange }) {
  const [form, setForm] = useState({ uri: "", databaseName: "monica_blast_radius", voyageApiKey: "" });
  const [busy, setBusy] = useState("");
  const [messages, setMessages] = useState([]);

  const update = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));
  const run = async (name, path, body = {}) => {
    setBusy(name);
    try {
      const result = await api(path, { method: "POST", body: JSON.stringify(body) });
      setMessages((current) => [{ ok: true, label: name, detail: summarizeResult(result) }, ...current].slice(0, 5));
      await onStatusChange();
    } catch (error) {
      setMessages((current) => [{ ok: false, label: name, detail: error.message }, ...current].slice(0, 5));
    } finally { setBusy(""); }
  };

  return (
    <main className="page setup-page">
      <div className="page-heading">
        <div><p className="eyebrow">Environment preparation</p><h1>Configure the blast-radius workspace</h1><p>Connect Atlas and Voyage, then initialize the curated dependency graph.</p></div>
        <StatusPill connected={status?.atlasConnected}>{status?.mode === "atlas" ? status.databaseName : "Local demo available"}</StatusPill>
      </div>

      <section className="setup-grid">
        <article className="panel setup-card wide">
          <Step number="1" title="Database & embedding connection" subtitle="Credentials are held by the server process and are never returned to the browser." />
          <div className="form-grid">
            <label className="field span-2"><span>MongoDB Atlas connection URI</span><input type="password" value={form.uri} onChange={update("uri")} placeholder="mongodb+srv://username:password@cluster.mongodb.net/" /></label>
            <label className="field"><span>Database name</span><input value={form.databaseName} onChange={update("databaseName")} /></label>
            <label className="field"><span>Embedding provider</span><div className="provider-choice selected">Voyage AI <small>voyage-3-lite · 512d</small></div></label>
            <label className="field span-2"><span>Voyage AI API key</span><input type="password" value={form.voyageApiKey} onChange={update("voyageApiKey")} placeholder="pa-••••••••••••••••" /></label>
          </div>
          <button className="primary-button" disabled={!!busy} onClick={() => run("Test connections", "/api/setup/test", form)}>{busy === "Test connections" ? "Testing…" : "Test connections"}</button>
        </article>

        <article className="panel setup-card">
          <Step number="2" title="Seed curated graph" subtitle="30 entities and 46 representative enterprise dependencies." />
          <ul className="check-list"><li>Stable application and service identifiers</li><li>Operational, access, and audit timestamps</li><li>Criticality, resilience, and ownership metadata</li></ul>
          <button className="secondary-button" disabled={!status?.atlasConnected || !!busy} onClick={() => run("Seed graph", "/api/setup/seed")}>{busy === "Seed graph" ? "Seeding…" : "Seed database"}</button>
        </article>

        <article className="panel setup-card">
          <Step number="3" title="Create indexes" subtitle="Graph, lexical Search, and Vector Search indexes." />
          <ul className="check-list"><li>Endpoint indexes for `$graphLookup`</li><li>Atlas Search for names and descriptions</li><li>512-dimensional cosine vector index</li></ul>
          <button className="secondary-button" disabled={!status?.atlasConnected || !!busy} onClick={() => run("Create indexes", "/api/setup/indexes")}>{busy === "Create indexes" ? "Creating…" : "Create indexes"}</button>
        </article>

        <article className="panel setup-card">
          <Step number="4" title="Generate embeddings" subtitle="Embed meaningful descriptions—not masked identifiers." />
          <ul className="check-list"><li>Voyage document embeddings</li><li>Batch updates with model provenance</li><li>Hybrid retrieval readiness</li></ul>
          <button className="secondary-button" disabled={!status?.voyageConnected || !status?.atlasConnected || !!busy} onClick={() => run("Generate embeddings", "/api/setup/embeddings")}>{busy === "Generate embeddings" ? "Generating…" : "Generate embeddings"}</button>
        </article>

        <article className="panel activity-card">
          <div className="activity-title"><h3>Setup activity</h3><span>{messages.length ? `${messages.length} recent` : "Waiting"}</span></div>
          {messages.length === 0 ? <div className="empty-activity">Run a setup step to see its result here.</div> : messages.map((message, index) => (
            <div className={`activity-row ${message.ok ? "success" : "failure"}`} key={`${message.label}-${index}`}><b>{message.ok ? "✓" : "!"}</b><span><strong>{message.label}</strong><small>{message.detail}</small></span></div>
          ))}
        </article>
      </section>
    </main>
  );
}

function summarizeResult(result) {
  if (result.entityCount) return `${result.entityCount} entities and ${result.dependencyCount} dependencies are ready.`;
  if (result.updated) return `${result.updated} entities embedded with ${result.model}.`;
  if (result.regularIndexes) return `${result.regularIndexes} regular indexes plus Atlas Search definitions processed.`;
  if (result.status) return `Atlas ${result.atlas?.ok ? "connected" : "not configured"}; Voyage ${result.voyage?.ok ? "connected" : "not configured"}.`;
  return "Completed successfully.";
}

function Step({ number, title, subtitle }) {
  return <div className="step-heading"><span>{number}</span><div><h2>{title}</h2><p>{subtitle}</p></div></div>;
}

function Explorer({ status }) {
  const [query, setQuery] = useState("payment");
  const [mode, setMode] = useState("hybrid");
  const [results, setResults] = useState([]);
  const [selected, setSelected] = useState(null);
  const [direction, setDirection] = useState("downstream");
  const [depth, setDepth] = useState(3);
  const [graph, setGraph] = useState(null);
  const [busy, setBusy] = useState(false);
  const [warning, setWarning] = useState("");

  const search = async (value = query, searchMode = mode) => {
    setBusy(true);
    try {
      const payload = await api(`/api/entities?q=${encodeURIComponent(value)}&mode=${searchMode}`);
      setResults(payload.results);
      setWarning(payload.warning || "");
      if (!selected && payload.results.length) setSelected(payload.results.find((item) => item._id === "payments") || payload.results[0]);
    } finally { setBusy(false); }
  };

  const analyze = async (entity = selected, analysisDirection = direction, analysisDepth = depth) => {
    if (!entity) return;
    setBusy(true);
    try {
      const payload = await api("/api/blast-radius", { method: "POST", body: JSON.stringify({ startId: entity._id, direction: analysisDirection, maxDepth: analysisDepth }) });
      setGraph(payload);
    } catch (error) { setWarning(error.message); }
    finally { setBusy(false); }
  };

  useEffect(() => { search("payment", "hybrid"); }, []);
  useEffect(() => { if (selected) analyze(selected, direction, depth); }, [selected, direction, depth]);

  const impacted = graph?.nodes?.filter((node) => node.distance > 0) || [];
  return (
    <main className="page explorer-page">
      <div className="explorer-heading">
        <div><p className="eyebrow">Dependency intelligence</p><h1>Blast Radius Explorer</h1></div>
        <div className="mode-label"><span>Analysis engine</span><b>{graph?.mode === "atlas-graphLookup" ? "Atlas · $graphLookup" : "Curated local graph"}</b></div>
      </div>

      <section className="search-workbench panel">
        <div className="search-row">
          <div className="search-input"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => event.key === "Enter" && search()} placeholder="Search a service, owner, database, or business function…" /><button onClick={() => search()}>{busy ? "Working…" : "Search"}</button></div>
          <div className="search-modes">{["lexical", "semantic", "hybrid"].map((item) => <button key={item} className={mode === item ? "active" : ""} onClick={() => { setMode(item); search(query, item); }}>{item}</button>)}</div>
        </div>
        {warning && <div className="warning-banner">Using curated fallback results · {warning}</div>}
        <div className="result-strip">
          {results.slice(0, 6).map((entity) => <button key={entity._id} className={selected?._id === entity._id ? "selected" : ""} onClick={() => setSelected(entity)}><i style={{ background: typeColors[entity.type] }} /><span><strong>{entity.displayName}</strong><small>{entity.type} · {entity.owner}</small></span></button>)}
        </div>
      </section>

      {selected && <section className="analysis-toolbar panel">
        <div className="selected-asset"><i style={{ background: typeColors[selected.type] }} /><div><span>Analyzing</span><strong>{selected.displayName}</strong></div><code>{selected.mne}</code></div>
        <div className="control-group"><label>Direction</label><div className="segmented">{["upstream", "downstream", "both"].map((item) => <button key={item} className={direction === item ? "active" : ""} onClick={() => setDirection(item)}>{item}</button>)}</div></div>
        <div className="control-group"><label>Traversal depth</label><div className="depth-control">{[1, 2, 3, 4, 5].map((item) => <button key={item} className={depth === item ? "active" : ""} onClick={() => setDepth(item)}>{item}</button>)}</div></div>
      </section>}

      <section className="metric-grid">
        <Metric label="Impacted entities" value={graph?.summary?.impactedCount ?? "—"} accent="teal" foot={`${direction} · ${depth} hop${depth === 1 ? "" : "s"}`} />
        <Metric label="Critical systems" value={graph?.summary?.criticalCount ?? "—"} accent="orange" foot="Tier 0 dependencies" />
        <Metric label="Dependencies" value={graph?.edges?.length ?? "—"} accent="blue" foot={`${graph?.summary?.protocols?.length || 0} protocols observed`} />
        <Metric label="Highest risk" value={impacted.length ? Math.max(...impacted.map((node) => node.impactScore)) : "—"} accent="pink" foot="Explainable score / 100" />
      </section>

      <section className="analysis-grid">
        <article className="panel graph-panel">
          <div className="panel-title"><div><h2>Dependency topology</h2><p>Directed relationships within the selected blast radius</p></div><div className="legend">{Object.entries(typeColors).slice(0, 5).map(([label, color]) => <span key={label}><i style={{ background: color }} />{label.toLowerCase()}</span>)}</div></div>
          {graph ? <GraphView graph={graph} rootId={selected?._id} onNodeClick={(id) => { const node = graph.nodes.find((item) => item._id === id); if (node) setSelected(node); }} /> : <div className="graph-loading">Preparing graph…</div>}
        </article>
        <article className="panel insight-panel">
          <div className="panel-title"><div><h2>Impact profile</h2><p>Reachability, criticality, and distance</p></div></div>
          <div className="risk-summary"><div className="risk-ring"><strong>{impacted.length ? Math.max(...impacted.map((node) => node.impactScore)) : 0}</strong><span>peak risk</span></div><p><strong>{graph?.summary?.criticalCount || 0} critical dependencies</strong> are reachable from {selected?.displayName}. Scores prioritize criticality and near-term dependency distance.</p></div>
          <div className="type-breakdown">
            {Object.entries(graph?.summary?.byType || {}).sort((a, b) => b[1].length - a[1].length).map(([type, entities]) => <div key={type}><span><i style={{ background: typeColors[type] || "#8ba0b8" }} />{type.toLowerCase()}</span><b>{entities.length}</b><em style={{ width: `${Math.max(8, entities.length / Math.max(1, impacted.length) * 100)}%`, background: typeColors[type] || "#8ba0b8" }} /></div>)}
          </div>
        </article>
      </section>

      <section className="panel impact-table-panel">
        <div className="panel-title"><div><h2>Affected systems</h2><p>Evidence-ranked entities with auditable dependency paths</p></div><span className="table-count">{impacted.length} results</span></div>
        <div className="table-scroll"><table><thead><tr><th>System</th><th>Type</th><th>Criticality</th><th>Distance</th><th>Accesses · 24h</th><th>Impact</th><th>Evidence path</th></tr></thead><tbody>
          {impacted.sort((a, b) => b.impactScore - a.impactScore).map((node) => <tr key={node._id}><td><strong>{node.displayName}</strong><small>{node.owner}</small></td><td><span className="type-badge"><i style={{ background: typeColors[node.type] }} />{node.type}</span></td><td><span className={`criticality ${node.criticality}`}>{node.criticality}</span></td><td>{node.distance} hop{node.distance === 1 ? "" : "s"}</td><td>{node.accessCount24h.toLocaleString()}</td><td><div className="score"><b>{node.impactScore}</b><span><i style={{ width: `${node.impactScore}%` }} /></span></div></td><td><span className="path-evidence" title={node.evidencePath.join(" → ")}>{node.evidencePath.join(" → ")}</span></td></tr>)}
        </tbody></table></div>
      </section>
    </main>
  );
}

function Metric({ label, value, accent, foot }) {
  return <article className={`panel metric-card ${accent}`}><span>{label}</span><strong>{value}</strong><small>{foot}</small></article>;
}

function GraphView({ graph, rootId, onNodeClick }) {
  const width = 920;
  const height = 480;
  const positions = useMemo(() => {
    const result = new Map();
    result.set(rootId, { x: width / 2, y: height / 2 });
    const groups = Object.groupBy(graph.nodes.filter((node) => node._id !== rootId), (node) => node.distance);
    Object.entries(groups).forEach(([distanceText, nodes]) => {
      const distance = Number(distanceText);
      const radiusX = Math.min(width * 0.43, 115 + distance * 105);
      const radiusY = Math.min(height * 0.42, 75 + distance * 58);
      nodes.forEach((node, index) => {
        const angle = -Math.PI / 2 + (index / nodes.length) * Math.PI * 2 + distance * 0.31;
        result.set(node._id, { x: width / 2 + Math.cos(angle) * radiusX, y: height / 2 + Math.sin(angle) * radiusY });
      });
    });
    return result;
  }, [graph, rootId]);

  return <div className="graph-canvas"><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Dependency graph">
    <defs><marker id="arrow" viewBox="0 0 10 10" refX="18" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#42617d" /></marker><filter id="glow"><feGaussianBlur stdDeviation="4" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>
    {[1,2,3,4,5].filter((distance) => graph.nodes.some((node) => node.distance === distance)).map((distance) => <ellipse key={distance} cx={width/2} cy={height/2} rx={Math.min(width*.43,115+distance*105)} ry={Math.min(height*.42,75+distance*58)} fill="none" stroke="#172b40" strokeDasharray="3 8" />)}
    {graph.edges.map((edge) => { const from = positions.get(edge.sourceEntityId); const to = positions.get(edge.targetEntityId); if (!from || !to) return null; return <g key={edge._id}><line x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke="#42617d" strokeWidth="1.5" markerEnd="url(#arrow)" /><text x={(from.x+to.x)/2} y={(from.y+to.y)/2-5} fill="#6f879e" fontSize="9" textAnchor="middle">{edge.protocol}</text></g>; })}
    {graph.nodes.map((node) => { const point = positions.get(node._id); const root = node._id === rootId; return <g key={node._id} transform={`translate(${point.x},${point.y})`} className="graph-node" onClick={() => onNodeClick(node._id)}><circle r={root ? 28 : 18} fill="#0d1c2d" stroke={typeColors[node.type] || "#8ba0b8"} strokeWidth={root ? 4 : 2.5} filter={root ? "url(#glow)" : undefined} /><circle r={root ? 8 : 5} fill={typeColors[node.type] || "#8ba0b8"} /><text y={root ? 45 : 34} textAnchor="middle" fill="#dbe7f2" fontSize={root ? 12 : 10} fontWeight="600">{node.displayName.length > 23 ? `${node.displayName.slice(0,21)}…` : node.displayName}</text>{!root && <text y="-25" textAnchor="middle" fill="#6f879e" fontSize="9">{node.distance} hop</text>}</g>; })}
  </svg></div>;
}

export default App;
