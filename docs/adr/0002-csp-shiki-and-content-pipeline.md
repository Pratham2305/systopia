# ADR-0002: Shiki with Strict CSP, Content Schemas, and Local Persistence

- **Status:** Accepted
- **Date:** 2026-12-02
- **Phase:** Phase 1 — Content Pipeline & Topic Template

## Context

Phase 1 introduces MDX topic pages, syntax-highlighted code blocks, YAML-authored quizzes, a build-time content validator, and client-side progress persistence across Astro islands.

## Decisions

1. **Shiki + Astro Strict CSP (`style-src-attr 'unsafe-inline'`):**
   - Keep Astro's default **Shiki** build-time syntax highlighter (zero runtime JS) alongside Astro's `security.csp` SHA-256 hash generation for `script-src` and `style-src-elem`.
   - Allow `{ resource: "'unsafe-inline'", kind: 'attribute' }` (`style-src-attr 'unsafe-inline'`) so Shiki token `style="..."` attributes and inline SVG/swatch style attributes render cleanly without relaxing `script-src` or `style-src-elem`.
2. **Content Collections & Shared Zod Schema:**
   - Author topics under `apps/web/src/content/system-design/<district>/<slug>/index.mdx` with sibling `quiz.yaml` (parsed via `yaml@2.9.1`, ISC).
   - Validate schemas at both Astro build time (`src/content.config.ts`) and workspace pre-build (`tools/validate-content.ts`) including cross-reference checks (`prerequisites`, `related`, unique `id`, matching `district`, valid source URLs, and ≥3 quiz items).
3. **Client Progress Store (`nanostores` + `idb-keyval`):**
   - Use `nanostores@1.5.5` (MIT) + `@nanostores/react@2.0.1` (MIT) so separate Astro islands share reactive topic progress (`unseen | visited | learned`, `quizBest`, `bookmarked`).
   - Persist via `idb-keyval@6.3.0` (Apache-2.0) to IndexedDB with a `try/catch` in-memory fallback when storage is unavailable (private browsing) and cross-tab sync via `BroadcastChannel`.

## Consequences

- Invalid frontmatter, broken topic cross-references, or missing/malformed `quiz.yaml` files fail `pnpm validate:content` and `pnpm build`.
- `apps/web/public/robots.txt` and `astro.config.mjs` continue enforcing `script-src 'self' 'sha256-...'` without `'unsafe-inline'`.
