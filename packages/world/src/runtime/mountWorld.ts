import * as Phaser from 'phaser';
import type {
  BuildingProgressState,
  PlacedBuilding,
  WorldController,
  WorldDistrictId,
  WorldLayout,
  WorldTheme,
} from '../types.ts';
import { getCappedDevicePixelRatio } from './device.ts';
import { ListenerTracker } from './listener-tracker.ts';
import { SystopiaWorldScene } from './WorldScene.ts';

export { getCappedDevicePixelRatio };

export interface MountWorldOptions {
  container: HTMLElement;
  layout: WorldLayout;
  initialTile: { x: number; y: number };
  initialZoom: number;
  theme: WorldTheme;
  reducedMotion: boolean;
  liteMode: boolean;
  progressMap: Record<string, BuildingProgressState>;
  forceCanvas?: boolean;
  onReady: (renderer: 'webgl' | 'canvas') => void;
  onHoverBuilding?: (building: PlacedBuilding | null) => void;
  onNearbyBuilding?: (building: PlacedBuilding | null) => void;
  onEnterBuilding?: (building: PlacedBuilding) => void;
  onPlayerMove?: (tile: { x: number; y: number }, districtId: WorldDistrictId | null) => void;
  onZoomChange?: (zoom: number) => void;
  onEscapeFocus?: () => void;
  onContextLost?: () => void;
  onContextRestored?: () => void;
  onFatalError?: (err: unknown) => void;
}

export function hasWebGLSupport(): boolean {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    const gl =
      (canvas.getContext('webgl2') as WebGLRenderingContext | null) ??
      (canvas.getContext('webgl') as WebGLRenderingContext | null) ??
      (canvas.getContext('experimental-webgl') as WebGLRenderingContext | null);
    if (!gl) return false;

    // Headless/software rasterizers (SwiftShader, llvmpipe) are slower on large textures than Canvas 2D.
    if (typeof gl.getParameter === 'function') {
      const baseRenderer = String(gl.getParameter(gl.RENDERER) ?? '');
      let unmaskedRenderer = baseRenderer;
      if (typeof gl.getExtension === 'function') {
        const dbg = gl.getExtension('WEBGL_debug_renderer_info');
        if (dbg) {
          unmaskedRenderer = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? baseRenderer);
        }
      }
      if (/swiftshader|llvmpipe|software|mesa offscreen/i.test(unmaskedRenderer)) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

function measureContainer(container: HTMLElement): { width: number; height: number } {
  const rect = container.getBoundingClientRect();
  return {
    width: Math.max(320, Math.floor(rect.width || container.clientWidth || 800)),
    height: Math.max(240, Math.floor(rect.height || container.clientHeight || 520)),
  };
}

export function mountSystopiaWorld(options: MountWorldOptions): WorldController {
  const tracker = new ListenerTracker();
  let destroyed = false;
  let game: Phaser.Game | null = null;
  let scene: SystopiaWorldScene | null = null;
  let ready = false;
  let rendererKind: 'webgl' | 'canvas' = 'canvas';
  let currentLiteMode = options.liteMode;

  const { width, height } = measureContainer(options.container);
  const dpr = getCappedDevicePixelRatio(
    typeof window !== 'undefined' ? window.devicePixelRatio : 1,
    currentLiteMode,
  );

  const createGameWithRenderer = (
    type: number,
  ): { game: Phaser.Game; scene: SystopiaWorldScene } => {
    const nextScene = new SystopiaWorldScene({
      layout: options.layout,
      initialTile: options.initialTile,
      initialZoom: options.initialZoom,
      theme: options.theme,
      reducedMotion: options.reducedMotion,
      liteMode: currentLiteMode,
      progressMap: options.progressMap,
      callbacks: {
        onReady: (renderer) => {
          if (destroyed) return;
          ready = true;
          rendererKind = renderer;
          options.onReady(renderer);
        },
        onHoverBuilding: (building) => {
          if (destroyed) return;
          options.onHoverBuilding?.(building);
        },
        onNearbyBuilding: (building) => {
          if (destroyed) return;
          options.onNearbyBuilding?.(building);
        },
        onEnterBuilding: (building) => {
          if (destroyed) return;
          options.onEnterBuilding?.(building);
        },
        onPlayerMove: (tile, districtId) => {
          if (destroyed) return;
          options.onPlayerMove?.(tile, districtId);
        },
        onZoomChange: (zoom) => {
          if (destroyed) return;
          options.onZoomChange?.(zoom);
        },
        onEscapeFocus: () => {
          if (destroyed) return;
          options.onEscapeFocus?.();
        },
      },
    });

    const config: Phaser.Types.Core.GameConfig = {
      type,
      parent: options.container,
      width,
      height,
      pixelArt: true,
      antialias: false,
      roundPixels: true,
      banner: false,
      audio: {
        noAudio: true,
      },
      fps: {
        limit: currentLiteMode ? 24 : 30,
        target: currentLiteMode ? 24 : 30,
      },
      backgroundColor: options.theme === 'dark' ? '#09131c' : '#cfe5f0',
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        autoRound: true,
      },
      render: {
        powerPreference: currentLiteMode ? 'low-power' : 'default',
        failIfMajorPerformanceCaveat: false,
      },
      scene: [nextScene],
    };

    return {
      game: new Phaser.Game(config),
      scene: nextScene,
    };
  };

  try {
    const preferWebGL = !options.forceCanvas && !currentLiteMode && hasWebGLSupport();
    try {
      const created = createGameWithRenderer(preferWebGL ? Phaser.WEBGL : Phaser.CANVAS);
      game = created.game;
      scene = created.scene;
    } catch {
      if (preferWebGL) {
        const created = createGameWithRenderer(Phaser.CANVAS);
        game = created.game;
        scene = created.scene;
      } else {
        throw new Error('Canvas renderer initialization failed');
      }
    }

    if (game?.canvas) {
      game.canvas.setAttribute('data-dpr', String(dpr));
      game.canvas.setAttribute('aria-hidden', 'true');
      tracker.onTarget(game.canvas, 'webglcontextlost', (event) => {
        event.preventDefault();
        if (!destroyed) {
          options.onContextLost?.();
        }
      });
      tracker.onTarget(game.canvas, 'webglcontextrestored', () => {
        if (!destroyed) {
          options.onContextRestored?.();
        }
      });
    }

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        if (destroyed || !game || !game.isBooted) return;
        const size = measureContainer(options.container);
        game.scale.resize(size.width, size.height);
      });
      ro.observe(options.container);
      tracker.add(() => ro.disconnect());
    }
  } catch (err) {
    tracker.dispose();
    if (game) {
      try {
        game.destroy(true);
      } catch {
        // Ignore teardown error after failed boot
      }
      game = null;
    }
    scene = null;
    options.onFatalError?.(err);
  }

  return {
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      ready = false;
      tracker.dispose();
      if (game) {
        try {
          game.destroy(true);
        } catch {
          // Ensure unmount never throws during React StrictMode double-dispose
        }
        game = null;
      }
      scene = null;
      options.container.replaceChildren();
    },
    teleportToTopic: (topicId) => {
      if (destroyed || !scene) return false;
      const target = options.layout.buildings.find((b) => b.id === topicId);
      if (!target) return false;
      scene.teleportToTile(target.door.x, target.door.y);
      return true;
    },
    teleportToDistrict: (districtId) => {
      if (destroyed || !scene) return false;
      const target = options.layout.districts.find((d) => d.id === districtId);
      if (!target) return false;
      scene.teleportToTile(target.gate.x, target.gate.y);
      return true;
    },
    setTheme: (theme) => {
      if (destroyed || !scene) return;
      scene.setTheme(theme);
    },
    setReducedMotion: (reduced) => {
      if (destroyed || !scene) return;
      scene.setReducedMotion(reduced);
    },
    setLiteMode: (lite) => {
      currentLiteMode = lite;
      if (destroyed || !scene) return;
      scene.setLiteMode(lite);
    },
    setProgressMap: (map) => {
      if (destroyed || !scene) return;
      scene.setProgressMap(map);
    },
    setZoom: (zoom) => {
      if (destroyed || !scene) return;
      scene.setZoom(zoom);
    },
    stepMove: (dx, dy) => {
      if (destroyed || !scene) return;
      scene.stepMove(dx, dy);
    },
    enterNearbyBuilding: () => {
      if (destroyed || !scene) return false;
      return scene.enterNearbyBuilding();
    },
    getState: () => {
      if (destroyed || !scene || !ready) {
        return {
          ready,
          renderer: rendererKind,
          playerTile: options.initialTile,
          zoom: options.initialZoom,
          nearbyTopicId: null,
        };
      }
      return scene.getSnapshot();
    },
  };
}
