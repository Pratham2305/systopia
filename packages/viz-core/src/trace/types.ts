export interface TraceFrame {
  type: string;
  idx?: number[];
  line?: number;
  note?: string;
  meta?: Record<string, unknown>;
}

export interface RecordedTrace<TSnapshot = unknown> {
  frames: TraceFrame[];
  snapshots: TSnapshot[];
  truncated: boolean;
}

/**
 * Records a generator-based algorithm trace up to a safe frame cap (default 5,000).
 */
export function recordTrace<TSnapshot>(
  generator: Generator<TraceFrame, void, unknown>,
  captureSnapshot: () => TSnapshot,
  maxFrames = 5000,
): RecordedTrace<TSnapshot> {
  const frames: TraceFrame[] = [];
  const snapshots: TSnapshot[] = [];
  let truncated = false;

  for (const frame of generator) {
    if (frames.length >= maxFrames) {
      truncated = true;
      break;
    }
    frames.push(frame);
    snapshots.push(captureSnapshot());
  }

  return { frames, snapshots, truncated };
}
