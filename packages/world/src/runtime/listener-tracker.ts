export type CleanupFn = () => void;

/**
 * Tracks all DOM events, ResizeObservers, MutationObservers, timers, and
 * Phaser/store subscriptions so unmounting guarantees zero leaked listeners.
 */
export class ListenerTracker {
  private readonly cleanups = new Set<CleanupFn>();
  private disposed = false;

  get size(): number {
    return this.cleanups.size;
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  add(cleanup: CleanupFn): CleanupFn {
    if (this.disposed) {
      cleanup();
      return () => {};
    }
    this.cleanups.add(cleanup);
    return () => {
      if (this.cleanups.delete(cleanup)) {
        cleanup();
      }
    };
  }

  onTarget<K extends keyof WindowEventMap>(
    target: EventTarget,
    type: K | string,
    listener: EventListenerOrEventListenerObject,
    options?: boolean | AddEventListenerOptions,
  ): CleanupFn {
    if (this.disposed) return () => {};
    target.addEventListener(type, listener, options);
    return this.add(() => {
      target.removeEventListener(type, listener, options);
    });
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const fn of Array.from(this.cleanups)) {
      this.cleanups.delete(fn);
      try {
        fn();
      } catch {
        // Ensure every remaining cleanup runs even if one throws during teardown.
      }
    }
  }
}
