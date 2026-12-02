import type { APIRoute } from 'astro';
import { getWorldRegistryData } from '../lib/world-registry.ts';

export const GET: APIRoute = async () => {
  const data = await getWorldRegistryData();
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
};
