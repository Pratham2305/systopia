import { PLANNED_TOPICS } from './planned-topics.ts';
import type { AuthoredTopicWorldInput, WorldTopicEntry } from './types.ts';

/**
 * Merges authored MDX topics with the planned topics manifest.
 * - Any authored topic whose `id` matches a planned entry automatically replaces
 *   its placeholder with live metadata and `enterable: true`.
 * - Unauthored planned entries stay as `placeholder: true` ("Coming soon").
 * - Authored topics not in the manifest are also included in their district.
 */
export function buildWorldTopicRegistry(
  authoredTopics: readonly AuthoredTopicWorldInput[],
  plannedTopics = PLANNED_TOPICS,
): WorldTopicEntry[] {
  const authoredById = new Map<string, AuthoredTopicWorldInput>();
  for (const authored of authoredTopics) {
    authoredById.set(authored.id, authored);
  }

  const seenIds = new Set<string>();
  const entries: WorldTopicEntry[] = [];

  for (const planned of plannedTopics) {
    seenIds.add(planned.id);
    const live = authoredById.get(planned.id);
    if (live) {
      entries.push({
        id: live.id,
        title: live.title,
        tldr: live.tldr,
        district: live.district,
        difficulty: live.difficulty,
        tier: live.tier,
        landmark: live.landmark || planned.landmark,
        anchor: live.anchor ?? planned.anchor,
        pos: live.pos,
        href: live.href,
        status: live.status,
        placeholder: false,
        enterable: true,
      });
    } else {
      entries.push({
        id: planned.id,
        title: planned.title,
        tldr: planned.tldr ?? 'Coming soon — planned topic building.',
        district: planned.district,
        difficulty: 1,
        tier: planned.tier,
        landmark: planned.landmark,
        anchor: planned.anchor,
        href: null,
        status: 'planned',
        placeholder: true,
        enterable: false,
      });
    }
  }

  const extraAuthored = authoredTopics
    .filter((t) => !seenIds.has(t.id))
    .sort((a, b) => a.id.localeCompare(b.id));

  for (const live of extraAuthored) {
    entries.push({
      id: live.id,
      title: live.title,
      tldr: live.tldr,
      district: live.district,
      difficulty: live.difficulty,
      tier: live.tier,
      landmark: live.landmark,
      anchor: live.anchor,
      pos: live.pos,
      href: live.href,
      status: live.status,
      placeholder: false,
      enterable: true,
    });
  }

  return entries;
}
