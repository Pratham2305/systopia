import type { VirtualClock } from './clock.ts';

interface ScheduledEvent {
  atMs: number;
  seq: number;
  fn: () => void;
}

/**
 * Min-heap priority queue ordered by (atMs, seq) for deterministic discrete-event simulation.
 */
export class EventQueue {
  private heap: ScheduledEvent[] = [];
  private nextSeq = 0;

  get size(): number {
    return this.heap.length;
  }

  peekNextTime(): number | null {
    return this.heap[0]?.atMs ?? null;
  }

  schedule(atMs: number, fn: () => void): void {
    const item: ScheduledEvent = { atMs, seq: this.nextSeq++, fn };
    this.heap.push(item);
    this.bubbleUp(this.heap.length - 1);
  }

  clear(): void {
    this.heap = [];
    this.nextSeq = 0;
  }

  advance(deltaMs: number, clock: VirtualClock): number {
    const targetMs = clock.nowMs + deltaMs;
    let processed = 0;
    while (this.heap.length > 0) {
      const next = this.heap[0];
      if (!next || next.atMs > targetMs) break;
      this.popMin();
      if (next.atMs > clock.nowMs) {
        clock.set(next.atMs);
      }
      next.fn();
      processed += 1;
    }
    if (targetMs > clock.nowMs) {
      clock.set(targetMs);
    }
    return processed;
  }

  private popMin(): ScheduledEvent | undefined {
    if (this.heap.length === 0) return undefined;
    const min = this.heap[0];
    const last = this.heap.pop();
    if (this.heap.length > 0 && last) {
      this.heap[0] = last;
      this.sinkDown(0);
    }
    return min;
  }

  private compare(a: ScheduledEvent, b: ScheduledEvent): number {
    if (a.atMs !== b.atMs) return a.atMs - b.atMs;
    return a.seq - b.seq;
  }

  private bubbleUp(idx: number): void {
    let i = idx;
    while (i > 0) {
      const parentIdx = Math.floor((i - 1) / 2);
      const current = this.heap[i];
      const parent = this.heap[parentIdx];
      if (!current || !parent || this.compare(current, parent) >= 0) break;
      this.heap[i] = parent;
      this.heap[parentIdx] = current;
      i = parentIdx;
    }
  }

  private sinkDown(idx: number): void {
    let i = idx;
    const len = this.heap.length;
    while (true) {
      const left = 2 * i + 1;
      const right = 2 * i + 2;
      let smallest = i;
      const curr = this.heap[smallest];
      const leftItem = this.heap[left];
      const rightItem = this.heap[right];

      if (left < len && leftItem && curr && this.compare(leftItem, curr) < 0) {
        smallest = left;
      }
      const smallestItem = this.heap[smallest];
      if (right < len && rightItem && smallestItem && this.compare(rightItem, smallestItem) < 0) {
        smallest = right;
      }
      if (smallest === i) break;
      const swapTarget = this.heap[smallest];
      const origin = this.heap[i];
      if (swapTarget && origin) {
        this.heap[i] = swapTarget;
        this.heap[smallest] = origin;
      }
      i = smallest;
    }
  }
}
