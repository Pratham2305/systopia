import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import { KEBAB_CASE_RE } from '../apps/web/src/lib/content-schema.ts';
import { DISTRICT_IDS, type DistrictId } from '../apps/web/src/lib/districts.ts';

function parseArgs(argv: string[]): Record<string, string> {
  const parsed: Record<string, string> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg?.startsWith('--')) continue;
    const key = arg.slice(2);
    const next = argv[i + 1];
    if (next && !next.startsWith('--')) {
      parsed[key] = next;
      i += 1;
    } else {
      parsed[key] = 'true';
    }
  }
  return parsed;
}

function titleFromSlug(slug: string): string {
  return slug
    .split('-')
    .map((part) => (part[0] ? part[0].toUpperCase() + part.slice(1) : part))
    .join(' ');
}

async function promptMissingValues(initial: Record<string, string>) {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  try {
    let district = initial.district ?? '';
    while (!DISTRICT_IDS.includes(district as DistrictId)) {
      console.log(`Available districts: ${DISTRICT_IDS.join(', ')}`);
      district = (await rl.question('District id: ')).trim().toLowerCase();
    }

    let slug = initial.slug ?? '';
    while (!KEBAB_CASE_RE.test(slug)) {
      slug = (await rl.question('Topic slug/id (kebab-case, e.g. rate-limiting): '))
        .trim()
        .toLowerCase();
    }

    const defaultTitle = titleFromSlug(slug);
    const title =
      initial.title || (await rl.question(`Title [${defaultTitle}]: `)).trim() || defaultTitle;

    const tldr =
      initial.tldr ||
      (
        await rl.question(
          'One-line TL;DR (10–180 chars) [Describe what this solves and its primary trade-off.]: ',
        )
      ).trim() ||
      'Describe what problem this solves and the primary trade-off involved.';

    const building =
      initial.building ||
      (await rl.question('World building sprite key [house]: ')).trim() ||
      'house';

    return { district: district as DistrictId, slug, title, tldr, building };
  } finally {
    rl.close();
  }
}

export function scaffoldTopic(params: {
  contentRoot: string;
  district: DistrictId;
  slug: string;
  title: string;
  tldr: string;
  building: string;
}) {
  const { contentRoot, district, slug, title, tldr, building } = params;
  const topicDir = resolve(contentRoot, district, slug);
  if (existsSync(topicDir)) {
    throw new Error(`Topic directory already exists: ${topicDir}`);
  }
  mkdirSync(topicDir, { recursive: true });

  const mdxContent = `---
id: ${slug}
title: ${JSON.stringify(title)}
district: ${district}
tldr: ${JSON.stringify(tldr)}
difficulty: 1
readMinutes: 5
interviewFrequency: common
tier: C
tags: [${district}]
prerequisites: []
related: []
world:
  building: ${building}
interview:
  thirtySecond: ${JSON.stringify(`${title} solves ... Use it when ... Avoid it when ...`)}
  followUps:
    - q: "What are the main trade-offs of ${title}?"
      hint: "Mention latency, operational complexity, and failure modes."
    - q: "When would you choose an alternative instead?"
      hint: "Give concrete traffic or consistency criteria."
whenToUse:
  - "Workload meets criterion A"
  - "You need property B"
whenNotToUse:
  - "Simpler setup suffices without the extra hop"
  - "Constraint C makes this approach counterproductive"
tradeoffs:
  - "Adds operational or latency overhead in exchange for ..."
  - "Fails in scenario X unless mitigated by ..."
sources:
  - title: "Designing Data-Intensive Applications (reference to verify)"
    url: "https://dataintensive.net/"
status: draft
---

## The problem

Describe the concrete bottleneck or failure scenario before naming the solution.

## How it works

Explain the core mechanism and request flow step by step.

## Variants and options

| Option | Strength | Trade-off | Best when |
|---|---|---|---|
| Option A | ... | ... | ... |
| Option B | ... | ... | ... |

## Trade-offs and limitations

Detail failure modes, operational gotchas, and what you give up.

## Numbers to remember

List order-of-magnitude numbers only when grounded in reliable references.
`;

  const quizContent = `items:
  - id: ${slug}-purpose
    type: mcq
    question: "What core problem does ${title} primarily address?"
    options:
      - "Primary benefit (replace with real answer)"
      - "Distractor option A"
      - "Distractor option B"
    answerIndex: 0
    explanation: "Explain why option 0 is right and why the distractors miss the point."
  - id: ${slug}-tradeoff
    type: mcq
    question: "Which trade-off must you account for when adopting ${title}?"
    options:
      - "Realistic failure mode or cost"
      - "Zero operational overhead"
      - "Eliminates all network latency"
    answerIndex: 0
    explanation: "Every architectural choice introduces a measurable cost or failure mode."
  - id: ${slug}-when-not
    type: flip
    question: "When should you avoid using ${title}?"
    answer: "When simpler alternatives satisfy requirements without the added complexity or latency."
    explanation: "State concrete decision criteria rather than absolutes."
`;

  writeFileSync(resolve(topicDir, 'index.mdx'), mdxContent, 'utf8');
  writeFileSync(resolve(topicDir, 'quiz.yaml'), quizContent, 'utf8');

  return topicDir;
}

const isEntrypoint = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isEntrypoint) {
  const args = parseArgs(process.argv.slice(2));
  const __dirname = dirname(fileURLToPath(import.meta.url));
  const contentRoot = resolve(__dirname, '../apps/web/src/content/system-design');

  const hasAllFlags =
    args.district &&
    DISTRICT_IDS.includes(args.district as DistrictId) &&
    args.slug &&
    KEBAB_CASE_RE.test(args.slug);

  const values = hasAllFlags
    ? {
        district: args.district as DistrictId,
        slug: args.slug as string,
        title: args.title ?? titleFromSlug(args.slug as string),
        tldr:
          args.tldr ??
          `Overview of ${args.title ?? titleFromSlug(args.slug as string)}, when to use it, and what it costs.`,
        building: args.building ?? 'house',
      }
    : await promptMissingValues(args);

  const createdDir = scaffoldTopic({ contentRoot, ...values });
  console.log(`Created draft topic at ${createdDir}`);
  console.log('Next: fill in index.mdx and quiz.yaml, then run "pnpm validate:content".');
}
