import {
  DiagramCanvas,
  DiagramEdge,
  DiagramNode,
  PacketMarker,
  Sparkline,
  sampleEdgePoint,
} from '@systopia/viz-components';
import {
  decodeShareState,
  type EdgeDef,
  LB_ALGORITHMS,
  type LbAlgorithm,
  type LoadBalancerParams,
  LoadBalancerShareSchema,
  LoadBalancerSim,
  type LoadBalancerSnapshot,
  type NodeDef,
} from '@systopia/viz-core';
import { Flame, Skull, Zap } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useHydrated } from '../hooks/useHydrated.ts';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion.ts';
import { useVirtualRaf } from '../hooks/useVirtualRaf.ts';
import { persistAndCopyShareState } from '../utils/shareUrl.ts';
import { type SimSpeed, VizPlayerShell } from '../VizPlayerShell.tsx';

const ALGO_LABELS: Record<LbAlgorithm, string> = {
  'round-robin': 'Round-robin',
  'weighted-rr': 'Weighted round-robin',
  'least-connections': 'Least-connections',
  'ip-hash': 'IP hash',
  'consistent-hash': 'Consistent hash',
};

const CANVAS_W = 680;
const CANVAS_H = 300;

const CLIENT_NODE: NodeDef = {
  id: 'clients',
  type: 'client',
  label: 'Clients',
  x: 82,
  y: 150,
  w: 112,
  h: 60,
};
const LB_NODE: NodeDef = {
  id: 'lb',
  type: 'lb',
  label: 'Load Balancer',
  x: 278,
  y: 150,
  w: 138,
  h: 70,
};
const SERVER_Y: Record<string, number> = {
  'srv-1': 50,
  'srv-2': 116,
  'srv-3': 184,
  'srv-4': 250,
};

export function LoadBalancerSimView() {
  const hydrated = useHydrated();
  const reducedMotion = usePrefersReducedMotion();
  const algoSelectId = useId();
  const rpsSliderId = useId();

  function initSim(): LoadBalancerSim {
    const sim = new LoadBalancerSim();
    sim.step(260);
    return sim;
  }

  const simRef = useRef<LoadBalancerSim | null>(null);
  const initialSim = simRef.current ?? initSim();
  simRef.current = initialSim;

  const [snapshot, setSnapshot] = useState<LoadBalancerSnapshot>(() => initialSim.snapshot());
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState<SimSpeed>(1);

  useEffect(() => {
    const defaults = LoadBalancerShareSchema.parse({});
    const parsed =
      typeof window !== 'undefined' && window.location.hash
        ? decodeShareState(window.location.hash, LoadBalancerShareSchema, defaults)
        : defaults;

    const sim = new LoadBalancerSim(parsed);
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
      const sim = simRef.current;
      if (!sim) return;
      setSnapshot(sim.step(dt));
    },
  });

  function update(partial: Partial<LoadBalancerParams>) {
    const sim = simRef.current;
    if (!sim) return;
    sim.updateParams(partial);
    setSnapshot(sim.snapshot());
  }

  function handleStep() {
    const sim = simRef.current;
    if (!sim) return;
    setRunning(false);
    setSnapshot(sim.step(300));
  }

  function handleReset() {
    const sim = simRef.current;
    if (!sim) return;
    sim.reset();
    sim.step(200);
    setSnapshot(sim.snapshot());
  }

  const serverNodes: NodeDef[] = useMemo(
    () =>
      snapshot.servers.map((srv) => ({
        id: srv.id,
        type: 'server',
        label: `${srv.label} (w=${srv.weight})`,
        x: 558,
        y: SERVER_Y[srv.id] ?? 150,
        w: 164,
        h: 50,
      })),
    [snapshot.servers],
  );

  const serverEdges: EdgeDef[] = useMemo(
    () =>
      serverNodes.map((srv) => ({
        id: `lb-${srv.id}`,
        from: 'lb',
        to: srv.id,
      })),
    [serverNodes],
  );

  const nodeLookup = useMemo(() => {
    const map = new Map<string, NodeDef>([
      [CLIENT_NODE.id, CLIENT_NODE],
      [LB_NODE.id, LB_NODE],
    ]);
    for (const s of serverNodes) map.set(s.id, s);
    return map;
  }, [serverNodes]);

  const edgeLookup = useMemo(() => {
    const map = new Map<string, EdgeDef>();
    for (const e of serverEdges) map.set(e.id, e);
    return map;
  }, [serverEdges]);

  const params = snapshot.params;

  const controls = (
    <div className="space-y-4 rounded-lg border border-[var(--border)] bg-[var(--paper)] p-3.5">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* Algorithm selector */}
        <div className="space-y-1">
          <label
            htmlFor={algoSelectId}
            className="block font-mono-code text-xs font-semibold text-[var(--ink-muted)]"
          >
            Routing policy
          </label>
          <select
            id={algoSelectId}
            disabled={!hydrated}
            value={params.algorithm}
            onChange={(e) => update({ algorithm: e.target.value as LbAlgorithm })}
            className="min-h-11 w-full rounded-md border border-[var(--border-strong)] bg-[var(--paper-elevated)] px-3 py-2 font-display text-sm font-medium text-[var(--ink)] disabled:cursor-wait disabled:opacity-60"
          >
            {LB_ALGORITHMS.map((alg) => (
              <option key={alg} value={alg}>
                {ALGO_LABELS[alg]}
              </option>
            ))}
          </select>
        </div>

        {/* RPS slider */}
        <div className="space-y-1">
          <label
            htmlFor={rpsSliderId}
            className="flex justify-between font-mono-code text-xs font-semibold text-[var(--ink-muted)]"
          >
            <span>Incoming traffic</span>
            <span className="text-[var(--ink)]">{params.rps} req/s</span>
          </label>
          <input
            id={rpsSliderId}
            type="range"
            disabled={!hydrated}
            min={2}
            max={60}
            value={params.rps}
            onChange={(e) => update({ rps: Number(e.target.value) })}
            className="min-h-11 w-full accent-[var(--blueprint)] disabled:cursor-wait disabled:opacity-60"
          />
        </div>

        {/* Feature toggles & Spike */}
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-1">
          <button
            type="button"
            disabled={!hydrated}
            aria-pressed={params.healthChecks}
            onClick={() => update({ healthChecks: !params.healthChecks })}
            className={`min-h-11 flex-1 rounded-md border px-3 py-2 font-display text-xs font-semibold disabled:cursor-wait disabled:opacity-60 ${
              params.healthChecks
                ? 'border-[var(--ok)] bg-[var(--ok-surface)] text-[var(--ok)]'
                : 'border-[var(--fail)] bg-[var(--fail-surface)] text-[var(--fail)]'
            }`}
          >
            Health checks: {params.healthChecks ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            disabled={!hydrated}
            aria-pressed={params.stickySessions}
            onClick={() => update({ stickySessions: !params.stickySessions })}
            className={`min-h-11 flex-1 rounded-md border px-3 py-2 font-display text-xs font-semibold disabled:cursor-wait disabled:opacity-60 ${
              params.stickySessions
                ? 'border-[var(--blueprint)] bg-[var(--info-surface)] text-[var(--info)]'
                : 'border-[var(--border-strong)] bg-[var(--paper-elevated)] text-[var(--ink)]'
            }`}
          >
            Sticky: {params.stickySessions ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            disabled={!hydrated}
            onClick={() => {
              simRef.current?.triggerSpike(18);
              if (simRef.current) setSnapshot(simRef.current.snapshot());
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--warn)] bg-[var(--warn-surface)] px-3 py-2 font-display text-xs font-bold text-[var(--warn)] disabled:cursor-wait disabled:opacity-60"
          >
            <Zap className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Traffic Spike</span>
          </button>
        </div>
      </div>

      {/* Failure injection per-server pool controls */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {snapshot.servers.map((srv) => (
          <div
            key={srv.id}
            className="flex flex-col justify-between gap-2 rounded-md border border-[var(--border)] bg-[var(--paper-elevated)] p-2.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-display text-sm font-bold text-[var(--ink)]">{srv.label}</span>
              <span
                className={`rounded px-1.5 py-0.5 font-mono-code text-xs font-bold ${
                  !srv.alive
                    ? 'bg-[var(--fail-surface)] text-[var(--fail)]'
                    : srv.slow
                      ? 'bg-[var(--warn-surface)] text-[var(--warn)]'
                      : 'bg-[var(--ok-surface)] text-[var(--ok)]'
                }`}
              >
                {!srv.alive ? 'DOWN' : srv.slow ? 'SLOW' : 'UP'}
              </span>
            </div>
            <p className="m-0 font-mono-code text-xs text-[var(--ink-muted)]">
              In-flight: {srv.activeConnections} · OK: {srv.handledCount} · Err: {srv.errorCount}
            </p>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={!hydrated}
                aria-label={`${srv.alive ? 'Kill' : 'Restore'} ${srv.label}`}
                onClick={() => {
                  simRef.current?.toggleServerAlive(srv.id);
                  if (simRef.current) setSnapshot(simRef.current.snapshot());
                }}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--paper)] px-2 py-1 font-mono-code text-xs font-semibold text-[var(--ink)] hover:border-[var(--fail)] disabled:cursor-wait disabled:opacity-60"
              >
                <Skull className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{srv.alive ? 'Kill' : 'Restore'}</span>
              </button>
              <button
                type="button"
                disabled={!hydrated}
                aria-label={`${srv.slow ? 'Normalize' : 'Slow down'} ${srv.label}`}
                onClick={() => {
                  simRef.current?.toggleServerSlow(srv.id);
                  if (simRef.current) setSnapshot(simRef.current.snapshot());
                }}
                className="inline-flex min-h-11 flex-1 items-center justify-center gap-1 rounded border border-[var(--border-strong)] bg-[var(--paper)] px-2 py-1 font-mono-code text-xs font-semibold text-[var(--ink)] hover:border-[var(--warn)] disabled:cursor-wait disabled:opacity-60"
              >
                <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{srv.slow ? 'Fast' : 'Slow'}</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );

  const metrics = (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 font-mono-code">
          <div className="text-xs text-[var(--ink-muted)]">Throughput</div>
          <div className="text-base font-bold text-[var(--ink)]">
            {snapshot.metrics.throughputRps} req/s
          </div>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 font-mono-code">
          <div className="text-xs text-[var(--ink-muted)]">p50 latency</div>
          <div className="text-base font-bold text-[var(--ink)]">{snapshot.metrics.p50Ms} ms</div>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 font-mono-code">
          <div className="text-xs text-[var(--ink-muted)]">p95 latency</div>
          <div className="text-base font-bold text-[var(--ink)]">{snapshot.metrics.p95Ms} ms</div>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 font-mono-code">
          <div className="text-xs text-[var(--ink-muted)]">p99 latency</div>
          <div className="text-base font-bold text-[var(--ink)]">{snapshot.metrics.p99Ms} ms</div>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 font-mono-code">
          <div className="text-xs text-[var(--ink-muted)]">Error rate</div>
          <div
            className={`text-base font-bold ${
              snapshot.metrics.errorRatePct > 0 ? 'text-[var(--fail)]' : 'text-[var(--ok)]'
            }`}
          >
            {snapshot.metrics.errorRatePct}%
          </div>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 font-mono-code">
          <div className="text-xs text-[var(--ink-muted)]">Hit dead server</div>
          <div
            className={`text-base font-bold ${
              snapshot.misroutedDeadCount > 0 ? 'text-[var(--fail)]' : 'text-[var(--ink)]'
            }`}
          >
            {snapshot.misroutedDeadCount}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <Sparkline
          label="Avg response latency"
          values={snapshot.metrics.latencySeries}
          unit="ms"
          tone={snapshot.metrics.p95Ms > 150 ? 'warn' : 'info'}
        />
        <Sparkline
          label="Errors per time bucket"
          values={snapshot.metrics.errorSeries}
          tone={snapshot.metrics.errorRatePct > 0 ? 'fail' : 'ok'}
        />
      </div>
    </div>
  );

  return (
    <VizPlayerShell
      title="Load Balancer Live Traffic Simulator"
      subtitle={`Seed ${params.seed} · Virtual clock: ${Math.round(snapshot.nowMs)} ms · ${ALGO_LABELS[params.algorithm]}`}
      tierLabel="Live Simulator (Tier A)"
      hydrated={hydrated}
      running={running}
      onToggleRunning={() => setRunning((r) => !r)}
      onStepForward={handleStep}
      speed={speed}
      onChangeSpeed={setSpeed}
      onReset={handleReset}
      onShare={() => persistAndCopyShareState(simRef.current?.getParams() ?? params)}
      narration={snapshot.insight}
      reducedMotion={reducedMotion}
      simplifies="Uses 4 backend servers in a single zone with simplified connection queue delays, periodic health probes, and up to 48 sampled packets rendered visually while every request counts toward metrics."
      transcriptTitle="Simulation event log"
      transcriptEntries={snapshot.recentLog.map((line, i) => ({
        id: `lb-log-${i}`,
        label: `Event ${i + 1}`,
        detail: line,
      }))}
      controls={controls}
      metrics={metrics}
    >
      <DiagramCanvas
        width={CANVAS_W}
        height={CANVAS_H}
        label="Load balancer distributing client requests across four backend servers"
      >
        <DiagramEdge
          edge={{ id: 'c-lb', from: 'clients', to: 'lb', label: `${params.rps} rps` }}
          from={CLIENT_NODE}
          to={LB_NODE}
          highlight="focus"
        />

        {serverEdges.map((edge) => {
          const to = nodeLookup.get(edge.to);
          const srv = snapshot.servers.find((s) => s.id === edge.to);
          if (!to || !srv) return null;
          return (
            <DiagramEdge
              key={edge.id}
              edge={{ ...edge, style: srv.knownHealthyByLb ? 'solid' : 'dashed' }}
              from={LB_NODE}
              to={to}
              highlight={!srv.alive ? 'fail' : srv.slow ? 'warn' : undefined}
            />
          );
        })}

        <DiagramNode node={CLIENT_NODE} subLabel="12 clients" />
        <DiagramNode
          node={LB_NODE}
          badge={params.algorithm}
          state="busy"
          subLabel={params.healthChecks ? 'Probing ON' : 'Probing OFF'}
        />

        {serverNodes.map((node) => {
          const srv = snapshot.servers.find((s) => s.id === node.id);
          if (!srv) return null;
          return (
            <DiagramNode
              key={node.id}
              node={node}
              state={!srv.alive ? 'down' : srv.slow ? 'degraded' : 'idle'}
              badge={!srv.alive ? 'DOWN' : srv.slow ? 'SLOW' : `${srv.activeConnections} active`}
              subLabel={`OK ${srv.handledCount} · Err ${srv.errorCount}`}
              utilizationPct={srv.alive ? srv.utilizationPct : 0}
            />
          );
        })}

        {snapshot.visiblePackets.map((pkt) => {
          const edge = edgeLookup.get(`lb-${pkt.targetServerId}`);
          if (!edge) return null;
          const from = nodeLookup.get(edge.from);
          const to = nodeLookup.get(edge.to);
          if (!from || !to) return null;
          const progress = reducedMotion ? 0.55 : pkt.progress;
          const pos = sampleEdgePoint(from, to, edge, progress, false);
          return (
            <PacketMarker
              key={pkt.id}
              x={pos.x}
              y={pos.y}
              kind={pkt.outcome}
              reducedMotion={reducedMotion}
            />
          );
        })}
      </DiagramCanvas>
    </VizPlayerShell>
  );
}
