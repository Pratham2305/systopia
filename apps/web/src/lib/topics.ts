import { type CollectionEntry, getCollection } from 'astro:content';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse as parseYaml } from 'yaml';
import { type QuizFile, QuizFileSchema } from './content-schema.ts';
import { DISTRICTS, type DistrictId } from './districts.ts';

export type SystemDesignEntry = CollectionEntry<'systemDesign'>;

export interface TopicSummary {
  id: string;
  slug: string;
  district: DistrictId;
  districtName: string;
  accentVar: string;
  title: string;
  tldr: string;
  difficulty: 1 | 2 | 3;
  readMinutes: number;
  interviewFrequency: 'common' | 'occasional' | 'niche';
  tier: 'A' | 'B' | 'C';
  tags: string[];
  status: 'draft' | 'review' | 'published';
  href: string;
}

export function getTopicSlug(entry: SystemDesignEntry): string {
  // entry.id from glob loader is e.g. "gateway/load-balancing/index" or "gateway/load-balancing"
  const parts = entry.id.replace(/\/index(\.mdx)?$/, '').split('/');
  return parts[parts.length - 1] ?? entry.data.id;
}

export function getTopicHref(entry: SystemDesignEntry): string {
  return `/learn/${entry.data.district}/${getTopicSlug(entry)}`;
}

export function toTopicSummary(entry: SystemDesignEntry): TopicSummary {
  const district = DISTRICTS[entry.data.district];
  return {
    id: entry.data.id,
    slug: getTopicSlug(entry),
    district: entry.data.district,
    districtName: district.name,
    accentVar: district.accentVar,
    title: entry.data.title,
    tldr: entry.data.tldr,
    difficulty: entry.data.difficulty,
    readMinutes: entry.data.readMinutes,
    interviewFrequency: entry.data.interviewFrequency,
    tier: entry.data.tier,
    tags: entry.data.tags,
    status: entry.data.status,
    href: getTopicHref(entry),
  };
}

export function loadTopicQuiz(entry: SystemDesignEntry): QuizFile {
  const slug = getTopicSlug(entry);
  const candidates = [
    resolve(process.cwd(), 'src/content/system-design', entry.data.district, slug, 'quiz.yaml'),
    resolve(
      process.cwd(),
      'apps/web/src/content/system-design',
      entry.data.district,
      slug,
      'quiz.yaml',
    ),
  ];
  const quizPath = candidates.find((p) => existsSync(p));
  if (!quizPath) {
    throw new Error(`Missing quiz.yaml for topic ${entry.data.district}/${slug}`);
  }
  const parsed = parseYaml(readFileSync(quizPath, 'utf8'));
  return QuizFileSchema.parse(parsed);
}

export async function getAllTopics(): Promise<SystemDesignEntry[]> {
  const entries = await getCollection('systemDesign');
  return entries.sort((a, b) => a.data.title.localeCompare(b.data.title));
}
