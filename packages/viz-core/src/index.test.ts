import { describe, expect, it } from 'vitest';
import { createRng, createVirtualClock } from './index';

describe('viz-core determinism primitives', () => {
  it('produces identical sequences for the same seed', () => {
    const a = createRng(42);
    const b = createRng(42);
    const seqA = Array.from({ length: 10 }, () => a());
    const seqB = Array.from({ length: 10 }, () => b());
    expect(seqA).toEqual(seqB);
    for (const value of seqA) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('produces distinct sequences for different seeds', () => {
    const a = createRng(1);
    const b = createRng(2);
    expect(a()).not.toEqual(b());
  });

  it('advances and resets the virtual clock monotonically', () => {
    const clock = createVirtualClock(100);
    expect(clock.nowMs).toBe(100);
    expect(clock.advance(50)).toBe(150);
    expect(() => clock.advance(-1)).toThrow(RangeError);
    clock.reset();
    expect(clock.nowMs).toBe(100);
  });
});
