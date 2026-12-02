import { z } from 'zod';
import { createVirtualClock } from '../clock.ts';
import { EventQueue } from '../event-queue.ts';
import { type MetricsSnapshot, MetricsTracker } from '../metrics.ts';
import { createRng, nextRange, type RngFn } from '../rng.ts';

export const RATE_LIMITER_ALGORITHMS = [
  'token-bucket',
  'leaky-bucket',
  'fixed-window',
  'sliding-log',
  'sliding-counter',
] as const;

export type RateLimiterAlgorithm = (typeof RATE_LIMITER_ALGORITHMS)[number];

export const RateLimiterShareSchema = z.object({
  seed: z.number().int().min(1).max(999_999).default(4040),
  rps: z.number().int().min(1).max(40).default(8),
  algorithm: z.enum(RATE_LIMITER_ALGORITHMS).default('token-bucket'),
  limit: z.number().int().min(2).max(25).default(6),
  windowMs: z.number().int().min(500).max(5000).default(1000),
  burstCapacity: z.number().int().min(2).max(25).default(6),
});

export type RateLimiterParams = z.infer<typeof RateLimiterShareSchema>;

export interface RateLimitEventTick {
  id: number;
  atMs: number;
  allowed: boolean;
  reason: string;
}

export interface RateLimiterSnapshot {
  nowMs: number;
  params: RateLimiterParams;
  allowedCount: number;
  rejectedCount: number;
  rejectionRatePct: number;
  fillRatioPct: number;
  stateLabel: string;
  windowProgressPct: number;
  recentEvents: RateLimitEventTick[];
  metrics: MetricsSnapshot;
  insight: string;
  recentLog: string[];
}

export class RateLimiterSim {
  private params: RateLimiterParams;
  private clock = createVirtualClock(0);
  private queue = new EventQueue();
  private rng: RngFn;
  private metrics = new MetricsTracker(250, 24);

  private tokens = 0;
  private lastRefillMs = 0;
  private leakWater = 0;
  private lastLeakMs = 0;
  private fixedWindowIndex = 0;
  private fixedWindowCount = 0;
  private prevWindowCount = 0;
  private currWindowCount = 0;
  private currWindowStartMs = 0;
  private slidingTimestamps: number[] = [];

  private allowedCount = 0;
  private rejectedCount = 0;
  private nextReqId = 1;
  private recentEvents: RateLimitEventTick[] = [];
  private recentLog: string[] = [];

  constructor(initial?: Partial<RateLimiterParams>) {
    this.params = RateLimiterShareSchema.parse(initial ?? {});
    this.rng = createRng(this.params.seed);
    this.initState();
  }

  private initState(): void {
    this.clock.reset();
    this.queue.clear();
    this.metrics.reset();
    this.rng = createRng(this.params.seed);

    this.tokens = this.params.burstCapacity;
    this.lastRefillMs = 0;
    this.leakWater = 0;
    this.lastLeakMs = 0;
    this.fixedWindowIndex = 0;
    this.fixedWindowCount = 0;
    this.prevWindowCount = 0;
    this.currWindowCount = 0;
    this.currWindowStartMs = 0;
    this.slidingTimestamps = [];

    this.allowedCount = 0;
    this.rejectedCount = 0;
    this.nextReqId = 1;
    this.recentEvents = [];
    this.recentLog = ['Rate limiter simulation initialized.'];

    this.scheduleNextArrival(0);
  }

  getParams(): RateLimiterParams {
    return { ...this.params };
  }

  updateParams(partial: Partial<RateLimiterParams>): void {
    const prevSeed = this.params.seed;
    const next = RateLimiterShareSchema.parse({ ...this.params, ...partial });
    this.params = next;
    if (next.seed !== prevSeed) {
      this.initState();
      return;
    }
    this.tokens = Math.min(this.tokens, next.burstCapacity);
    this.leakWater = Math.min(this.leakWater, next.burstCapacity);
  }

  triggerSpike(burstCount = 10): void {
    this.pushLog(`Burst of ${burstCount} requests arrived at t=${this.clock.nowMs}ms.`);
    for (let i = 0; i < burstCount; i += 1) {
      this.queue.schedule(this.clock.nowMs + i * 8, () => this.evaluateRequest('spike'));
    }
  }

  /**
   * Fires half the burst just before the current window boundary and half right after,
   * exposing Fixed Window Counter's 2x boundary spike behavior.
   */
  triggerBoundaryBurst(): void {
    const now = this.clock.nowMs;
    const windowMs = this.params.windowMs;
    const currentIdx = Math.floor(now / windowMs);
    const nextBoundary = (currentIdx + 1) * windowMs;
    const preStart = Math.max(now + 10, nextBoundary - 90);
    const postStart = nextBoundary + 15;
    const half = Math.max(2, Math.floor(this.params.limit * 0.9));

    this.pushLog(
      `Boundary burst scheduled: ${half} reqs right before t=${nextBoundary}ms and ${half} right after.`,
    );
    for (let i = 0; i < half; i += 1) {
      this.queue.schedule(preStart + i * 10, () => this.evaluateRequest('pre-boundary'));
      this.queue.schedule(postStart + i * 10, () => this.evaluateRequest('post-boundary'));
    }
  }

  reset(): void {
    this.initState();
  }

  step(deltaMs: number): RateLimiterSnapshot {
    this.queue.advance(deltaMs, this.clock);
    this.syncPassiveState(this.clock.nowMs);
    return this.snapshot();
  }

  private scheduleNextArrival(baseMs: number): void {
    const interval = Math.max(20, Math.round(1000 / Math.max(1, this.params.rps)));
    const jittered = Math.max(12, Math.round(interval * nextRange(this.rng, 0.85, 1.15)));
    this.queue.schedule(baseMs + jittered, () => {
      this.evaluateRequest('steady');
      this.scheduleNextArrival(this.clock.nowMs);
    });
  }

  private syncPassiveState(nowMs: number): void {
    const refillRatePerMs = this.params.limit / this.params.windowMs;
    if (nowMs > this.lastRefillMs) {
      const elapsed = nowMs - this.lastRefillMs;
      this.tokens = Math.min(this.params.burstCapacity, this.tokens + elapsed * refillRatePerMs);
      this.lastRefillMs = nowMs;
    }
    if (nowMs > this.lastLeakMs) {
      const elapsed = nowMs - this.lastLeakMs;
      this.leakWater = Math.max(0, this.leakWater - elapsed * refillRatePerMs);
      this.lastLeakMs = nowMs;
    }
    const winIdx = Math.floor(nowMs / this.params.windowMs);
    if (winIdx > this.fixedWindowIndex) {
      this.prevWindowCount = winIdx === this.fixedWindowIndex + 1 ? this.currWindowCount : 0;
      this.currWindowCount = 0;
      this.currWindowStartMs = winIdx * this.params.windowMs;
      this.fixedWindowIndex = winIdx;
      this.fixedWindowCount = 0;
    }
    const cutoff = nowMs - this.params.windowMs;
    while (this.slidingTimestamps.length > 0 && (this.slidingTimestamps[0] ?? 0) <= cutoff) {
      this.slidingTimestamps.shift();
    }
  }

  private evaluateRequest(source: string): void {
    const now = this.clock.nowMs;
    const reqId = this.nextReqId++;
    this.syncPassiveState(now);

    let allowed = false;
    let reason = '';

    switch (this.params.algorithm) {
      case 'token-bucket': {
        if (this.tokens >= 1) {
          this.tokens -= 1;
          allowed = true;
          reason = `Token consumed (${this.tokens.toFixed(1)} left)`;
        } else {
          allowed = false;
          reason = '429: Bucket empty';
        }
        break;
      }
      case 'leaky-bucket': {
        if (this.leakWater + 1 <= this.params.burstCapacity) {
          this.leakWater += 1;
          allowed = true;
          reason = `Queued in bucket (${this.leakWater.toFixed(1)}/${this.params.burstCapacity})`;
        } else {
          allowed = false;
          reason = '429: Bucket overflow';
        }
        break;
      }
      case 'fixed-window': {
        if (this.fixedWindowCount < this.params.limit) {
          this.fixedWindowCount += 1;
          allowed = true;
          reason = `Window count ${this.fixedWindowCount}/${this.params.limit}`;
        } else {
          allowed = false;
          reason = `429: Window limit ${this.params.limit} reached`;
        }
        break;
      }
      case 'sliding-log': {
        if (this.slidingTimestamps.length < this.params.limit) {
          this.slidingTimestamps.push(now);
          allowed = true;
          reason = `Log size ${this.slidingTimestamps.length}/${this.params.limit}`;
        } else {
          allowed = false;
          reason = '429: Sliding log full';
        }
        break;
      }
      case 'sliding-counter': {
        const elapsedInWindow = now - this.currWindowStartMs;
        const prevWeight = Math.max(0, 1 - elapsedInWindow / this.params.windowMs);
        const estimated = this.prevWindowCount * prevWeight + this.currWindowCount;
        if (estimated < this.params.limit) {
          this.currWindowCount += 1;
          allowed = true;
          reason = `Weighted count ${estimated.toFixed(1)}/${this.params.limit}`;
        } else {
          allowed = false;
          reason = `429: Weighted count ${estimated.toFixed(1)} >= ${this.params.limit}`;
        }
        break;
      }
    }

    if (allowed) {
      this.allowedCount += 1;
      this.metrics.record(now, true, 2);
    } else {
      this.rejectedCount += 1;
      this.metrics.record(now, false, 1);
      if (source !== 'steady') {
        this.pushLog(`Req #${reqId} (${source}) -> ${reason}`);
      }
    }

    this.recentEvents.push({ id: reqId, atMs: now, allowed, reason });
    if (this.recentEvents.length > 28) {
      this.recentEvents.shift();
    }
  }

  private pushLog(entry: string): void {
    this.recentLog.unshift(entry);
    if (this.recentLog.length > 12) {
      this.recentLog.pop();
    }
  }

  private getStateDisplay(): { fillRatioPct: number; stateLabel: string } {
    switch (this.params.algorithm) {
      case 'token-bucket':
        return {
          fillRatioPct: Math.round((this.tokens / this.params.burstCapacity) * 100),
          stateLabel: `${this.tokens.toFixed(1)} / ${this.params.burstCapacity} tokens`,
        };
      case 'leaky-bucket':
        return {
          fillRatioPct: Math.round((this.leakWater / this.params.burstCapacity) * 100),
          stateLabel: `${this.leakWater.toFixed(1)} / ${this.params.burstCapacity} queued`,
        };
      case 'fixed-window':
        return {
          fillRatioPct: Math.min(
            100,
            Math.round((this.fixedWindowCount / this.params.limit) * 100),
          ),
          stateLabel: `${this.fixedWindowCount} / ${this.params.limit} in window`,
        };
      case 'sliding-log':
        return {
          fillRatioPct: Math.min(
            100,
            Math.round((this.slidingTimestamps.length / this.params.limit) * 100),
          ),
          stateLabel: `${this.slidingTimestamps.length} / ${this.params.limit} timestamps`,
        };
      case 'sliding-counter': {
        const elapsed = this.clock.nowMs - this.currWindowStartMs;
        const prevWeight = Math.max(0, 1 - elapsed / this.params.windowMs);
        const est = this.prevWindowCount * prevWeight + this.currWindowCount;
        return {
          fillRatioPct: Math.min(100, Math.round((est / this.params.limit) * 100)),
          stateLabel: `${est.toFixed(1)} / ${this.params.limit} weighted`,
        };
      }
    }
  }

  private buildInsight(): string {
    switch (this.params.algorithm) {
      case 'fixed-window':
        return 'Fixed Window is O(1) memory, but click "Boundary Burst" to see up to 2x limit slip across a window reset.';
      case 'token-bucket':
        return 'Token Bucket allows controlled bursts up to burst capacity while enforcing a steady long-term refill rate.';
      case 'leaky-bucket':
        return 'Leaky Bucket smooths bursty traffic into a constant outflow rate, rejecting requests when the queue fills.';
      case 'sliding-log':
        return 'Sliding Window Log eliminates boundary spikes accurately, at the cost of storing recent request timestamps per key.';
      case 'sliding-counter':
        return 'Sliding Window Counter approximates a sliding window in O(1) memory by weighting the previous window count.';
    }
  }

  snapshot(): RateLimiterSnapshot {
    const total = this.allowedCount + this.rejectedCount;
    const { fillRatioPct, stateLabel } = this.getStateDisplay();
    const windowProgressPct = Math.round(
      ((this.clock.nowMs % this.params.windowMs) / this.params.windowMs) * 100,
    );

    return {
      nowMs: this.clock.nowMs,
      params: this.getParams(),
      allowedCount: this.allowedCount,
      rejectedCount: this.rejectedCount,
      rejectionRatePct: total > 0 ? Math.round((this.rejectedCount / total) * 1000) / 10 : 0,
      fillRatioPct,
      stateLabel,
      windowProgressPct,
      recentEvents: [...this.recentEvents],
      metrics: this.metrics.snapshot(),
      insight: this.buildInsight(),
      recentLog: [...this.recentLog],
    };
  }
}
