import {
  type AuthoredTopicWorldInput,
  buildWorldTopicRegistry,
  generateWorldLayout,
  type WorldLayout,
  type WorldTopicEntry,
} from '@systopia/world/data';
import { getAllTopics, getTopicHref } from './topics.ts';

export interface WebWorldData {
  schema: 1;
  topics: WorldTopicEntry[];
  layout: WorldLayout;
}

export async function getWorldRegistryData(): Promise<WebWorldData> {
  const entries = await getAllTopics();
  const authored: AuthoredTopicWorldInput[] = entries.map((entry) => ({
    id: entry.data.id,
    title: entry.data.title,
    tldr: entry.data.tldr,
    district: entry.data.district,
    difficulty: entry.data.difficulty,
    tier: entry.data.tier,
    landmark: entry.data.world.building,
    anchor: entry.data.world.anchor,
    pos: entry.data.world.pos,
    href: getTopicHref(entry),
    status: entry.data.status,
  }));

  const topics = buildWorldTopicRegistry(authored);
  const layout = generateWorldLayout(topics);

  return {
    schema: 1,
    topics,
    layout,
  };
}
