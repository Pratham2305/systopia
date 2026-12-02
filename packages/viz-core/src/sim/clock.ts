export interface VirtualClock {
  readonly nowMs: number;
  advance(deltaMs: number): number;
  set(timeMs: number): void;
  reset(): void;
}

export function createVirtualClock(initialMs = 0): VirtualClock {
  let current = Math.round(initialMs);
  return {
    get nowMs() {
      return current;
    },
    advance(deltaMs: number) {
      if (deltaMs < 0 || !Number.isFinite(deltaMs)) {
        throw new RangeError('Virtual clock deltaMs must be a non-negative finite number');
      }
      current += deltaMs;
      return current;
    },
    set(timeMs: number) {
      if (timeMs < current) {
        throw new RangeError('Virtual clock cannot move backwards');
      }
      current = timeMs;
    },
    reset() {
      current = Math.round(initialMs);
    },
  };
}
