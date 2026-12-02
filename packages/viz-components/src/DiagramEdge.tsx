import type { EdgeDef, HighlightStyle, NodeDef, PacketKind } from '@systopia/viz-core';

export interface Point {
  x: number;
  y: number;
}

export function buildEdgePath(from: NodeDef, to: NodeDef, edge: EdgeDef): string {
  const mode = edge.path ?? 'straight';
  if (mode === 'curve') {
    const midX = (from.x + to.x) / 2;
    const midY = (from.y + to.y) / 2 - 36;
    return `M ${from.x} ${from.y} Q ${midX} ${midY} ${to.x} ${to.y}`;
  }
  if (mode === 'orthogonal') {
    const midX = (from.x + to.x) / 2;
    return `M ${from.x} ${from.y} L ${midX} ${from.y} L ${midX} ${to.y} L ${to.x} ${to.y}`;
  }
  return `M ${from.x} ${from.y} L ${to.x} ${to.y}`;
}

export function sampleEdgePoint(
  from: NodeDef,
  to: NodeDef,
  edge: EdgeDef,
  rawProgress: number,
  reverse = false,
): Point {
  const t = Math.max(0, Math.min(1, reverse ? 1 - rawProgress : rawProgress));
  const mode = edge.path ?? 'straight';

  if (mode === 'curve') {
    const cx = (from.x + to.x) / 2;
    const cy = (from.y + to.y) / 2 - 36;
    const inv = 1 - t;
    return {
      x: inv * inv * from.x + 2 * inv * t * cx + t * t * to.x,
      y: inv * inv * from.y + 2 * inv * t * cy + t * t * to.y,
    };
  }

  if (mode === 'orthogonal') {
    const midX = (from.x + to.x) / 2;
    if (t < 0.33) {
      const k = t / 0.33;
      return { x: from.x + (midX - from.x) * k, y: from.y };
    }
    if (t < 0.66) {
      const k = (t - 0.33) / 0.33;
      return { x: midX, y: from.y + (to.y - from.y) * k };
    }
    const k = (t - 0.66) / 0.34;
    return { x: midX + (to.x - midX) * k, y: to.y };
  }

  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
  };
}

function getEdgeStroke(highlight?: HighlightStyle): string {
  switch (highlight) {
    case 'ok':
      return 'var(--ok)';
    case 'warn':
      return 'var(--warn)';
    case 'fail':
      return 'var(--fail)';
    case 'focus':
      return 'var(--info)';
    default:
      return 'var(--border-strong)';
  }
}

function getMarkerEnd(highlight?: HighlightStyle): string {
  switch (highlight) {
    case 'ok':
      return 'url(#viz-arrow-ok)';
    case 'warn':
      return 'url(#viz-arrow-warn)';
    case 'fail':
      return 'url(#viz-arrow-fail)';
    case 'focus':
      return 'url(#viz-arrow-info)';
    default:
      return 'url(#viz-arrow-default)';
  }
}

export interface DiagramEdgeProps {
  edge: EdgeDef;
  from: NodeDef;
  to: NodeDef;
  highlight?: HighlightStyle;
}

export function DiagramEdge({ edge, from, to, highlight }: DiagramEdgeProps) {
  const d = buildEdgePath(from, to, edge);
  const stroke = getEdgeStroke(highlight);
  const dash = edge.style === 'dashed' ? '6 5' : edge.style === 'dotted' ? '2 4' : undefined;
  const labelPoint = sampleEdgePoint(from, to, edge, 0.5, false);

  return (
    <g>
      <path
        d={d}
        fill="none"
        stroke={stroke}
        strokeWidth={highlight ? 2.5 : 1.75}
        strokeDasharray={dash}
        markerEnd={getMarkerEnd(highlight)}
      />
      {edge.label && (
        <g>
          <rect
            x={labelPoint.x - Math.max(24, edge.label.length * 3.6 + 8)}
            y={labelPoint.y - 11}
            width={Math.max(48, edge.label.length * 7.2 + 16)}
            height={18}
            rx={4}
            fill="var(--paper-elevated)"
            stroke="var(--border)"
          />
          <text
            x={labelPoint.x}
            y={labelPoint.y + 1.5}
            textAnchor="middle"
            fill="var(--ink-muted)"
            fontFamily="var(--font-mono)"
            fontSize="9.5"
            fontWeight="600"
          >
            {edge.label}
          </text>
        </g>
      )}
    </g>
  );
}

export interface PacketMarkerProps {
  x: number;
  y: number;
  label?: string;
  kind?: PacketKind | 'hit' | 'miss' | 'write' | 'flush' | 'ok' | 'in-flight';
  reducedMotion?: boolean;
}

function packetTone(kind: PacketMarkerProps['kind']): { stroke: string; glyph: string } {
  switch (kind) {
    case 'error':
      return { stroke: 'var(--fail)', glyph: '✕' };
    case 'response':
    case 'hit':
    case 'ok':
      return { stroke: 'var(--ok)', glyph: '✓' };
    case 'miss':
    case 'flush':
      return { stroke: 'var(--warn)', glyph: '!' };
    case 'write':
    case 'data':
      return { stroke: 'var(--info)', glyph: 'W' };
    default:
      return { stroke: 'var(--info)', glyph: '→' };
  }
}

export function PacketMarker({
  x,
  y,
  label,
  kind = 'request',
  reducedMotion = false,
}: PacketMarkerProps) {
  const { stroke, glyph } = packetTone(kind);
  return (
    <g transform={`translate(${x}, ${y})`}>
      <circle
        r={reducedMotion ? 9 : 8}
        fill="var(--paper-elevated)"
        stroke={stroke}
        strokeWidth="2.5"
      />
      <text
        y="3"
        textAnchor="middle"
        fill={stroke}
        fontFamily="var(--font-mono)"
        fontSize="9"
        fontWeight="700"
      >
        {glyph}
      </text>
      {label && (
        <g transform="translate(0, -17)">
          <rect
            x={-(label.length * 3.4 + 6)}
            y={-8}
            width={label.length * 6.8 + 12}
            height={15}
            rx={4}
            fill="var(--paper-elevated)"
            stroke={stroke}
            strokeWidth="1.25"
          />
          <text
            y="2.5"
            textAnchor="middle"
            fill="var(--ink)"
            fontFamily="var(--font-mono)"
            fontSize="9"
            fontWeight="700"
          >
            {label}
          </text>
        </g>
      )}
    </g>
  );
}
