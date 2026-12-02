# ADR-0004: Island Hydration Readiness, Client Directives & Instant Theme Switching

- **Status:** Accepted
- **Date:** 2026-12-02
- **Phase:** CI Stabilization (Phase 0–2 E2E & Hydration Hardening)

## Context

Running the Playwright end-to-end suite in CI (under slower shared-runner CPUs and repeated runs) exposed three classes of timing races between Astro's SSR HTML and React island hydration/transitions:

1. **Pre-hydration interactive controls (`client:visible` / `client:idle` races):** SSR HTML rendered enabled `<button>`/`<select>` elements before React attached event listeners. Clicking immediately on slower runners dropped clicks or missed shared `#s=` hash decoding on initial load.
2. **`prefers-reduced-motion` initialization:** Initializing `usePrefersReducedMotion()` with `useState(false)` and updating only inside `useEffect` caused reduced-motion users to mount first without the stepped-mode indicator and required an asynchronous effect turn before `reducedMotion` reflected `(prefers-reduced-motion: reduce)`.
3. **Theme-toggle color interpolation:** Elements using Tailwind `transition-colors` / `transition` interpolated foreground and background colors over 150ms after toggling `data-theme="dark"`, allowing accessibility contrast checks (axe-core) to sample mid-transition intermediate shades (such as `#727c85` on `#838b92`).
4. **IndexedDB persistence vs immediate navigation:** In `progress.ts`, `$progressMap` updated synchronously before `idb-keyval`'s asynchronous `set()` finished committing, allowing immediate `page.reload()` calls to abort uncommitted writes.

## Decisions

1. **Explicit Hydration-Ready Signal (`data-hydrated="true"`):**
   - `@systopia/viz-react` exports `useHydrated()` and sets `data-hydrated="true"` / `aria-busy="false"` on `VizPlayerShell` once mounted, disabling transport and simulator controls (`disabled={!hydrated}`) with `Loading interactive controls…` in `<output>` (zero layout shift) until React listeners are active.
   - `RequestFlowDemo`, `Quiz`, `TopicFooterActions`, `TopicStatusChip`, and `CommandPalette` expose `data-hydrated="true"` and disable pre-hydration controls in the same way.
   - `progress.ts` serializes IndexedDB writes via `enqueueMutation`, and `Quiz` / `TopicFooterActions` expose `data-saving="true|false"` so callers and tests can wait for persistence completion before reload/navigation.

2. **Hero vs Secondary Hydration Directives (`client:load` vs `client:visible`):**
   - Primary above-the-fold simulators on flagship topic pages (`LoadBalancerViz`, `RateLimiterViz`, `CacheAsideSceneViz`) use `client:load` so they hydrate immediately without waiting for an IntersectionObserver callback.
   - Secondary below-the-fold simulators (`CacheSimViz`) remain `client:visible` to keep initial main-thread hydration light while relying on scroll + `data-hydrated="true"` readiness checks.

3. **Hydration-Safe `usePrefersReducedMotion` (`useSyncExternalStore`):**
   - `usePrefersReducedMotion()` uses React's `useSyncExternalStore` with `getServerSnapshot = () => false` and synchronous `window.matchMedia('(prefers-reduced-motion: reduce)').matches` in `getSnapshot`.
   - SSR HTML and the initial client hydration pass match cleanly (zero React hydration mismatch warnings), and React synchronously applies `reducedMotion = true` during mount commit before paint so auto-play never starts under `prefers-reduced-motion: reduce`.

4. **Snap Theme Transitions (`html.theme-switching`):**
   - On `#theme-toggle` click, `ThemeToggle.astro` temporarily adds `theme-switching` to `<html>`, flips `data-theme`, flushes computed styles via `getComputedStyle`, and removes `theme-switching` after two `requestAnimationFrame` ticks.
   - `global.css` sets `transition: none !important; animation: none !important;` under `html.theme-switching`, eliminating mid-interpolation contrast violations while preserving normal hover transitions afterwards.

5. **Production Static Preview in E2E (`playwright.config.ts`):**
   - Playwright always tests against `apps/web/dist/` using `astro preview --ignore-lock --host 127.0.0.1 --port 4321`.

## Consequences

- E2E helpers (`e2e/helpers.ts`: `waitForViz`, `waitForHydrated`, `waitForSaved`, `toggleTheme`, `runAxe`) synchronize on explicit DOM signals (`data-hydrated="true"`, `data-saving="false"`, `data-theme`, `document.getAnimations().length === 0`) rather than arbitrary sleeps or inflated retries.
- Topic page Lighthouse performance remains verified (`>= 0.95`) with hero simulators using `client:load`.
