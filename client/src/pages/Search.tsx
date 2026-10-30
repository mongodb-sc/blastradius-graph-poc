import { useEffect, useState } from 'react';
import { api, type SearchCollectionInfo, type SearchResponse } from '../api/client';
import BlastRadiusView from '../components/BlastRadiusView';

type Mode = 'text' | 'vector' | 'hybrid';

const SCENARIOS: { label: string; collection: string; mode: Mode; q: string }[] = [
  { label: 'Suspicious logins (vector)', collection: 'login_events', mode: 'vector', q: 'login from a new foreign country right after an office login to a production database server' },
  { label: 'Messaging RCE CVE (hybrid)', collection: 'vulnerabilities', mode: 'hybrid', q: 'remote code execution in messaging broker' },
  { label: 'Payment data assets (hybrid)', collection: 'assets', mode: 'hybrid', q: 'payments database with highly confidential client data' },
  { label: 'Mission-critical apps (vector)', collection: 'applications', mode: 'vector', q: 'mission critical settlement application with many upstream dependents' },
  { label: 'MongoDB services (text)', collection: 'services', mode: 'text', q: 'Mongo DB' },
];

export default function SearchPage({ active }: { active: boolean }) {
  const [collections, setCollections] = useState<SearchCollectionInfo[]>([]);
  const [collection, setCollection] = useState('assets');
  const [mode, setMode] = useState<Mode>('hybrid');
  const [q, setQ] = useState('');
  const [vectorWeight, setVectorWeight] = useState(0.5);
  const [filters, setFilters] = useState<Record<string, string[]>>({});
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [facets, setFacets] = useState<SearchResponse['facets']>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPipeline, setShowPipeline] = useState(false);
  const [origin, setOrigin] = useState<{ nodeId: string; label: string } | null>(null);
  const [manualNode, setManualNode] = useState('');

  useEffect(() => {
    if (active && !collections.length) api.searchCollections().then(setCollections).catch((e: Error) => setError(e.message));
  }, [active, collections.length]);

  const info = collections.find((c) => c.key === collection);
  const effectiveMode: Mode = info && !info.vector ? 'text' : mode;

  async function search(over?: Partial<{ collection: string; mode: Mode; q: string; filters: Record<string, string[]> }>) {
    const p = { collection, mode: effectiveMode, q, filters, ...over };
    setLoading(true);
    setError(null);
    try {
      const main = api.search(p.mode, { collection: p.collection, q: p.q, filters: p.filters, vectorWeight });
      const facetReq = p.mode === 'text' ? null : api.search('text', { collection: p.collection, q: '', filters: {}, limit: 1 });
      const [res, facetRes] = await Promise.all([main, facetReq]);
      setResponse(res);
      setFacets((p.mode === 'text' ? res.facets : facetRes?.facets) ?? {});
    } catch (e) {
      setError((e as Error).message);
      setResponse(null);
    } finally {
      setLoading(false);
    }
  }

  function changeCollection(key: string) {
    setCollection(key);
    setFilters({});
    setFacets({});
    setResponse(null);
  }

  function toggleFilter(field: string, value: string) {
    const cur = filters[field] ?? [];
    const next = cur.includes(value) ? cur.filter((v) => v !== value) : [...cur, value];
    const nf = { ...filters, [field]: next };
    if (!next.length) delete nf[field];
    setFilters(nf);
    void search({ filters: nf });
  }

  function runScenario(s: (typeof SCENARIOS)[number]) {
    setCollection(s.collection);
    setMode(s.mode);
    setQ(s.q);
    setFilters({});
    void search({ collection: s.collection, mode: s.mode, q: s.q, filters: {} });
  }

  return (
    <div className="search-page">
      <section className="card">
        <div className="scenarios">
          <span className="muted">Demo scenarios:</span>
          {SCENARIOS.map((s) => (
            <button key={s.label} className="chip-btn" onClick={() => runScenario(s)}>
              {s.label}
            </button>
          ))}
        </div>
        <form
          className="search-bar"
          onSubmit={(e) => {
            e.preventDefault();
            void search();
          }}
        >
          <select value={collection} onChange={(e) => changeCollection(e.target.value)}>
            {collections.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </select>
          <div className="segmented">
            {(['text', 'vector', 'hybrid'] as Mode[]).map((m) => (
              <button
                type="button"
                key={m}
                className={effectiveMode === m ? 'active' : ''}
                disabled={m !== 'text' && !!info && !info.vector}
                onClick={() => setMode(m)}
                title={m === 'text' ? 'Atlas Search ($search)' : m === 'vector' ? 'Vector Search ($vectorSearch)' : 'Hybrid ($rankFusion)'}
              >
                {m === 'text' ? 'Text' : m === 'vector' ? 'Vector' : 'Hybrid'}
              </button>
            ))}
          </div>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search assets, apps, services, CVEs, login events…" />
          <button className="primary" type="submit" disabled={loading}>
            {loading ? 'Searching…' : 'Search'}
          </button>
        </form>
        {effectiveMode === 'hybrid' && (
          <div className="weight">
            <span>Text {Math.round((1 - vectorWeight) * 100)}%</span>
            <input type="range" min={0.05} max={0.95} step={0.05} value={vectorWeight} onChange={(e) => setVectorWeight(Number(e.target.value))} />
            <span>Vector {Math.round(vectorWeight * 100)}%</span>
          </div>
        )}
        <form
          className="manual-node"
          onSubmit={(e) => {
            e.preventDefault();
            if (manualNode.trim()) setOrigin({ nodeId: manualNode.trim(), label: manualNode.trim() });
          }}
        >
          <span className="muted">Or start a blast radius from a node id:</span>
          <input value={manualNode} onChange={(e) => setManualNode(e.target.value)} placeholder="svc:N-b29570cad8 · app:A-6a8b128586 · user:U-0001" />
          <button className="secondary" type="submit">
            Blast radius
          </button>
        </form>
        {error && <div className="notice error">{error}</div>}
      </section>

      {origin && <BlastRadiusView key={origin.nodeId} origin={origin} onClose={() => setOrigin(null)} />}

      <div className="search-body">
        <aside className="card facets">
          <h3>Filters</h3>
          {effectiveMode !== 'text' && <p className="muted small">Counts are for the whole collection.</p>}
          {Object.entries(facets ?? {}).map(([field, buckets]) => (
            <div key={field} className="facet">
              <h4>{field}</h4>
              {buckets.map((b) => (
                <label key={b.value} className="checkbox">
                  <input type="checkbox" checked={filters[field]?.includes(b.value) ?? false} onChange={() => toggleFilter(field, b.value)} />
                  {b.value} <span className="count">{b.count}</span>
                </label>
              ))}
            </div>
          ))}
          {!Object.keys(facets ?? {}).length && <p className="muted small">Run a search to see filters.</p>}
        </aside>

        <section className="card results">
          <div className="results-head">
            <h3>
              Results {response && <span className="muted">({response.results.length}{response.total !== undefined ? ` of ~${response.total}` : ''})</span>}
            </h3>
            {response && (
              <button className="link" onClick={() => setShowPipeline((v) => !v)}>
                {showPipeline ? 'Hide' : 'Show'} query
              </button>
            )}
          </div>
          {showPipeline && response && <pre className="code">{JSON.stringify(response.pipeline, null, 2)}</pre>}
          {response?.results.map((r) => (
            <article key={`${r.collection}:${r.id}`} className="result">
              <div className="result-head">
                <div>
                  <div className="result-title">{r.title}</div>
                  <div className="muted small">{r.subtitle}</div>
                </div>
                <div className="result-actions">
                  {r.score !== undefined && <span className="score-pill">{r.score.toFixed(4)}</span>}
                  <button className="primary small" onClick={() => setOrigin({ nodeId: r.nodeId, label: r.title })}>
                    Show blast radius
                  </button>
                </div>
              </div>
              <p className="result-desc">{r.description}</p>
              <div className="badges">
                {r.badges.filter(Boolean).map((b, i) => (
                  <span key={`${b}-${i}`} className="badge">
                    {b}
                  </span>
                ))}
              </div>
            </article>
          ))}
          {response && !response.results.length && <p className="muted">No results.</p>}
        </section>
      </div>
    </div>
  );
}
