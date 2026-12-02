import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildWorldArtifactFromDisk } from './build-registry.ts';

describe('build-registry CLI helper', () => {
  it('merges authored content over planned topics and lays out all 16 districts deterministically', () => {
    const contentRoot = resolve(process.cwd(), 'apps/web/src/content/system-design');
    const a = buildWorldArtifactFromDisk(contentRoot);
    const b = buildWorldArtifactFromDisk(contentRoot);

    expect(a).toEqual(b);
    expect(a.layout.districts).toHaveLength(16);

    const lb = a.layout.buildings.find((item) => item.id === 'load-balancing');
    expect(lb).toBeDefined();
    expect(lb?.placeholder).toBe(false);
    expect(lb?.enterable).toBe(true);
    expect(lb?.href).toBe('/learn/gateway/load-balancing');

    const planned = a.layout.buildings.find((item) => item.placeholder);
    expect(planned).toBeDefined();
    expect(planned?.enterable).toBe(false);
    expect(planned?.href).toBeNull();
  });
});
