import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseYaml } from 'yaml';
import {
  QuizFileSchema,
  type TopicFrontmatter,
  TopicFrontmatterSchema,
} from '../apps/web/src/lib/content-schema.ts';

export interface DiscoveredTopic {
  dirDistrict: string;
  slug: string;
  mdxPath: string;
  quizPath: string;
  frontmatter: TopicFrontmatter;
  body: string;
}

export interface ValidationResult {
  topics: DiscoveredTopic[];
  errors: string[];
}

export function splitFrontmatter(raw: string): { yamlText: string; body: string } | null {
  const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!match) return null;
  return {
    yamlText: match[1] ?? '',
    body: match[2] ?? '',
  };
}

export function validateContentTree(contentRoot: string): ValidationResult {
  const errors: string[] = [];
  const topics: DiscoveredTopic[] = [];

  if (!existsSync(contentRoot)) {
    return { topics, errors: [`Content root does not exist: ${contentRoot}`] };
  }

  const districtDirs = readdirSync(contentRoot).filter((entry) =>
    statSync(join(contentRoot, entry)).isDirectory(),
  );

  for (const dirDistrict of districtDirs) {
    const districtPath = join(contentRoot, dirDistrict);
    const topicSlugs = readdirSync(districtPath).filter((entry) =>
      statSync(join(districtPath, entry)).isDirectory(),
    );

    for (const slug of topicSlugs) {
      const topicDir = join(districtPath, slug);
      const mdxPath = join(topicDir, 'index.mdx');
      const quizPath = join(topicDir, 'quiz.yaml');

      if (!existsSync(mdxPath)) {
        errors.push(`[${dirDistrict}/${slug}] Missing index.mdx`);
        continue;
      }

      const rawMdx = readFileSync(mdxPath, 'utf8');
      const parts = splitFrontmatter(rawMdx);
      if (!parts) {
        errors.push(`[${dirDistrict}/${slug}] Missing or malformed YAML frontmatter in index.mdx`);
        continue;
      }

      let rawFrontmatter: unknown;
      try {
        rawFrontmatter = parseYaml(parts.yamlText);
      } catch (err) {
        errors.push(
          `[${dirDistrict}/${slug}] Invalid YAML frontmatter: ${err instanceof Error ? err.message : String(err)}`,
        );
        continue;
      }

      const parsedFm = TopicFrontmatterSchema.safeParse(rawFrontmatter);
      if (!parsedFm.success) {
        for (const issue of parsedFm.error.issues) {
          errors.push(
            `[${dirDistrict}/${slug}] Frontmatter error at ${issue.path.join('.') || '<root>'}: ${issue.message}`,
          );
        }
        continue;
      }

      const fm = parsedFm.data;
      if (fm.district !== dirDistrict) {
        errors.push(
          `[${dirDistrict}/${slug}] Frontmatter district "${fm.district}" does not match folder "${dirDistrict}"`,
        );
      }

      if (!/^##\s+The problem\b/im.test(parts.body)) {
        errors.push(
          `[${dirDistrict}/${slug}] Missing required "## The problem" section in MDX body`,
        );
      }
      if (!/^##\s+How it works\b/im.test(parts.body)) {
        errors.push(
          `[${dirDistrict}/${slug}] Missing required "## How it works" section in MDX body`,
        );
      }

      if (!existsSync(quizPath)) {
        errors.push(`[${dirDistrict}/${slug}] Missing quiz.yaml`);
      } else {
        try {
          const rawQuiz = parseYaml(readFileSync(quizPath, 'utf8'));
          const parsedQuiz = QuizFileSchema.safeParse(rawQuiz);
          if (!parsedQuiz.success) {
            for (const issue of parsedQuiz.error.issues) {
              errors.push(
                `[${dirDistrict}/${slug}] quiz.yaml error at ${issue.path.join('.') || '<root>'}: ${issue.message}`,
              );
            }
          }
        } catch (err) {
          errors.push(
            `[${dirDistrict}/${slug}] Invalid YAML in quiz.yaml: ${err instanceof Error ? err.message : String(err)}`,
          );
        }
      }

      topics.push({
        dirDistrict,
        slug,
        mdxPath,
        quizPath,
        frontmatter: fm,
        body: parts.body,
      });
    }
  }

  // Cross-reference validation
  const byId = new Map<string, DiscoveredTopic>();
  for (const topic of topics) {
    if (byId.has(topic.frontmatter.id)) {
      errors.push(`Duplicate topic id "${topic.frontmatter.id}" in ${topic.mdxPath}`);
    } else {
      byId.set(topic.frontmatter.id, topic);
    }
  }

  for (const topic of topics) {
    const id = topic.frontmatter.id;
    for (const prereq of topic.frontmatter.prerequisites) {
      if (prereq === id) {
        errors.push(`[${id}] Topic cannot list itself as a prerequisite`);
      } else if (!byId.has(prereq)) {
        errors.push(`[${id}] Unknown prerequisite topic id "${prereq}"`);
      }
    }

    for (const rel of topic.frontmatter.related) {
      if (rel === id) {
        errors.push(`[${id}] Topic cannot list itself in related`);
      } else if (!byId.has(rel)) {
        errors.push(`[${id}] Unknown related topic id "${rel}"`);
      }
    }

    if (topic.frontmatter.world.anchor && !byId.has(topic.frontmatter.world.anchor)) {
      errors.push(`[${id}] Unknown world.anchor topic id "${topic.frontmatter.world.anchor}"`);
    }
  }

  // Cycle detection on prerequisites graph
  const visiting = new Set<string>();
  const visited = new Set<string>();

  function visit(id: string) {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      errors.push(`Prerequisite cycle detected involving "${id}"`);
      return;
    }
    visiting.add(id);
    const topic = byId.get(id);
    if (topic) {
      for (const prereq of topic.frontmatter.prerequisites) {
        if (byId.has(prereq)) {
          visit(prereq);
        }
      }
    }
    visiting.delete(id);
    visited.add(id);
  }

  for (const id of byId.keys()) {
    visit(id);
  }

  return { topics, errors };
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const contentRoot = resolve(__dirname, '../apps/web/src/content/system-design');
  const result = validateContentTree(contentRoot);

  if (result.errors.length > 0) {
    console.error(`Content validation failed with ${result.errors.length} error(s):`);
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(`Validated ${result.topics.length} System Design topic(s) cleanly.`);
}
