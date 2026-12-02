import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';

/**
 * Walks `contentRoot` (e.g. `apps/web/src/content/system-design`) and collects
 * route pathnames (both with and without trailing slash) for topics whose
 * frontmatter `status` is not `'published'`.
 *
 * Used by `@astrojs/sitemap` so `draft` and `review` topics stay live and
 * reviewable on the site while being omitted from the search-engine sitemap.
 */
export function collectNonPublishedTopicPaths(contentRoot: string): Set<string> {
  const excluded = new Set<string>();
  if (!existsSync(contentRoot)) {
    return excluded;
  }

  function walk(dir: string): void {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const fullPath = resolve(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
        continue;
      }
      if (entry.name !== 'index.mdx') {
        continue;
      }

      const raw = readFileSync(fullPath, 'utf8');
      const fmMatch = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
      if (!fmMatch?.[1]) {
        continue;
      }

      const fm = parseYaml(fmMatch[1]) as { status?: unknown } | null;
      if (!fm || fm.status === 'published') {
        continue;
      }

      const relDir = relative(contentRoot, dirname(fullPath)).replace(/\\/g, '/');
      if (!relDir) {
        continue;
      }

      const baseRoute = `/learn/${relDir}`;
      excluded.add(baseRoute);
      excluded.add(`${baseRoute}/`);
    }
  }

  walk(contentRoot);
  return excluded;
}
