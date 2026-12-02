export interface AssetSpritePackConfig {
  /** Base folder under `/world-assets/kenney/` when real CC0 sprites are added. */
  basePath: string;
  /** Optional PNG spritesheets keyed by logical atlas name (`<= 2048x2048`). */
  atlases: {
    terrain?: string;
    buildings?: string;
    avatar?: string;
    decor?: string;
  };
}

/**
 * Default manifest uses deterministic procedural Canvas2D spritesheets
 * so the world runs offline with zero external downloads and zero missing assets.
 * Drop CC0 Kenney PNGs into `apps/web/public/world-assets/kenney/` and set
 * paths here (plus `credits.json` entries) without touching WorldScene code.
 */
export const DEFAULT_WORLD_ASSET_MANIFEST: AssetSpritePackConfig = {
  basePath: '/world-assets/kenney',
  atlases: {},
};
