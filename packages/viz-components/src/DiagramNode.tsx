import type { HighlightStyle, NodeDef, NodeStateValue, NodeType } from '@systopia/viz-core';

export interface DiagramNodeProps {
  node: NodeDef;
  state?: NodeStateValue;
  badge?: string;
  highlight?: HighlightStyle;
  data?: Record<string, unknown>;
  subLabel?: string;
  utilizationPct?: number;
}

function getStrokeColor(state?: NodeStateValue, highlight?: HighlightStyle): string {
  if (highlight === 'fail' || state === 'down' || state === 'open') return 'var(--fail)';
  if (highlight === 'warn' || state === 'degraded' || state === 'half-open') return 'var(--warn)';
  if (highlight === 'ok') return 'var(--ok)';
  if (highlight === 'focus' || state === 'busy' || state === 'leader') return 'var(--blueprint)';
  return 'var(--border-strong)';
}

function getFillColor(state?: NodeStateValue, highlight?: HighlightStyle): string {
  if (highlight === 'fail' || state === 'down' || state === 'open') return 'var(--fail-surface)';
  if (highlight === 'warn' || state === 'degraded' || state === 'half-open') {
    return 'var(--warn-surface)';
  }
  if (highlight === 'ok') return 'var(--ok-surface)';
  if (highlight === 'focus' || state === 'busy') return 'var(--info-surface)';
  return 'var(--paper-elevated)';
}

function getTypeTag(type: NodeType): string {
  switch (type) {
    case 'client':
      return 'CLIENT';
    case 'lb':
      return 'LB';
    case 'gateway':
      return 'GW';
    case 'cache':
      return 'CACHE';
    case 'db':
    case 'dbReplica':
      return 'DB';
    case 'limiter':
      return 'LIMIT';
    case 'breaker':
      return 'BRK';
    case 'queue':
    case 'topic':
      return 'QUEUE';
    default:
      return 'SVC';
  }
}

function getStateSymbol(state?: NodeStateValue): string | null {
  switch (state) {
    case 'down':
    case 'open':
      return 'DOWN';
    case 'degraded':
    case 'half-open':
      return 'SLOW';
    case 'busy':
      return 'ACTIVE';
    default:
      return null;
  }
}

export function DiagramNode({
  node,
  state = 'idle',
  badge,
  highlight,
  data,
  subLabel,
  utilizationPct,
}: DiagramNodeProps) {
  const w = node.w ?? 128;
  const h = node.h ?? 64;
  const left = node.x - w / 2;
  const top = node.y - h / 2;
  const stroke = getStrokeColor(state, highlight);
  const fill = getFillColor(state, highlight);
  const stateTag = getStateSymbol(state);
  const pillText = badge ?? stateTag;
  const dataEntries = data ? Object.entries(data).slice(0, 2) : [];
  const isDb = node.type === 'db' || node.type === 'dbReplica' || node.type === 'storage';
  const strokeDasharray = state === 'down' ? '5 4' : undefined;
  const pillWidth = pillText ? Math.min(w - 8, pillText.length * 6.5 + 16) : 0;

  return (
    <g>
      {isDb ? (
        <g>
          <rect
            x={left}
            y={top + 5}
            width={w}
            height={h - 5}
            rx={10}
            fill={fill}
            stroke={stroke}
            strokeWidth={highlight || state !== 'idle' ? 2.5 : 1.75}
            strokeDasharray={strokeDasharray}
          />
          <ellipse
            cx={node.x}
            cy={top + 8}
            rx={w / 2}
            ry={6}
            fill={fill}
            stroke={stroke}
            strokeWidth={highlight || state !== 'idle' ? 2.5 : 1.75}
          />
        </g>
      ) : (
        <rect
          x={left}
          y={top}
          width={w}
          height={h}
          rx={node.type === 'client' ? 14 : 9}
          fill={fill}
          stroke={stroke}
          strokeWidth={highlight || state !== 'idle' ? 2.5 : 1.75}
          strokeDasharray={strokeDasharray}
        />
      )}

      {/* Kind tag at top-left */}
      <text
        x={left + 9}
        y={top + (isDb ? 22 : 15)}
        fill="var(--ink-muted)"
        fontFamily="var(--font-mono)"
        fontSize="9"
        fontWeight="700"
      >
        {getTypeTag(node.type)}
      </text>

      {/* Main label */}
      <text
        x={node.x}
        y={node.y + (subLabel ? -1 : 4)}
        textAnchor="middle"
        fill="var(--ink)"
        fontFamily="var(--font-display)"
        fontSize="13"
        fontWeight="700"
      >
        {node.label}
      </text>

      {/* Optional sub-label */}
      {subLabel && (
        <text
          x={node.x}
          y={node.y + 15}
          textAnchor="middle"
          fill="var(--ink-muted)"
          fontFamily="var(--font-mono)"
          fontSize="10"
        >
          {subLabel}
        </text>
      )}

      {/* Utilization meter bar inside bottom of node */}
      {typeof utilizationPct === 'number' && (
        <g>
          <rect
            x={left + 10}
            y={top + h - 10}
            width={w - 20}
            height={4}
            rx={2}
            fill="var(--paper-recessed)"
          />
          <rect
            x={left + 10}
            y={top + h - 10}
            width={Math.max(0, Math.min(w - 20, ((w - 20) * utilizationPct) / 100))}
            height={4}
            rx={2}
            fill={
              utilizationPct >= 75
                ? 'var(--fail)'
                : utilizationPct >= 45
                  ? 'var(--warn)'
                  : 'var(--ok)'
            }
          />
        </g>
      )}

      {/* Top-right badge pill using elevated background + colored border/text for AA contrast in light & dark */}
      {pillText && (
        <g>
          <rect
            x={left + w - pillWidth}
            y={top - 10}
            width={pillWidth}
            height={18}
            rx={9}
            fill="var(--paper-elevated)"
            stroke={stroke}
            strokeWidth="1.5"
          />
          <text
            x={left + w - pillWidth / 2}
            y={top + 2}
            textAnchor="middle"
            fill={
              state === 'down' || highlight === 'fail'
                ? 'var(--fail)'
                : state === 'degraded' || highlight === 'warn'
                  ? 'var(--warn)'
                  : highlight === 'ok'
                    ? 'var(--ok)'
                    : 'var(--ink)'
            }
            fontFamily="var(--font-mono)"
            fontSize="9.5"
            fontWeight="700"
          >
            {pillText}
          </text>
        </g>
      )}

      {/* Data key-value lines underneath node */}
      {dataEntries.length > 0 && (
        <text
          x={node.x}
          y={top + h + 14}
          textAnchor="middle"
          fill="var(--ink-muted)"
          fontFamily="var(--font-mono)"
          fontSize="10"
        >
          {dataEntries.map(([k, v]) => `${k}=${String(v)}`).join(' · ')}
        </text>
      )}
    </g>
  );
}
