import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type JobName, type JobState, type ProviderName, type StatusResponse, type TestConnectionResponse } from '../api/client';

const STEPS: { job: JobName; label: string; detail: string }[] = [
  { job: 'seedDatabase', label: 'Seed Database', detail: 'CSV subset → applications, services, dependencies, graph_edges + 30 assets with embeddings' },
  { job: 'seedCollections', label: 'Seed Collections', detail: '9 interlinked security collections (users, roles, devices, servers, networks, CVEs, logins, alerts, data stores)' },
  { job: 'createIndexes', label: 'Create Indexes', detail: 'Regular, Atlas Search and Vector Search indexes (recreates vector indexes on dimension mismatch)' },
  { job: 'eventEmbeddings', label: 'Generate Event Embeddings', detail: 'Embeds login event narratives with the selected provider/model' },
];

function fmtDate(v?: string) {
  return v ? new Date(v).toLocaleString() : '—';
}

export default function SetupPage({ onDone }: { onDone: () => void }) {
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [mongoUri, setMongoUri] = useState('');
  const [showUri, setShowUri] = useState(false);
  const [dbName, setDbName] = useState('monica_blast_radius');
  const [provider, setProvider] = useState<ProviderName>('voyage');
  const [apiKey, setApiKey] = useState('');
  const [dims, setDims] = useState(1024);
  const [advanced, setAdvanced] = useState(false);
  const [topApps, setTopApps] = useState(15);
  const [maxEdges, setMaxEdges] = useState(5000);
  const [includeIsolated, setIncludeIsolated] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestConnectionResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<number | undefined>(undefined);

  const refresh = useCallback(async () => {
    try {
      const s = await api.status();
      setStatus(s);
      return s;
    } catch (e) {
      setError((e as Error).message);
      return null;
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => window.clearTimeout(pollRef.current);
  }, [refresh]);

  const anyRunning = !!status && Object.values(status.jobs).some((j) => j.state === 'running');

  useEffect(() => {
    window.clearTimeout(pollRef.current);
    if (anyRunning) pollRef.current = window.setTimeout(() => void refresh(), 2000);
  }, [anyRunning, status, refresh]);

  const providerInfo = status?.defaults.providers[provider];
  useEffect(() => {
    if (providerInfo) setDims(providerInfo.defaultDims);
  }, [provider, providerInfo?.defaultDims]);

  async function testConnection() {
    setTesting(true);
    setError(null);
    setTestResult(null);
    try {
      setTestResult(await api.testConnection({ mongoUri, dbName, provider, apiKey, dims }));
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setTesting(false);
    }
  }

  async function run(job: JobName) {
    setError(null);
    try {
      if (job === 'seedDatabase') await api.seedDatabase({ topApps, maxEdges, includeIsolated });
      if (job === 'seedCollections') await api.seedCollections();
      if (job === 'createIndexes') await api.createIndexes();
      if (job === 'eventEmbeddings') await api.generateEventEmbeddings();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  const meta = status?.meta ?? undefined;
  const enabled: Record<JobName, boolean> = {
    seedDatabase: !!status?.connected,
    seedCollections: !!meta?.seededDatabaseAt,
    createIndexes: !!meta?.seededCollectionsAt,
    eventEmbeddings: !!meta?.indexesCreatedAt,
  };
  const doneAt: Record<JobName, string | undefined> = {
    seedDatabase: meta?.seededDatabaseAt,
    seedCollections: meta?.seededCollectionsAt,
    createIndexes: meta?.indexesCreatedAt,
    eventEmbeddings: meta?.eventEmbeddingsAt,
  };
  const providerMismatch =
    status?.connected && meta?.embeddingProvider && status.embedding && (meta.embeddingProvider !== status.embedding.provider || meta.embeddingDims !== status.embedding.dims);

  return (
    <div className="setup">
      <section className="card">
        <h2>1 · Connect</h2>
        <div className="form-grid">
          <label>
            MongoDB Atlas URI
            <div className="secret">
              <input
                type={showUri ? 'text' : 'password'}
                value={mongoUri}
                onChange={(e) => setMongoUri(e.target.value)}
                placeholder="mongodb+srv://user:password@cluster.xxxxx.mongodb.net/"
                autoComplete="off"
                spellCheck={false}
              />
              <button type="button" className="ghost" onClick={() => setShowUri((v) => !v)}>
                {showUri ? 'Hide' : 'Show'}
              </button>
            </div>
          </label>
          <label>
            Database name
            <input value={dbName} onChange={(e) => setDbName(e.target.value)} spellCheck={false} />
          </label>
          <label>
            Embedding provider
            <select value={provider} onChange={(e) => setProvider(e.target.value as ProviderName)}>
              <option value="voyage">VoyageAI via MongoDB ({status?.defaults.providers.voyage.model ?? 'voyage-4'})</option>
              <option value="openai">OpenAI ({status?.defaults.providers.openai.model ?? 'text-embedding-3-small'})</option>
            </select>
            {providerInfo && (
              <small>
                Endpoint: {providerInfo.endpointHost} · model {providerInfo.model}
              </small>
            )}
          </label>
          <label>
            {provider === 'voyage' ? 'Atlas Model API key (VoyageAI)' : 'OpenAI API key'}
            <input type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} autoComplete="off" spellCheck={false} />
          </label>
        </div>

        <button type="button" className="link" onClick={() => setAdvanced((v) => !v)}>
          {advanced ? '▾' : '▸'} Advanced options
        </button>
        {advanced && (
          <div className="form-grid advanced">
            <label>
              Embedding dimensions
              <select value={dims} onChange={(e) => setDims(Number(e.target.value))}>
                {(providerInfo?.allowedDims ?? [dims]).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </label>
            <label>
              CSV subset · top applications
              <input type="number" min={1} max={954} value={topApps} onChange={(e) => setTopApps(Number(e.target.value))} />
            </label>
            <label>
              CSV subset · max edges
              <input type="number" min={100} max={60000} step={500} value={maxEdges} onChange={(e) => setMaxEdges(Number(e.target.value))} />
            </label>
            <label className="checkbox">
              <input type="checkbox" checked={includeIsolated} onChange={(e) => setIncludeIsolated(e.target.checked)} />
              Include isolated services (no dependencies)
            </label>
          </div>
        )}

        <div className="actions">
          <button className="primary" disabled={testing || !mongoUri || !apiKey || !dbName} onClick={testConnection}>
            {testing ? 'Testing…' : 'Test / Establish Connections & API Key'}
          </button>
        </div>
        {testResult && (
          <div className="notice ok">
            Connected to MongoDB {testResult.serverVersion} {testResult.isAtlas ? '(Atlas)' : ''} · {testResult.embedding.model} via{' '}
            {testResult.embedding.endpointHost} returned {testResult.embedding.dims}-dim vectors.
            {testResult.warnings.map((w) => (
              <div key={w} className="warn">
                ⚠ {w}
              </div>
            ))}
          </div>
        )}
        {error && <div className="notice error">{error}</div>}
      </section>

      <section className="card">
        <h2>2 · Build the dataset</h2>
        {providerMismatch && (
          <div className="notice warn">
            Data was embedded with {meta?.embeddingProvider}/{meta?.embeddingModel} ({meta?.embeddingDims} dims). Re-run Seed Database to re-embed
            with the current provider.
          </div>
        )}
        <ol className="steps">
          {STEPS.map((step) => {
            const job: JobState | undefined = status?.jobs[step.job];
            return (
              <li key={step.job} className={`step ${job?.state ?? 'idle'}`}>
                <div className="step-head">
                  <button className="primary" disabled={!enabled[step.job] || anyRunning} onClick={() => run(step.job)}>
                    {step.label}
                  </button>
                  <div>
                    <div className="step-detail">{step.detail}</div>
                    <div className="step-meta">Last completed: {fmtDate(doneAt[step.job])}</div>
                  </div>
                </div>
                {job && job.state !== 'idle' && (
                  <div className="job">
                    <div className="progress">
                      <div style={{ width: `${Math.round(job.progress * 100)}%` }} />
                    </div>
                    <span className={`job-msg ${job.state}`}>
                      {job.state === 'running' ? '⏳' : job.state === 'done' ? '✔' : '✖'} {job.message}
                    </span>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
        <div className="actions">
          <button className="secondary" disabled={!meta?.eventEmbeddingsAt} onClick={onDone}>
            Go to Search →
          </button>
        </div>
      </section>

      <section className="card status">
        <h2>Status</h2>
        {!status?.connected ? (
          <p className="muted">Not connected.</p>
        ) : (
          <>
            <div className="kv">
              <span>Cluster</span>
              <b>
                MongoDB {status.serverVersion} {status.isAtlas ? '· Atlas' : '· not Atlas'}
              </b>
              <span>Database</span>
              <b>{status.dbName}</b>
              <span>Embeddings</span>
              <b>
                {status.embedding?.model} · {status.embedding?.dims} dims · {status.embedding?.endpointHost}
              </b>
              {meta?.subset && (
                <>
                  <span>CSV subset</span>
                  <b>
                    top {String(meta.subset.topApps)} apps · {String(meta.subset.rowsSelected)} of {String(meta.subset.csvRows)} rows →{' '}
                    {String(meta.subset.services)} services, {String(meta.subset.dependencies)} dependencies, {String(meta.subset.applications)} apps
                  </b>
                </>
              )}
            </div>
            <h3>Collections</h3>
            <div className="counts">
              {Object.entries(status.counts ?? {})
                .filter(([k]) => k !== '_meta')
                .map(([k, v]) => (
                  <div key={k}>
                    <span>{k}</span>
                    <b>{v.toLocaleString()}</b>
                  </div>
                ))}
            </div>
            <h3>Atlas Search / Vector Search indexes</h3>
            {status.searchIndexError && <div className="notice error">{status.searchIndexError}</div>}
            {status.searchIndexes?.length ? (
              <table className="table">
                <thead>
                  <tr>
                    <th>Collection</th>
                    <th>Index</th>
                    <th>Type</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {status.searchIndexes.map((i) => (
                    <tr key={i.name}>
                      <td>{i.collection}</td>
                      <td>{i.name}</td>
                      <td>{i.type}</td>
                      <td className={i.queryable ? 'ok' : 'pending'}>{i.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <p className="muted">No search indexes yet.</p>
            )}
            <button className="ghost" onClick={() => void refresh()}>
              Refresh
            </button>
          </>
        )}
      </section>
    </div>
  );
}
