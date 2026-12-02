import { fileURLToPath } from 'node:url';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'astro/config';
import { collectNonPublishedTopicPaths } from './src/lib/non-published-paths.ts';

const contentRoot = fileURLToPath(new URL('./src/content/system-design', import.meta.url));
const nonPublishedPaths = collectNonPublishedTopicPaths(contentRoot);

export default defineConfig({
  output: 'static',
  site: process.env.SITE_URL ?? 'https://systopia.pages.dev',
  integrations: [
    react(),
    mdx(),
    sitemap({
      filter: (page) => {
        const pathname = new URL(page).pathname;
        return !nonPublishedPaths.has(pathname) && pathname !== '/world' && pathname !== '/world/';
      },
    }),
  ],
  build: {
    inlineStylesheets: 'always',
  },
  security: {
    csp: {
      directives: [
        "default-src 'self'",
        "img-src 'self' data:",
        "font-src 'self' data:",
        "connect-src 'self'",
        "object-src 'none'",
        "base-uri 'self'",
      ],
      styleDirective: {
        resources: [
          { resource: "'self'", kind: 'element' },
          { resource: "'unsafe-inline'", kind: 'attribute' },
        ],
      },
      scriptDirective: {
        resources: ["'self'"],
      },
    },
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
