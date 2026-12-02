import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { TopicFrontmatterSchema } from './lib/content-schema.ts';

const systemDesign = defineCollection({
  loader: glob({
    pattern: '**/index.mdx',
    base: './src/content/system-design',
  }),
  schema: TopicFrontmatterSchema,
});

export const collections = {
  systemDesign,
};
