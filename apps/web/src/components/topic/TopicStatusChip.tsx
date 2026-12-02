import { useStore } from '@nanostores/react';
import { Bookmark, CheckCircle2, Eye, Info } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  $progressMap,
  $storageFallback,
  initProgressStore,
  markTopicVisited,
} from '../../stores/progress.ts';

interface TopicStatusChipProps {
  topicId: string;
}

export function TopicStatusChip({ topicId }: TopicStatusChipProps) {
  const progressMap = useStore($progressMap);
  const storageFallback = useStore($storageFallback);
  const [hydrated, setHydrated] = useState(false);
  const progress = progressMap[topicId] ?? { id: topicId, state: 'unseen' as const };

  useEffect(() => {
    let active = true;
    void initProgressStore()
      .then(() => markTopicVisited(topicId))
      .finally(() => {
        if (active) setHydrated(true);
      });
    return () => {
      active = false;
    };
  }, [topicId]);

  const label =
    progress.state === 'learned' ? 'Learned' : progress.state === 'visited' ? 'Visited' : 'Unseen';

  const badgeStyle =
    progress.state === 'learned'
      ? 'border-[var(--ok)] bg-[var(--ok-surface)] text-[var(--ok)]'
      : progress.state === 'visited'
        ? 'border-[var(--info)] bg-[var(--info-surface)] text-[var(--info)]'
        : 'border-[var(--border)] bg-[var(--paper)] text-[var(--ink-muted)]';

  return (
    <div
      className="flex flex-wrap items-center gap-2"
      data-hydrated={hydrated ? 'true' : 'false'}
      aria-busy={!hydrated}
    >
      <span
        data-testid="topic-progress-chip"
        data-hydrated={hydrated ? 'true' : 'false'}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono-code text-xs font-semibold ${badgeStyle}`}
      >
        {progress.state === 'learned' ? (
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Eye className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        <span>{label}</span>
      </span>

      {progress.quizBest !== undefined && (
        <span className="inline-flex items-center rounded-full border border-[var(--border)] bg-[var(--paper)] px-2.5 py-0.5 font-mono-code text-xs text-[var(--ink-muted)]">
          Quiz best: {progress.quizBest}%
        </span>
      )}

      {progress.bookmarked && (
        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--warn)] bg-[var(--warn-surface)] px-2.5 py-0.5 font-mono-code text-xs text-[var(--warn)]">
          <Bookmark className="h-3 w-3" aria-hidden="true" />
          <span>Bookmarked</span>
        </span>
      )}

      {storageFallback && (
        <span
          role="status"
          className="inline-flex items-center gap-1 rounded-md border border-[var(--warn)] bg-[var(--warn-surface)] px-2 py-0.5 font-mono-code text-xs text-[var(--warn)]"
        >
          <Info className="h-3 w-3" aria-hidden="true" />
          <span>Browser storage blocked; progress kept in memory for this session.</span>
        </span>
      )}
    </div>
  );
}
