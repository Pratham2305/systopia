# ADR-0006: Phaser 3 Overworld Engine, Layout Generator & Procedural Asset Manifest

- **Status:** Accepted
- **Date:** 2026-12-02
- **Phase:** Phase 3 — World v1

## Context

Phase 3 delivers Systopia's walkable 2D overworld (`/world`) with all 16 curriculum districts, deterministic building placement, click/tap A* pathfinding, keyboard navigation, progress-aware building flags, and strict performance/lifecycle guarantees (~1.5 MB gzipped cap on `/world`, zero Phaser code in non-world routes, zero memory/listener leaks across remounts, strict CSP, and full accessibility).

Because npm exposes both `phaser@4.x` and `phaser@3.90.0`, and third-party sprite archives require external downloads from `kenney.nl`, explicit architecture boundaries were needed so the engine works immediately offline/in CI while remaining ready for drop-in CC0 sprite sheets.

## Decisions

1. **Pin Phaser 3 (`phaser@3.90.0`) + EasyStar.js (`easystarjs@0.4.4`, MIT) Dynamically Loaded on `/world` Only:**
   - `@systopia/world` exposes two entrypoints:
     - `@systopia/world/data` (pure TypeScript + `@systopia/viz-core`, zero Phaser imports) for Node registry builds (`tools/build-registry.ts`), Astro SSR/SSG (`world.astro`, `/world-registry.json`), and React UI shells (`WorldExperience.tsx`).
     - `@systopia/world` (Phaser 3 scene & WebGL/Canvas runtime), dynamically loaded via `import('@systopia/world')` inside `WorldExperience`'s mount `useEffect` on `/world` (`client:only="react"`).
   - Non-world routes (`/`, `/learn/*`, `/about`, `/credits`) ship 0 bytes of Phaser. Total `/world` route payload (HTML + JS/CSS + dynamic Phaser chunk) is ~413 KB gzipped (~94.1 KB initial static shell + ~319.0 KB dynamic Phaser chunk).
2. **Deterministic Seeded 16-District Layout & Planned Topic Manifest ([`packages/world/src/planned-topics.ts`](../../packages/world/src/planned-topics.ts), [`packages/world/src/layout.ts`](../../packages/world/src/layout.ts)):**
   - All 60 core topics from Section 10.1 plus landmark buildings for `algorithms`, `colosseum`, `chaos`, and `library` are registered as planned placeholders (`Coming soon`, desaturated sprites, excluded from Astro content collections, `/search-index.json`, and `sitemap-index.xml`).
   - Whenever an authored MDX topic with a matching `id` exists, `buildWorldTopicRegistry()` automatically upgrades that building from placeholder to live interactive topic.
   - Buildings (`3×2` tiles + doorway tile) never overlap and every doorway connects cleanly to its district gate and inter-district avenue grid via carved walkable roads (`32px` tile grid, `98×74` tiles).
3. **Atlas Size Cap, DPR Cap, & Strict Lifecycle Cleanup ([`packages/world/src/runtime/mountWorld.ts`](../../packages/world/src/runtime/mountWorld.ts), [`packages/world/src/runtime/WorldScene.ts`](../../packages/world/src/runtime/WorldScene.ts)):**
   - World terrain renders lazily per visible `2×2` quadrant CanvasTexture (`<= 1568×1184` each, strictly `< 2048×2048`), with lazy building/decor instantiation and off-screen frustum culling, `banner: false`, and `audio: { noAudio: true }`.
   - `getCappedDevicePixelRatio()` caps DPR at `2` (`1` in Lite mode); `mountSystopiaWorld` falls back cleanly WebGL → Canvas → `/learn` fatal fallback UI, tracks all DOM/canvas/observer listeners via `ListenerTracker`, handles `webglcontextlost`/`webglcontextrestored`, and destroys idempotently across React StrictMode double-mounts (verified over 20 consecutive mount/unmount cycles).
4. **Procedural CC0 Sprites Behind `WorldAssetManifest` ([`packages/world/src/assets/asset-manifest.ts`](../../packages/world/src/assets/asset-manifest.ts), [`packages/world/src/assets/procedural-atlas.ts`](../../packages/world/src/assets/procedural-atlas.ts)):**
   - Generates distinct landmark pixel-art silhouettes, 4-direction walk cycles, terrain tiles, decor, and progress flags programmatically via Canvas2D when Kenney CC0 sprite sheets are not yet placed in `apps/web/public/world-assets/kenney/`.

## Consequences

- Passing Lighthouse Performance (`>= 0.95` on content/home/docs routes; `0.86` measured against `>= 0.80` budget on `/world/`), Accessibility (`100`, 0 axe violations in light/dark/mobile), and zero leaked listeners across 20 mount/unmount cycles without waiting on external binary asset downloads.
- Dropping licensed Kenney CC0 packs into `apps/web/public/world-assets/kenney/` overrides procedural sprites cleanly via `WorldAssetManifest`.
