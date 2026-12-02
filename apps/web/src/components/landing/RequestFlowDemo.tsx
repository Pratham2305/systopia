import { createRng } from '@systopia/viz-core';
import { useHydrated, usePrefersReducedMotion } from '@systopia/viz-react';
import {
  Activity,
  AlertTriangle,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  StepForward,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

type ServerId = 'A' | 'B' | 'C';

interface SimSnapshot {
  tick: number;
  cursor: number;
  activeServer: ServerId | null;
  phase: 'to-lb' | 'to-server' | 'result';
  lastOutcome: 'ok' | 'fail' | null;
  sent: number;
  succeeded: number;
  failed: number;
  counts: Record<ServerId, number>;
  narration: string;
}

const SERVERS: { id: ServerId; label: string; y: number }[] = [
  { id: 'A', label: 'App A', y: 60 },
  { id: 'B', label: 'App B', y: 145 },
  { id: 'C', label: 'App C', y: 230 },
];

const INITIAL_SEED = 2026;

function createInitialSnapshot(): SimSnapshot {
  return {
    tick: 0,
    cursor: 0,
    activeServer: null,
    phase: 'to-lb',
    lastOutcome: null,
    sent: 0,
    succeeded: 0,
    failed: 0,
    counts: { A: 0, B: 0, C: 0 },
    narration:
      'Ready. Press Play or Step to send a deterministic request through the load balancer.',
  };
}

function advanceSnapshot(
  prev: SimSnapshot,
  serverBDown: boolean,
  healthChecks: boolean,
  jitterMs: number,
): SimSnapshot {
  if (prev.phase === 'to-lb') {
    const reqNum = prev.sent + 1;
    let chosenIdx = prev.cursor % SERVERS.length;
    let skippedNotice = '';

    if (healthChecks && serverBDown && SERVERS[chosenIdx]?.id === 'B') {
      chosenIdx = (chosenIdx + 1) % SERVERS.length;
      skippedNotice = ' Health check skipped downed App B.';
    }

    const chosen = SERVERS[chosenIdx]?.id ?? 'A';
    return {
      ...prev,
      tick: prev.tick + 1,
      sent: reqNum,
      cursor: (chosenIdx + 1) % SERVERS.length,
      activeServer: chosen,
      phase: 'to-server',
      lastOutcome: null,
      narration: `Request #${reqNum} arrived at the Load Balancer → routing to App ${chosen}.${skippedNotice}`,
    };
  }

  if (prev.phase === 'to-server') {
    const target = prev.activeServer ?? 'A';
    const isDown = target === 'B' && serverBDown;
    const outcome = isDown ? 'fail' : 'ok';
    return {
      ...prev,
      tick: prev.tick + 1,
      phase: 'result',
      lastOutcome: outcome,
      succeeded: isDown ? prev.succeeded : prev.succeeded + 1,
      failed: isDown ? prev.failed + 1 : prev.failed,
      counts: {
        ...prev.counts,
        [target]: prev.counts[target] + 1,
      },
      narration: isDown
        ? `App ${target} is down → 503 error returned (${jitterMs}ms). Enable Health Checks to skip dead nodes.`
        : `App ${target} responded 200 OK in ${jitterMs}ms.`,
    };
  }

  return {
    ...prev,
    tick: prev.tick + 1,
    activeServer: null,
    phase: 'to-lb',
    lastOutcome: null,
    narration: 'Connection closed. Waiting for next incoming request.',
  };
}

export function RequestFlowDemo() {
  const hydrated = useHydrated();
  const reducedMotion = usePrefersReducedMotion();
  const [running, setRunning] = useState(false);
  const [serverBDown, setServerBDown] = useState(false);
  const [healthChecks, setHealthChecks] = useState(true);
  const [snapshot, setSnapshot] = useState<SimSnapshot>(createInitialSnapshot);

  const rngRef = useRef<() => number>(createRng(INITIAL_SEED));

  useEffect(() => {
    setRunning(!reducedMotion);
  }, [reducedMotion]);

  const stepOnce = useCallback(() => {
    const jitterMs = 12 + Math.floor(rngRef.current() * 19);
    setSnapshot((prev) => advanceSnapshot(prev, serverBDown, healthChecks, jitterMs));
  }, [serverBDown, healthChecks]);

  const reset = useCallback(() => {
    rngRef.current = createRng(INITIAL_SEED);
    setSnapshot(createInitialSnapshot());
  }, []);

  useEffect(() => {
    if (!running || reducedMotion) return;
    const id = window.setInterval(stepOnce, 950);
    return () => window.clearInterval(id);
  }, [running, reducedMotion, stepOnce]);

  const successRate = useMemo(() => {
    const completed = snapshot.succeeded + snapshot.failed;
    if (completed === 0) return '100%';
    return `${Math.round((snapshot.succeeded / completed) * 100)}%`;
  }, [snapshot.succeeded, snapshot.failed]);

  const activeServerY =
    SERVERS.find((s) => s.id === snapshot.activeServer)?.y ?? SERVERS[1]?.y ?? 145;

  const packetPos = useMemo(() => {
    if (snapshot.phase === 'to-lb') {
      return { x: 205, y: 145, visible: snapshot.tick > 0 };
    }
    if (snapshot.phase === 'to-server') {
      return { x: 400, y: (145 + activeServerY) / 2, visible: true };
    }
    return { x: 515, y: activeServerY, visible: true };
  }, [snapshot.phase, snapshot.tick, activeServerY]);

  const packetColor =
    snapshot.lastOutcome === 'fail'
      ? 'var(--fail)'
      : snapshot.lastOutcome === 'ok'
        ? 'var(--ok)'
        : 'var(--info)';

  return (
    <section
      aria-label="Interactive load balancer request flow preview"
      aria-busy={!hydrated}
      data-testid="request-flow-demo"
      data-hydrated={hydrated ? 'true' : 'false'}
      className="surface-card p-4 sm:p-5"
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLButtonElement) return;
        if (e.code === 'Space') {
          e.preventDefault();
          setRunning((r) => !r);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          stepOnce();
        } else if (e.key.toLowerCase() === 'r') {
          e.preventDefault();
          reset();
        }
      }}
    >
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-3">
        <div>
          <p className="font-mono-code text-xs text-[var(--ink-muted)]">
            LIVE DETERMINISTIC PREVIEW · SEED #{INITIAL_SEED}
          </p>
          <h2 className="font-display text-lg font-bold text-[var(--ink)]">
            Gateway Harbor: Load Balancer Flow
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!hydrated}
            onClick={() => setRunning((r) => !r)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-[var(--blueprint)] px-3 py-2 text-xs font-semibold text-[var(--blueprint-ink)] hover:opacity-90 disabled:cursor-wait disabled:opacity-60"
            aria-pressed={running}
          >
            {running ? (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{running ? 'Pause' : 'Play'}</span>
          </button>

          <button
            type="button"
            disabled={!hydrated}
            onClick={stepOnce}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 text-xs font-semibold text-[var(--ink)] hover:border-[var(--border-strong)] disabled:cursor-wait disabled:opacity-60"
          >
            <StepForward className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Step</span>
          </button>

          <button
            type="button"
            disabled={!hydrated}
            onClick={reset}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 text-xs font-semibold text-[var(--ink)] hover:border-[var(--border-strong)] disabled:cursor-wait disabled:opacity-60"
            aria-label="Reset simulation"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Fixed aspect-ratio SVG stage prevents Cumulative Layout Shift (CLS = 0) */}
      <div className="relative w-full overflow-hidden rounded-md border border-[var(--border)] bg-[var(--paper)]">
        <svg
          viewBox="0 0 640 285"
          className="block h-auto w-full"
          role="img"
          aria-label="Schematic showing requests moving from Client through Load Balancer to App A, App B, and App C"
        >
          {/* Edges */}
          <line
            x1="130"
            y1="145"
            x2="270"
            y2="145"
            stroke="var(--border-strong)"
            strokeWidth="2.5"
          />
          {SERVERS.map((srv) => {
            const isSelected = snapshot.activeServer === srv.id;
            const isDown = srv.id === 'B' && serverBDown;
            const strokeColor = isDown
              ? 'var(--fail)'
              : isSelected
                ? 'var(--district-harbor)'
                : 'var(--border-strong)';
            return (
              <line
                key={srv.id}
                x1="360"
                y1="145"
                x2="475"
                y2={srv.y}
                stroke={strokeColor}
                strokeWidth={isSelected ? '3' : '2'}
                strokeDasharray={isDown ? '5 5' : undefined}
              />
            );
          })}

          {/* Client Node */}
          <g transform="translate(30, 115)">
            <rect
              width="100"
              height="60"
              rx="8"
              fill="var(--paper-elevated)"
              stroke="var(--border-strong)"
              strokeWidth="2"
            />
            <text
              x="50"
              y="28"
              textAnchor="middle"
              fill="var(--ink)"
              fontSize="13"
              fontWeight="700"
              fontFamily="var(--font-display)"
            >
              Client
            </text>
            <text
              x="50"
              y="45"
              textAnchor="middle"
              fill="var(--ink-muted)"
              fontSize="11"
              fontFamily="var(--font-mono)"
            >
              GET /api
            </text>
          </g>

          {/* Load Balancer Node */}
          <g transform="translate(260, 107)">
            <rect
              width="106"
              height="76"
              rx="10"
              fill="var(--paper-elevated)"
              stroke="var(--district-harbor)"
              strokeWidth="2.5"
            />
            <text
              x="53"
              y="32"
              textAnchor="middle"
              fill="var(--ink)"
              fontSize="13"
              fontWeight="700"
              fontFamily="var(--font-display)"
            >
              Load Balancer
            </text>
            <text
              x="53"
              y="50"
              textAnchor="middle"
              fill="var(--ink-muted)"
              fontSize="10.5"
              fontFamily="var(--font-mono)"
            >
              Round-robin
            </text>
            <text
              x="53"
              y="64"
              textAnchor="middle"
              fill={healthChecks ? 'var(--ok)' : 'var(--warn)'}
              fontSize="10"
              fontFamily="var(--font-mono)"
            >
              {healthChecks ? 'Checks: ON' : 'Checks: OFF'}
            </text>
          </g>

          {/* Server Nodes */}
          {SERVERS.map((srv) => {
            const isDown = srv.id === 'B' && serverBDown;
            const isSelected = snapshot.activeServer === srv.id;
            return (
              <g key={srv.id} transform={`translate(475, ${srv.y - 26})`}>
                <rect
                  width="135"
                  height="52"
                  rx="8"
                  fill={isDown ? 'var(--fail-surface)' : 'var(--paper-elevated)'}
                  stroke={
                    isDown ? 'var(--fail)' : isSelected ? 'var(--ok)' : 'var(--border-strong)'
                  }
                  strokeWidth={isSelected || isDown ? '2.5' : '1.75'}
                />
                <text
                  x="14"
                  y="22"
                  fill="var(--ink)"
                  fontSize="13"
                  fontWeight="700"
                  fontFamily="var(--font-display)"
                >
                  {srv.label}
                </text>
                <text
                  x="14"
                  y="39"
                  fill={isDown ? 'var(--fail)' : 'var(--ink-muted)'}
                  fontSize="11"
                  fontFamily="var(--font-mono)"
                >
                  {isDown ? 'DOWN (503)' : `OK · ${snapshot.counts[srv.id]} req`}
                </text>
              </g>
            );
          })}

          {/* Deterministic Packet Marker */}
          {packetPos.visible && (
            <g transform={`translate(${packetPos.x}, ${packetPos.y})`}>
              <circle r="8" fill={packetColor} stroke="var(--paper-elevated)" strokeWidth="2" />
            </g>
          )}
        </svg>
      </div>

      {/* Failure Injection & Controls */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!hydrated}
            onClick={() => setServerBDown((d) => !d)}
            aria-pressed={serverBDown}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold disabled:cursor-wait disabled:opacity-60 ${
              serverBDown
                ? 'border-[var(--fail)] bg-[var(--fail-surface)] text-[var(--fail)]'
                : 'border-[var(--border)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--border-strong)]'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{serverBDown ? 'Restore App B' : 'Kill App B'}</span>
          </button>

          <button
            type="button"
            disabled={!hydrated}
            onClick={() => setHealthChecks((h) => !h)}
            aria-pressed={healthChecks}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 py-2 text-xs font-semibold disabled:cursor-wait disabled:opacity-60 ${
              healthChecks
                ? 'border-[var(--ok)] bg-[var(--ok-surface)] text-[var(--ok)]'
                : 'border-[var(--warn)] bg-[var(--warn-surface)] text-[var(--warn)]'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Health Checks: {healthChecks ? 'On' : 'Off'}</span>
          </button>
        </div>

        {/* Metrics Strip */}
        <dl className="flex flex-wrap items-center gap-4 font-mono-code text-xs text-[var(--ink-muted)]">
          <div className="flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-[var(--info)]" aria-hidden="true" />
            <dt className="sr-only">Sent</dt>
            <dd>Sent: {snapshot.sent}</dd>
          </div>
          <div>
            <dt className="sr-only">Success Rate</dt>
            <dd
              className={
                snapshot.failed > 0
                  ? 'text-[var(--warn)] font-semibold'
                  : 'text-[var(--ok)] font-semibold'
              }
            >
              Success: {successRate}
            </dd>
          </div>
          <div>
            <dt className="sr-only">Errors</dt>
            <dd className={snapshot.failed > 0 ? 'text-[var(--fail)] font-semibold' : ''}>
              Errors: {snapshot.failed}
            </dd>
          </div>
        </dl>
      </div>

      {/* Live Accessible Narration */}
      <p
        aria-live="polite"
        className="mt-3 rounded-md border border-[var(--border)] bg-[var(--paper-recessed)] px-3 py-2 font-mono-code text-xs text-[var(--ink)]"
      >
        {snapshot.narration}
      </p>
    </section>
  );
}
