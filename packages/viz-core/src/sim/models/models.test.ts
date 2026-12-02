import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CacheSim, LoadBalancerSim, RateLimiterSim } from '../../index.ts';

describe('LoadBalancerSim', () => {
  it('is 100% deterministic for identical seed and step schedule', () => {
    const a = new LoadBalancerSim({ seed: 777, rps: 18, algorithm: 'round-robin' });
    const b = new LoadBalancerSim({ seed: 777, rps: 18, algorithm: 'round-robin' });

    for (let i = 0; i < 40; i += 1) {
      expect(a.step(100)).toEqual(b.step(100));
    }
  });

  it('never produces negative activeConnections or invalid utilization under fuzzing', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000 }),
        fc.integer({ min: 1, max: 50 }),
        (seed, rps) => {
          const sim = new LoadBalancerSim({ seed, rps });
          for (let i = 0; i < 12; i += 1) {
            const snap = sim.step(150);
            for (const srv of snap.servers) {
              expect(srv.activeConnections).toBeGreaterThanOrEqual(0);
              expect(srv.utilizationPct).toBeGreaterThanOrEqual(0);
              expect(srv.utilizationPct).toBeLessThanOrEqual(100);
            }
          }
        },
      ),
      { numRuns: 25 },
    );
  });

  it('misroutes traffic to dead server when healthChecks=false and skips it once detected when true', () => {
    const noCheck = new LoadBalancerSim({
      seed: 42,
      rps: 20,
      healthChecks: false,
      downIds: ['srv-1'],
    });
    for (let i = 0; i < 20; i += 1) noCheck.step(100);
    expect(noCheck.snapshot().misroutedDeadCount).toBeGreaterThan(0);

    const withCheck = new LoadBalancerSim({
      seed: 42,
      rps: 20,
      healthChecks: true,
      healthCheckIntervalMs: 500,
      downIds: ['srv-1'],
    });
    for (let i = 0; i < 10; i += 1) withCheck.step(100);
    const afterDetect = withCheck.snapshot().misroutedDeadCount;
    for (let i = 0; i < 20; i += 1) withCheck.step(100);
    expect(withCheck.snapshot().misroutedDeadCount).toBe(afterDetect);
  });

  it('routes fewer requests to slow server under least-connections than round-robin', () => {
    const rr = new LoadBalancerSim({
      seed: 99,
      rps: 24,
      algorithm: 'round-robin',
      slowIds: ['srv-2'],
    });
    const lc = new LoadBalancerSim({
      seed: 99,
      rps: 24,
      algorithm: 'least-connections',
      slowIds: ['srv-2'],
    });

    for (let i = 0; i < 50; i += 1) {
      rr.step(100);
      lc.step(100);
    }

    const rrSlowHandled = rr.snapshot().servers.find((s) => s.id === 'srv-2')?.handledCount ?? 0;
    const lcSlowHandled = lc.snapshot().servers.find((s) => s.id === 'srv-2')?.handledCount ?? 0;
    expect(lcSlowHandled).toBeLessThan(rrSlowHandled);
  });
});

describe('CacheSim', () => {
  it('is deterministic and respects capacity bounds', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000 }),
        fc.integer({ min: 2, max: 12 }),
        (seed, capacity) => {
          const a = new CacheSim({ seed, capacity, rps: 20 });
          const b = new CacheSim({ seed, capacity, rps: 20 });
          for (let i = 0; i < 15; i += 1) {
            const snapA = a.step(120);
            const snapB = b.step(120);
            expect(snapA).toEqual(snapB);
            expect(snapA.entries.length).toBeLessThanOrEqual(capacity);
          }
        },
      ),
      { numRuns: 20 },
    );
  });

  it('exposes write-around stale reads when cache already holds warm keys before writes', () => {
    const sim = new CacheSim({
      seed: 123,
      strategy: 'write-around',
      rps: 30,
      ttlMs: 15_000,
      readRatioPct: 50,
      capacity: 10,
      zipfSkew: true,
    });
    for (let i = 0; i < 60; i += 1) sim.step(100);
    expect(sim.snapshot().staleReads).toBeGreaterThan(0);
  });

  it('flushes dirty write-back entries asynchronously to the database', () => {
    const sim = new CacheSim({
      seed: 55,
      strategy: 'write-back',
      rps: 20,
      readRatioPct: 20,
    });
    for (let i = 0; i < 15; i += 1) sim.step(100);
    const snap = sim.snapshot();
    expect(snap.dbWrites).toBeGreaterThan(0);
  });
});

describe('RateLimiterSim', () => {
  it('is deterministic and preserves allowed/rejected accounting invariants', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 100_000 }),
        fc.integer({ min: 2, max: 20 }),
        (seed, limit) => {
          const a = new RateLimiterSim({ seed, limit, rps: 18 });
          const b = new RateLimiterSim({ seed, limit, rps: 18 });
          for (let i = 0; i < 15; i += 1) {
            const sa = a.step(100);
            const sb = b.step(100);
            expect(sa).toEqual(sb);
            expect(sa.allowedCount + sa.rejectedCount).toBe(
              sa.metrics.totalOk + sa.metrics.totalError,
            );
          }
        },
      ),
      { numRuns: 20 },
    );
  });

  it('demonstrates boundary burst vulnerability under fixed-window vs sliding-log', () => {
    const fixed = new RateLimiterSim({
      seed: 7,
      algorithm: 'fixed-window',
      rps: 1,
      limit: 6,
      windowMs: 1000,
    });
    const sliding = new RateLimiterSim({
      seed: 7,
      algorithm: 'sliding-log',
      rps: 1,
      limit: 6,
      windowMs: 1000,
    });

    fixed.triggerBoundaryBurst();
    sliding.triggerBoundaryBurst();

    for (let i = 0; i < 20; i += 1) {
      fixed.step(100);
      sliding.step(100);
    }

    expect(fixed.snapshot().rejectedCount).toBeLessThan(sliding.snapshot().rejectedCount);
  });
});
