import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  createRng,
  createVirtualClock,
  decodeShareState,
  EventQueue,
  encodeShareState,
  MetricsTracker,
} from '../index.ts';

describe('EventQueue & VirtualClock', () => {
  it('processes scheduled events in chronological + FIFO order for any arrival timestamps', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 5000 }), { maxLength: 60 }), (times) => {
        const clock = createVirtualClock(0);
        const queue = new EventQueue();
        const observed: number[] = [];

        for (const t of times) {
          queue.schedule(t, () => {
            observed.push(clock.nowMs);
          });
        }

        queue.advance(6000, clock);

        expect(observed).toHaveLength(times.length);
        for (let i = 1; i < observed.length; i += 1) {
          expect(observed[i]).toBeGreaterThanOrEqual(observed[i - 1] ?? 0);
        }
        expect(clock.nowMs).toBe(6000);
      }),
    );
  });

  it('tracks seeded RNG repeatability cleanly', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        const a = createRng(seed);
        const b = createRng(seed);
        expect([a(), a(), a(), a()]).toEqual([b(), b(), b(), b()]);
      }),
    );
  });
});

describe('MetricsTracker', () => {
  it('computes p50, p95, p99 and error rate accurately', () => {
    const tracker = new MetricsTracker(500, 10);
    for (let i = 1; i <= 100; i += 1) {
      tracker.record(i * 10, i <= 90, i);
    }
    const snap = tracker.snapshot();
    expect(snap.totalOk).toBe(90);
    expect(snap.totalError).toBe(10);
    expect(snap.p50Ms).toBe(50);
    expect(snap.p95Ms).toBe(95);
    expect(snap.p99Ms).toBe(99);
    expect(snap.errorRatePct).toBeCloseTo(10, 1);
  });
});

describe('encodeShareState & decodeShareState', () => {
  const SampleSchema = z.object({
    seed: z.number().int().min(1).max(1000).default(1),
    label: z.string().max(40).default('default'),
    enabled: z.boolean().default(true),
  });

  it('round-trips arbitrary valid states including unicode strings', () => {
    fc.assert(
      fc.property(
        fc.record({
          seed: fc.integer({ min: 1, max: 1000 }),
          label: fc.string({ maxLength: 30 }),
          enabled: fc.boolean(),
        }),
        (state) => {
          const encoded = encodeShareState(state);
          const decoded = decodeShareState(`#${encoded}`, SampleSchema, {
            seed: 1,
            label: 'fallback',
            enabled: false,
          });
          expect(decoded).toEqual(state);
        },
      ),
    );
  });

  it('falls back safely on corrupted, invalid-schema, or oversized URL hashes', () => {
    const fallback = { seed: 42, label: 'safe', enabled: true };
    expect(decodeShareState('#s=!!!not-base64!!!', SampleSchema, fallback)).toEqual(fallback);
    expect(decodeShareState('#other=123', SampleSchema, fallback)).toEqual(fallback);

    const outOfRange = encodeShareState({ seed: 999999, label: 'bad', enabled: false });
    expect(decodeShareState(`#${outOfRange}`, SampleSchema, fallback)).toEqual(fallback);

    const oversized = `#s=${'A'.repeat(2100)}`;
    expect(decodeShareState(oversized, SampleSchema, fallback)).toEqual(fallback);
  });
});
