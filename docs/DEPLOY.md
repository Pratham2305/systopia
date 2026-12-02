# Deploying Systopia

Systopia compiles to a 100% static bundle in `apps/web/dist` and deploys without any server-side runtime.

## 1. Cloudflare Pages (Primary — Git Integration)

Connect `Pratham2305/systopia` in **Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git**, then configure:

| Setting                    | Value                 |
| -------------------------- | --------------------- |
| **Production branch**      | `main`                |
| **Root directory**         | `/` (repository root) |
| **Build command**          | `pnpm build`          |
| **Build output directory** | `apps/web/dist`       |

### Environment Variables (Cloudflare Pages → Settings → Variables and Secrets)

Set these for both **Production** and **Preview**:

| Variable       | Value                                                                             | Notes                                                                                           |
| -------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `NODE_VERSION` | `22`                                                                              | Matches `.nvmrc` (`22`) and `package.json` `engines.node` (`>=22.23.4`)                         |
| `SITE_URL`     | `https://systopia.pages.dev` (or your custom domain, e.g. `https://systopia.dev`) | Used by [`astro.config.mjs`](../apps/web/astro.config.mjs) for canonical URLs and sitemap links |

> Security headers for Cloudflare Pages can be configured in Cloudflare Transform Rules or a `_headers` file if custom HTTP headers are needed in addition to the `<meta http-equiv="content-security-policy">` emitted by Astro.

## 2. Cloudflare Pages via GitHub Actions (Optional)

[`deploy-cloudflare.yml`](../.github/workflows/deploy-cloudflare.yml) runs automatically on pushes to `main` and skips cleanly without failing when secrets are unset. To enable it:

1. Add repository **Secrets** (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`) under GitHub **Settings → Secrets and variables → Actions**.
2. Optionally set repository **Variables** `SITE_URL` (defaults to `https://systopia.pages.dev`) and `CLOUDFLARE_PAGES_PROJECT` (defaults to `systopia`).

## 3. GitHub Pages Backup

[`deploy-gh-pages.yml`](../.github/workflows/deploy-gh-pages.yml) is manually triggered (`workflow_dispatch`). If GitHub Pages is not enabled in **Settings → Pages** (Source: **GitHub Actions**), the workflow logs a notice and exits cleanly.
