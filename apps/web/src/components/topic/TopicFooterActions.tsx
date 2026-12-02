import { useStore } from '@nanostores/react';
import { Bookmark, CheckCircle2, Flag } from 'lucide-react';
import { useEffect, useState } from 'react';
import { REPO_ISSUES_NEW_URL } from '../../lib/repo.ts';
import {
  $progressMap,
  initProgressStore,
  setTopicLearned,
  toggleTopicBookmarked,
} from '../../stores/progress.ts';

interface TopicFooterActionsProps {
  topicId: string;
  topicTitle: string;
  lastReviewed?: string;
}

export function TopicFooterActions({ topicId, topicTitle, lastReviewed }: TopicFooterActionsProps) {
  const progressMap = useStore($progressMap);
  const [hydrated, setHydrated] = useState(false);
  const [saving, setSaving] = useState(false);
  const progress = progressMap[topicId] ?? { id: topicId, state: 'unseen' as const };
  const isLearned = progress.state === 'learned';
  const isBookmarked = Boolean(progress.bookmarked);

  useEffect(() => {
    let active = true;
    void initProgressStore().finally(() => {
      if (active) setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, []);

  async function handleToggleLearned() {
    setSaving(true);
    try {
      await setTopicLearned(topicId, !isLearned);
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleBookmark() {
    setSaving(true);
    try {
      await toggleTopicBookmarked(topicId);
    } finally {
      setSaving(false);
    }
  }

  const issueTitle = encodeURIComponent(`[Content] ${topicTitle} (${topicId})`);
  const issueBody = encodeURIComponent(
    `Topic ID: \`${topicId}\`\n\nDescribe the technical inaccuracy, unclear step, or suggestion:`,
  );
  const issueHref = `${REPO_ISSUES_NEW_URL}?title=${issueTitle}&body=${issueBody}`;

  return (
    <footer
      data-testid="topic-footer-actions"
      data-hydrated={hydrated ? 'true' : 'false'}
      data-saving={saving ? 'true' : 'false'}
      aria-busy={!hydrated || saving}
      className="surface-card flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={!hydrated || saving}
          onClick={() => void handleToggleLearned()}
          aria-pressed={isLearned}
          className={`inline-flex min-h-11 items-center gap-2 rounded-md border px-4 py-2 font-display text-sm font-semibold disabled:cursor-wait disabled:opacity-60 ${
            isLearned
              ? 'border-[var(--ok)] bg-[var(--ok-surface)] text-[var(--ok)]'
              : 'border-transparent bg-[var(--blueprint)] text-[var(--blueprint-ink)] hover:opacity-90'
          }`}
        >
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          <span>{isLearned ? 'Marked as learned' : 'Mark as learned'}</span>
        </button>

        <button
          type="button"
          disabled={!hydrated || saving}
          onClick={() => void handleToggleBookmark()}
          aria-pressed={isBookmarked}
          className={`inline-flex min-h-11 items-center gap-2 rounded-md border px-3.5 py-2 font-display text-sm font-semibold disabled:cursor-wait disabled:opacity-60 ${
            isBookmarked
              ? 'border-[var(--warn)] bg-[var(--warn-surface)] text-[var(--warn)]'
              : 'border-[var(--border)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--border-strong)]'
          }`}
        >
          <Bookmark className="h-4 w-4" aria-hidden="true" />
          <span>{isBookmarked ? 'Bookmarked' : 'Bookmark'}</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--ink-muted)] font-mono-code">
        <span>
          {lastReviewed ? `Last reviewed: ${lastReviewed}` : 'Draft awaiting owner review'}
        </span>
        <a
          href={issueHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-1.5"
        >
          <Flag className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Report an issue</span>
        </a>
      </div>
    </footer>
  );
}
