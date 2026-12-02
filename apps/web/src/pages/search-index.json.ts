import type { APIRoute } from 'astro';
import { getAllTopics, toTopicSummary } from '../lib/topics.ts';

export const GET: APIRoute = async () => {
  const entries = await getAllTopics();
  const items = entries.map(toTopicSummary);
  return new Response(JSON.stringify({ schema: 1, items }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
};
