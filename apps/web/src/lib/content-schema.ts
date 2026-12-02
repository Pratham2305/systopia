import { z } from 'zod';
import { DISTRICT_IDS } from './districts.ts';

export const KEBAB_CASE_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const TopicFrontmatterSchema = z.object({
  id: z.string().regex(KEBAB_CASE_RE, 'id must be lowercase kebab-case'),
  title: z.string().min(2).max(80),
  district: z.enum(DISTRICT_IDS),
  tldr: z.string().min(10).max(180),
  difficulty: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  readMinutes: z.number().int().min(1).max(15),
  interviewFrequency: z.enum(['common', 'occasional', 'niche']),
  tier: z.enum(['A', 'B', 'C']),
  tags: z.array(z.string().min(1)).min(1),
  prerequisites: z.array(z.string().regex(KEBAB_CASE_RE)).default([]),
  related: z.array(z.string().regex(KEBAB_CASE_RE)).default([]),
  world: z.object({
    building: z.string().min(1),
    anchor: z.string().regex(KEBAB_CASE_RE).optional(),
    pos: z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative()]).optional(),
  }),
  interview: z.object({
    thirtySecond: z.string().min(20),
    followUps: z
      .array(
        z.object({
          q: z.string().min(5),
          hint: z.string().min(10),
        }),
      )
      .min(2),
  }),
  whenToUse: z.array(z.string().min(5)).min(2),
  whenNotToUse: z.array(z.string().min(5)).min(2),
  tradeoffs: z.array(z.string().min(5)).min(2),
  sources: z
    .array(
      z.object({
        title: z.string().min(2),
        url: z.url(),
      }),
    )
    .min(1),
  status: z.enum(['draft', 'review', 'published']),
  lastReviewed: z.string().regex(ISO_DATE_RE, 'lastReviewed must be YYYY-MM-DD').optional(),
});

export type TopicFrontmatter = z.infer<typeof TopicFrontmatterSchema>;

export const QuizItemSchema = z
  .object({
    id: z.string().regex(KEBAB_CASE_RE, 'quiz item id must be lowercase kebab-case'),
    type: z.enum(['mcq', 'flip']).default('mcq'),
    question: z.string().min(8),
    options: z.array(z.string().min(1)).min(2).max(6).optional(),
    answerIndex: z.number().int().nonnegative().optional(),
    answer: z.string().min(2).optional(),
    explanation: z.string().min(10),
  })
  .superRefine((item, ctx) => {
    if (item.type === 'mcq') {
      if (!item.options || item.options.length < 2) {
        ctx.addIssue({
          code: 'custom',
          message: 'MCQ quiz item requires at least 2 options',
          path: ['options'],
        });
      }
      if (item.answerIndex === undefined) {
        ctx.addIssue({
          code: 'custom',
          message: 'MCQ quiz item requires answerIndex',
          path: ['answerIndex'],
        });
      } else if (item.options && item.answerIndex >= item.options.length) {
        ctx.addIssue({
          code: 'custom',
          message: 'answerIndex is out of bounds for options',
          path: ['answerIndex'],
        });
      }
    } else if (!item.answer) {
      ctx.addIssue({
        code: 'custom',
        message: 'Flip card quiz item requires answer',
        path: ['answer'],
      });
    }
  });

export const QuizFileSchema = z.object({
  items: z.array(QuizItemSchema).min(3, 'Each topic quiz requires at least 3 items'),
});

export type QuizItem = z.infer<typeof QuizItemSchema>;
export type QuizFile = z.infer<typeof QuizFileSchema>;
