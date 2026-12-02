import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  type AuthoredTopicWorldInput,
  buildWorldTopicRegistry,
  generateWorldLayout,
  type WorldLayout,
  type WorldTopicEntry,
} from '../packages/world/src/data.ts';
import { validateContentTree } from './validate-content.ts';

export interface BuiltWorldArtifact {
  schema: 1;
  topics: WorldTopicEntry[];
  layout: WorldLayout;
}

export function buildWorldArtifactFromDisk(contentRoot: string): BuiltWorldArtifact {
  const result = validateContentTree(contentRoot);
  if (result.errors.length > 0) {
    throw new Error(`Cannot build world registry:\n${result.errors.join('\n')}`);
  }

  const authored: AuthoredTopicWorldInput[] = result.topics.map((t) => ({
    id: t.frontmatter.id,
    title: t.frontmatter.title,
    tldr: t.frontmatter.tldr,
    district: t.frontmatter.district,
    difficulty: t.frontmatter.difficulty,
    tier: t.frontmatter.tier,
    landmark: t.frontmatter.world.building,
    anchor: t.frontmatter.world.anchor,
    pos: t.frontmatter.world.pos,
    href: `/learn/${t.dirDistrict}/${t.slug}`,
    status: t.frontmatter.status,
  }));

  const topics = buildWorldTopicRegistry(authored);
  const layout = generateWorldLayout(topics);

  return {
    schema: 1,
    topics,
    layout,
  };
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const rootDir = resolve(__dirname, '..');
  const contentRoot = resolve(rootDir, 'apps/web/src/content/system-design');
  const outPath = process.argv[2]
    ? resolve(rootDir, process.argv[2])
    : resolve(rootDir, 'apps/web/.generated/world-registry.json');

  const artifact = buildWorldArtifactFromDisk(contentRoot);
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, `${JSON.stringify(artifact)}\n`, 'utf8');

  const liveCount = artifact.topics.filter((t) => !t.placeholder).length;
  console.log(
    `Built world registry (${artifact.topics.length} buildings: ${liveCount} live, ${artifact.topics.length - liveCount} planned) -> ${outPath}`,
  );
}
