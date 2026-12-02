# ADR-0005: Zero-CLS Webfonts & Critical Rendering Path Optimization

- **Status:** Accepted
- **Date:** 2026-12-02
- **Phase:** CI Stabilization (Lighthouse Performance & CLS)

## Context

Under Lighthouse CI mobile 4G throttling (`1.6 Mbps`, `150ms RTT`), static content routes (`/about/` and `/credits/`) failed the `>= 0.95` Performance threshold (`0.94` and `0.92`) with:

1. **Font-swap Layout Shifts (`CLS = 0.133` on `/about/`, `0.161` on `/credits/`):** Default Fontsource `@fontsource/*` stylesheets declare `font-display: swap`. On slower connections, late-loading variable webfonts swapped in after First Contentful Paint and reflowed prose paragraphs and attribution tables.
2. **Render-blocking `<head>` assets & early bandwidth contention:**
   - External `/theme-init.js` and `BaseLayout.css` (~6.7 KB) added sequential render-blocking round trips (~450ms total simulated delay) before first paint.
   - Preloading all four Latin WOFF2 files (~139 KB total) or eagerly hydrating the header `CommandPalette` (`client:load`, ~75 KB React/island bundle) competed with first-paint and hero-island hydration on simulated 4G (`LCP` up to `3.0s`).

## Decisions

1. **`font-display: optional` Self-Hosted Font Declarations ([`fonts.css`](../../apps/web/src/styles/fonts.css)):**
   - Replaced `@fontsource*` CSS imports (`font-display: swap`) with explicit `@font-face` rules pointing to the local Fontsource WOFF2 assets using `font-display: optional`, without `<link rel="preload">` tags.
   - Eliminates late font-swap reflow (`CLS = 0` across all routes) while still rendering self-hosted fonts when already cached or loaded within the browser's 100ms block window.
2. **Inline Stylesheets & Theme Initializer under Strict CSP ([`astro.config.mjs`](../../apps/web/astro.config.mjs), [`BaseLayout.astro`](../../apps/web/src/layouts/BaseLayout.astro)):**
   - Set `build.inlineStylesheets: 'always'` so the ~6.7 KB global CSS is inlined into HTML rather than triggering a blocking stylesheet round trip.
   - Inlined the theme bootstrap script directly in `<head>` and removed `apps/web/public/theme-init.js`, eliminating the 300ms blocking script request.
   - Astro's built-in `security.csp` automatically generates `'sha256-...'` hashes for both `script-src` and `style-src-elem`, keeping `unsafe-inline` disallowed outside `style-src-attr` (per ADR-0002).
3. **Defer `CommandPalette` Hydration to `client:idle`:**
   - Changed `<CommandPalette client:load />` to `<CommandPalette client:idle />` in [`BaseLayout.astro`](../../apps/web/src/layouts/BaseLayout.astro) so static pages avoid eager React hydration on the critical path while still exposing `data-hydrated="true"` once ready.

## Consequences

- Lighthouse CI scores reach `Performance >= 0.99–1.00`, `CLS = 0`, and `0` render-blocking resources across all 6 audited routes (`/`, `/about/`, `/credits/`, and the 3 flagship topic routes).
- E2E interactions with `CommandPalette` continue using `waitForHydrated` per ADR-0004.
