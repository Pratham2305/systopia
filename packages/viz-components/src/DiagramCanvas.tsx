import type { ReactNode } from 'react';

export interface DiagramCanvasProps {
  width: number;
  height: number;
  label: string;
  showGrid?: boolean;
  className?: string;
  children: ReactNode;
}

export function DiagramCanvas({
  width,
  height,
  label,
  showGrid = true,
  className = '',
  children,
}: DiagramCanvasProps) {
  return (
    <div
      className={`w-full overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--paper-recessed)] ${className}`}
      style={{ aspectRatio: `${width} / ${height}` }}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block h-full w-full select-none"
        role="img"
        aria-label={label}
      >
        <defs>
          {showGrid && (
            <pattern id="systopia-viz-grid" width="24" height="24" patternUnits="userSpaceOnUse">
              <path d="M 24 0 L 0 0 0 24" fill="none" stroke="var(--grid-line)" strokeWidth="1" />
            </pattern>
          )}
          <marker
            id="viz-arrow-default"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--border-strong)" />
          </marker>
          <marker
            id="viz-arrow-ok"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--ok)" />
          </marker>
          <marker
            id="viz-arrow-warn"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--warn)" />
          </marker>
          <marker
            id="viz-arrow-fail"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--fail)" />
          </marker>
          <marker
            id="viz-arrow-info"
            viewBox="0 0 10 10"
            refX="8"
            refY="5"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="var(--info)" />
          </marker>
        </defs>
        {showGrid && <rect width={width} height={height} fill="url(#systopia-viz-grid)" />}
        {children}
      </svg>
    </div>
  );
}
