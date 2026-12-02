import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { validateContentTree } from './validate-content.ts';

const tempDirs: string[] = [];

function createTempContentRoot(): string {
  const dir = mkdtempSync(join(tmpdir(), 'systopia-content-test-'));
  tempDirs.push(dir);
  return dir;
}

function writeTopicFiles(
  root: string,
  district: string,
  slug: string,
  opts?: { prerequisites?: string[]; related?: string[]; quizOverride?: string },
) {
  const topicDir = join(root, district, slug);
  mkdirSync(topicDir, { recursive: true });
  const prereqs = JSON.stringify(opts?.prerequisites ?? []);
  const related = JSON.stringify(opts?.related ?? []);

  writeFileSync(
    join(topicDir, 'index.mdx'),
    `---
id: ${slug}
title: Test Topic
district: ${district}
tldr: Short one-line summary for validation testing purposes.
difficulty: 1
readMinutes: 5
interviewFrequency: common
tier: C
tags: [testing]
prerequisites: ${prereqs}
related: ${related}
world:
  building: house
interview:
  thirtySecond: This is a concise thirty second answer covering what it is and when to use it.
  followUps:
    - q: Why use this?
      hint: Mention reliability and latency trade-offs clearly.
    - q: When to avoid?
      hint: Single-node workloads where added hops hurt latency.
whenToUse:
  - Traffic exceeds single instance capacity
  - Zero-downtime deployments are required
whenNotToUse:
  - Tiny internal scripts with one user
  - Stateful connections without affinity support
tradeoffs:
  - Adds an extra network hop and operational component
  - Configuration mistakes can drop healthy traffic
sources:
  - title: Example Reference
    url: https://example.com/reference
status: draft
---

## The problem

Concrete pain point here.

## How it works

Step-by-step explanation here.
`,
  );

  writeFileSync(
    join(topicDir, 'quiz.yaml'),
    opts?.quizOverride ??
      `items:
  - id: q-one
    type: mcq
    question: What problem does this solve?
    options:
      - Option A
      - Option B
    answerIndex: 0
    explanation: Option A addresses the core bottleneck.
  - id: q-two
    type: mcq
    question: Which trade-off applies here?
    options:
      - Extra network hop
      - Zero cost
    answerIndex: 0
    explanation: Every extra layer adds a network hop.
  - id: q-three
    type: flip
    question: Name one situation where you avoid this.
    answer: Low-traffic single-node workloads where added complexity outweighs benefits.
    explanation: Simplicity wins when traffic does not justify extra infrastructure.
`,
  );
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) rmSync(dir, { recursive: true, force: true });
  }
});

describe('validateContentTree', () => {
  it('passes valid topic folders and cross-references', () => {
    const root = createTempContentRoot();
    writeTopicFiles(root, 'gateway', 'topic-a');
    writeTopicFiles(root, 'speed', 'topic-b', { related: ['topic-a'] });

    const res = validateContentTree(root);
    expect(res.errors).toEqual([]);
    expect(res.topics).toHaveLength(2);
  });

  it('fails on unknown prerequisite topic ids', () => {
    const root = createTempContentRoot();
    writeTopicFiles(root, 'gateway', 'topic-a', { prerequisites: ['missing-topic'] });

    const res = validateContentTree(root);
    expect(
      res.errors.some((e) => e.includes('Unknown prerequisite topic id "missing-topic"')),
    ).toBe(true);
  });

  it('fails when district folder mismatches frontmatter district', () => {
    const root = createTempContentRoot();
    writeTopicFiles(root, 'speed', 'mismatch');
    writeFileSync(
      join(root, 'speed', 'mismatch', 'index.mdx'),
      `---
id: mismatch
title: Mismatch
district: gateway
tldr: Mismatched district folder test case for validation.
difficulty: 1
readMinutes: 4
interviewFrequency: common
tier: C
tags: [test]
world:
  building: shed
interview:
  thirtySecond: Concise thirty second test summary for validation.
  followUps:
    - q: Follow up one?
      hint: Explain trade-off one clearly.
    - q: Follow up two?
      hint: Explain trade-off two clearly.
whenToUse:
  - Condition one applies
  - Condition two applies
whenNotToUse:
  - Condition three applies
  - Condition four applies
tradeoffs:
  - Trade-off one
  - Trade-off two
sources:
  - title: Source
    url: https://example.com
status: draft
---

## The problem

Test.

## How it works

Test.
`,
    );

    const res = validateContentTree(root);
    expect(res.errors.some((e) => e.includes('does not match folder "speed"'))).toBe(true);
  });

  it('fails on malformed quiz.yaml with fewer than 3 items', () => {
    const root = createTempContentRoot();
    writeTopicFiles(root, 'gateway', 'short-quiz', {
      quizOverride: `items:
  - id: only-one
    type: mcq
    question: Too few items here?
    options: [Yes, No]
    answerIndex: 0
    explanation: Minimum is 3 items.
`,
    });

    const res = validateContentTree(root);
    expect(res.errors.some((e) => e.includes('quiz.yaml error'))).toBe(true);
  });
});
