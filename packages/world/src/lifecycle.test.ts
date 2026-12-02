import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateWorldLayout } from './layout.ts';
import { buildWorldTopicRegistry } from './registry.ts';
import { detectAutoLiteMode, getCappedDevicePixelRatio } from './runtime/device.ts';
import { ListenerTracker } from './runtime/listener-tracker.ts';
import { WorldPathfinder } from './runtime/pathfinding.ts';

class TrackedFakeTarget {
  readonly listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
  readonly attrs = new Map<string, string>();
  removed = false;

  addEventListener(type: string, fn: EventListenerOrEventListenerObject) {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
  }

  removeEventListener(type: string, fn: EventListenerOrEventListenerObject) {
    const set = this.listeners.get(type);
    if (!set) return;
    set.delete(fn);
    if (set.size === 0) {
      this.listeners.delete(type);
    }
  }

  setAttribute(k: string, v: string) {
    this.attrs.set(k, v);
  }

  dispatchEvent(evt: { type: string; preventDefault: () => void }) {
    const set = this.listeners.get(evt.type);
    if (!set) return;
    for (const fn of set) {
      if (typeof fn === 'function') fn(evt as unknown as Event);
    }
  }
}

const activeGames = { count: 0 };
const activeObservers = { count: 0 };
const sharedCanvas = new TrackedFakeTarget();

vi.mock('phaser', () => {
  class FakeScene {
    constructor(_cfg?: unknown) {}
  }
  class FakeGame {
    canvas = sharedCanvas as unknown as HTMLCanvasElement;
    isBooted = true;
    scale = { resize: vi.fn() };
    renderer = { type: 1 };
    constructor(config: {
      type: number;
      scene?: Array<{ cfg?: { callbacks?: { onReady?: (r: 'webgl' | 'canvas') => void } } }>;
    }) {
      if (config.type === 1 && (globalThis as { __failWebgl?: boolean }).__failWebgl) {
        throw new Error('WebGL unavailable');
      }
      if ((globalThis as { __failAll?: boolean }).__failAll) {
        throw new Error('Fatal graphics error');
      }
      activeGames.count += 1;
      const firstScene = config.scene?.[0];
      firstScene?.cfg?.callbacks?.onReady?.(config.type === 1 ? 'webgl' : 'canvas');
    }
    destroy() {
      activeGames.count -= 1;
    }
  }
  return {
    Scene: FakeScene,
    Game: FakeGame,
    WEBGL: 1,
    CANVAS: 2,
    Scale: { RESIZE: 3, CENTER_BOTH: 1 },
  };
});

describe('World lifecycle, pathfinding, and memory hygiene', () => {
  afterEach(() => {
    delete (globalThis as { __failWebgl?: boolean }).__failWebgl;
    delete (globalThis as { __failAll?: boolean }).__failAll;
    vi.unstubAllGlobals();
  });

  it('mounts and unmounts mountSystopiaWorld 20 times with zero leaked games, listeners, or observers', async () => {
    vi.stubGlobal('window', { devicePixelRatio: 3 });
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({}),
      }),
    });
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(_cb: () => void) {
          activeObservers.count += 1;
        }
        observe() {}
        disconnect() {
          activeObservers.count -= 1;
        }
      },
    );

    const { mountSystopiaWorld } = await import('./runtime/mountWorld.ts');
    const layout = generateWorldLayout(buildWorldTopicRegistry([]));

    const container = {
      clientWidth: 960,
      clientHeight: 600,
      getBoundingClientRect: () => ({ width: 960, height: 600 }),
      replaceChildren: vi.fn(),
    } as unknown as HTMLElement;

    for (let cycle = 0; cycle < 20; cycle++) {
      const readySpy = vi.fn();
      const ctrl = mountSystopiaWorld({
        container,
        layout,
        initialTile: layout.spawn,
        initialZoom: 1,
        theme: 'light',
        reducedMotion: false,
        liteMode: false,
        progressMap: {},
        onReady: readySpy,
      });

      expect(readySpy).toHaveBeenCalledWith('webgl');
      expect(activeGames.count).toBe(1);
      expect(activeObservers.count).toBe(1);
      expect(sharedCanvas.listeners.get('webglcontextlost')?.size).toBe(1);
      expect(sharedCanvas.attrs.get('data-dpr')).toBe('2');

      ctrl.destroy();
      // React StrictMode double-dispose must stay safe & idempotent
      ctrl.destroy();

      expect(activeGames.count).toBe(0);
      expect(activeObservers.count).toBe(0);
      expect(sharedCanvas.listeners.size).toBe(0);
    }
  });

  it('falls back to Canvas when WebGL initialization throws and triggers onFatalError when Canvas also fails', async () => {
    vi.stubGlobal('window', { devicePixelRatio: 2 });
    vi.stubGlobal('document', {
      createElement: () => ({
        getContext: () => ({}),
      }),
    });

    const { mountSystopiaWorld } = await import('./runtime/mountWorld.ts');
    const layout = generateWorldLayout(buildWorldTopicRegistry([]));
    const container = {
      clientWidth: 800,
      clientHeight: 500,
      getBoundingClientRect: () => ({ width: 800, height: 500 }),
      replaceChildren: vi.fn(),
    } as unknown as HTMLElement;

    (globalThis as { __failWebgl?: boolean }).__failWebgl = true;
    const readySpy = vi.fn();
    const ctrl = mountSystopiaWorld({
      container,
      layout,
      initialTile: layout.spawn,
      initialZoom: 1,
      theme: 'dark',
      reducedMotion: false,
      liteMode: false,
      progressMap: {},
      onReady: readySpy,
    });
    expect(readySpy).toHaveBeenCalledWith('canvas');
    ctrl.destroy();

    (globalThis as { __failAll?: boolean }).__failAll = true;
    const fatalSpy = vi.fn();
    const ctrl2 = mountSystopiaWorld({
      container,
      layout,
      initialTile: layout.spawn,
      initialZoom: 1,
      theme: 'light',
      reducedMotion: false,
      liteMode: false,
      progressMap: {},
      onReady: vi.fn(),
      onFatalError: fatalSpy,
    });
    expect(fatalSpy).toHaveBeenCalledTimes(1);
    ctrl2.destroy();
  });

  it('caps devicePixelRatio at 2 in normal mode and 1 in lite mode', () => {
    expect(getCappedDevicePixelRatio(3, false)).toBe(2);
    expect(getCappedDevicePixelRatio(2, false)).toBe(2);
    expect(getCappedDevicePixelRatio(1.5, false)).toBe(1.5);
    expect(getCappedDevicePixelRatio(3, true)).toBe(1);
    expect(getCappedDevicePixelRatio(undefined, false)).toBe(1);

    expect(detectAutoLiteMode({ hardwareConcurrency: 2 })).toBe(true);
    expect(detectAutoLiteMode({ deviceMemory: 2 })).toBe(true);
    expect(detectAutoLiteMode({ hardwareConcurrency: 8, deviceMemory: 8 })).toBe(false);
  });

  it('routes paths cleanly from district gates to doors around building obstacles', () => {
    const entries = buildWorldTopicRegistry([]);
    const layout = generateWorldLayout(entries);
    const pathfinder = new WorldPathfinder(layout);

    const foundations = layout.districts.find((d) => d.id === 'foundations')!;
    const targetBuilding = layout.buildings.find((b) => b.district === 'foundations')!;

    const path = pathfinder.findPath(foundations.gate, targetBuilding.door);
    expect(path.length).toBeGreaterThan(1);
    expect(path[0]).toEqual(foundations.gate);
    expect(path[path.length - 1]).toEqual(targetBuilding.door);

    for (const step of path) {
      expect(layout.collision[step.y * layout.width + step.x]).toBe(0);
    }
  });

  it('ListenerTracker invokes all cleanups even when one cleanup throws', () => {
    const tracker = new ListenerTracker();
    const afterSpy = vi.fn();
    tracker.add(() => {
      throw new Error('boom');
    });
    tracker.add(afterSpy);

    expect(() => tracker.dispose()).not.toThrow();
    expect(afterSpy).toHaveBeenCalledTimes(1);
    expect(tracker.size).toBe(0);
  });
});
