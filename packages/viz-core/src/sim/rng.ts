/**
 * Deterministic 32-bit PRNG (Mulberry32).
 * Never use Math.random() inside @systopia/viz-core.
 */
export type RngFn = () => number;

export function createRng(seed: number): RngFn {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function nextInt(rng: RngFn, minInclusive: number, maxExclusive: number): number {
  if (maxExclusive <= minInclusive) return minInclusive;
  return minInclusive + Math.floor(rng() * (maxExclusive - minInclusive));
}

export function nextRange(rng: RngFn, min: number, max: number): number {
  return min + rng() * (max - min);
}

/**
 * Sample an exponential inter-arrival or service time given a mean in ms.
 */
export function sampleExponential(rng: RngFn, meanMs: number): number {
  const u = Math.max(1e-9, 1 - rng());
  return -Math.log(u) * meanMs;
}
