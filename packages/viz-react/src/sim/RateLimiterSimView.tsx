import { DiagramCanvas, DiagramEdge, DiagramNode, Sparkline } from '@systopia/viz-components';
import {
  decodeShareState,
  type EdgeDef,
  type NodeDef,
  RATE_LIMITER_ALGORITHMS,
  type RateLimiterAlgorithm,
  type RateLimiterParams,
  RateLimiterShareSchema,
  RateLimiterSim,
  type RateLimiterSnapshot,
} from '@systopia/viz-core';
import { ShieldAlert, Zap } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { useHydrated } from '../hooks/useHydrated.ts';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion.ts';
import { useVirtualRaf } from '../hooks/useVirtualRaf.ts';
import { persistAndCopyShareState } from '../utils/shareUrl.ts';
import { type SimSpeed, VizPlayerShell } from '../VizPlayerShell.tsx';

const ALGO_LABELS: Record<RateLimiterAlgorithm, string> = {
  'token-bucket': 'Token Bucket',
  'leaky-bucket': 'Leaky Bucket',
  'fixed-window': 'Fixed Window Counter',
  'sliding-log': 'Sliding Window Log',
  'sliding-counter': 'Sliding Window Counter',
};

const NODES: Record<'client' | 'limiter' | 'api', NodeDef> = {
  client: { id: 'client', type: 'client', label: 'API Clients', x: 90, y: 112, w: 120, h: 62 },
  limiter: { id: 'limiter', type: 'limiter', label: 'Rate Limiter', x: 330, y: 112, w: 162, h: 72 },
  api: { id: 'api', type: 'service', label: 'Upstream API', x: 570, y: 112, w: 136, h: 64 },
};

const EDGE_IN: EdgeDef = { id: 'c-lim', from: 'client', to: 'limiter', label: 'incoming' };
const EDGE_OUT: EdgeDef = { id: 'lim-api', from: 'limiter', to: 'api', label: 'allowed only' };

export function RateLimiterSimView() {
  const hydrated = useHydrated();
  const reducedMotion = usePrefersReducedMotion();
  const algoId = useId();
  const rpsId = useId();
  const limitId = useId();
  const burstId = useId();

  function initSim(): RateLimiterSim {
    const sim = new RateLimiterSim();
    sim.step(300);
    return sim;
  }

  const simRef = useRef<RateLimiterSim | null>(null);
  const initialSim = simRef.current ?? initSim();
  simRef.current = initialSim;

  const [snapshot, setSnapshot] = useState<RateLimiterSnapshot>(() => initialSim.snapshot());
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState<SimSpeed>(1);

  useEffect(() => {
    const defaults = RateLimiterShareSchema.parse({});
    const parsed =
      typeof window !== 'undefined' && window.location.hash
        ? decodeShareState(window.location.hash, RateLimiterShareSchema, defaults)
        : defaults;

    const sim = new RateLimiterSim(parsed);
    sim.step(300);
    simRef.current = sim;
    setSnapshot(sim.snapshot());
    setRunning(!reducedMotion);
  }, [reducedMotion]);

  useVirtualRaf({
    running,
    speed,
    reducedMotion,
    onTick: (dt) => {
      if (!simRef.current) return;
      setSnapshot(simRef.current.step(dt));
    },
  });

  function update(partial: Partial<RateLimiterParams>) {
    if (!simRef.current) return;
    simRef.current.updateParams(partial);
    setSnapshot(simRef.current.snapshot());
  }

  const params = snapshot.params;

  const controls = (
    <div className="space-y-4 rounded-lg border border-[var(--border)] bg-[var(--paper)] p-3.5">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <label
            htmlFor={algoId}
            className="block font-mono-code text-xs font-semibold text-[var(--ink-muted)]"
          >
            Limiter algorithm
          </label>
          <select
            id={algoId}
            disabled={!hydrated}
            value={params.algorithm}
            onChange={(e) => update({ algorithm: e.target.value as RateLimiterAlgorithm })}
            className="min-h-11 w-full rounded-md border border-[var(--border-strong)] bg-[var(--paper-elevated)] px-3 py-2 font-display text-sm font-medium text-[var(--ink)] disabled:cursor-wait disabled:opacity-60"
          >
            {RATE_LIMITER_ALGORITHMS.map((alg) => (
              <option key={alg} value={alg}>
                {ALGO_LABELS[alg]}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label
            htmlFor={rpsId}
            className="flex justify-between font-mono-code text-xs font-semibold text-[var(--ink-muted)]"
          >
            <span>Incoming rate</span>
            <span className="text-[var(--ink)]">{params.rps} req/s</span>
          </label>
          <input
            id={rpsId}
            type="range"
            disabled={!hydrated}
            min={1}
            max={30}
            value={params.rps}
            onChange={(e) => update({ rps: Number(e.target.value) })}
            className="min-h-11 w-full accent-[var(--blueprint)] disabled:cursor-wait disabled:opacity-60"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor={limitId}
            className="flex justify-between font-mono-code text-xs font-semibold text-[var(--ink-muted)]"
          >
            <span>Window limit</span>
            <span className="text-[var(--ink)]">
              {params.limit} req / {(params.windowMs / 1000).toFixed(1)}s
            </span>
          </label>
          <input
            id={limitId}
            type="range"
            disabled={!hydrated}
            min={2}
            max={20}
            value={params.limit}
            onChange={(e) => update({ limit: Number(e.target.value) })}
            className="min-h-11 w-full accent-[var(--blueprint)] disabled:cursor-wait disabled:opacity-60"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor={burstId}
            className="flex justify-between font-mono-code text-xs font-semibold text-[var(--ink-muted)]"
          >
            <span>Burst capacity</span>
            <span className="text-[var(--ink)]">{params.burstCapacity} reqs</span>
          </label>
          <input
            id={burstId}
            type="range"
            disabled={!hydrated}
            min={2}
            max={20}
            value={params.burstCapacity}
            onChange={(e) => update({ burstCapacity: Number(e.target.value) })}
            className="min-h-11 w-full accent-[var(--blueprint)] disabled:cursor-wait disabled:opacity-60"
          />
        </div>
      </div>

      {/* Burst / failure injection */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!hydrated}
          onClick={() => {
            simRef.current?.triggerSpike(10);
            if (simRef.current) setSnapshot(simRef.current.snapshot());
          }}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--warn)] bg-[var(--warn-surface)] px-3 py-2 font-display text-xs font-bold text-[var(--warn)] disabled:cursor-wait disabled:opacity-60"
        >
          <Zap className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Trigger Burst (+10 reqs)</span>
        </button>

        <button
          type="button"
          disabled={!hydrated}
          onClick={() => {
            simRef.current?.triggerBoundaryBurst();
            if (simRef.current) setSnapshot(simRef.current.snapshot());
          }}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--fail)] bg-[var(--fail-surface)] px-3 py-2 font-display text-xs font-bold text-[var(--fail)] disabled:cursor-wait disabled:opacity-60"
        >
          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Boundary Burst Test (2x edge)</span>
        </button>
      </div>
    </div>
  );

  const metrics = (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 font-mono-code">
          <div className="text-xs text-[var(--ink-muted)]">Allowed (200)</div>
          <div className="text-base font-bold text-[var(--ok)]">{snapshot.allowedCount}</div>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 font-mono-code">
          <div className="text-xs text-[var(--ink-muted)]">Rejected (429)</div>
          <div className="text-base font-bold text-[var(--fail)]">{snapshot.rejectedCount}</div>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 font-mono-code">
          <div className="text-xs text-[var(--ink-muted)]">429 rate</div>
          <div className="text-base font-bold text-[var(--ink)]">{snapshot.rejectionRatePct}%</div>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 font-mono-code">
          <div className="text-xs text-[var(--ink-muted)]">Limiter state</div>
          <div className="text-sm font-bold text-[var(--ink)]">{snapshot.stateLabel}</div>
        </div>
      </div>

      {/* Recent requests outcome strip (symbol + text, never color alone) */}
      <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] p-3">
        <div className="mb-2 flex items-center justify-between font-mono-code text-xs text-[var(--ink-muted)]">
          <span>Recent request decisions</span>
          <span>Window cycle: {snapshot.windowProgressPct}%</span>
        </div>
        {snapshot.recentEvents.length === 0 ? (
          <p className="m-0 font-mono-code text-xs text-[var(--ink-muted)]">
            Waiting for requests…
          </p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {snapshot.recentEvents.slice(-14).map((ev) => (
              <span
                key={ev.id}
                title={ev.reason}
                className={`rounded border px-1.5 py-0.5 font-mono-code text-xs font-semibold ${
                  ev.allowed
                    ? 'border-[var(--ok)] bg-[var(--ok-surface)] text-[var(--ok)]'
                    : 'border-[var(--fail)] bg-[var(--fail-surface)] text-[var(--fail)]'
                }`}
              >
                {ev.allowed ? '✓ 200' : '✕ 429'}
              </span>
            ))}
          </div>
        )}
      </div>

      <Sparkline
        label="429 rejections per bucket"
        values={snapshot.metrics.errorSeries}
        tone={snapshot.rejectedCount > 0 ? 'fail' : 'ok'}
      />
    </div>
  );

  return (
    <VizPlayerShell
      title="Rate Limiter Algorithm Simulator"
      subtitle={`${ALGO_LABELS[params.algorithm]} · Virtual clock: ${Math.round(snapshot.nowMs)} ms`}
      tierLabel="Live Simulator (Tier A)"
      hydrated={hydrated}
      running={running}
      onToggleRunning={() => setRunning((r) => !r)}
      onStepForward={() => {
        setRunning(false);
        if (simRef.current) setSnapshot(simRef.current.step(250));
      }}
      speed={speed}
      onChangeSpeed={setSpeed}
      onReset={() => {
        if (!simRef.current) return;
        simRef.current.reset();
        simRef.current.step(250);
        setSnapshot(simRef.current.snapshot());
      }}
      onShare={() => persistAndCopyShareState(simRef.current?.getParams() ?? params)}
      narration={snapshot.insight}
      reducedMotion={reducedMotion}
      simplifies="Simulates a single client identity and single-node in-memory counters; distributed rate limiting across multiple API gateways adds Redis atomic Lua/pipeline overhead or gossip convergence skew."
      transcriptTitle="Rate limiter decision log"
      transcriptEntries={snapshot.recentLog.map((line, i) => ({
        id: `rl-log-${i}`,
        label: `Event ${i + 1}`,
        detail: line,
      }))}
      controls={controls}
      metrics={metrics}
    >
      <DiagramCanvas
        width={660}
        height={230}
        label="Rate limiter gating incoming requests before they reach the upstream API"
      >
        <DiagramEdge edge={EDGE_IN} from={NODES.client} to={NODES.limiter} highlight="focus" />
        <DiagramEdge
          edge={EDGE_OUT}
          from={NODES.limiter}
          to={NODES.api}
          highlight={snapshot.rejectedCount > 0 ? 'warn' : 'ok'}
        />

        <DiagramNode node={NODES.client} subLabel={`${params.rps} req/s`} />
        <DiagramNode
          node={NODES.limiter}
          badge={params.algorithm}
          state={snapshot.fillRatioPct >= 95 ? 'degraded' : 'busy'}
          subLabel={snapshot.stateLabel}
          utilizationPct={snapshot.fillRatioPct}
        />
        <DiagramNode
          node={NODES.api}
          badge={`${snapshot.allowedCount} OK`}
          subLabel={`${snapshot.rejectedCount} blocked (429)`}
        />

        {/* Visual timeline ticks inside SVG */}
        <g transform="translate(90, 192)">
          <text
            x="0"
            y="-4"
            fill="var(--ink-muted)"
            fontFamily="var(--font-mono)"
            fontSize="9.5"
            fontWeight="600"
          >
            Decision timeline (last {Math.min(18, snapshot.recentEvents.length)} requests):
          </text>
          {snapshot.recentEvents.slice(-18).map((ev, idx) => (
            <g key={ev.id} transform={`translate(${idx * 26}, 6)`}>
              <rect
                width="20"
                height="18"
                rx="4"
                fill="var(--paper-elevated)"
                stroke={ev.allowed ? 'var(--ok)' : 'var(--fail)'}
                strokeWidth="1.5"
              />
              <text
                x="10"
                y="12.5"
                textAnchor="middle"
                fill={ev.allowed ? 'var(--ok)' : 'var(--fail)'}
                fontFamily="var(--font-mono)"
                fontSize="9"
                fontWeight="700"
              >
                {ev.allowed ? '✓' : '✕'}
              </text>
            </g>
          ))}
        </g>
      </DiagramCanvas>
    </VizPlayerShell>
  );
}
