import { useState } from 'react';
import SearchPage from './pages/Search';
import SetupPage from './pages/Setup';
import GraphLookupPage from './pages/GraphLookup';

type Page = 'setup' | 'search' | 'graph';

export default function App() {
  const [page, setPage] = useState<Page>('setup');
  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">◉</span> Monica · Blast Radius Explorer
        </div>
        <nav>
          <button className={page === 'setup' ? 'active' : ''} onClick={() => setPage('setup')}>
            Setup
          </button>
          <button className={page === 'search' ? 'active' : ''} onClick={() => setPage('search')}>
            Search
          </button>
          <button className={page === 'graph' ? 'active' : ''} onClick={() => setPage('graph')}>
            Graph Lookup
          </button>
        </nav>
        <div className="topbar-note">MongoDB Atlas · $graphLookup · Atlas Search · Vector Search · $rankFusion</div>
      </header>
      <main>
        <div hidden={page !== 'setup'}>
          <SetupPage onDone={() => setPage('search')} />
        </div>
        <div hidden={page !== 'search'}>
          <SearchPage active={page === 'search'} />
        </div>
        <div hidden={page !== 'graph'}>
          <GraphLookupPage active={page === 'graph'} />
        </div>
      </main>
    </div>
  );
}
