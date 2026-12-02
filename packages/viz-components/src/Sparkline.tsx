export interface SparklineProps {
  label: string;
  values: number[];
  unit?: string;
  tone?: 'info' | 'ok' | 'warn' | 'fail';
}

function toneStroke(tone: NonNullable<SparklineProps['tone']>): string {
  switch (tone) {
    case 'ok':
      return 'var(--ok)';
    case 'warn':
      return 'var(--warn)';
    case 'fail':
      return 'var(--fail)';
    default:
      return 'var(--info)';
  }
}

export function Sparkline({ label, values, unit = '', tone = 'info' }: SparklineProps) {
  const width = 180;
  const height = 42;
  const pad = 4;

  const series = values.length > 0 ? values : [0];
  const min = Math.min(...series);
  const max = Math.max(...series);
  const latest = series[series.length - 1] ?? 0;
  const span = Math.max(1, max - min);

  const points = series.map((val, idx) => {
    const x =
      series.length === 1 ? width / 2 : pad + (idx / (series.length - 1)) * (width - pad * 2);
    const y = height - pad - ((val - min) / span) * (height - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const stroke = toneStroke(tone);

  return (
    <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-2.5 py-2">
      <div className="mb-1 flex items-center justify-between gap-2 font-mono-code text-xs">
        <span className="text-[var(--ink-muted)]">{label}</span>
        <span className="font-bold text-[var(--ink)]">
          {latest}
          {unit}
        </span>
      </div>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="block h-9 w-full"
        role="img"
        aria-label={`${label}: latest ${latest}${unit}, range ${min}${unit} to ${max}${unit}`}
      >
        <line
          x1={pad}
          y1={height - pad}
          x2={width - pad}
          y2={height - pad}
          stroke="var(--border)"
          strokeWidth="1"
        />
        {series.length > 1 ? (
          <polyline
            fill="none"
            stroke={stroke}
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            points={points.join(' ')}
          />
        ) : (
          <circle cx={width / 2} cy={height / 2} r="2.5" fill={stroke} />
        )}
      </svg>
    </div>
  );
}
