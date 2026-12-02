import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { collectNonPublishedTopicPaths } from './non-published-paths.ts';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('collectNonPublishedTopicPaths', () => {
  it('excludes draft and review topics from the sitemap while keeping published ones', () => {
    const root = mkdtempSync(join(tmpdir(), 'systopia-sitemap-'));
    tempDirs.push(root);

    mkdirSync(join(root, 'gateway', 'load-balancing'), { recursive: true });
    writeFileSync(
      join(root, 'gateway', 'load-balancing', 'index.mdx'),
      '---\nid: load-balancing\nstatus: draft\n---\n',
    );

    mkdirSync(join(root, 'speed', 'caching-strategies'), { recursive: true });
    writeFileSync(
      join(root, 'speed', 'caching-strategies', 'index.mdx'),
      '---\nid: caching-strategies\nstatus: review\n---\n',
    );

    mkdirSync(join(root, 'consensus', 'cap-theorem'), { recursive: true });
    writeFileSync(
      join(root, 'consensus', 'cap-theorem', 'index.mdx'),
      '---\nid: cap-theorem\nstatus: published\n---\n',
    );

    const excluded = collectNonPublishedTopicPaths(root);
    expect(excluded.has('/learn/gateway/load-balancing')).toBe(true);
    expect(excluded.has('/learn/gateway/load-balancing/')).toBe(true);
    expect(excluded.has('/learn/speed/caching-strategies')).toBe(true);
    expect(excluded.has('/learn/speed/caching-strategies/')).toBe(true);
    expect(excluded.has('/learn/consensus/cap-theorem')).toBe(false);
    expect(excluded.has('/learn/consensus/cap-theorem/')).toBe(false);
  });
});
