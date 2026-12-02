import { CheckCircle2, HelpCircle, RotateCcw, XCircle } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { QuizItem } from '../../lib/content-schema.ts';
import { recordQuizScore } from '../../stores/progress.ts';

interface QuizProps {
  topicId: string;
  items: QuizItem[];
}

export function Quiz({ topicId, items }: QuizProps) {
  const [hydrated, setHydrated] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    setHydrated(true);
  }, []);

  const mcqItems = useMemo(() => items.filter((item) => item.type === 'mcq'), [items]);

  const answeredMcqCount = useMemo(
    () => mcqItems.filter((item) => selected[item.id] !== undefined).length,
    [mcqItems, selected],
  );

  const correctMcqCount = useMemo(
    () =>
      mcqItems.filter(
        (item) => selected[item.id] !== undefined && selected[item.id] === item.answerIndex,
      ).length,
    [mcqItems, selected],
  );

  async function handleSelect(itemId: string, optionIdx: number) {
    const next = { ...selected, [itemId]: optionIdx };
    setSelected(next);

    if (mcqItems.length > 0) {
      const answered = mcqItems.filter((item) => next[item.id] !== undefined).length;
      if (answered === mcqItems.length) {
        const correct = mcqItems.filter((item) => next[item.id] === item.answerIndex).length;
        const pct = Math.round((correct / mcqItems.length) * 100);
        setSaving(true);
        try {
          await recordQuizScore(topicId, pct);
        } finally {
          setSaving(false);
        }
      }
    }
  }

  function handleReset() {
    setSelected({});
    setRevealed({});
  }

  return (
    <section
      aria-labelledby="quiz-heading"
      data-testid="topic-quiz"
      data-hydrated={hydrated ? 'true' : 'false'}
      data-saving={saving ? 'true' : 'false'}
      aria-busy={!hydrated || saving}
      className="surface-card space-y-5 p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-3">
        <div>
          <p className="font-mono-code text-xs text-[var(--ink-muted)]">QUICK CHECK</p>
          <h2
            id="quiz-heading"
            className="mt-0.5 font-display text-2xl font-bold text-[var(--ink)]"
          >
            Verify your understanding
          </h2>
        </div>

        <div className="flex items-center gap-3">
          {mcqItems.length > 0 && (
            <span className="font-mono-code text-xs text-[var(--ink-muted)]" aria-live="polite">
              Score: {correctMcqCount}/{mcqItems.length} ({answeredMcqCount} answered)
            </span>
          )}
          <button
            type="button"
            disabled={!hydrated}
            onClick={handleReset}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 py-2 text-xs font-semibold text-[var(--ink)] hover:border-[var(--border-strong)] disabled:cursor-wait disabled:opacity-60"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset quiz</span>
          </button>
        </div>
      </div>

      <ol className="m-0 list-none space-y-5 p-0">
        {items.map((item, idx) => {
          if (item.type === 'flip') {
            const isShown = Boolean(revealed[item.id]);
            return (
              <li
                key={item.id}
                className="rounded-md border border-[var(--border)] bg-[var(--paper)] p-4"
              >
                <p className="font-mono-code text-xs text-[var(--ink-muted)]">
                  Prompt {idx + 1} · Self-check
                </p>
                <p className="mt-1 font-display text-base font-bold text-[var(--ink)]">
                  {item.question}
                </p>
                <button
                  type="button"
                  disabled={!hydrated}
                  onClick={() => setRevealed((r) => ({ ...r, [item.id]: !isShown }))}
                  aria-expanded={isShown}
                  className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--paper-elevated)] px-3 py-2 text-xs font-semibold text-[var(--ink)] disabled:cursor-wait disabled:opacity-60"
                >
                  <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isShown ? 'Hide answer' : 'Reveal answer'}</span>
                </button>
                {isShown && (
                  <div className="mt-3 rounded-md border border-[var(--info)] bg-[var(--info-surface)] p-3 text-sm text-[var(--ink)]">
                    <p className="m-0 font-semibold">{item.answer}</p>
                    <p className="mt-1 mb-0 text-xs text-[var(--ink-muted)]">{item.explanation}</p>
                  </div>
                )}
              </li>
            );
          }

          const chosen = selected[item.id];
          const hasChosen = chosen !== undefined;
          const isCorrect = hasChosen && chosen === item.answerIndex;

          return (
            <li
              key={item.id}
              className="rounded-md border border-[var(--border)] bg-[var(--paper)] p-4"
            >
              <fieldset className="m-0 border-0 p-0">
                <legend className="font-display text-base font-bold text-[var(--ink)]">
                  <span className="mr-2 font-mono-code text-xs text-[var(--ink-muted)]">
                    Q{idx + 1}.
                  </span>
                  {item.question}
                </legend>

                <div className="mt-3 grid gap-2">
                  {(item.options ?? []).map((opt, optIdx) => {
                    const isPicked = chosen === optIdx;
                    const isRightOption = optIdx === item.answerIndex;

                    let optionClass =
                      'border-[var(--border)] bg-[var(--paper-elevated)] text-[var(--ink)] hover:border-[var(--border-strong)]';
                    if (hasChosen) {
                      if (isRightOption) {
                        optionClass =
                          'border-[var(--ok)] bg-[var(--ok-surface)] text-[var(--ok)] font-semibold';
                      } else if (isPicked) {
                        optionClass =
                          'border-[var(--fail)] bg-[var(--fail-surface)] text-[var(--fail)] font-semibold';
                      }
                    }

                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={!hydrated}
                        onClick={() => void handleSelect(item.id, optIdx)}
                        aria-pressed={isPicked}
                        className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-md border px-3.5 py-2.5 text-left text-sm disabled:cursor-wait disabled:opacity-60 ${optionClass}`}
                      >
                        <span>{opt}</span>
                        {hasChosen && isRightOption && (
                          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                        )}
                        {hasChosen && isPicked && !isRightOption && (
                          <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </fieldset>

              {hasChosen && (
                <p
                  aria-live="polite"
                  className={`mt-3 mb-0 rounded-md px-3 py-2 text-xs ${
                    isCorrect
                      ? 'bg-[var(--ok-surface)] text-[var(--ok)]'
                      : 'bg-[var(--fail-surface)] text-[var(--fail)]'
                  }`}
                >
                  <strong>{isCorrect ? 'Correct:' : 'Not quite:'}</strong> {item.explanation}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
