/**
 * Deterministic 32-bit PRNG (Mulberry32).
 * All Systopia simulations must use a seeded PRNG instead of Math.random().
 */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface VirtualClock {
  readonly nowMs: number;
  advance(deltaMs: number): number;
  reset(): void;
}

export function createVirtualClock(initialMs = 0): VirtualClock {
  let current = initialMs;
  return {
    get nowMs() {
      return current;
    },
    advance(deltaMs: number) {
      if (deltaMs < 0) {
        throw new RangeError('Virtual clock cannot move backwards');
      }
      current += deltaMs;
      return current;
    },
    reset() {
      current = initialMs;
    },
  };
}
