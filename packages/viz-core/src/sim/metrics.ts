export interface MetricBucket {
  bucketStartMs: number;
  ok: number;
  error: number;
  latencies: number[];
}

export interface MetricsSnapshot {
  totalOk: number;
  totalError: number;
  throughputRps: number;
  errorRatePct: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  latencySeries: number[];
  errorSeries: number[];
}

function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] ?? 0);
}

export class MetricsTracker {
  private readonly bucketSizeMs: number;
  private readonly maxBuckets: number;
  private buckets: MetricBucket[] = [];
  private totalOk = 0;
  private totalError = 0;

  constructor(bucketSizeMs = 250, maxBuckets = 24) {
    this.bucketSizeMs = bucketSizeMs;
    this.maxBuckets = maxBuckets;
  }

  record(nowMs: number, ok: boolean, latencyMs: number): void {
    const bucketStartMs = Math.floor(nowMs / this.bucketSizeMs) * this.bucketSizeMs;
    let bucket = this.buckets[this.buckets.length - 1];
    if (!bucket || bucket.bucketStartMs !== bucketStartMs) {
      bucket = { bucketStartMs, ok: 0, error: 0, latencies: [] };
      this.buckets.push(bucket);
      if (this.buckets.length > this.maxBuckets) {
        this.buckets.shift();
      }
    }
    if (ok) {
      bucket.ok += 1;
      this.totalOk += 1;
    } else {
      bucket.error += 1;
      this.totalError += 1;
    }
    bucket.latencies.push(Math.max(0, latencyMs));
  }

  reset(): void {
    this.buckets = [];
    this.totalOk = 0;
    this.totalError = 0;
  }

  snapshot(): MetricsSnapshot {
    const recentBuckets = this.buckets.slice(-this.maxBuckets);
    const allLatencies: number[] = [];
    let recentOk = 0;
    let recentErr = 0;

    const latencySeries: number[] = [];
    const errorSeries: number[] = [];

    for (const b of recentBuckets) {
      recentOk += b.ok;
      recentErr += b.error;
      for (const l of b.latencies) allLatencies.push(l);
      const avgBucketLat =
        b.latencies.length > 0
          ? Math.round(b.latencies.reduce((acc, v) => acc + v, 0) / b.latencies.length)
          : 0;
      latencySeries.push(avgBucketLat);
      errorSeries.push(b.error);
    }

    allLatencies.sort((a, b) => a - b);
    const windowSec = Math.max(0.25, (recentBuckets.length * this.bucketSizeMs) / 1000);
    const totalRecent = recentOk + recentErr;

    return {
      totalOk: this.totalOk,
      totalError: this.totalError,
      throughputRps: Math.round((totalRecent / windowSec) * 10) / 10,
      errorRatePct: totalRecent > 0 ? Math.round((recentErr / totalRecent) * 1000) / 10 : 0,
      p50Ms: percentile(allLatencies, 50),
      p95Ms: percentile(allLatencies, 95),
      p99Ms: percentile(allLatencies, 99),
      latencySeries,
      errorSeries,
    };
  }
}
