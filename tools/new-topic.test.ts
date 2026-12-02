import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scaffoldTopic } from './new-topic.ts';
import { validateContentTree } from './validate-content.ts';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('new-topic CLI scaffolding', () => {
  it('scaffolds a valid topic directory that passes validateContentTree', () => {
    const root = mkdtempSync(join(tmpdir(), 'systopia-new-topic-'));
    tempDirs.push(root);

    scaffoldTopic({
      contentRoot: root,
      district: 'gateway',
      slug: 'rate-limiting',
      title: 'Rate Limiting',
      tldr: 'Protect downstream services from overload by capping request rates per client or route.',
      building: 'toll-booth',
    });

    const validation = validateContentTree(root);
    expect(validation.errors).toEqual([]);
    expect(validation.topics).toHaveLength(1);
    expect(validation.topics[0]?.frontmatter.status).toBe('draft');
  });
});
