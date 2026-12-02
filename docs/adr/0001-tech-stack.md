# ADR-0001: Core Technology Stack & Monorepo Foundation

- **Status:** Accepted
- **Date:** 2026-12-02
- **Phase:** Phase 0 — Foundation & Tooling

## Context

Systopia is a static-first, open-source learning hub for System Design and Algorithms featuring both an accessible editorial knowledge base and an interactive 2D walkable world + deterministic visualization engine. All runtime code must run strictly client-side with zero backend, zero runtime LLM/AI calls, and only free, permissively licensed dependencies and self-hosted assets.

## Decisions

| Concern                    | Choice                                                                               | Exact Version       | License                         |
| -------------------------- | ------------------------------------------------------------------------------------ | ------------------- | ------------------------------- |
| Package manager & monorepo | `pnpm` workspaces                                                                    | `12.25.1`           | MIT                             |
| Language                   | `TypeScript` (strict)                                                                | `6.0.3`             | Apache-2.0                      |
| Site framework             | `Astro` (`output: "static"`)                                                         | `7.4.14`            | MIT                             |
| Interactive UI islands     | `React` + `@astrojs/react`                                                           | `19.3.1` / `7.1.9`  | MIT                             |
| Content format             | `MDX` (`@astrojs/mdx`) + `Zod`                                                       | `8.1.6` / `4.6.7`   | MIT                             |
| Styling                    | `Tailwind CSS` (`@tailwindcss/vite`) + CSS custom properties                         | `4.3.5`             | MIT                             |
| Self-hosted fonts          | Fontsource (`bricolage-grotesque`, `source-serif-4`, `jetbrains-mono`, `silkscreen`) | `5.3.0`–`5.3.1`     | OFL-1.1                         |
| Icons                      | `lucide-react`                                                                       | `1.86.0`            | ISC                             |
| Lint & format              | `@biomejs/biome`                                                                     | `2.6.9`             | MIT OR Apache-2.0               |
| Unit & property tests      | `Vitest` + `fast-check`                                                              | `5.1.2` / `4.11.0`  | MIT                             |
| E2E & accessibility tests  | `@playwright/test` + `@axe-core/playwright`                                          | `1.65.2` / `4.14.1` | Apache-2.0 / MPL-2.0 (dev-only) |
| Perf & a11y budgets        | `@lhci/cli` (Lighthouse CI)                                                          | `0.16.1`            | Apache-2.0                      |
| Primary hosting            | Cloudflare Pages (GitHub Pages backup workflow)                                      | —                   | Free tier                       |

## Rationale & Notes

1. **Astro + React islands over Next.js static export:** Content-heavy pages ship zero JavaScript by default; interactive simulations hydrate via `client:load` / `client:visible`; Phaser (Phase 3) will isolate in a `client:only` island.
2. **TypeScript `~6.0.3` instead of `7.0.2`:** At build time, `typescript@7.0.2` is published, but `@astrojs/check@0.9.12` declares peer dependency `^5.0.0 || ^6.0.0` via `@astrojs/language-server`. Pinning `~6.0.3` keeps `astro check` and IDE diagnostics fully functional.
3. **Astro built-in strict CSP (`security.csp`):** Emits per-page SHA-256 hashes for Astro-bootstrapped inline island scripts so `script-src` stays strict without `'unsafe-inline'`.
4. **Pure `viz-core` package:** `@systopia/viz-core` forbids DOM/React imports (`lib: ["ES2023"]`) so simulation state, seeded PRNG (`mulberry32`), and virtual clock logic remain 100% deterministic and unit-testable in Node/Vitest.
5. **Licensing hygiene:** All runtime dependencies and self-hosted fonts are MIT, ISC, Apache-2.0, or OFL-1.1. `@axe-core/playwright` (`MPL-2.0`) is strictly a dev/CI testing dependency and is never bundled into `dist/`.

## Consequences

- Contributors can run the full workspace locally with `pnpm i && pnpm dev`.
- All future non-trivial dependencies (e.g. Phaser 3, EasyStar.js, Pagefind, XState, idb-keyval) will be added in their respective phases with license + bundle-size justification.
