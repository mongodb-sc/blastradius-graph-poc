import { useCallback, useEffect, useState } from 'react';
import { api, type BlastRadiusResponse, type Direction, type GraphLink, type GraphNode } from '../api/client';
import ForceGraph from './graph/ForceGraph';
import { ALL_REL_TYPES, categoryOf, NODE_CATEGORIES, REL_PRESETS } from './graph/graphStyles';
import Legend from './graph/Legend';

interface Props {
  origin: { nodeId: string; label: string };
  onClose: () => void;
  graphClient?: {
    blastRadius: typeof api.blastRadius;
    neighbors: typeof api.neighbors;
  };
}

const linkKey = (l: GraphLink) => `${l.source}|${l.target}|${l.relType}|${l.protocol ?? ''}`;
const KIND_LABEL = Object.fromEntries(NODE_CATEGORIES.map((c) => [c.key, c.label]));

function toggle(set: Set<string>, key: string): Set<string> {
  const next = new Set(set);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  return next;
}

export default function BlastRadiusView({ origin, onClose, graphClient = api }: Props) {
  const [startId, setStartId] = useState(origin.nodeId);
  const [direction, setDirection] = useState<Direction>('both');
  const [depth, setDepth] = useState(2);
  const [preset, setPreset] = useState('all');
  const [relTypes, setRelTypes] = useState<string[]>(ALL_REL_TYPES);
  const [data, setData] = useState<BlastRadiusResponse | null>(null);
  const [nodes, setNodes] = useState<GraphNode[]>([]);
  const [links, setLinks] = useState<GraphLink[]>([]);
  const [hiddenCategories, setHiddenCategories] = useState<Set<string>>(new Set());
  const [hiddenRelTypes, setHiddenRelTypes] = useState<Set<string>>(new Set());
  const [allLabels, setAllLabels] = useState(false);
  const [edgeLabels, setEdgeLabels] = useState(false);
  const [radial, setRadial] = useState(true);
  const [selected, setSelected] = useState<GraphNode | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPipeline, setShowPipeline] = useState(false);

  useEffect(() => setStartId(origin.nodeId), [origin.nodeId]);

  const run = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await graphClient.blastRadius({ nodeId: startId, direction, depth, relTypes, allRelTypes: ALL_REL_TYPES.length });
      setData(res);
      setNodes(res.nodes);
      setLinks(res.links);
      setSelected(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [startId, direction, depth, relTypes, graphClient]);

  useEffect(() => {
    void run();
  }, [run]);

  async function expand(n: GraphNode) {
    try {
      const res = await graphClient.neighbors(n.id);
      setNodes((prev) => {
        const have = new Set(prev.map((x) => x.id));
        const parentHop = n.hop ?? 0;
        return [...prev, ...res.nodes.filter((x) => !have.has(x.id)).map((x) => ({ ...x, hop: parentHop + 1 }))];
      });
      setLinks((prev) => {
        const have = new Set(prev.map(linkKey));
        return [...prev, ...res.links.filter((l) => !have.has(linkKey(l)))];
      });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const s = data?.stats;
  const hops = s ? Object.entries(s.byHop).sort((a, b) => Number(a[0]) - Number(b[0])) : [];

  return (
    <section className="card blast">
      <div className="blast-head">
        <div>
          <h2>Blast radius</h2>
          <div className="muted">
            Origin: <b>{startId === origin.nodeId ? origin.label : startId}</b> <code>{startId}</code>
          </div>
        </div>
        <button className="ghost" onClick={onClose}>
          ✕ Close
        </button>
      </div>

      <div className="blast-controls">
        <label>
          Direction
          <select value={direction} onChange={(e) => setDirection(e.target.value as Direction)}>
            <option value="both">Both (undirected spread)</option>
            <option value="downstream">Downstream (what it can reach)</option>
            <option value="upstream">Upstream (who depends on it)</option>
          </select>
        </label>
        <label>
          Depth: {depth} hop{depth > 1 ? 's' : ''}
          <input type="range" min={1} max={6} value={depth} onChange={(e) => setDepth(Number(e.target.value))} />
        </label>
        <label>
          Traverse
          <select
            value={preset}
            onChange={(e) => {
              setPreset(e.target.value);
              setRelTypes(REL_PRESETS.find((p) => p.key === e.target.value)?.relTypes ?? ALL_REL_TYPES);
            }}
          >
            {REL_PRESETS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={radial} onChange={(e) => setRadial(e.target.checked)} /> Blast rings
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={allLabels} onChange={(e) => setAllLabels(e.target.checked)} /> All node labels
        </label>
        <label className="checkbox">
          <input type="checkbox" checked={edgeLabels} onChange={(e) => setEdgeLabels(e.target.checked)} /> Edge labels
        </label>
        <button className="primary" onClick={() => void run()} disabled={loading}>
          {loading ? 'Running…' : 'Re-run'}
        </button>
      </div>

      {error && <div className="notice error">{error}</div>}
      {data?.truncated && (
        <div className="notice warn">
          Reached {data.totalReached.toLocaleString()} nodes; showing the closest {data.nodes.length.toLocaleString()}. Reduce depth or narrow the
          relationship types.
        </div>
      )}

      <div className="blast-body">
        <Legend
          nodes={nodes}
          links={links}
          hiddenCategories={hiddenCategories}
          hiddenRelTypes={hiddenRelTypes}
          onToggleCategory={(k) => setHiddenCategories((p) => toggle(p, k))}
          onToggleRelType={(k) => setHiddenRelTypes((p) => toggle(p, k))}
          onSetAll={(kind, visible) => {
            if (kind === 'categories') setHiddenCategories(visible ? new Set() : new Set(NODE_CATEGORIES.map((c) => c.key)));
            else setHiddenRelTypes(visible ? new Set() : new Set(ALL_REL_TYPES));
          }}
        />
        <div className="graph-area">
          {loading && !nodes.length ? (
            <div className="muted center">Running $graphLookup…</div>
          ) : (
            <ForceGraph
              nodes={nodes}
              links={links}
              startId={startId}
              hiddenCategories={hiddenCategories}
              hiddenRelTypes={hiddenRelTypes}
              allLabels={allLabels}
              edgeLabels={edgeLabels}
              radial={radial}
              selectedId={selected?.id ?? null}
              onSelect={setSelected}
              onExpand={(n) => void expand(n)}
            />
          )}
        </div>
        <aside className="blast-side">
          {s && (
            <div className={`score ${s.rating.toLowerCase()}`}>
              <div className="score-value">{s.score}</div>
              <div>
                <div className="score-rating">{s.rating} blast radius</div>
                <div className="muted">
                  {s.impactedNodes.toLocaleString()} nodes · {s.links.toLocaleString()} links · {data?.queryMs} ms
                </div>
              </div>
            </div>
          )}
          {s && (
            <div className="kv small">
              <span>Impacted applications</span>
              <b>{s.impactedApplications}</b>
              <span>Cross-app links</span>
              <b>{s.crossAppLinks}</b>
              <span>External (_NA_) deps</span>
              <b>{s.externalDependencies}</b>
              <span>Sensitive data stores</span>
              <b>{s.sensitiveDataStores}</b>
              <span>Privileged users</span>
              <b>{s.privilegedUsers}</b>
              <span>Critical CVEs</span>
              <b>{s.criticalVulnerabilities}</b>
            </div>
          )}
          {s && (
            <>
              <h4>Nodes per hop</h4>
              <div className="bars">
                {hops.map(([hop, count]) => (
                  <div key={hop} className="bar-row">
                    <span>hop {hop}</span>
                    <div className="bar">
                      <div style={{ width: `${(100 * count) / Math.max(...hops.map(([, c]) => c))}%` }} />
                    </div>
                    <b>{count}</b>
                  </div>
                ))}
              </div>
              <h4>Impacted by type</h4>
              <div className="chips">
                {Object.entries(s.bySubtype)
                  .sort((a, b) => b[1] - a[1])
                  .map(([k, v]) => {
                    const [kind, subtype] = k.split(':');
                    const cat = categoryOf({ kind: kind as GraphNode['kind'], subtype });
                    return (
                      <span key={k} className="chip" style={{ borderColor: cat.color }}>
                        {KIND_LABEL[kind] ?? cat.label}
                        {kind === 'svc' || kind === 'app' ? '' : ` · ${subtype}`} <b>{v}</b>
                      </span>
                    );
                  })}
              </div>
            </>
          )}

          {selected && (
            <div className="node-detail">
              <h4>
                <span className="swatch" style={{ background: categoryOf(selected).color }} /> {selected.label}
              </h4>
              <div className="muted">
                {categoryOf(selected).label} · {selected.subtype} · <code>{selected.id}</code>
                {selected.hop !== null && ` · hop ${selected.hop}`}
              </div>
              <div className="actions">
                <button className="secondary" onClick={() => void expand(selected)}>
                  Expand neighbors
                </button>
                <button className="secondary" onClick={() => setStartId(selected.id)} disabled={selected.id === startId}>
                  Set as origin
                </button>
              </div>
              <dl>
                {Object.entries(selected.attrs).map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{Array.isArray(v) ? v.join(', ') : typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
        </aside>
      </div>

      <button className="link" onClick={() => setShowPipeline((v) => !v)}>
        {showPipeline ? '▾' : '▸'} Show $graphLookup pipeline
      </button>
      {showPipeline && data && <pre className="code">{JSON.stringify(data.pipeline, null, 2)}</pre>}
    </section>
  );
}
