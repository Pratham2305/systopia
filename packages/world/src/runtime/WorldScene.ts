import * as Phaser from 'phaser';
import { DEFAULT_WORLD_ASSET_MANIFEST } from '../assets/asset-manifest.ts';
import { ensureBuildingTexture, ensureProceduralWorldAssets } from '../assets/procedural-atlas.ts';
import type {
  BuildingProgressState,
  PlacedBuilding,
  WorldDistrictId,
  WorldLayout,
  WorldTheme,
} from '../types.ts';
import { type GridPoint, WorldPathfinder } from './pathfinding.ts';

export interface WorldSceneCallbacks {
  onReady: (renderer: 'webgl' | 'canvas') => void;
  onHoverBuilding: (building: PlacedBuilding | null, screenPos?: { x: number; y: number }) => void;
  onNearbyBuilding: (building: PlacedBuilding | null) => void;
  onEnterBuilding: (building: PlacedBuilding) => void;
  onPlayerMove: (tile: { x: number; y: number }, districtId: WorldDistrictId | null) => void;
  onZoomChange: (zoom: number) => void;
  onEscapeFocus: () => void;
}

export interface WorldSceneConfig {
  layout: WorldLayout;
  initialTile: { x: number; y: number };
  initialZoom: number;
  theme: WorldTheme;
  reducedMotion: boolean;
  liteMode: boolean;
  progressMap: Record<string, BuildingProgressState>;
  callbacks: WorldSceneCallbacks;
}

interface BuildingRuntime {
  def: PlacedBuilding;
  accentHex: string;
  sprite: Phaser.GameObjects.Image;
  flag: Phaser.GameObjects.Image;
  doorGlow: Phaser.GameObjects.Rectangle;
  baseY: number;
}

interface DecorRuntime {
  def: WorldLayout['decor'][number];
  worldX: number;
  worldY: number;
  sways: boolean;
  phase: number;
  sprite?: Phaser.GameObjects.Image;
}

interface QuadrantSpec {
  qx: number;
  qy: number;
  startX: number;
  endX: number;
  startY: number;
  endY: number;
}

const AVATAR_SPEED_PX_PER_SEC = 185;
const DOOR_PROXIMITY_TILES = 1.35;

export class SystopiaWorldScene extends Phaser.Scene {
  private readonly cfg: WorldSceneConfig;
  private pathfinder!: WorldPathfinder;
  private avatar!: Phaser.GameObjects.Sprite;
  private targetMarker!: Phaser.GameObjects.Arc;

  private terrainImages = new Map<string, Phaser.GameObjects.Image>();
  private buildingRuntimes = new Map<string, BuildingRuntime>();
  private decorEntries: DecorRuntime[] = [];
  private districtAccentMap = new Map<WorldDistrictId, string>();
  private quadrants: QuadrantSpec[] = [];

  private activePath: GridPoint[] = [];
  private manualStepVec: { dx: number; dy: number } = { dx: 0, dy: 0 };
  private keys?: {
    up: Phaser.Input.Keyboard.Key;
    down: Phaser.Input.Keyboard.Key;
    left: Phaser.Input.Keyboard.Key;
    right: Phaser.Input.Keyboard.Key;
    w: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    s: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
    e: Phaser.Input.Keyboard.Key;
    enter: Phaser.Input.Keyboard.Key;
    esc: Phaser.Input.Keyboard.Key;
  };

  private theme: WorldTheme;
  private reducedMotion: boolean;
  private liteMode: boolean;
  private progressMap: Record<string, BuildingProgressState>;
  private nearbyBuildingId: string | null = null;
  private hoveredBuildingId: string | null = null;
  private lastReportedTileKey = '';
  private lastCullViewKey = '';
  private lastAmbientTick = 0;
  private entering = false;
  private facing: 'down' | 'left' | 'right' | 'up' = 'down';
  private pointerDownPos: { x: number; y: number } | null = null;

  constructor(cfg: WorldSceneConfig) {
    super({ key: 'SystopiaWorldScene' });
    this.cfg = cfg;
    this.theme = cfg.theme;
    this.reducedMotion = cfg.reducedMotion;
    this.liteMode = cfg.liteMode;
    this.progressMap = { ...cfg.progressMap };
  }

  create(): void {
    const { layout, initialTile, initialZoom, callbacks } = this.cfg;
    const ts = layout.tileSize;
    const worldPxW = layout.width * ts;
    const worldPxH = layout.height * ts;

    const halfCols = Math.ceil(layout.width / 2);
    const halfRows = Math.ceil(layout.height / 2);
    this.quadrants = [
      { qx: 0, qy: 0, startX: 0, endX: halfCols, startY: 0, endY: halfRows },
      { qx: 1, qy: 0, startX: halfCols, endX: layout.width, startY: 0, endY: halfRows },
      { qx: 0, qy: 1, startX: 0, endX: halfCols, startY: halfRows, endY: layout.height },
      { qx: 1, qy: 1, startX: halfCols, endX: layout.width, startY: halfRows, endY: layout.height },
    ];
    this.districtAccentMap = new Map(layout.districts.map((d) => [d.id, d.accentHex]));

    this.pathfinder = new WorldPathfinder(layout);
    ensureProceduralWorldAssets(this, DEFAULT_WORLD_ASSET_MANIFEST);

    this.createAvatarAnimations();
    this.decorEntries = layout.decor.map((d) => ({
      def: d,
      worldX: d.x * ts + ts / 2,
      worldY: d.y * ts + ts / 2,
      sways: d.kind === 'tree' || d.kind === 'flower' || d.kind === 'buoy',
      phase: (d.x * 0.7 + d.y * 0.5) % (Math.PI * 2),
    }));

    this.targetMarker = this.add
      .circle(0, 0, 7, 0x3fb7e6, 0.45)
      .setStrokeStyle(2, 0xffffff, 0.9)
      .setDepth(15)
      .setVisible(false);

    const startPx = this.tileToCenterPx(initialTile.x, initialTile.y);
    this.avatar = this.add.sprite(startPx.x, startPx.y, 'world-avatar', 0).setDepth(30);

    const cam = this.cameras.main;
    cam.setBounds(0, 0, worldPxW, worldPxH);
    cam.setZoom(Phaser.Math.Clamp(initialZoom, 0.65, 2.0));
    cam.centerOn(startPx.x, startPx.y);
    this.applyCameraFollow();

    this.setupKeyboardInput();
    this.setupPointerInput();

    // Only build quadrants & sprites inside the starting camera view so boot stays fast
    this.cullOffscreenEntities(true);
    this.updateNearbyAndReport(true);

    const rendererKind: 'webgl' | 'canvas' =
      this.game.renderer.type === Phaser.WEBGL ? 'webgl' : 'canvas';
    callbacks.onReady(rendererKind);
  }

  private createAvatarAnimations(): void {
    const dirs = ['down', 'left', 'right', 'up'] as const;
    dirs.forEach((dir, row) => {
      const animKey = `avatar-walk-${dir}`;
      if (this.anims.exists(animKey)) return;
      this.anims.create({
        key: animKey,
        frames: this.anims.generateFrameNumbers('world-avatar', {
          start: row * 4,
          end: row * 4 + 3,
        }),
        frameRate: 8,
        repeat: -1,
      });
    });
  }

  private ensureQuadrantRendered(q: QuadrantSpec, theme: WorldTheme): void {
    const imgKey = `${q.qx}-${q.qy}`;
    const texKey = `terrain-q-${q.qx}-${q.qy}-${theme}`;
    const existing = this.terrainImages.get(imgKey);
    if (existing && existing.texture.key === texKey) return;

    const { layout } = this.cfg;
    const ts = layout.tileSize;
    const isDark = theme === 'dark';
    const qw = (q.endX - q.startX) * ts;
    const qh = (q.endY - q.startY) * ts;

    if (!this.textures.exists(texKey)) {
      const tex = this.textures.createCanvas(texKey, qw, qh);
      if (tex) {
        const ctx = tex.getContext();
        ctx.imageSmoothingEnabled = false;

        const baseGround = isDark ? '#0f2030' : '#dfead7';
        const roadColor = isDark ? '#243b53' : '#d2c3a5';
        const roadEdge = isDark ? '#1a2d40' : '#b8a582';
        const plazaColor = isDark ? '#2c4a66' : '#e7dcc8';
        const waterColor = isDark ? '#0d3b66' : '#3a86b8';
        const waterWave = isDark ? '#1d5b92' : '#6cb4dc';
        const bridgeColor = isDark ? '#6b4f35' : '#b07d4f';
        const borderColor = isDark ? '#09131c' : '#334155';

        // 1. Fill base ground once
        ctx.fillStyle = baseGround;
        ctx.fillRect(0, 0, qw, qh);

        // 2. Fill district grounds in bulk rects
        for (const d of layout.districts) {
          const rx0 = Math.max(q.startX, d.bounds.x);
          const rx1 = Math.min(q.endX, d.bounds.x + d.bounds.w);
          const ry0 = Math.max(q.startY, d.bounds.y);
          const ry1 = Math.min(q.endY, d.bounds.y + d.bounds.h);
          if (rx1 <= rx0 || ry1 <= ry0) continue;

          ctx.fillStyle = this.districtGroundHex(d.id, isDark, d.fullyBuilt);
          ctx.fillRect(
            (rx0 - q.startX) * ts,
            (ry0 - q.startY) * ts,
            (rx1 - rx0) * ts,
            (ry1 - ry0) * ts,
          );
        }

        // 3. Paint only non-ground special tiles (water, walls, roads, plazas, bridges)
        for (let ty = q.startY; ty < q.endY; ty++) {
          for (let tx = q.startX; tx < q.endX; tx++) {
            const kind = layout.tiles[ty * layout.width + tx] ?? 1;
            if (kind === 1) continue;
            const px = (tx - q.startX) * ts;
            const py = (ty - q.startY) * ts;

            if (kind === 0) {
              ctx.fillStyle = waterColor;
              ctx.fillRect(px, py, ts, ts);
              ctx.fillStyle = waterWave;
              if ((tx + ty) % 2 === 0) {
                ctx.fillRect(px + 6, py + 12, 12, 3);
              } else {
                ctx.fillRect(px + 12, py + 22, 10, 3);
              }
            } else if (kind === 5) {
              ctx.fillStyle = borderColor;
              ctx.fillRect(px, py, ts, ts);
            } else if (kind === 2) {
              ctx.fillStyle = roadColor;
              ctx.fillRect(px, py, ts, ts);
              ctx.fillStyle = roadEdge;
              ctx.fillRect(px, py, ts, 2);
              ctx.fillRect(px, py + ts - 2, ts, 2);
            } else if (kind === 3) {
              ctx.fillStyle = plazaColor;
              ctx.fillRect(px, py, ts, ts);
            } else if (kind === 4) {
              ctx.fillStyle = bridgeColor;
              ctx.fillRect(px, py, ts, ts);
              ctx.fillStyle = isDark ? '#4a3525' : '#8a5a32';
              ctx.fillRect(px, py + 4, ts, 2);
              ctx.fillRect(px, py + 16, ts, 2);
              ctx.fillRect(px, py + 26, ts, 2);
            }
          }
        }

        // 4. Paint district borders, gate pillars, and banners
        for (const d of layout.districts) {
          const bx = (d.bounds.x - q.startX) * ts;
          const by = (d.bounds.y - q.startY) * ts;
          const bw = d.bounds.w * ts;
          const bh = d.bounds.h * ts;
          if (bx + bw < 0 || by + bh < 0 || bx > qw || by > qh) continue;

          ctx.strokeStyle = d.accentHex;
          ctx.lineWidth = 3;
          ctx.globalAlpha = d.fullyBuilt ? 0.65 : 0.35;
          ctx.strokeRect(bx + 2, by + 2, bw - 4, bh - 4);
          ctx.globalAlpha = 1;

          const gx = (d.gate.x - q.startX) * ts;
          const gy = (d.gate.y - q.startY) * ts;
          ctx.fillStyle = d.accentHex;
          ctx.fillRect(gx - ts, gy + 4, 8, 22);
          ctx.fillRect(gx + ts * 2 - 8, gy + 4, 8, 22);

          ctx.font = 'bold 12px monospace';
          const labelW = ctx.measureText(d.name).width + 14;
          const lx = bx + bw / 2 - labelW / 2;
          const ly = by + 12;
          ctx.fillStyle = isDark ? 'rgba(17, 34, 51, 0.92)' : 'rgba(245, 248, 251, 0.92)';
          ctx.fillRect(lx, ly, labelW, 20);
          ctx.strokeStyle = d.accentHex;
          ctx.lineWidth = 1;
          ctx.strokeRect(lx, ly, labelW, 20);
          ctx.fillStyle = isDark ? '#e8eff6' : '#0f1b26';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(d.name, bx + bw / 2, ly + 10);
        }

        // 5. Paint building signs cleanly onto terrain quadrant canvas
        ctx.font = 'bold 10px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (const b of layout.buildings) {
          const cx = (b.rect.x + b.rect.w / 2 - q.startX) * ts;
          const topY = (b.rect.y - q.startY) * ts - 12;
          if (cx < -100 || cx > qw + 100 || topY < -30 || topY > qh + 30) continue;
          const titleText = b.title.length > 22 ? `${b.title.slice(0, 20)}..` : b.title;
          const tw = ctx.measureText(titleText).width + 10;
          ctx.fillStyle = isDark ? 'rgba(11, 22, 32, 0.88)' : 'rgba(245, 248, 251, 0.92)';
          ctx.fillRect(cx - tw / 2, topY - 8, tw, 16);
          ctx.fillStyle = b.placeholder
            ? isDark
              ? '#9cb4ca'
              : '#415568'
            : isDark
              ? '#e8eff6'
              : '#0f1b26';
          ctx.fillText(titleText, cx, topY);
        }

        tex.refresh();
      }
    }

    if (existing) {
      existing.setTexture(texKey);
    } else {
      const img = this.add
        .image(q.startX * ts, q.startY * ts, texKey)
        .setOrigin(0, 0)
        .setDepth(0);
      this.terrainImages.set(imgKey, img);
    }
  }

  private ensureBuildingRuntime(b: PlacedBuilding): BuildingRuntime {
    const existing = this.buildingRuntimes.get(b.id);
    if (existing) return existing;

    const ts = this.cfg.layout.tileSize;
    const accentHex = this.districtAccentMap.get(b.district) ?? '#123A5C';
    const texKey = ensureBuildingTexture(this, b.landmark, accentHex, this.theme, b.placeholder);

    const cx = (b.rect.x + b.rect.w / 2) * ts;
    const cy = (b.rect.y + b.rect.h / 2) * ts;
    const doorX = b.door.x * ts + ts / 2;
    const doorY = b.door.y * ts + ts / 2;

    const doorGlow = this.add
      .rectangle(
        doorX,
        doorY,
        ts - 4,
        ts - 4,
        Phaser.Display.Color.HexStringToColor(accentHex).color,
        b.enterable ? 0.22 : 0.08,
      )
      .setStrokeStyle(
        2,
        Phaser.Display.Color.HexStringToColor(accentHex).color,
        b.enterable ? 0.8 : 0.35,
      )
      .setDepth(10);

    const sprite = this.add
      .image(cx, cy, texKey)
      .setDepth(20)
      .setAlpha(b.placeholder ? 0.78 : 1);

    sprite.setInteractive({
      useHandCursor: b.enterable,
      hitArea: new Phaser.Geom.Rectangle(0, 0, 96, 76),
      hitAreaCallback: Phaser.Geom.Rectangle.Contains,
    });

    sprite.on('pointerover', () => {
      this.hoveredBuildingId = b.id;
      if (!this.reducedMotion && !this.liteMode) {
        sprite.setScale(1.04);
      }
      this.cfg.callbacks.onHoverBuilding(b);
    });

    sprite.on('pointerout', () => {
      if (this.hoveredBuildingId === b.id) {
        this.hoveredBuildingId = null;
        this.cfg.callbacks.onHoverBuilding(null);
      }
      sprite.setScale(1);
    });

    const progState = this.resolveBuildingProgress(b);
    const flag = this.add.image(cx + 34, cy - 26, `flag:${progState}`).setDepth(25);

    const runtime: BuildingRuntime = {
      def: b,
      accentHex,
      sprite,
      flag,
      doorGlow,
      baseY: cy,
    };
    this.buildingRuntimes.set(b.id, runtime);
    return runtime;
  }

  private districtGroundHex(id: WorldDistrictId, isDark: boolean, fullyBuilt: boolean): string {
    if (isDark) {
      return fullyBuilt ? '#122638' : '#0f1e2c';
    }
    switch (id) {
      case 'foundations':
        return '#e7e4d3';
      case 'gateway':
        return '#d7e8e8';
      case 'speed':
        return '#d7ecd4';
      case 'consensus':
        return '#ede3c8';
      case 'chaos':
        return '#e4d5cf';
      default:
        return '#dde5ec';
    }
  }

  private resolveBuildingProgress(b: PlacedBuilding): BuildingProgressState {
    if (b.placeholder) return 'placeholder';
    return this.progressMap[b.id] ?? 'unseen';
  }

  private setupKeyboardInput(): void {
    const kb = this.input.keyboard;
    if (!kb) return;

    this.keys = {
      up: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP, false),
      down: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN, false),
      left: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT, false),
      right: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT, false),
      w: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W, false),
      a: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A, false),
      s: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S, false),
      d: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D, false),
      e: kb.addKey(Phaser.Input.Keyboard.KeyCodes.E, false),
      enter: kb.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER, false),
      esc: kb.addKey(Phaser.Input.Keyboard.KeyCodes.ESC, false),
    };
  }

  private setupPointerInput(): void {
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.pointerDownPos = { x: pointer.x, y: pointer.y };
    });

    this.input.on(
      'pointerup',
      (pointer: Phaser.Input.Pointer, currentlyOver: Phaser.GameObjects.GameObject[]) => {
        if (!this.pointerDownPos) return;
        const distMoved = Math.hypot(
          pointer.x - this.pointerDownPos.x,
          pointer.y - this.pointerDownPos.y,
        );
        this.pointerDownPos = null;
        if (distMoved > 10 || this.entering) return;

        for (const entry of this.buildingRuntimes.values()) {
          if (currentlyOver.includes(entry.sprite)) {
            if (this.nearbyBuildingId === entry.def.id && entry.def.enterable) {
              this.enterNearbyBuilding();
              return;
            }
            this.walkToTile(entry.def.door.x, entry.def.door.y);
            return;
          }
        }

        const worldPoint = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
        const ts = this.cfg.layout.tileSize;
        const tx = Math.floor(worldPoint.x / ts);
        const ty = Math.floor(worldPoint.y / ts);
        this.walkToTile(tx, ty);
      },
    );

    this.input.on(
      'wheel',
      (
        _pointer: Phaser.Input.Pointer,
        _over: Phaser.GameObjects.GameObject[],
        _dx: number,
        dy: number,
      ) => {
        const step = dy > 0 ? -0.12 : 0.12;
        this.setZoom(this.cameras.main.zoom + step);
      },
    );
  }

  private walkToTile(tx: number, ty: number): void {
    const { layout } = this.cfg;
    if (tx < 0 || ty < 0 || tx >= layout.width || ty >= layout.height) return;
    if (layout.collision[ty * layout.width + tx] === 1) return;

    const currentTile = this.pxToTile(this.avatar.x, this.avatar.y);
    const path = this.pathfinder.findPath(currentTile, { x: tx, y: ty });
    if (path.length <= 1) return;

    this.activePath = path.slice(1);
    const goalPx = this.tileToCenterPx(tx, ty);
    this.targetMarker.setPosition(goalPx.x, goalPx.y).setVisible(true);
  }

  private applyCameraFollow(): void {
    const lerp = this.reducedMotion || this.liteMode ? 1 : 0.16;
    this.cameras.main.startFollow(this.avatar, true, lerp, lerp);
  }

  private shouldHandleWorldKeys(): boolean {
    if (typeof document === 'undefined') return true;
    if (document.querySelector('[role="dialog"]')) return false;
    const active = document.activeElement;
    if (!active) return true;
    const tag = active.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return false;
    return true;
  }

  private shouldHandleEnterKey(): boolean {
    if (!this.shouldHandleWorldKeys()) return false;
    if (typeof document === 'undefined') return true;
    const active = document.activeElement;
    if (!active) return true;
    return active.tagName !== 'BUTTON' && active.tagName !== 'A';
  }

  override update(time: number, delta: number): void {
    if (this.entering) return;

    const allowWorldKeys = this.shouldHandleWorldKeys();

    if (allowWorldKeys && this.keys) {
      if (Phaser.Input.Keyboard.JustDown(this.keys.esc)) {
        this.cfg.callbacks.onEscapeFocus();
      }
      if (
        Phaser.Input.Keyboard.JustDown(this.keys.e) ||
        (this.shouldHandleEnterKey() && Phaser.Input.Keyboard.JustDown(this.keys.enter))
      ) {
        this.enterNearbyBuilding();
      }
    }

    const dtSec = Math.min(delta, 50) / 1000;
    let vx = 0;
    let vy = 0;

    if (allowWorldKeys && this.keys) {
      if (this.keys.left.isDown || this.keys.a.isDown) vx -= 1;
      if (this.keys.right.isDown || this.keys.d.isDown) vx += 1;
      if (this.keys.up.isDown || this.keys.w.isDown) vy -= 1;
      if (this.keys.down.isDown || this.keys.s.isDown) vy += 1;
    }

    if (vx === 0 && vy === 0 && (this.manualStepVec.dx !== 0 || this.manualStepVec.dy !== 0)) {
      vx = this.manualStepVec.dx;
      vy = this.manualStepVec.dy;
    }

    if (vx !== 0 || vy !== 0) {
      this.activePath = [];
      this.targetMarker.setVisible(false);
      const len = Math.hypot(vx, vy);
      this.moveWithCollision(
        (vx / len) * AVATAR_SPEED_PX_PER_SEC * dtSec,
        (vy / len) * AVATAR_SPEED_PX_PER_SEC * dtSec,
      );
      this.updateAvatarFacingAndAnim(vx, vy);
      this.updateNearbyAndReport(false);
    } else if (this.activePath.length > 0) {
      const nextTile = this.activePath[0];
      if (nextTile) {
        const targetPx = this.tileToCenterPx(nextTile.x, nextTile.y);
        const dx = targetPx.x - this.avatar.x;
        const dy = targetPx.y - this.avatar.y;
        const dist = Math.hypot(dx, dy);
        const stepDist = AVATAR_SPEED_PX_PER_SEC * dtSec;

        if (dist <= stepDist) {
          this.avatar.setPosition(targetPx.x, targetPx.y);
          this.activePath.shift();
          if (this.activePath.length === 0) {
            this.targetMarker.setVisible(false);
          }
        } else {
          this.avatar.x += (dx / dist) * stepDist;
          this.avatar.y += (dy / dist) * stepDist;
          this.updateAvatarFacingAndAnim(dx, dy);
        }
        this.updateNearbyAndReport(false);
      }
    } else {
      this.stopAvatarAnim();
    }

    this.cullOffscreenEntities(false);
    this.animateAmbient(time);
  }

  private moveWithCollision(stepX: number, stepY: number): void {
    const halfBox = 9;
    const tryX = this.avatar.x + stepX;
    if (!this.collidesAtBox(tryX, this.avatar.y, halfBox)) {
      this.avatar.x = tryX;
    }
    const tryY = this.avatar.y + stepY;
    if (!this.collidesAtBox(this.avatar.x, tryY, halfBox)) {
      this.avatar.y = tryY;
    }
  }

  private collidesAtBox(cx: number, cy: number, half: number): boolean {
    const { layout } = this.cfg;
    const ts = layout.tileSize;
    const minTx = Math.floor((cx - half) / ts);
    const maxTx = Math.floor((cx + half) / ts);
    const minTy = Math.floor((cy - half) / ts);
    const maxTy = Math.floor((cy + half) / ts);

    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (tx < 0 || ty < 0 || tx >= layout.width || ty >= layout.height) {
          return true;
        }
        if (layout.collision[ty * layout.width + tx] === 1) {
          return true;
        }
      }
    }
    return false;
  }

  private updateAvatarFacingAndAnim(dx: number, dy: number): void {
    if (Math.abs(dx) > Math.abs(dy)) {
      this.facing = dx < 0 ? 'left' : 'right';
    } else {
      this.facing = dy < 0 ? 'up' : 'down';
    }

    if (this.reducedMotion || this.liteMode) {
      this.stopAvatarAnim();
      return;
    }

    const animKey = `avatar-walk-${this.facing}`;
    if (this.avatar.anims.currentAnim?.key !== animKey) {
      this.avatar.play(animKey, true);
    }
  }

  private stopAvatarAnim(): void {
    const idleFrame =
      this.facing === 'down' ? 0 : this.facing === 'left' ? 4 : this.facing === 'right' ? 8 : 12;
    if (this.avatar.anims.isPlaying) {
      this.avatar.anims.stop();
    }
    if (Number(this.avatar.frame.name) !== idleFrame) {
      this.avatar.setFrame(idleFrame);
    }
  }

  private updateNearbyAndReport(force: boolean): void {
    const ts = this.cfg.layout.tileSize;
    const maxDistPx = DOOR_PROXIMITY_TILES * ts;

    let closest: PlacedBuilding | null = null;
    let closestDist = Infinity;

    for (const b of this.cfg.layout.buildings) {
      const dx = b.door.x * ts + ts / 2 - this.avatar.x;
      const dy = b.door.y * ts + ts / 2 - this.avatar.y;
      const d = Math.hypot(dx, dy);
      if (d <= maxDistPx && d < closestDist) {
        closest = b;
        closestDist = d;
      }
    }

    const nextId = closest?.id ?? null;
    if (force || nextId !== this.nearbyBuildingId) {
      this.nearbyBuildingId = nextId;
      for (const entry of this.buildingRuntimes.values()) {
        const isNear = entry.def.id === nextId;
        entry.doorGlow.setFillStyle(
          Phaser.Display.Color.HexStringToColor(entry.accentHex).color,
          isNear ? 0.55 : entry.def.enterable ? 0.22 : 0.08,
        );
      }
      this.cfg.callbacks.onNearbyBuilding(closest);
    }

    const curTile = this.pxToTile(this.avatar.x, this.avatar.y);
    const tileKey = `${curTile.x},${curTile.y}`;
    if (force || tileKey !== this.lastReportedTileKey) {
      this.lastReportedTileKey = tileKey;
      const dist = this.cfg.layout.districts.find(
        (d) =>
          curTile.x >= d.bounds.x &&
          curTile.x < d.bounds.x + d.bounds.w &&
          curTile.y >= d.bounds.y &&
          curTile.y < d.bounds.y + d.bounds.h,
      );
      this.cfg.callbacks.onPlayerMove(curTile, dist?.id ?? null);
    }
  }

  private cullOffscreenEntities(force: boolean): void {
    const view = this.cameras.main.worldView;
    const key = `${Math.round(view.x)}:${Math.round(view.y)}:${Math.round(view.width)}:${Math.round(view.height)}`;
    if (!force && key === this.lastCullViewKey) return;
    this.lastCullViewKey = key;

    const ts = this.cfg.layout.tileSize;
    const pad = 160;
    const minX = view.x - pad;
    const maxX = view.right + pad;
    const minY = view.y - pad;
    const maxY = view.bottom + pad;

    for (const q of this.quadrants) {
      const qx0 = q.startX * ts;
      const qx1 = q.endX * ts;
      const qy0 = q.startY * ts;
      const qy1 = q.endY * ts;
      if (qx1 >= minX && qx0 <= maxX && qy1 >= minY && qy0 <= maxY) {
        this.ensureQuadrantRendered(q, this.theme);
      }
    }

    for (const b of this.cfg.layout.buildings) {
      const cx = (b.rect.x + b.rect.w / 2) * ts;
      const cy = (b.rect.y + b.rect.h / 2) * ts;
      const visible = cx >= minX && cx <= maxX && cy >= minY && cy <= maxY;
      if (visible) {
        const runtime = this.ensureBuildingRuntime(b);
        runtime.sprite.setVisible(true);
        runtime.flag.setVisible(true);
        runtime.doorGlow.setVisible(true);
      } else {
        const existing = this.buildingRuntimes.get(b.id);
        if (existing) {
          existing.sprite.setVisible(false);
          existing.flag.setVisible(false);
          existing.doorGlow.setVisible(false);
        }
      }
    }

    for (const d of this.decorEntries) {
      const visible = d.worldX >= minX && d.worldX <= maxX && d.worldY >= minY && d.worldY <= maxY;
      if (visible && !d.sprite) {
        const texKey = d.def.kind === 'lamp' ? `decor:lamp:${this.theme}` : `decor:${d.def.kind}`;
        d.sprite = this.add.image(d.worldX, d.worldY, texKey).setDepth(12);
      }
      if (d.sprite) {
        d.sprite.setVisible(visible);
      }
    }
  }

  private animateAmbient(time: number): void {
    if (this.reducedMotion || this.liteMode) return;
    if (time - this.lastAmbientTick < 120) return;
    this.lastAmbientTick = time;

    for (const d of this.decorEntries) {
      if (!d.sways || !d.sprite?.visible) continue;
      d.sprite.setRotation(Math.sin(time * 0.002 + d.phase) * 0.04);
    }
    for (const b of this.buildingRuntimes.values()) {
      if (!b.sprite.visible || b.def.placeholder) continue;
      if (this.nearbyBuildingId === b.def.id) {
        b.flag.y = b.baseY - 26 + Math.sin(time * 0.006) * 2;
      } else if (b.flag.y !== b.baseY - 26) {
        b.flag.y = b.baseY - 26;
      }
    }
  }

  setTheme(next: WorldTheme): void {
    if (this.theme === next) return;
    this.theme = next;
    this.cullOffscreenEntities(true);
    for (const b of this.buildingRuntimes.values()) {
      const accent = this.districtAccentMap.get(b.def.district) ?? '#123A5C';
      const texKey = ensureBuildingTexture(this, b.def.landmark, accent, next, b.def.placeholder);
      b.sprite.setTexture(texKey);
    }
    for (const d of this.decorEntries) {
      if (d.sprite && d.def.kind === 'lamp') {
        d.sprite.setTexture(`decor:lamp:${next}`);
      }
    }
  }

  setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
    this.applyCameraFollow();
    if (reduced) {
      this.stopAvatarAnim();
    }
  }

  setLiteMode(lite: boolean): void {
    this.liteMode = lite;
    this.applyCameraFollow();
    if (lite) {
      this.stopAvatarAnim();
    }
  }

  setProgressMap(map: Record<string, BuildingProgressState>): void {
    this.progressMap = { ...map };
    for (const b of this.buildingRuntimes.values()) {
      const state = this.resolveBuildingProgress(b.def);
      b.flag.setTexture(`flag:${state}`);
    }
  }

  setZoom(zoom: number): void {
    const clamped = Phaser.Math.Clamp(zoom, 0.65, 2.0);
    this.cameras.main.setZoom(clamped);
    this.cullOffscreenEntities(true);
    this.cfg.callbacks.onZoomChange(clamped);
  }

  teleportToTile(tx: number, ty: number): void {
    this.activePath = [];
    this.targetMarker.setVisible(false);
    const px = this.tileToCenterPx(tx, ty);
    this.avatar.setPosition(px.x, px.y);
    this.cameras.main.centerOn(px.x, px.y);
    this.cullOffscreenEntities(true);
    this.updateNearbyAndReport(true);
  }

  stepMove(dx: -1 | 0 | 1, dy: -1 | 0 | 1): void {
    if (dx === 0 && dy === 0) {
      this.manualStepVec = { dx: 0, dy: 0 };
      return;
    }
    this.activePath = [];
    this.targetMarker.setVisible(false);
    const ts = this.cfg.layout.tileSize;
    this.moveWithCollision(dx * ts * 0.5, dy * ts * 0.5);
    this.updateAvatarFacingAndAnim(dx, dy);
    this.cullOffscreenEntities(true);
    this.updateNearbyAndReport(false);
  }

  enterNearbyBuilding(): boolean {
    if (this.entering || !this.nearbyBuildingId) return false;
    const def = this.cfg.layout.buildings.find((b) => b.id === this.nearbyBuildingId);
    if (!def?.enterable || !def.href) return false;

    this.entering = true;
    this.activePath = [];

    if (this.reducedMotion || this.liteMode) {
      this.cfg.callbacks.onEnterBuilding(def);
      return true;
    }

    const runtime = this.ensureBuildingRuntime(def);
    this.tweens.add({
      targets: [runtime.sprite, this.avatar],
      alpha: 0.35,
      duration: 240,
      onComplete: () => {
        this.cfg.callbacks.onEnterBuilding(def);
      },
    });
    return true;
  }

  getSnapshot(): {
    ready: boolean;
    renderer: 'webgl' | 'canvas';
    playerTile: { x: number; y: number };
    zoom: number;
    nearbyTopicId: string | null;
  } {
    return {
      ready: true,
      renderer: this.game.renderer.type === Phaser.WEBGL ? 'webgl' : 'canvas',
      playerTile: this.pxToTile(this.avatar.x, this.avatar.y),
      zoom: this.cameras.main.zoom,
      nearbyTopicId: this.nearbyBuildingId,
    };
  }

  private tileToCenterPx(tx: number, ty: number): { x: number; y: number } {
    const ts = this.cfg.layout.tileSize;
    return { x: tx * ts + ts / 2, y: ty * ts + ts / 2 };
  }

  private pxToTile(px: number, py: number): { x: number; y: number } {
    const ts = this.cfg.layout.tileSize;
    return { x: Math.floor(px / ts), y: Math.floor(py / ts) };
  }
}
