import { beforeEach, describe, expect, it } from 'vitest';
import {
  getTopicProgress,
  markTopicVisited,
  recordQuizScore,
  resetProgressStoreForTests,
  setTopicLearned,
  toggleTopicBookmarked,
} from './progress.ts';

describe('progress store (in-memory fallback in non-browser environment)', () => {
  beforeEach(() => {
    resetProgressStoreForTests();
  });

  it('transitions unseen -> visited -> learned and preserves best quiz score', async () => {
    expect(getTopicProgress('load-balancing').state).toBe('unseen');

    await markTopicVisited('load-balancing', 1000);
    expect(getTopicProgress('load-balancing').state).toBe('visited');
    expect(getTopicProgress('load-balancing').firstSeenAt).toBe(1000);

    await recordQuizScore('load-balancing', 67, 1500);
    expect(getTopicProgress('load-balancing').quizBest).toBe(67);

    await recordQuizScore('load-balancing', 33, 1600);
    expect(getTopicProgress('load-balancing').quizBest).toBe(67);

    await setTopicLearned('load-balancing', true, 2000);
    expect(getTopicProgress('load-balancing').state).toBe('learned');
    expect(getTopicProgress('load-balancing').learnedAt).toBe(2000);

    await toggleTopicBookmarked('load-balancing');
    expect(getTopicProgress('load-balancing').bookmarked).toBe(true);
  });
});
