# Systopia

> _A walkable world where System Design and Algorithms live in buildings you can enter._

Systopia is an open-source, static-first interview revision hub. Every System Design and Algorithm concept lives in a themed district on a 2D overworld map (with an accessible field-notebook index alongside it) and opens an interactive, deterministic lesson.

## Principles

- **Deterministic simulations:** Seeded PRNG (`mulberry32`) + virtual clock. Zero runtime AI or external APIs.
- **Static-first:** No backend, no accounts, no tracking cookies. Progress lives locally in the browser.
- **Accessible by design:** Full keyboard navigation, `prefers-reduced-motion` support, responsive down to 360px, and a complete list-view alternative (`/learn`).

## Repository Layout

```text
apps/web/                Astro static site + React islands
packages/
  viz-core/              Framework-agnostic simulation clock, PRNG, scene/trace core
  viz-react/             React visualization bindings (Phase 2)
  viz-components/        SVG diagram components (Phase 2)
  world/                 Phaser 3 overworld & layout generator (Phase 3)
  algos/                 Generator-based algorithm traces (Phase 4)
  srs/                   SM-2 spaced repetition scheduler (Phase 5)
tools/                   Build & content tooling (credits generator, validators)
docs/adr/                Architecture Decision Records
e2e/                     Playwright + axe-core end-to-end tests
```

## Quickstart

Prerequisites: **Node.js >= 22.23.4** and **pnpm >= 10**.

```bash
pnpm install
pnpm dev
```

Useful scripts:

- `pnpm typecheck` — Run `tsc --noEmit` and `astro check` across all workspaces
- `pnpm lint` — Run Biome lint and formatting checks
- `pnpm test` — Run Vitest unit tests
- `pnpm build` — Build packages and generate static Astro site in `apps/web/dist`
- `pnpm test:e2e` — Run Playwright + `@axe-core/playwright` accessibility & E2E tests against the built preview server
- `pnpm credits:gen` — Regenerate `CREDITS.md` from `credits.json`

## Deployment (Cloudflare Pages)

- **Build command:** `pnpm build`
- **Build output directory:** `apps/web/dist`
- **GitHub Actions workflows:** `.github/workflows/ci.yml`, `.github/workflows/deploy-cloudflare.yml` (requires `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` repository secrets), and `.github/workflows/deploy-gh-pages.yml` as a backup static deploy.

## Licensing

- **Code:** [MIT License](./LICENSE)
- **Content:** [CC BY-SA 4.0](./LICENSE-CONTENT)
- **Third-party assets & fonts:** [CREDITS.md](./CREDITS.md)
