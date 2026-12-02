import { describe, expect, it } from 'vitest';
import { WORLD_DISTRICTS } from './districts.ts';
import {
  generateWorldLayout,
  isDistrictGateReachableFromSpawn,
  isDoorReachableFromGate,
} from './layout.ts';
import { PLANNED_TOPICS } from './planned-topics.ts';
import { buildWorldTopicRegistry } from './registry.ts';
import type { AuthoredTopicWorldInput } from './types.ts';

const SAMPLE_AUTHORED: AuthoredTopicWorldInput[] = [
  {
    id: 'load-balancing',
    title: 'Load Balancing',
    tldr: 'Spread requests across backend servers.',
    district: 'gateway',
    difficulty: 1,
    tier: 'A',
    landmark: 'roundabout',
    href: '/learn/gateway/load-balancing',
    status: 'draft',
  },
  {
    id: 'rate-limiting',
    title: 'Rate Limiting',
    tldr: 'Bound caller requests per interval.',
    district: 'gateway',
    difficulty: 1,
    tier: 'A',
    landmark: 'tollbooth',
    href: '/learn/gateway/rate-limiting',
    status: 'draft',
  },
  {
    id: 'caching-strategies',
    title: 'Caching Strategies',
    tldr: 'Serve repeated reads from fast memory.',
    district: 'speed',
    difficulty: 1,
    tier: 'A',
    landmark: 'cache-shed',
    href: '/learn/speed/caching-strategies',
    status: 'draft',
  },
  {
    id: 'cap-theorem',
    title: 'CAP Theorem',
    tldr: 'Choose consistency or availability under partitions.',
    district: 'consensus',
    difficulty: 2,
    tier: 'A',
    landmark: 'twin-doors',
    href: '/learn/consensus/cap-theorem',
    status: 'draft',
  },
];

describe('world registry and deterministic layout generator', () => {
  it('merges planned topics with authored topics without duplicates', () => {
    const merged = buildWorldTopicRegistry(SAMPLE_AUTHORED);
    const ids = merged.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);

    const lb = merged.find((m) => m.id === 'load-balancing');
    expect(lb?.placeholder).toBe(false);
    expect(lb?.enterable).toBe(true);
    expect(lb?.href).toBe('/learn/gateway/load-balancing');

    const scalability = merged.find((m) => m.id === 'scalability');
    expect(scalability?.placeholder).toBe(true);
    expect(scalability?.enterable).toBe(false);
    expect(scalability?.href).toBeNull();
    expect(scalability?.tldr).toContain('Coming soon');
  });

  it('produces identical layouts for identical inputs (deterministic seed)', () => {
    const topics = buildWorldTopicRegistry(SAMPLE_AUTHORED);
    const first = generateWorldLayout(topics);
    const second = generateWorldLayout(topics);
    expect(first).toEqual(second);
  });

  it('includes all 16 districts with the first three marked fullyBuilt', () => {
    const topics = buildWorldTopicRegistry(SAMPLE_AUTHORED);
    const layout = generateWorldLayout(topics);

    expect(layout.districts).toHaveLength(16);
    expect(WORLD_DISTRICTS.filter((d) => d.fullyBuilt).map((d) => d.id)).toEqual([
      'foundations',
      'gateway',
      'speed',
    ]);
    expect(layout.buildings.length).toBeGreaterThanOrEqual(PLANNED_TOPICS.length);
  });

  it('guarantees zero overlapping building footprints or doors', () => {
    const topics = buildWorldTopicRegistry(SAMPLE_AUTHORED);
    const layout = generateWorldLayout(topics);

    for (let i = 0; i < layout.buildings.length; i++) {
      const a = layout.buildings[i]!;
      expect(layout.collision[a.door.y * layout.width + a.door.x]).toBe(0);

      for (let j = i + 1; j < layout.buildings.length; j++) {
        const b = layout.buildings[j]!;
        const overlaps = !(
          a.rect.x + a.rect.w <= b.rect.x ||
          b.rect.x + b.rect.w <= a.rect.x ||
          a.rect.y + a.rect.h <= b.rect.y ||
          b.rect.y + b.rect.h <= a.rect.y
        );
        expect(overlaps).toBe(false);
        expect(a.door.x === b.door.x && a.door.y === b.door.y).toBe(false);
      }
    }
  });

  it('connects every building door to its district gate via walkable road/plaza tiles, and all gates to spawn', () => {
    const topics = buildWorldTopicRegistry(SAMPLE_AUTHORED);
    const layout = generateWorldLayout(topics);

    for (const b of layout.buildings) {
      expect(isDoorReachableFromGate(layout, b)).toBe(true);
    }

    for (const d of layout.districts) {
      expect(isDistrictGateReachableFromSpawn(layout, d)).toBe(true);
    }
  });
});
