import type * as Phaser from 'phaser';
import type { BuildingProgressState, WorldTheme } from '../types.ts';
import type { AssetSpritePackConfig } from './asset-manifest.ts';

function pxRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
): void {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function createCanvasTexture(
  scene: Phaser.Scene,
  key: string,
  width: number,
  height: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, width, height);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  tex.refresh();
}

function drawAvatarSpritesheet(scene: Phaser.Scene): void {
  const key = 'world-avatar';
  if (scene.textures.exists(key)) return;
  const canvasTex = scene.textures.createCanvas(key, 128, 128);
  if (!canvasTex) return;
  const ctx = canvasTex.getContext();
  ctx.imageSmoothingEnabled = false;

  // 4 directions: 0=down, 1=left, 2=right, 3=up; 4 frames per direction
  for (let dir = 0; dir < 4; dir++) {
    for (let frame = 0; frame < 4; frame++) {
      const ox = frame * 32;
      const oy = dir * 32;
      const stride = frame === 1 ? -1 : frame === 3 ? 1 : 0;
      const bob = frame === 1 || frame === 3 ? -1 : 0;

      // Shadow
      pxRect(ctx, ox + 9, oy + 26, 14, 4, 'rgba(15, 27, 38, 0.32)');

      // Boots / legs
      pxRect(ctx, ox + 11, oy + 22 + Math.max(0, stride), 4, 5, '#1e293b');
      pxRect(ctx, ox + 17, oy + 22 + Math.max(0, -stride), 4, 5, '#1e293b');

      // Architect coat (blueprint navy) & drafting satchel
      pxRect(ctx, ox + 9, oy + 13 + bob, 14, 10, '#164e7a');
      pxRect(ctx, ox + 10, oy + 14 + bob, 12, 8, '#1e669e');
      if (dir !== 3) {
        pxRect(ctx, ox + 14, oy + 15 + bob, 4, 5, '#e8edf2');
      }

      // Arms
      if (dir === 0 || dir === 3) {
        pxRect(ctx, ox + 6, oy + 14 + bob - stride, 3, 7, '#164e7a');
        pxRect(ctx, ox + 23, oy + 14 + bob + stride, 3, 7, '#164e7a');
      } else if (dir === 1) {
        pxRect(ctx, ox + 12 + stride, oy + 15 + bob, 4, 6, '#f2a33a');
      } else {
        pxRect(ctx, ox + 16 + stride, oy + 15 + bob, 4, 6, '#f2a33a');
      }

      // Head & face
      pxRect(ctx, ox + 10, oy + 5 + bob, 12, 9, '#f4c7a1');
      if (dir === 0) {
        pxRect(ctx, ox + 12, oy + 9 + bob, 2, 2, '#0f1b26');
        pxRect(ctx, ox + 18, oy + 9 + bob, 2, 2, '#0f1b26');
      } else if (dir === 1) {
        pxRect(ctx, ox + 11, oy + 9 + bob, 2, 2, '#0f1b26');
      } else if (dir === 2) {
        pxRect(ctx, ox + 19, oy + 9 + bob, 2, 2, '#0f1b26');
      }

      // Hard-hat / explorer cap (warm amber gold)
      pxRect(ctx, ox + 9, oy + 3 + bob, 14, 4, '#f2a33a');
      pxRect(ctx, ox + 11, oy + 2 + bob, 10, 2, '#ffd166');
    }
  }

  canvasTex.refresh();
  const baseTex = canvasTex;
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      baseTex.add(row * 4 + col, 0, col * 32, row * 32, 32, 32);
    }
  }
}

function drawDecorSprites(scene: Phaser.Scene): void {
  const drawSingle = (key: string, fn: (ctx: CanvasRenderingContext2D) => void) =>
    createCanvasTexture(scene, key, 32, 32, fn);

  drawSingle('decor:tree', (ctx) => {
    pxRect(ctx, 13, 20, 6, 10, '#6e472b');
    pxRect(ctx, 6, 8, 20, 14, '#2d6a4f');
    pxRect(ctx, 8, 5, 16, 13, '#40916c');
    pxRect(ctx, 10, 7, 10, 6, '#52b788');
  });

  drawSingle('decor:flower', (ctx) => {
    pxRect(ctx, 8, 18, 2, 6, '#388e3c');
    pxRect(ctx, 20, 20, 2, 5, '#388e3c');
    pxRect(ctx, 7, 15, 4, 4, '#f4a261');
    pxRect(ctx, 19, 17, 4, 4, '#ffd166');
    pxRect(ctx, 13, 12, 4, 4, '#e76f51');
  });

  drawSingle('decor:lamp:light', (ctx) => {
    pxRect(ctx, 14, 10, 4, 18, '#334155');
    pxRect(ctx, 12, 26, 8, 3, '#1e293b');
    pxRect(ctx, 11, 5, 10, 6, '#cbd5e1');
    pxRect(ctx, 13, 6, 6, 4, '#fef3c7');
  });

  drawSingle('decor:lamp:dark', (ctx) => {
    pxRect(ctx, 9, 2, 14, 12, 'rgba(255, 209, 102, 0.28)');
    pxRect(ctx, 14, 10, 4, 18, '#475569');
    pxRect(ctx, 12, 26, 8, 3, '#334155');
    pxRect(ctx, 11, 5, 10, 6, '#fde68a');
  });

  drawSingle('decor:bench', (ctx) => {
    pxRect(ctx, 6, 18, 20, 4, '#9c6644');
    pxRect(ctx, 6, 13, 20, 3, '#b08968');
    pxRect(ctx, 8, 22, 3, 5, '#334155');
    pxRect(ctx, 21, 22, 3, 5, '#334155');
  });

  drawSingle('decor:rock', (ctx) => {
    pxRect(ctx, 8, 16, 16, 10, '#64748b');
    pxRect(ctx, 10, 13, 12, 9, '#94a3b8');
    pxRect(ctx, 12, 15, 6, 3, '#cbd5e1');
  });

  drawSingle('decor:buoy', (ctx) => {
    pxRect(ctx, 10, 20, 12, 6, '#1fa3a3');
    pxRect(ctx, 12, 12, 8, 9, '#ef476f');
    pxRect(ctx, 14, 8, 4, 4, '#ffd166');
  });

  drawSingle('decor:signpost', (ctx) => {
    pxRect(ctx, 14, 14, 4, 14, '#7f4f24');
    pxRect(ctx, 6, 7, 20, 9, '#d4a373');
    pxRect(ctx, 8, 9, 16, 5, '#faedcd');
    pxRect(ctx, 10, 11, 12, 1, '#582f0e');
  });
}

function drawProgressFlags(scene: Phaser.Scene): void {
  const specs: Record<BuildingProgressState, { pole: string; cloth: string; trim: string }> = {
    placeholder: { pole: '#64748b', cloth: '#94a3b8', trim: '#cbd5e1' },
    unseen: { pole: '#334155', cloth: '#cbd5e1', trim: '#64748b' },
    visited: { pole: '#78350f', cloth: '#f59e0b', trim: '#fef3c7' },
    learned: { pole: '#065f46', cloth: '#10b981', trim: '#fde047' },
  };

  for (const [state, palette] of Object.entries(specs)) {
    createCanvasTexture(scene, `flag:${state}`, 16, 16, (ctx) => {
      pxRect(ctx, 2, 1, 2, 14, palette.pole);
      pxRect(ctx, 4, 2, 10, 7, palette.cloth);
      pxRect(ctx, 4, 2, 10, 2, palette.trim);
      pxRect(ctx, 12, 4, 2, 3, palette.cloth);
    });
  }
}

export function getBuildingTextureKey(
  landmark: string,
  accentHex: string,
  theme: WorldTheme,
  placeholder: boolean,
): string {
  return `bldg:${landmark}:${accentHex}:${theme}:${placeholder ? 'p' : 'l'}`;
}

export function ensureBuildingTexture(
  scene: Phaser.Scene,
  landmark: string,
  accentHex: string,
  theme: WorldTheme,
  placeholder: boolean,
): string {
  const key = getBuildingTextureKey(landmark, accentHex, theme, placeholder);
  if (scene.textures.exists(key)) return key;

  createCanvasTexture(scene, key, 96, 64, (ctx) => {
    const isDark = theme === 'dark';
    const roof = placeholder ? (isDark ? '#334155' : '#94a3b8') : accentHex;
    const wall = placeholder ? (isDark ? '#1e293b' : '#cbd5e1') : isDark ? '#1f3247' : '#f5f8fb';
    const wallShade = placeholder
      ? isDark
        ? '#0f172a'
        : '#94a3b8'
      : isDark
        ? '#142334'
        : '#dce4ec';
    const outline = isDark ? '#0b1620' : '#1b2b3a';
    const win = placeholder ? (isDark ? '#334155' : '#94a3b8') : isDark ? '#ffd166' : '#4ea8de';
    const doorColor = placeholder ? '#64748b' : '#7f4f24';

    // Ground drop shadow
    pxRect(ctx, 8, 56, 80, 6, 'rgba(10, 20, 30, 0.26)');

    if (landmark === 'roundabout') {
      // Circular road apron + central island + traffic officer booth
      pxRect(ctx, 8, 12, 80, 46, outline);
      pxRect(ctx, 10, 14, 76, 42, isDark ? '#27384d' : '#64748b');
      pxRect(ctx, 26, 20, 44, 28, roof);
      pxRect(ctx, 34, 24, 28, 20, wall);
      pxRect(ctx, 40, 28, 16, 10, win);
      pxRect(ctx, 42, 46, 12, 12, doorColor);
      return;
    }

    if (landmark === 'tollbooth') {
      // Canopy + lane gate + striped boom
      pxRect(ctx, 12, 16, 72, 16, outline);
      pxRect(ctx, 14, 18, 68, 12, roof);
      pxRect(ctx, 16, 32, 24, 26, wall);
      pxRect(ctx, 20, 36, 16, 10, win);
      pxRect(ctx, 40, 40, 42, 5, '#e63946');
      pxRect(ctx, 46, 40, 8, 5, '#f8fafc');
      pxRect(ctx, 62, 40, 8, 5, '#f8fafc');
      pxRect(ctx, 42, 46, 12, 12, doorColor);
      return;
    }

    if (landmark === 'cache-shed') {
      // Big warehouse + attached fast doorstep shed
      pxRect(ctx, 34, 8, 54, 50, outline);
      pxRect(ctx, 36, 10, 50, 18, wallShade);
      pxRect(ctx, 36, 28, 50, 28, wall);
      pxRect(ctx, 8, 24, 30, 34, outline);
      pxRect(ctx, 10, 26, 26, 12, roof);
      pxRect(ctx, 10, 38, 26, 18, wall);
      pxRect(ctx, 42, 34, 12, 10, win);
      pxRect(ctx, 66, 34, 12, 10, win);
      pxRect(ctx, 42, 45, 12, 13, doorColor);
      return;
    }

    if (
      landmark === 'twin-doors' ||
      landmark === 'twin-buildings' ||
      landmark === 'twin-gatehouse'
    ) {
      pxRect(ctx, 8, 10, 80, 48, outline);
      pxRect(ctx, 10, 12, 76, 16, roof);
      pxRect(ctx, 10, 28, 76, 28, wall);
      pxRect(ctx, 20, 34, 14, 22, '#0284c7');
      pxRect(ctx, 62, 34, 14, 22, '#f59e0b');
      pxRect(ctx, 42, 44, 12, 14, doorColor);
      return;
    }

    if (
      landmark === 'lighthouse' ||
      landmark === 'clocktower' ||
      landmark === 'dome' ||
      landmark === 'telescope'
    ) {
      // Tower silhouette with beacon/dome
      pxRect(ctx, 24, 6, 48, 52, outline);
      pxRect(ctx, 26, 8, 44, 16, roof);
      pxRect(ctx, 38, 10, 20, 10, win);
      pxRect(ctx, 26, 24, 44, 32, wall);
      pxRect(ctx, 30, 30, 12, 10, win);
      pxRect(ctx, 54, 30, 12, 10, win);
      pxRect(ctx, 42, 44, 12, 14, doorColor);
      return;
    }

    // Standard landmark building silhouette with distinct pitched roof, windows & door
    pxRect(ctx, 8, 10, 80, 48, outline);
    pxRect(ctx, 10, 12, 76, 18, roof);
    pxRect(ctx, 14, 14, 68, 6, wallShade);
    pxRect(ctx, 10, 30, 76, 26, wall);
    pxRect(ctx, 18, 35, 14, 10, win);
    pxRect(ctx, 64, 35, 14, 10, win);
    pxRect(ctx, 42, 42, 12, 16, doorColor);
    if (!placeholder) {
      pxRect(ctx, 46, 49, 2, 2, '#ffd166');
    }
  });

  return key;
}

export function ensureProceduralWorldAssets(
  scene: Phaser.Scene,
  _manifest: AssetSpritePackConfig,
): void {
  drawAvatarSpritesheet(scene);
  drawDecorSprites(scene);
  drawProgressFlags(scene);
}
