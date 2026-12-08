import * as d3 from 'd3';
import { useEffect, useRef } from 'react';
import type { GraphLink, GraphNode } from '../../api/client';
import { categoryKey, categoryOf, CRITICALITY_SIZE, REL_BY_KEY, REL_STYLES } from './graphStyles';

interface SimNode extends d3.SimulationNodeDatum {
  id: string;
  data: GraphNode;
  r: number;
}

interface SimLink extends d3.SimulationLinkDatum<SimNode> {
  data: GraphLink;
  curve: number;
}

export interface ForceGraphProps {
  nodes: GraphNode[];
  links: GraphLink[];
  startId: string;
  hiddenCategories: Set<string>;
  hiddenRelTypes: Set<string>;
  allLabels: boolean;
  edgeLabels: boolean;
  radial: boolean;
  selectedId: string | null;
  onSelect: (n: GraphNode | null) => void;
  onExpand: (n: GraphNode) => void;
}

function linkGeometry(l: SimLink) {
  const s = l.source as SimNode;
  const t = l.target as SimNode;
  const sx = s.x ?? 0;
  const sy = s.y ?? 0;
  const tx0 = t.x ?? 0;
  const ty0 = t.y ?? 0;
  const dx = tx0 - sx;
  const dy = ty0 - sy;
  const len = Math.hypot(dx, dy) || 1;
  const off = l.curve * len;
  const cx = (sx + tx0) / 2 + (-dy / len) * off;
  const cy = (sy + ty0) / 2 + (dx / len) * off;
  const ex = tx0 - cx;
  const ey = ty0 - cy;
  const el = Math.hypot(ex, ey) || 1;
  const tx = tx0 - (ex / el) * (t.r + 3);
  const ty = ty0 - (ey / el) * (t.r + 3);
  return { sx, sy, cx, cy, tx, ty, off };
}

function linkPath(l: SimLink): string {
  const g = linkGeometry(l);
  return g.off === 0 ? `M${g.sx},${g.sy}L${g.tx},${g.ty}` : `M${g.sx},${g.sy}Q${g.cx},${g.cy} ${g.tx},${g.ty}`;
}

function fmtAttr(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (Array.isArray(v)) return v.join(', ');
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}

export default function ForceGraph(props: ForceGraphProps) {
  const { nodes, links, startId, hiddenCategories, hiddenRelTypes, allLabels, edgeLabels, radial, selectedId } = props;
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, { x?: number; y?: number; fx?: number | null; fy?: number | null }>());
  const zoomRef = useRef<d3.ZoomTransform>(d3.zoomIdentity);
  const callbacks = useRef({ onSelect: props.onSelect, onExpand: props.onExpand });
  callbacks.current = { onSelect: props.onSelect, onExpand: props.onExpand };

  // Must run before the build effect so a new origin starts from a clean layout.
  useEffect(() => {
    positions.current.clear();
    zoomRef.current = d3.zoomIdentity;
  }, [startId]);

  useEffect(() => {
    const wrap = wrapRef.current!;
    const tip = tipRef.current!;
    const width = wrap.clientWidth || 900;
    const height = wrap.clientHeight || 600;
    const svg = d3.select(svgRef.current!).attr('viewBox', `${-width / 2} ${-height / 2} ${width} ${height}`);
    svg.selectAll('*').remove();

    const visible = nodes.filter((n) => n.id === startId || !hiddenCategories.has(categoryKey(n)));
    const ids = new Set(visible.map((n) => n.id));
    const visLinks = links.filter((l) => !hiddenRelTypes.has(l.relType) && ids.has(l.source) && ids.has(l.target));
    const degree = new Map<string, number>();
    for (const l of visLinks) {
      degree.set(l.source, (degree.get(l.source) ?? 0) + 1);
      degree.set(l.target, (degree.get(l.target) ?? 0) + 1);
    }
    const big = visible.length > 400;

    const simNodes: SimNode[] = visible.map((n) => {
      const p = positions.current.get(n.id);
      const isStart = n.id === startId;
      return {
        id: n.id,
        data: n,
        r: isStart ? 14 : 5 + (CRITICALITY_SIZE[n.criticality ?? ''] ?? 0) + Math.min(6, Math.sqrt(degree.get(n.id) ?? 0)),
        x: p?.x,
        y: p?.y,
        fx: isStart ? 0 : (p?.fx ?? null),
        fy: isStart ? 0 : (p?.fy ?? null),
      };
    });

    // Spread parallel / reciprocal edges between the same pair into separate arcs.
    const simLinks: SimLink[] = visLinks.map((l) => ({ source: l.source, target: l.target, data: l, curve: 0 }));
    const groups = new Map<string, SimLink[]>();
    for (const l of simLinks) {
      const a = l.data.source;
      const b = l.data.target;
      const k = a < b ? `${a}|${b}` : `${b}|${a}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(l);
    }
    for (const group of groups.values()) {
      if (group.length < 2) continue;
      group.forEach((l, i) => {
        const sign = l.data.source < l.data.target ? 1 : -1;
        l.curve = sign * (i - (group.length - 1) / 2) * 0.35 || sign * 0.12;
      });
    }

    const defs = svg.append('defs');
    for (const r of REL_STYLES) {
      defs
        .append('marker')
        .attr('id', `arrow-${r.key}`)
        .attr('viewBox', '0 -5 10 10')
        .attr('refX', 9)
        .attr('refY', 0)
        .attr('markerWidth', 7)
        .attr('markerHeight', 7)
        .attr('orient', 'auto')
        .append('path')
        .attr('d', 'M0,-4L10,0L0,4')
        .attr('fill', r.color);
    }

    const g = svg.append('g');
    const zoom = d3
      .zoom<SVGSVGElement, unknown>()
      .scaleExtent([0.05, 8])
      .on('zoom', (e: d3.D3ZoomEvent<SVGSVGElement, unknown>) => {
        zoomRef.current = e.transform;
        g.attr('transform', e.transform.toString());
      });
    svg.call(zoom).on('dblclick.zoom', null);
    svg.call(zoom.transform, zoomRef.current);
    svg.on('click', () => callbacks.current.onSelect(null));

    const showTip = (event: MouseEvent, html: string) => {
      const [x, y] = d3.pointer(event, wrap);
      tip.innerHTML = html;
      tip.style.display = 'block';
      tip.style.left = `${x + 14}px`;
      tip.style.top = `${y + 10}px`;
    };
    const hideTip = () => {
      tip.style.display = 'none';
    };
    const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

    const linkSel = g
      .append('g')
      .attr('fill', 'none')
      .selectAll<SVGPathElement, SimLink>('path')
      .data(simLinks)
      .join('path')
      .attr('class', 'edge')
      .attr('stroke', (d) => REL_BY_KEY.get(d.data.relType)?.color ?? '#999')
      .attr('stroke-width', (d) => REL_BY_KEY.get(d.data.relType)?.width ?? 1)
      .attr('stroke-dasharray', (d) => REL_BY_KEY.get(d.data.relType)?.dash ?? '')
      .attr('stroke-opacity', 0.75)
      .attr('marker-end', (d) => `url(#arrow-${d.data.relType})`)
      .on('mouseover', (event: MouseEvent, d) => {
        const attrs = Object.entries(d.data.attrs ?? {})
          .map(([k, v]) => `${esc(k)}: ${esc(fmtAttr(v))}`)
          .join('<br/>');
        showTip(
          event,
          `<b>${esc(d.data.relType)}</b>${d.data.protocol ? ` · ${esc(d.data.protocol)}` : ''}<br/>${esc(d.data.source)} → ${esc(d.data.target)}${attrs ? `<br/>${attrs}` : ''}`,
        );
      })
      .on('mouseout', hideTip);

    const edgeLabelSel = edgeLabels
      ? g
          .append('g')
          .selectAll<SVGTextElement, SimLink>('text')
          .data(simLinks)
          .join('text')
          .attr('class', 'edge-label')
          .attr('text-anchor', 'middle')
          .text((d) => (d.data.protocol ? `${d.data.relType} · ${d.data.protocol}` : d.data.relType))
      : null;

    const nodeSel = g
      .append('g')
      .selectAll<SVGGElement, SimNode>('g')
      .data(simNodes)
      .join('g')
      .attr('class', 'node');

    nodeSel
      .filter((d) => d.id === startId)
      .append('circle')
      .attr('class', 'origin-ring')
      .attr('r', (d) => d.r + 7);

    nodeSel
      .append('path')
      .attr('class', 'shape')
      .attr('d', (d) => d3.symbol(categoryOf(d.data).symbol, Math.PI * d.r * d.r)())
      .attr('fill', (d) => categoryOf(d.data).color)
      .attr('stroke', (d) => (d.id === startId ? '#ffffff' : '#0b1220'))
      .attr('stroke-width', (d) => (d.id === startId ? 3 : 1.2))
      .attr('opacity', (d) => (d.data.hop === null ? 1 : Math.max(0.45, 1 - d.data.hop * 0.12)));

    nodeSel
      .filter((d) => allLabels || d.id === startId || (d.data.hop !== null && d.data.hop <= 1 && !big) || (!big && d.data.kind === 'app'))
      .append('text')
      .attr('class', 'node-label')
      .attr('x', (d) => d.r + 4)
      .attr('y', 4)
      .text((d) => (d.data.label.length > 32 ? `${d.data.label.slice(0, 31)}…` : d.data.label));

    nodeSel
      .on('mouseover', (event: MouseEvent, d) => {
        const n = d.data;
        showTip(
          event,
          `<b>${esc(n.label)}</b><br/>${esc(categoryOf(n).label)} · ${esc(n.subtype)}<br/>${esc(n.id)}` +
            `${n.hop !== null ? `<br/>hop ${n.hop}` : ''}${n.criticality ? `<br/>${esc(n.criticality)}` : ''}` +
            `<br/><i>click: details · double-click: expand · right-click: unpin</i>`,
        );
      })
      .on('mouseout', hideTip)
      .on('click', (event: MouseEvent, d) => {
        event.stopPropagation();
        callbacks.current.onSelect(d.data);
      })
      .on('dblclick', (event: MouseEvent, d) => {
        event.stopPropagation();
        callbacks.current.onExpand(d.data);
      })
      .on('contextmenu', (event: MouseEvent, d) => {
        event.preventDefault();
        if (d.id === startId) return;
        d.fx = null;
        d.fy = null;
        sim.alpha(0.3).restart();
      });

    const n = simNodes.length;
    const sim = d3
      .forceSimulation<SimNode>(simNodes)
      .force(
        'link',
        d3
          .forceLink<SimNode, SimLink>(simLinks)
          .id((d) => d.id)
          .distance((l) => REL_BY_KEY.get(l.data.relType)?.distance ?? 60)
          .strength(0.4),
      )
      .force('charge', d3.forceManyBody<SimNode>().strength(n > 600 ? -35 : n > 200 ? -80 : -170).distanceMax(600))
      .force('collide', d3.forceCollide<SimNode>((d) => d.r + 3))
      .force('x', d3.forceX<SimNode>(0).strength(0.03))
      .force('y', d3.forceY<SimNode>(0).strength(0.03));
    if (radial) sim.force('radial', d3.forceRadial<SimNode>((d) => (d.data.hop ?? 0) * 140, 0, 0).strength(0.7));

    nodeSel.call(
      d3
        .drag<SVGGElement, SimNode>()
        .on('start', (event: d3.D3DragEvent<SVGGElement, SimNode, SimNode>, d) => {
          if (!event.active) sim.alphaTarget(0.3).restart();
          d.fx = d.x;
          d.fy = d.y;
        })
        .on('drag', (event: d3.D3DragEvent<SVGGElement, SimNode, SimNode>, d) => {
          d.fx = event.x;
          d.fy = event.y;
        })
        .on('end', (event: d3.D3DragEvent<SVGGElement, SimNode, SimNode>) => {
          if (!event.active) sim.alphaTarget(0);
        }),
    );

    sim.on('tick', () => {
      linkSel.attr('d', linkPath);
      edgeLabelSel
        ?.attr('x', (d) => {
          const p = linkGeometry(d);
          return (p.sx + 2 * p.cx + p.tx) / 4;
        })
        .attr('y', (d) => {
          const p = linkGeometry(d);
          return (p.sy + 2 * p.cy + p.ty) / 4;
        });
      nodeSel.attr('transform', (d) => `translate(${d.x ?? 0},${d.y ?? 0})`);
    });

    return () => {
      sim.stop();
      for (const d of simNodes) {
        if (d.id !== startId) positions.current.set(d.id, { x: d.x, y: d.y, fx: d.fx, fy: d.fy });
      }
    };
  }, [nodes, links, startId, hiddenCategories, hiddenRelTypes, allLabels, edgeLabels, radial]);

  useEffect(() => {
    d3.select(svgRef.current!)
      .selectAll<SVGGElement, SimNode>('g.node')
      .classed('selected', (d) => d.id === selectedId);
  }, [selectedId, nodes, links, hiddenCategories, hiddenRelTypes, allLabels, edgeLabels, radial]);

  return (
    <div className="force-graph" ref={wrapRef}>
      <svg ref={svgRef} />
      <div className="graph-tip" ref={tipRef} />
    </div>
  );
}
