import type { GraphLink, GraphNode } from '../../api/client';
import { categoryKey, NODE_CATEGORIES, REL_STYLES } from './graphStyles';

interface Props {
  nodes: GraphNode[];
  links: GraphLink[];
  hiddenCategories: Set<string>;
  hiddenRelTypes: Set<string>;
  onToggleCategory: (key: string) => void;
  onToggleRelType: (key: string) => void;
  onSetAll: (kind: 'categories' | 'relTypes', visible: boolean) => void;
}

export default function Legend({ nodes, links, hiddenCategories, hiddenRelTypes, onToggleCategory, onToggleRelType, onSetAll }: Props) {
  const catCounts = new Map<string, number>();
  for (const n of nodes) catCounts.set(categoryKey(n), (catCounts.get(categoryKey(n)) ?? 0) + 1);
  const relCounts = new Map<string, number>();
  for (const l of links) relCounts.set(l.relType, (relCounts.get(l.relType) ?? 0) + 1);

  return (
    <div className="legend">
      <div className="legend-head">
        <h4>Nodes</h4>
        <span>
          <button className="link" onClick={() => onSetAll('categories', true)}>all</button> ·{' '}
          <button className="link" onClick={() => onSetAll('categories', false)}>none</button>
        </span>
      </div>
      {NODE_CATEGORIES.map((c) => {
        const count = catCounts.get(c.key) ?? 0;
        return (
          <label key={c.key} className={`legend-item ${count ? '' : 'empty'}`}>
            <input type="checkbox" checked={!hiddenCategories.has(c.key)} onChange={() => onToggleCategory(c.key)} />
            <span className="swatch" style={{ background: c.color }} />
            {c.label}
            <span className="count">{count}</span>
          </label>
        );
      })}
      <div className="legend-head">
        <h4>Relationships</h4>
        <span>
          <button className="link" onClick={() => onSetAll('relTypes', true)}>all</button> ·{' '}
          <button className="link" onClick={() => onSetAll('relTypes', false)}>none</button>
        </span>
      </div>
      {REL_STYLES.map((r) => {
        const count = relCounts.get(r.key) ?? 0;
        return (
          <label key={r.key} className={`legend-item ${count ? '' : 'empty'}`} title={r.description}>
            <input type="checkbox" checked={!hiddenRelTypes.has(r.key)} onChange={() => onToggleRelType(r.key)} />
            <svg width="28" height="10" className="line-swatch">
              <line x1="1" y1="5" x2="27" y2="5" stroke={r.color} strokeWidth={Math.max(1.5, r.width)} strokeDasharray={r.dash} />
            </svg>
            {r.key}
            <span className="count">{count}</span>
          </label>
        );
      })}
    </div>
  );
}
