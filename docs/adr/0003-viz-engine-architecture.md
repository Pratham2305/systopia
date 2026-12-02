# ADR-0003: Visualization Engine Architecture & Tier-A Simulators

- **Status:** Accepted
- **Date:** 2026-12-02
- **Phase:** Phase 2 — Visualization Engine v1 & Flagships

## Context

Phase 2 introduces Systopia's interactive visualization runtime across three workspace packages (`@systopia/viz-core`, `@systopia/viz-components`, `@systopia/viz-react`) and embeds interactive schematics/simulators on topic pages.

## Decisions

1. **Pure ES2023 Simulation Core (`@systopia/viz-core`):**
   - Compiled with `"lib": ["ES2023"]` only (zero DOM, React, or `Math.random()` access).
   - Uses a Mulberry32 PRNG (`createRng`), explicit `VirtualClock`, a min-heap discrete `EventQueue`, a pure `Scene` reducer (`computeSceneRenderState`), and a capped generator trace recorder (`recordTrace`, max 5,000 frames).
   - Shareable URL state (`#s=...`) encodes JSON into base64url using pure ES2023 UTF-8 routines and decodes with strict length limits (2,048 chars) and Zod schema validation falling back to safe defaults on malformed input.
2. **Design-Tokenized SVG Primitives (`@systopia/viz-components`):**
   - Uses crisp vector schematics (`DiagramCanvas`, `DiagramNode`, `DiagramEdge`, `PacketMarker`, `Sparkline`) bound to CSS custom properties so light/dark theme switching is instantaneous and accessible (state never conveyed by color alone; pills use `--paper-elevated` surfaces with semantic borders/text for WCAG AA contrast in both themes).
3. **Accessible React Chrome (`@systopia/viz-react`):**
   - Shared `VizPlayerShell` enforces a single `requestAnimationFrame` loop per active player (capped at `dt <= 50ms`, auto-pausing on `visibilitychange`), `prefers-reduced-motion` support (stepped playback, no auto-start motion), keyboard navigation (`Space`, `←`, `→`, `R`), live narration (`aria-live="polite"`), text transcript mode, and collapsible `"What this model simplifies"` disclosures.
   - Sampled packet cap (`<= 48` visual packets) keeps frame budgets below 16ms while accounting for every simulated request in metrics and percentiles.

## Consequences

- Simulation models (`LoadBalancerSim`, `CacheSim`, `RateLimiterSim`) and scene reducers are unit- and property-tested (`fast-check`) in Node without a browser.
- Tailwind v4 `@source` directives in `apps/web/src/styles/global.css` scan `../../packages/viz-{components,react}/src` so utility classes inside workspace packages are bundled into the static site CSS.
