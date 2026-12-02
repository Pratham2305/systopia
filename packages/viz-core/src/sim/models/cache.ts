import { z } from 'zod';
import { createVirtualClock } from '../clock.ts';
import { EventQueue } from '../event-queue.ts';
import { type MetricsSnapshot, MetricsTracker } from '../metrics.ts';
import { createRng, nextInt, nextRange, type RngFn } from '../rng.ts';

export const CACHE_STRATEGIES = [
  'cache-aside',
  'read-through',
  'write-through',
  'write-back',
  'write-around',
] as const;

export type CacheStrategy = (typeof CACHE_STRATEGIES)[number];

export const CacheShareSchema = z.object({
  seed: z.number().int().min(1).max(999_999).default(1337),
  rps: z.number().int().min(1).max(50).default(14),
  strategy: z.enum(CACHE_STRATEGIES).default('cache-aside'),
  capacity: z.number().int().min(2).max(16).default(6),
  ttlMs: z.number().int().min(500).max(20_000).default(5000),
  readRatioPct: z.number().int().min(10).max(95).default(80),
  zipfSkew: z.boolean().default(true),
  dbSlowdown: z.boolean().default(false),
});

export type CacheParams = z.infer<typeof CacheShareSchema>;

export interface CacheEntry {
  key: string;
  version: number;
  expiresAtMs: number;
  lastUsedMs: number;
  dirty: boolean;
}

export interface CachePacket {
  id: number;
  path: 'client-app' | 'app-cache' | 'app-db' | 'cache-db';
  label: string;
  kind: 'hit' | 'miss' | 'write' | 'flush';
  bornAtMs: number;
  durationMs: number;
  progress: number;
}

export interface CacheSnapshot {
  nowMs: number;
  params: CacheParams;
  hits: number;
  misses: number;
  hitRatioPct: number;
  dbReads: number;
  dbWrites: number;
  evictions: number;
  staleReads: number;
  pendingDirtyCount: number;
  entries: CacheEntry[];
  metrics: MetricsSnapshot;
  visiblePackets: CachePacket[];
  insight: string;
  recentLog: string[];
}

const KEY_SPACE = [
  'user:1',
  'user:2',
  'user:3',
  'user:4',
  'item:7',
  'item:8',
  'item:9',
  'feed:1',
  'feed:2',
  'cfg:1',
];
const MAX_VISIBLE_PACKETS = 40;

export class CacheSim {
  private params: CacheParams;
  private clock = createVirtualClock(0);
  private queue = new EventQueue();
  private rng: RngFn;
  private metrics = new MetricsTracker(250, 24);

  private cache = new Map<string, CacheEntry>();
  private dbVersions = new Map<string, number>();
  private hits = 0;
  private misses = 0;
  private dbReads = 0;
  private dbWrites = 0;
  private evictions = 0;
  private staleReads = 0;
  private nextReqId = 1;
  private packets: CachePacket[] = [];
  private recentLog: string[] = [];

  constructor(initial?: Partial<CacheParams>) {
    this.params = CacheShareSchema.parse(initial ?? {});
    this.rng = createRng(this.params.seed);
    this.initState();
  }

  private initState(): void {
    this.clock.reset();
    this.queue.clear();
    this.metrics.reset();
    this.rng = createRng(this.params.seed);
    this.cache.clear();
    this.dbVersions.clear();
    for (const k of KEY_SPACE) {
      this.dbVersions.set(k, 1);
    }
    this.hits = 0;
    this.misses = 0;
    this.dbReads = 0;
    this.dbWrites = 0;
    this.evictions = 0;
    this.staleReads = 0;
    this.nextReqId = 1;
    this.packets = [];
    this.recentLog = ['Cache simulation initialized.'];

    this.scheduleNextArrival(0);
    this.scheduleWriteBackFlush(900);
  }

  getParams(): CacheParams {
    return { ...this.params };
  }

  updateParams(partial: Partial<CacheParams>): void {
    const prevSeed = this.params.seed;
    const next = CacheShareSchema.parse({ ...this.params, ...partial });
    this.params = next;
    if (next.seed !== prevSeed) {
      this.initState();
      return;
    }
    this.enforceCapacity();
  }

  wipeCache(): void {
    const count = this.cache.size;
    this.cache.clear();
    this.pushLog(`Cache flushed (${count} entries cleared) — expect a cold-start miss spike!`);
  }

  toggleDbSlowdown(): void {
    this.updateParams({ dbSlowdown: !this.params.dbSlowdown });
    this.pushLog(
      this.params.dbSlowdown
        ? 'Database latency degraded (5x slower).'
        : 'Database latency restored to normal.',
    );
  }

  reset(): void {
    this.initState();
  }

  step(deltaMs: number): CacheSnapshot {
    this.queue.advance(deltaMs, this.clock);
    const now = this.clock.nowMs;
    this.packets = this.packets
      .map((p) => ({
        ...p,
        progress: Math.min(1, (now - p.bornAtMs) / Math.max(1, p.durationMs)),
      }))
      .filter((p) => now - p.bornAtMs < p.durationMs + 200);
    return this.snapshot();
  }

  private scheduleNextArrival(baseMs: number): void {
    const interval = Math.max(18, Math.round(1000 / Math.max(1, this.params.rps)));
    const jittered = Math.max(10, Math.round(interval * nextRange(this.rng, 0.75, 1.25)));
    this.queue.schedule(baseMs + jittered, () => {
      this.handleRequest();
      this.scheduleNextArrival(this.clock.nowMs);
    });
  }

  private scheduleWriteBackFlush(atMs: number): void {
    this.queue.schedule(atMs, () => {
      const now = this.clock.nowMs;
      let flushed = 0;
      for (const entry of this.cache.values()) {
        if (entry.dirty) {
          entry.dirty = false;
          this.dbVersions.set(entry.key, entry.version);
          this.dbWrites += 1;
          flushed += 1;
        }
      }
      if (flushed > 0) {
        this.recordPacket(this.nextReqId++, 'cache-db', `flush(${flushed})`, 'flush', now, 260);
      }
      this.scheduleWriteBackFlush(now + 900);
    });
  }

  private pickKey(): string {
    if (this.params.zipfSkew && this.rng() < 0.72) {
      return KEY_SPACE[nextInt(this.rng, 0, 3)] ?? 'user:1';
    }
    return KEY_SPACE[nextInt(this.rng, 0, KEY_SPACE.length)] ?? 'user:1';
  }

  private putCache(key: string, version: number, dirty: boolean): void {
    const now = this.clock.nowMs;
    this.cache.set(key, {
      key,
      version,
      expiresAtMs: now + this.params.ttlMs,
      lastUsedMs: now,
      dirty,
    });
    this.enforceCapacity();
  }

  private enforceCapacity(): void {
    while (this.cache.size > this.params.capacity) {
      let oldestKey: string | null = null;
      let oldestTime = Infinity;
      for (const [k, entry] of this.cache.entries()) {
        if (entry.lastUsedMs < oldestTime) {
          oldestTime = entry.lastUsedMs;
          oldestKey = k;
        }
      }
      if (!oldestKey) break;
      const evicted = this.cache.get(oldestKey);
      if (evicted?.dirty) {
        this.dbVersions.set(evicted.key, evicted.version);
        this.dbWrites += 1;
      }
      this.cache.delete(oldestKey);
      this.evictions += 1;
    }
  }

  private handleRequest(): void {
    const reqId = this.nextReqId++;
    const now = this.clock.nowMs;
    const key = this.pickKey();
    const isRead = this.rng() * 100 < this.params.readRatioPct;
    const dbBaseMs = this.params.dbSlowdown ? 140 : 28;

    if (isRead) {
      const existing = this.cache.get(key);
      if (existing && existing.expiresAtMs > now) {
        existing.lastUsedMs = now;
        this.hits += 1;
        const dbVer = this.dbVersions.get(key) ?? 1;
        if (existing.version < dbVer) {
          this.staleReads += 1;
        }
        const lat = Math.round(nextRange(this.rng, 1, 3));
        this.metrics.record(now + lat, true, lat);
        this.recordPacket(reqId, 'app-cache', `HIT ${key}`, 'hit', now, 180);
        return;
      }

      if (existing && existing.expiresAtMs <= now) {
        if (existing.dirty) {
          this.dbVersions.set(existing.key, existing.version);
          this.dbWrites += 1;
        }
        this.cache.delete(key);
      }

      this.misses += 1;
      this.dbReads += 1;
      const dbVer = this.dbVersions.get(key) ?? 1;
      const lat = Math.round(dbBaseMs + nextRange(this.rng, 4, 16));
      this.recordPacket(
        reqId,
        this.params.strategy === 'read-through' ? 'cache-db' : 'app-db',
        `MISS ${key}`,
        'miss',
        now,
        Math.min(440, lat * 2),
      );

      this.queue.schedule(now + lat, () => {
        this.putCache(key, dbVer, false);
        this.metrics.record(this.clock.nowMs, true, lat);
      });
      return;
    }

    // Write path depends on strategy
    const nextVer = (this.dbVersions.get(key) ?? 1) + 1;
    switch (this.params.strategy) {
      case 'cache-aside': {
        this.dbWrites += 1;
        this.dbVersions.set(key, nextVer);
        // Invalidate cache on write
        this.cache.delete(key);
        const lat = Math.round(dbBaseMs + nextRange(this.rng, 5, 15));
        this.recordPacket(reqId, 'app-db', `SET ${key}`, 'write', now, Math.min(400, lat * 2));
        this.queue.schedule(now + lat, () => this.metrics.record(this.clock.nowMs, true, lat));
        break;
      }
      case 'read-through': {
        this.dbWrites += 1;
        this.dbVersions.set(key, nextVer);
        this.cache.delete(key);
        const lat = Math.round(dbBaseMs + nextRange(this.rng, 5, 15));
        this.recordPacket(reqId, 'app-db', `SET ${key}`, 'write', now, Math.min(400, lat * 2));
        this.queue.schedule(now + lat, () => this.metrics.record(this.clock.nowMs, true, lat));
        break;
      }
      case 'write-through': {
        this.dbWrites += 1;
        this.dbVersions.set(key, nextVer);
        this.putCache(key, nextVer, false);
        const lat = Math.round(dbBaseMs + 4 + nextRange(this.rng, 4, 12));
        this.recordPacket(reqId, 'cache-db', `WT ${key}`, 'write', now, Math.min(400, lat * 2));
        this.queue.schedule(now + lat, () => this.metrics.record(this.clock.nowMs, true, lat));
        break;
      }
      case 'write-back': {
        this.putCache(key, nextVer, true);
        const lat = Math.round(nextRange(this.rng, 1, 4));
        this.recordPacket(reqId, 'app-cache', `WB ${key}`, 'write', now, 180);
        this.metrics.record(now + lat, true, lat);
        break;
      }
      case 'write-around': {
        this.dbWrites += 1;
        this.dbVersions.set(key, nextVer);
        // Notice: does NOT update or delete cache unless TTL expires — demonstrates stale read risk!
        const lat = Math.round(dbBaseMs + nextRange(this.rng, 5, 14));
        this.recordPacket(reqId, 'app-db', `WA ${key}`, 'write', now, Math.min(400, lat * 2));
        this.queue.schedule(now + lat, () => this.metrics.record(this.clock.nowMs, true, lat));
        break;
      }
    }
  }

  private recordPacket(
    id: number,
    path: CachePacket['path'],
    label: string,
    kind: CachePacket['kind'],
    bornAtMs: number,
    durationMs: number,
  ): void {
    if (this.packets.length >= MAX_VISIBLE_PACKETS) {
      this.packets.shift();
    }
    this.packets.push({ id, path, label, kind, bornAtMs, durationMs, progress: 0 });
  }

  private pushLog(entry: string): void {
    this.recentLog.unshift(entry);
    if (this.recentLog.length > 12) {
      this.recentLog.pop();
    }
  }

  private buildInsight(): string {
    const totalReads = this.hits + this.misses;
    const hitRate = totalReads > 0 ? Math.round((this.hits / totalReads) * 100) : 0;

    if (this.params.dbSlowdown && hitRate >= 60) {
      return `Database is degraded, yet ${hitRate}% cache hit ratio shields most reads from slow disk latency.`;
    }
    if (this.params.strategy === 'write-back') {
      return 'Write-back acknowledges writes in memory (~2ms) and batches flushes to the DB—fast writes, but dirty entries are at risk until flushed.';
    }
    if (this.params.strategy === 'write-around' && this.staleReads > 0) {
      return `Write-around bypassed the cache on write, causing ${this.staleReads} stale read(s) until TTL expiry.`;
    }
    if (this.params.strategy === 'write-through') {
      return 'Write-through updates cache and DB together: recently written keys stay warm, at the cost of synchronous DB write latency.';
    }
    if (!this.params.zipfSkew) {
      return 'Uniform access pattern spreads reads across many keys, reducing hit ratio unless cache capacity grows.';
    }
    return 'Hot-key Zipf skew lets a small cache absorb most reads. Try flushing the cache or toggling DB slowdown.';
  }

  snapshot(): CacheSnapshot {
    const totalReads = this.hits + this.misses;
    const entries = [...this.cache.values()].sort((a, b) => b.lastUsedMs - a.lastUsedMs);
    const pendingDirtyCount = entries.filter((e) => e.dirty).length;

    return {
      nowMs: this.clock.nowMs,
      params: this.getParams(),
      hits: this.hits,
      misses: this.misses,
      hitRatioPct: totalReads > 0 ? Math.round((this.hits / totalReads) * 1000) / 10 : 100,
      dbReads: this.dbReads,
      dbWrites: this.dbWrites,
      evictions: this.evictions,
      staleReads: this.staleReads,
      pendingDirtyCount,
      entries,
      metrics: this.metrics.snapshot(),
      visiblePackets: this.packets.map((p) => ({ ...p })),
      insight: this.buildInsight(),
      recentLog: [...this.recentLog],
    };
  }
}
