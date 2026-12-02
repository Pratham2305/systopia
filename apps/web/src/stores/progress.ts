import { createStore, get, set } from 'idb-keyval';
import { atom, map } from 'nanostores';
import { z } from 'zod';

export const TopicProgressSchema = z.object({
  id: z.string().min(1),
  state: z.enum(['unseen', 'visited', 'learned']),
  firstSeenAt: z.number().optional(),
  learnedAt: z.number().optional(),
  quizBest: z.number().min(0).max(100).optional(),
  bookmarked: z.boolean().optional(),
});

export type TopicProgress = z.infer<typeof TopicProgressSchema>;

const ProgressMapSchema = z.record(z.string(), TopicProgressSchema);

const DB_NAME = 'systopia-db';
const STORE_NAME = 'progress';
const STORAGE_KEY = 'topics.v1';
const CHANNEL_NAME = 'systopia.v1.progress';

export const $progressMap = map<Record<string, TopicProgress>>({});
export const $progressHydrated = atom<boolean>(false);
export const $storageFallback = atom<boolean>(false);

let idbStore: ReturnType<typeof createStore> | null = null;
let channel: BroadcastChannel | null = null;
let initPromise: Promise<void> | null = null;
let writeQueue: Promise<void> = Promise.resolve();

function enqueueMutation<T>(fn: () => Promise<T>): Promise<T> {
  const result = writeQueue.then(fn, fn);
  writeQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

function getStore() {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return null;
  }
  if (!idbStore) {
    idbStore = createStore(DB_NAME, STORE_NAME);
  }
  return idbStore;
}

function getChannel() {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') {
    return null;
  }
  if (!channel) {
    channel = new BroadcastChannel(CHANNEL_NAME);
    channel.addEventListener('message', (event) => {
      const parsed = ProgressMapSchema.safeParse(event.data);
      if (parsed.success) {
        $progressMap.set(parsed.data);
      }
    });
  }
  return channel;
}

async function persistMap(next: Record<string, TopicProgress>): Promise<void> {
  try {
    const store = getStore();
    if (!store) {
      if (typeof window !== 'undefined') {
        $storageFallback.set(true);
      }
      return;
    }
    await set(STORAGE_KEY, next, store);
  } catch {
    $storageFallback.set(true);
  }

  try {
    getChannel()?.postMessage(next);
  } catch {
    // BroadcastChannel unavailable or closed; ignore.
  }
}

export async function initProgressStore(): Promise<void> {
  if (typeof window === 'undefined') return;
  if ($progressHydrated.get()) return;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      const store = getStore();
      if (!store) {
        $storageFallback.set(true);
        return;
      }
      const raw = await get<unknown>(STORAGE_KEY, store);
      if (raw) {
        const parsed = ProgressMapSchema.safeParse(raw);
        if (parsed.success) {
          $progressMap.set(parsed.data);
        }
      }
      getChannel();
    } catch {
      $storageFallback.set(true);
    } finally {
      $progressHydrated.set(true);
    }
  })();

  return initPromise;
}

export function getTopicProgress(topicId: string): TopicProgress {
  return $progressMap.get()[topicId] ?? { id: topicId, state: 'unseen' };
}

export async function markTopicVisited(topicId: string, now = Date.now()): Promise<TopicProgress> {
  return enqueueMutation(async () => {
    await initProgressStore();
    const current = getTopicProgress(topicId);
    if (current.state !== 'unseen') {
      return current;
    }
    const updated: TopicProgress = {
      ...current,
      id: topicId,
      state: 'visited',
      firstSeenAt: current.firstSeenAt ?? now,
    };
    const next = { ...$progressMap.get(), [topicId]: updated };
    $progressMap.set(next);
    await persistMap(next);
    return updated;
  });
}

export async function setTopicLearned(
  topicId: string,
  learned: boolean,
  now = Date.now(),
): Promise<TopicProgress> {
  return enqueueMutation(async () => {
    await initProgressStore();
    const current = getTopicProgress(topicId);
    const updated: TopicProgress = {
      ...current,
      id: topicId,
      state: learned ? 'learned' : 'visited',
      firstSeenAt: current.firstSeenAt ?? now,
      learnedAt: learned ? (current.learnedAt ?? now) : undefined,
    };
    const next = { ...$progressMap.get(), [topicId]: updated };
    $progressMap.set(next);
    await persistMap(next);
    return updated;
  });
}

export async function toggleTopicBookmarked(topicId: string): Promise<TopicProgress> {
  return enqueueMutation(async () => {
    await initProgressStore();
    const current = getTopicProgress(topicId);
    const updated: TopicProgress = {
      ...current,
      id: topicId,
      state: current.state === 'unseen' ? 'visited' : current.state,
      bookmarked: !current.bookmarked,
    };
    const next = { ...$progressMap.get(), [topicId]: updated };
    $progressMap.set(next);
    await persistMap(next);
    return updated;
  });
}

export async function recordQuizScore(
  topicId: string,
  scorePct: number,
  now = Date.now(),
): Promise<TopicProgress> {
  return enqueueMutation(async () => {
    await initProgressStore();
    const clamped = Math.max(0, Math.min(100, Math.round(scorePct)));
    const current = getTopicProgress(topicId);
    const updated: TopicProgress = {
      ...current,
      id: topicId,
      state: current.state === 'unseen' ? 'visited' : current.state,
      firstSeenAt: current.firstSeenAt ?? now,
      quizBest: current.quizBest !== undefined ? Math.max(current.quizBest, clamped) : clamped,
    };
    const next = { ...$progressMap.get(), [topicId]: updated };
    $progressMap.set(next);
    await persistMap(next);
    return updated;
  });
}

export function resetProgressStoreForTests(): void {
  $progressMap.set({});
  $progressHydrated.set(false);
  $storageFallback.set(false);
  initPromise = null;
  writeQueue = Promise.resolve();
}
