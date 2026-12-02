import {
  DiagramCanvas,
  DiagramEdge,
  DiagramNode,
  PacketMarker,
  Sparkline,
  sampleEdgePoint,
} from '@systopia/viz-components';
import {
  CACHE_STRATEGIES,
  type CacheParams,
  CacheShareSchema,
  CacheSim,
  type CacheSnapshot,
  type CacheStrategy,
  decodeShareState,
  type EdgeDef,
  type NodeDef,
} from '@systopia/viz-core';
import { Database, Trash2 } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useHydrated } from '../hooks/useHydrated.ts';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion.ts';
import { useVirtualRaf } from '../hooks/useVirtualRaf.ts';
import { persistAndCopyShareState } from '../utils/shareUrl.ts';
import { type SimSpeed, VizPlayerShell } from '../VizPlayerShell.tsx';

const STRATEGY_LABELS: Record<CacheStrategy, string> = {
  'cache-aside': 'Cache-aside (lazy)',
  'read-through': 'Read-through',
  'write-through': 'Write-through',
  'write-back': 'Write-back (behind)',
  'write-around': 'Write-around',
};

const NODES: Record<'client' | 'app' | 'cache' | 'db', NodeDef> = {
  client: { id: 'client', type: 'client', label: 'Clients', x: 86, y: 135, w: 112, h: 60 },
  app: { id: 'app', type: 'service', label: 'App Server', x: 278, y: 135, w: 128, h: 66 },
  cache: { id: 'cache', type: 'cache', label: 'Cache (LRU)', x: 525, y: 62, w: 152, h: 64 },
  db: { id: 'db', type: 'db', label: 'Database', x: 525, y: 208, w: 152, h: 68 },
};

const EDGES: Record<'client-app' | 'app-cache' | 'app-db' | 'cache-db', EdgeDef> = {
  'client-app': { id: 'client-app', from: 'client', to: 'app' },
  'app-cache': { id: 'app-cache', from: 'app', to: 'cache', label: 'RAM (~2ms)' },
  'app-db': { id: 'app-db', from: 'app', to: 'db', style: 'dashed' },
  'cache-db': { id: 'cache-db', from: 'cache', to: 'db', style: 'dotted', label: 'sync/flush' },
};

export function CacheSimView() {
  const hydrated = useHydrated();
  const reducedMotion = usePrefersReducedMotion();
  const strategyId = useId();
  const capId = useId();
  const ttlId = useId();
  const readRatioId = useId();

  function initSim(): CacheSim {
    const sim = new CacheSim();
    sim.step(350);
    return sim;
  }

  const simRef = useRef<CacheSim | null>(null);
  const initialSim = simRef.current ?? initSim();
  simRef.current = initialSim;

  const [snapshot, setSnapshot] = useState<CacheSnapshot>(() => initialSim.snapshot());
  const [running, setRunning] = useState(false);
  const [speed, setSpeed] = useState<SimSpeed>(1);

  useEffect(() => {
    const defaults = CacheShareSchema.parse({});
    const parsed =
      typeof window !== 'undefined' && window.location.hash
        ? decodeShareState(window.location.hash, CacheShareSchema, defaults)
        : defaults;

    const sim = new CacheSim(parsed);
    sim.step(350);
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

  function update(partial: Partial<CacheParams>) {
    if (!simRef.current) return;
    simRef.current.updateParams(partial);
    setSnapshot(simRef.current.snapshot());
  }

  const params = snapshot.params;
  const cacheUtilPct = Math.round((snapshot.entries.length / Math.max(1, params.capacity)) * 100);

  const controls = (
    <div className="space-y-4 rounded-lg border border-[var(--border)] bg-[var(--paper)] p-3.5">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <label
            htmlFor={strategyId}
            className="block font-mono-code text-xs font-semibold text-[var(--ink-muted)]"
          >
            Caching strategy
          </label>
          <select
            id={strategyId}
            disabled={!hydrated}
            value={params.strategy}
            onChange={(e) => update({ strategy: e.target.value as CacheStrategy })}
            className="min-h-11 w-full rounded-md border border-[var(--border-strong)] bg-[var(--paper-elevated)] px-3 py-2 font-display text-sm font-medium text-[var(--ink)] disabled:cursor-wait disabled:opacity-60"
          >
            {CACHE_STRATEGIES.map((st) => (
              <option key={st} value={st}>
                {STRATEGY_LABELS[st]}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label
            htmlFor={capId}
            className="flex justify-between font-mono-code text-xs font-semibold text-[var(--ink-muted)]"
          >
            <span>Cache slots (LRU)</span>
            <span className="text-[var(--ink)]">{params.capacity} keys</span>
          </label>
          <input
            id={capId}
            type="range"
            disabled={!hydrated}
            min={2}
            max={12}
            value={params.capacity}
            onChange={(e) => update({ capacity: Number(e.target.value) })}
            className="min-h-11 w-full accent-[var(--blueprint)] disabled:cursor-wait disabled:opacity-60"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor={ttlId}
            className="flex justify-between font-mono-code text-xs font-semibold text-[var(--ink-muted)]"
          >
            <span>TTL expiration</span>
            <span className="text-[var(--ink)]">{(params.ttlMs / 1000).toFixed(1)} s</span>
          </label>
          <input
            id={ttlId}
            type="range"
            disabled={!hydrated}
            min={1000}
            max={15000}
            step={500}
            value={params.ttlMs}
            onChange={(e) => update({ ttlMs: Number(e.target.value) })}
            className="min-h-11 w-full accent-[var(--blueprint)] disabled:cursor-wait disabled:opacity-60"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor={readRatioId}
            className="flex justify-between font-mono-code text-xs font-semibold text-[var(--ink-muted)]"
          >
            <span>Read / write split</span>
            <span className="text-[var(--ink)]">
              {params.readRatioPct}% R / {100 - params.readRatioPct}% W
            </span>
          </label>
          <input
            id={readRatioId}
            type="range"
            disabled={!hydrated}
            min={20}
            max={95}
            step={5}
            value={params.readRatioPct}
            onChange={(e) => update({ readRatioPct: Number(e.target.value) })}
            className="min-h-11 w-full accent-[var(--blueprint)] disabled:cursor-wait disabled:opacity-60"
          />
        </div>
      </div>

      {/* Failure injection & workload buttons */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!hydrated}
          aria-pressed={params.zipfSkew}
          onClick={() => update({ zipfSkew: !params.zipfSkew })}
          className={`min-h-11 rounded-md border px-3 py-2 font-display text-xs font-semibold disabled:cursor-wait disabled:opacity-60 ${
            params.zipfSkew
              ? 'border-[var(--ok)] bg-[var(--ok-surface)] text-[var(--ok)]'
              : 'border-[var(--border-strong)] bg-[var(--paper-elevated)] text-[var(--ink)]'
          }`}
        >
          Workload: {params.zipfSkew ? 'Hot-key skew (Zipf)' : 'Uniform keys'}
        </button>

        <button
          type="button"
          disabled={!hydrated}
          onClick={() => {
            simRef.current?.wipeCache();
            if (simRef.current) setSnapshot(simRef.current.snapshot());
          }}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--warn)] bg-[var(--warn-surface)] px-3 py-2 font-display text-xs font-bold text-[var(--warn)] disabled:cursor-wait disabled:opacity-60"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Flush Cache (Cold Start)</span>
        </button>

        <button
          type="button"
          disabled={!hydrated}
          aria-pressed={params.dbSlowdown}
          onClick={() => {
            simRef.current?.toggleDbSlowdown();
            if (simRef.current) setSnapshot(simRef.current.snapshot());
          }}
          className={`inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 py-2 font-display text-xs font-bold disabled:cursor-wait disabled:opacity-60 ${
            params.dbSlowdown
              ? 'border-[var(--fail)] bg-[var(--fail-surface)] text-[var(--fail)]'
              : 'border-[var(--border-strong)] bg-[var(--paper-elevated)] text-[var(--ink)]'
          }`}
        >
          <Database className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{params.dbSlowdown ? 'DB Degraded (5x slow)' : 'Slow Down DB'}</span>
        </button>
      </div>
    </div>
  );

  const visibleEntries = useMemo(() => snapshot.entries.slice(0, 6), [snapshot.entries]);

  const metrics = (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 font-mono-code">
          <div className="text-xs text-[var(--ink-muted)]">Hit ratio</div>
          <div className="text-base font-bold text-[var(--ok)]">{snapshot.hitRatioPct}%</div>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 font-mono-code">
          <div className="text-xs text-[var(--ink-muted)]">Hits / Misses</div>
          <div className="text-base font-bold text-[var(--ink)]">
            {snapshot.hits} / {snapshot.misses}
          </div>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 font-mono-code">
          <div className="text-xs text-[var(--ink-muted)]">DB R / W</div>
          <div className="text-base font-bold text-[var(--ink)]">
            {snapshot.dbReads} / {snapshot.dbWrites}
          </div>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 font-mono-code">
          <div className="text-xs text-[var(--ink-muted)]">Evictions</div>
          <div className="text-base font-bold text-[var(--ink)]">{snapshot.evictions}</div>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 font-mono-code">
          <div className="text-xs text-[var(--ink-muted)]">Stale reads</div>
          <div
            className={`text-base font-bold ${
              snapshot.staleReads > 0 ? 'text-[var(--warn)]' : 'text-[var(--ink)]'
            }`}
          >
            {snapshot.staleReads}
          </div>
        </div>
        <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 font-mono-code">
          <div className="text-xs text-[var(--ink-muted)]">p95 latency</div>
          <div className="text-base font-bold text-[var(--ink)]">{snapshot.metrics.p95Ms} ms</div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <Sparkline
          label="Read/write average latency"
          values={snapshot.metrics.latencySeries}
          unit="ms"
          tone={snapshot.metrics.p95Ms > 80 ? 'warn' : 'ok'}
        />

        {/* Live cache slots preview */}
        <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] p-2.5">
          <div className="mb-1.5 flex items-center justify-between font-mono-code text-xs text-[var(--ink-muted)]">
            <span>Hot cache slots (LRU head first)</span>
            <span>
              {snapshot.entries.length}/{params.capacity} used
              {snapshot.pendingDirtyCount > 0 ? ` · ${snapshot.pendingDirtyCount} dirty` : ''}
            </span>
          </div>
          {visibleEntries.length === 0 ? (
            <p className="m-0 font-mono-code text-xs text-[var(--ink-muted)]">Cache is empty.</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {visibleEntries.map((entry) => (
                <span
                  key={entry.key}
                  className={`rounded border px-2 py-0.5 font-mono-code text-xs ${
                    entry.dirty
                      ? 'border-[var(--warn)] bg-[var(--warn-surface)] text-[var(--warn)]'
                      : 'border-[var(--border-strong)] bg-[var(--paper-elevated)] text-[var(--ink)]'
                  }`}
                >
                  {entry.key} · v{entry.version}
                  {entry.dirty ? ' [dirty]' : ''}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <VizPlayerShell
      title="Cache Strategy & Hit-Ratio Simulator"
      subtitle={`${STRATEGY_LABELS[params.strategy]} · Virtual clock: ${Math.round(snapshot.nowMs)} ms`}
      tierLabel="Live Simulator (Tier A)"
      hydrated={hydrated}
      running={running}
      onToggleRunning={() => setRunning((r) => !r)}
      onStepForward={() => {
        setRunning(false);
        if (simRef.current) setSnapshot(simRef.current.step(300));
      }}
      speed={speed}
      onChangeSpeed={setSpeed}
      onReset={() => {
        if (!simRef.current) return;
        simRef.current.reset();
        simRef.current.step(200);
        setSnapshot(simRef.current.snapshot());
      }}
      onShare={() => persistAndCopyShareState(simRef.current?.getParams() ?? params)}
      narration={snapshot.insight}
      reducedMotion={reducedMotion}
      simplifies="Models a 10-key working set with LRU eviction, fixed TTL expiration, and synchronous/asynchronous write timing without stampede locks or network packet loss."
      transcriptTitle="Cache event log"
      transcriptEntries={snapshot.recentLog.map((line, i) => ({
        id: `cache-log-${i}`,
        label: `Event ${i + 1}`,
        detail: line,
      }))}
      controls={controls}
      metrics={metrics}
    >
      <DiagramCanvas
        width={680}
        height={270}
        label="Application routing reads and writes between an in-memory LRU cache and database"
      >
        <DiagramEdge edge={EDGES['client-app']} from={NODES.client} to={NODES.app} />
        <DiagramEdge edge={EDGES['app-cache']} from={NODES.app} to={NODES.cache} highlight="ok" />
        <DiagramEdge
          edge={EDGES['app-db']}
          from={NODES.app}
          to={NODES.db}
          highlight={params.dbSlowdown ? 'fail' : undefined}
        />
        <DiagramEdge edge={EDGES['cache-db']} from={NODES.cache} to={NODES.db} />

        <DiagramNode node={NODES.client} subLabel={`${params.rps} req/s`} />
        <DiagramNode
          node={NODES.app}
          badge={params.strategy}
          state="busy"
          subLabel={`${params.readRatioPct}% reads`}
        />
        <DiagramNode
          node={NODES.cache}
          badge={`${snapshot.entries.length}/${params.capacity} keys`}
          subLabel={`${snapshot.hitRatioPct}% hits`}
          utilizationPct={cacheUtilPct}
        />
        <DiagramNode
          node={NODES.db}
          state={params.dbSlowdown ? 'degraded' : 'idle'}
          badge={params.dbSlowdown ? 'SLOW' : 'Healthy'}
          subLabel={`R ${snapshot.dbReads} · W ${snapshot.dbWrites}`}
        />

        {snapshot.visiblePackets.map((pkt) => {
          const edge = EDGES[pkt.path];
          const from = NODES[edge.from as keyof typeof NODES];
          const to = NODES[edge.to as keyof typeof NODES];
          if (!from || !to) return null;
          const pos = sampleEdgePoint(from, to, edge, reducedMotion ? 0.5 : pkt.progress, false);
          return (
            <PacketMarker
              key={pkt.id}
              x={pos.x}
              y={pos.y}
              label={pkt.label}
              kind={pkt.kind}
              reducedMotion={reducedMotion}
            />
          );
        })}
      </DiagramCanvas>
    </VizPlayerShell>
  );
}
