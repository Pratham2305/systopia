import { z } from 'zod';
import { createVirtualClock } from '../clock.ts';
import { EventQueue } from '../event-queue.ts';
import { type MetricsSnapshot, MetricsTracker } from '../metrics.ts';
import { createRng, nextInt, nextRange, type RngFn } from '../rng.ts';

export const LB_ALGORITHMS = [
  'round-robin',
  'weighted-rr',
  'least-connections',
  'ip-hash',
  'consistent-hash',
] as const;

export type LbAlgorithm = (typeof LB_ALGORITHMS)[number];

export interface ServerConfig {
  id: string;
  label: string;
  weight: number;
  alive: boolean;
  slow: boolean;
}

export const LoadBalancerShareSchema = z.object({
  seed: z.number().int().min(1).max(999_999).default(2026),
  rps: z.number().int().min(1).max(60).default(12),
  algorithm: z.enum(LB_ALGORITHMS).default('round-robin'),
  healthChecks: z.boolean().default(true),
  healthCheckIntervalMs: z.number().int().min(500).max(10_000).default(2000),
  stickySessions: z.boolean().default(false),
  downIds: z.array(z.string()).default([]),
  slowIds: z.array(z.string()).default([]),
});

export type LoadBalancerParams = z.infer<typeof LoadBalancerShareSchema>;

export interface LbPacket {
  id: number;
  targetServerId: string;
  bornAtMs: number;
  durationMs: number;
  outcome: 'in-flight' | 'ok' | 'error';
  progress: number;
}

export interface ServerSnapshot extends ServerConfig {
  knownHealthyByLb: boolean;
  activeConnections: number;
  handledCount: number;
  errorCount: number;
  utilizationPct: number;
}

export interface LoadBalancerSnapshot {
  nowMs: number;
  params: LoadBalancerParams;
  servers: ServerSnapshot[];
  metrics: MetricsSnapshot;
  misroutedDeadCount: number;
  visiblePackets: LbPacket[];
  insight: string;
  recentLog: string[];
}

const DEFAULT_SERVERS: Omit<ServerConfig, 'alive' | 'slow'>[] = [
  { id: 'srv-1', label: 'Server 1', weight: 2 },
  { id: 'srv-2', label: 'Server 2', weight: 1 },
  { id: 'srv-3', label: 'Server 3', weight: 1 },
  { id: 'srv-4', label: 'Server 4', weight: 1 },
];

const MAX_VISIBLE_PACKETS = 48;

export class LoadBalancerSim {
  private params: LoadBalancerParams;
  private clock = createVirtualClock(0);
  private queue = new EventQueue();
  private rng: RngFn;
  private metrics = new MetricsTracker(250, 24);

  private servers: (ServerConfig & {
    knownHealthyByLb: boolean;
    activeConnections: number;
    handledCount: number;
    errorCount: number;
  })[] = [];

  private rrCursor = 0;
  private wrrPool: number[] = [];
  private wrrCursor = 0;
  private nextReqId = 1;
  private misroutedDeadCount = 0;
  private stickyMap = new Map<string, string>();
  private packets: LbPacket[] = [];
  private recentLog: string[] = [];

  constructor(initial?: Partial<LoadBalancerParams>) {
    this.params = LoadBalancerShareSchema.parse(initial ?? {});
    this.rng = createRng(this.params.seed);
    this.initState();
  }

  private initState(): void {
    this.clock.reset();
    this.queue.clear();
    this.metrics.reset();
    this.rng = createRng(this.params.seed);
    this.rrCursor = 0;
    this.wrrCursor = 0;
    this.nextReqId = 1;
    this.misroutedDeadCount = 0;
    this.stickyMap.clear();
    this.packets = [];
    this.recentLog = ['Simulation initialized. Ready to route requests.'];

    this.servers = DEFAULT_SERVERS.map((base) => ({
      ...base,
      alive: !this.params.downIds.includes(base.id),
      slow: this.params.slowIds.includes(base.id),
      knownHealthyByLb: true,
      activeConnections: 0,
      handledCount: 0,
      errorCount: 0,
    }));

    this.wrrPool = [];
    this.servers.forEach((srv, idx) => {
      for (let w = 0; w < srv.weight; w += 1) {
        this.wrrPool.push(idx);
      }
    });

    this.scheduleNextArrival(0);
    this.scheduleNextHealthCheck(this.params.healthCheckIntervalMs);
  }

  getParams(): LoadBalancerParams {
    return {
      ...this.params,
      downIds: [...this.params.downIds],
      slowIds: [...this.params.slowIds],
    };
  }

  updateParams(partial: Partial<LoadBalancerParams>): void {
    const prevSeed = this.params.seed;
    const next = LoadBalancerShareSchema.parse({ ...this.params, ...partial });
    this.params = next;

    // Sync live server flags without wiping metrics unless seed changed.
    if (next.seed !== prevSeed) {
      this.initState();
      return;
    }

    for (const srv of this.servers) {
      srv.alive = !next.downIds.includes(srv.id);
      srv.slow = next.slowIds.includes(srv.id);
      if (next.healthChecks === false) {
        srv.knownHealthyByLb = true;
      }
    }
  }

  toggleServerAlive(serverId: string): void {
    const isDown = this.params.downIds.includes(serverId);
    const downIds = isDown
      ? this.params.downIds.filter((id) => id !== serverId)
      : [...this.params.downIds, serverId];
    this.updateParams({ downIds });
    this.pushLog(
      isDown
        ? `${serverId} restored at t=${this.clock.nowMs}ms.`
        : `${serverId} killed at t=${this.clock.nowMs}ms.`,
    );
  }

  toggleServerSlow(serverId: string): void {
    const isSlow = this.params.slowIds.includes(serverId);
    const slowIds = isSlow
      ? this.params.slowIds.filter((id) => id !== serverId)
      : [...this.params.slowIds, serverId];
    this.updateParams({ slowIds });
    this.pushLog(
      isSlow
        ? `${serverId} latency returned to normal.`
        : `${serverId} degraded (slow disk/GC) at t=${this.clock.nowMs}ms.`,
    );
  }

  triggerSpike(burstCount = 18): void {
    this.pushLog(`Traffic spike injected (+${burstCount} concurrent requests)!`);
    for (let i = 0; i < burstCount; i += 1) {
      const offset = Math.floor((i / burstCount) * 180);
      this.queue.schedule(this.clock.nowMs + offset, () => this.dispatchRequest());
    }
  }

  reset(): void {
    this.initState();
  }

  step(deltaMs: number): LoadBalancerSnapshot {
    this.queue.advance(deltaMs, this.clock);
    const now = this.clock.nowMs;
    // Update packet progress & prune expired completed packets
    this.packets = this.packets
      .map((pkt) => ({
        ...pkt,
        progress: Math.min(1, (now - pkt.bornAtMs) / Math.max(1, pkt.durationMs)),
      }))
      .filter((pkt) => now - pkt.bornAtMs < pkt.durationMs + 220);

    return this.snapshot();
  }

  private scheduleNextArrival(atBaseMs: number): void {
    const intervalMs = Math.max(16, Math.round(1000 / Math.max(1, this.params.rps)));
    const jittered = Math.max(10, Math.round(intervalMs * nextRange(this.rng, 0.75, 1.25)));
    this.queue.schedule(atBaseMs + jittered, () => {
      this.dispatchRequest();
      this.scheduleNextArrival(this.clock.nowMs);
    });
  }

  private scheduleNextHealthCheck(atMs: number): void {
    this.queue.schedule(atMs, () => {
      if (this.params.healthChecks) {
        for (const srv of this.servers) {
          srv.knownHealthyByLb = srv.alive;
        }
      }
      this.scheduleNextHealthCheck(this.clock.nowMs + this.params.healthCheckIntervalMs);
    });
  }

  private pickServer(clientKey: string): (typeof this.servers)[number] | null {
    const candidates = this.params.healthChecks
      ? this.servers.filter((s) => s.knownHealthyByLb)
      : this.servers;

    if (candidates.length === 0) return null;

    if (this.params.stickySessions) {
      const pinnedId = this.stickyMap.get(clientKey);
      const pinned = candidates.find((s) => s.id === pinnedId);
      if (pinned) return pinned;
    }

    let picked: (typeof this.servers)[number] | undefined;

    switch (this.params.algorithm) {
      case 'round-robin': {
        for (let offset = 0; offset < this.servers.length; offset += 1) {
          const idx = (this.rrCursor + offset) % this.servers.length;
          const srv = this.servers[idx];
          if (srv && (!this.params.healthChecks || srv.knownHealthyByLb)) {
            this.rrCursor = (idx + 1) % this.servers.length;
            picked = srv;
            break;
          }
        }
        break;
      }
      case 'weighted-rr': {
        for (let offset = 0; offset < this.wrrPool.length; offset += 1) {
          const poolIdx = (this.wrrCursor + offset) % this.wrrPool.length;
          const srvIdx = this.wrrPool[poolIdx] ?? 0;
          const srv = this.servers[srvIdx];
          if (srv && (!this.params.healthChecks || srv.knownHealthyByLb)) {
            this.wrrCursor = (poolIdx + 1) % this.wrrPool.length;
            picked = srv;
            break;
          }
        }
        break;
      }
      case 'least-connections': {
        picked = [...candidates].sort((a, b) => a.activeConnections - b.activeConnections)[0];
        break;
      }
      case 'ip-hash': {
        let hash = 0;
        for (let i = 0; i < clientKey.length; i += 1) {
          hash = (hash * 31 + clientKey.charCodeAt(i)) >>> 0;
        }
        picked = candidates[hash % candidates.length];
        break;
      }
      case 'consistent-hash': {
        // Simple deterministic ring hash over candidate IDs
        let bestScore = -1;
        for (const cand of candidates) {
          const combined = `${clientKey}:${cand.id}`;
          let h = 2166136261;
          for (let i = 0; i < combined.length; i += 1) {
            h ^= combined.charCodeAt(i);
            h = Math.imul(h, 16777619);
          }
          const unsigned = h >>> 0;
          if (unsigned > bestScore) {
            bestScore = unsigned;
            picked = cand;
          }
        }
        break;
      }
    }

    const chosen = picked ?? candidates[0] ?? null;
    if (chosen && this.params.stickySessions) {
      this.stickyMap.set(clientKey, chosen.id);
    }
    return chosen;
  }

  private dispatchRequest(): void {
    const reqId = this.nextReqId++;
    // Deterministic client pool (12 clients, skewed when sticky/hash matters)
    const clientNum = nextInt(this.rng, 1, 13);
    const clientKey = `client-${clientNum}`;
    const target = this.pickServer(clientKey);
    const now = this.clock.nowMs;

    if (!target) {
      this.metrics.record(now, false, 5);
      this.pushLog(`Req #${reqId}: 503 No healthy servers available.`);
      return;
    }

    if (!target.alive) {
      this.misroutedDeadCount += 1;
      target.errorCount += 1;
      const failLat = 25;
      this.metrics.record(now + failLat, false, failLat);
      this.pushLog(`Req #${reqId} -> ${target.id} failed (dead server!).`);
      this.recordVisualPacket(reqId, target.id, now, 220, 'error');
      return;
    }

    target.activeConnections += 1;
    const baseService = target.slow ? 190 : 28;
    const queuePenalty = target.activeConnections * (target.slow ? 35 : 6);
    const serviceMs = Math.round(baseService + queuePenalty + nextRange(this.rng, 2, 18));
    const visualDurationMs = Math.min(480, Math.max(180, serviceMs));

    this.recordVisualPacket(reqId, target.id, now, visualDurationMs, 'in-flight');

    this.queue.schedule(now + serviceMs, () => {
      target.activeConnections = Math.max(0, target.activeConnections - 1);
      target.handledCount += 1;
      this.metrics.record(this.clock.nowMs, true, serviceMs);
      const pkt = this.packets.find((p) => p.id === reqId);
      if (pkt) pkt.outcome = 'ok';
    });
  }

  private recordVisualPacket(
    id: number,
    targetServerId: string,
    bornAtMs: number,
    durationMs: number,
    outcome: LbPacket['outcome'],
  ): void {
    if (this.packets.length >= MAX_VISIBLE_PACKETS) {
      this.packets.shift();
    }
    this.packets.push({
      id,
      targetServerId,
      bornAtMs,
      durationMs,
      outcome,
      progress: 0,
    });
  }

  private pushLog(entry: string): void {
    this.recentLog.unshift(entry);
    if (this.recentLog.length > 12) {
      this.recentLog.pop();
    }
  }

  private buildInsight(): string {
    const anyDown = this.servers.some((s) => !s.alive);
    const anySlow = this.servers.some((s) => s.slow && s.alive);
    if (anyDown && !this.params.healthChecks) {
      return 'Health checks are OFF: the balancer keeps routing traffic to dead servers, inflating error rates.';
    }
    if (anyDown && this.params.healthChecks && this.misroutedDeadCount > 0) {
      return `Health checks detected the crash after a short lag (${this.misroutedDeadCount} failed requests during detection).`;
    }
    if (anySlow && this.params.algorithm === 'round-robin') {
      return 'Round-robin treats a slow server identically to fast peers—watch in-flight connections pile up on the slow node.';
    }
    if (anySlow && this.params.algorithm === 'least-connections') {
      return 'Least-connections adapts dynamically: because the slow server holds active connections longer, new traffic shifts to fast peers.';
    }
    if (this.params.stickySessions) {
      return 'Sticky sessions pin each client to one server, improving local cache hit rate at the risk of uneven load.';
    }
    return 'Healthy balanced state. Try killing a server, toggling a slow node, or switching algorithms to compare behavior.';
  }

  snapshot(): LoadBalancerSnapshot {
    return {
      nowMs: this.clock.nowMs,
      params: this.getParams(),
      servers: this.servers.map((s) => ({
        id: s.id,
        label: s.label,
        weight: s.weight,
        alive: s.alive,
        slow: s.slow,
        knownHealthyByLb: s.knownHealthyByLb,
        activeConnections: s.activeConnections,
        handledCount: s.handledCount,
        errorCount: s.errorCount,
        utilizationPct: Math.min(100, Math.round((s.activeConnections / 8) * 100)),
      })),
      metrics: this.metrics.snapshot(),
      misroutedDeadCount: this.misroutedDeadCount,
      visiblePackets: this.packets.map((p) => ({ ...p })),
      insight: this.buildInsight(),
      recentLog: [...this.recentLog],
    };
  }
}
