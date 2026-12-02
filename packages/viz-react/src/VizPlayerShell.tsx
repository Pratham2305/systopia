import { FileText, Pause, Play, RotateCcw, Share2, SkipBack, SkipForward } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { useHydrated } from './hooks/useHydrated.ts';

export const SPEED_OPTIONS = [0.5, 1, 2, 4] as const;
export type SimSpeed = (typeof SPEED_OPTIONS)[number];

export interface TranscriptEntry {
  id: string;
  label: string;
  detail: string;
}

export interface VizPlayerShellProps {
  title: string;
  subtitle?: string;
  tierLabel: string;
  hydrated?: boolean;
  running: boolean;
  onToggleRunning: () => void;
  onStepForward: () => void;
  onStepBack?: () => void;
  canStepBack?: boolean;
  canStepForward?: boolean;
  speed: SimSpeed;
  onChangeSpeed: (speed: SimSpeed) => void;
  onReset: () => void;
  onShare?: () => Promise<boolean> | boolean;
  narration: string;
  reducedMotion: boolean;
  simplifies?: string;
  transcriptTitle?: string;
  transcriptEntries?: TranscriptEntry[];
  controls?: ReactNode;
  metrics?: ReactNode;
  headerActions?: ReactNode;
  children: ReactNode;
}

export function VizPlayerShell({
  title,
  subtitle,
  tierLabel,
  hydrated,
  running,
  onToggleRunning,
  onStepForward,
  onStepBack,
  canStepBack = true,
  canStepForward = true,
  speed,
  onChangeSpeed,
  onReset,
  onShare,
  narration,
  reducedMotion,
  simplifies,
  transcriptTitle = 'Event & step transcript',
  transcriptEntries = [],
  controls,
  metrics,
  headerActions,
  children,
}: VizPlayerShellProps) {
  const headingId = useId();
  const sectionRef = useRef<HTMLElement>(null);
  const ownHydrated = useHydrated();
  const isHydrated = hydrated ?? ownHydrated;
  const [showTranscript, setShowTranscript] = useState(false);
  const [shareStatus, setShareStatus] = useState('');

  const handlersRef = useRef({
    onToggleRunning,
    onStepForward,
    onStepBack,
    onReset,
  });
  handlersRef.current = { onToggleRunning, onStepForward, onStepBack, onReset };

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') {
          return;
        }
        if ((tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY') && event.key === ' ') {
          return;
        }
      }

      if (event.key === ' ') {
        event.preventDefault();
        handlersRef.current.onToggleRunning();
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        handlersRef.current.onStepForward();
      } else if (event.key === 'ArrowLeft' && handlersRef.current.onStepBack) {
        event.preventDefault();
        handlersRef.current.onStepBack();
      } else if (event.key === 'r' || event.key === 'R') {
        if (!event.metaKey && !event.ctrlKey && !event.altKey) {
          event.preventDefault();
          handlersRef.current.onReset();
        }
      }
    };

    el.addEventListener('keydown', onKeyDown);
    return () => el.removeEventListener('keydown', onKeyDown);
  }, []);

  async function handleShare() {
    if (!onShare) return;
    const copied = await onShare();
    setShareStatus(copied ? 'Share link copied and URL updated' : 'URL updated with current state');
    window.setTimeout(() => setShareStatus(''), 3500);
  }

  return (
    <section
      ref={sectionRef}
      aria-labelledby={headingId}
      aria-busy={!isHydrated}
      data-hydrated={isHydrated ? 'true' : 'false'}
      className="surface-card space-y-4 p-4 sm:p-5"
    >
      {/* Header row */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded border border-[var(--border-strong)] bg-[var(--paper-recessed)] px-2 py-0.5 font-mono-code text-xs font-semibold text-[var(--ink)]">
              {tierLabel}
            </span>
            {reducedMotion && (
              <span className="rounded border border-[var(--border)] bg-[var(--paper)] px-2 py-0.5 font-mono-code text-xs text-[var(--ink-muted)]">
                Reduced motion: stepped mode
              </span>
            )}
          </div>
          <h3 id={headingId} className="m-0 font-display text-lg font-bold text-[var(--ink)]">
            {title}
          </h3>
          {subtitle && <p className="m-0 text-sm text-[var(--ink-muted)]">{subtitle}</p>}
        </div>
        {headerActions && <div className="flex flex-wrap items-center gap-2">{headerActions}</div>}
      </div>

      {/* Main SVG / Visualization canvas */}
      <div>{children}</div>

      {/* Narration / "Aha" live banner */}
      <div
        aria-live="polite"
        className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3.5 py-2.5 text-sm text-[var(--ink)]"
      >
        <span className="mr-2 font-mono-code text-xs font-bold uppercase tracking-wider text-[var(--accent-link)]">
          Observation
        </span>
        <span>{narration}</span>
      </div>

      {/* Transport bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-y border-[var(--border)] py-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!isHydrated}
            onClick={onToggleRunning}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-[var(--blueprint)] px-3.5 py-2 font-display text-sm font-semibold text-[var(--blueprint-ink)] hover:opacity-95 disabled:cursor-wait disabled:opacity-60"
          >
            {running ? (
              <Pause className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Play className="h-4 w-4" aria-hidden="true" />
            )}
            <span>{running ? 'Pause' : 'Play'}</span>
          </button>

          {onStepBack && (
            <button
              type="button"
              onClick={onStepBack}
              disabled={!isHydrated || !canStepBack}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--paper)] px-3 py-2 font-display text-sm font-semibold text-[var(--ink)] hover:border-[var(--blueprint)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <SkipBack className="h-4 w-4" aria-hidden="true" />
              <span>Back</span>
            </button>
          )}

          <button
            type="button"
            onClick={onStepForward}
            disabled={!isHydrated || !canStepForward}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--paper)] px-3 py-2 font-display text-sm font-semibold text-[var(--ink)] hover:border-[var(--blueprint)] disabled:cursor-not-allowed disabled:opacity-45"
          >
            <SkipForward className="h-4 w-4" aria-hidden="true" />
            <span>Step</span>
          </button>

          <button
            type="button"
            disabled={!isHydrated}
            onClick={onReset}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--paper)] px-3 py-2 font-display text-sm font-semibold text-[var(--ink)] hover:border-[var(--blueprint)] disabled:cursor-wait disabled:opacity-60"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--paper)] p-1">
            <span className="px-1.5 font-mono-code text-xs text-[var(--ink-muted)]">Speed</span>
            {SPEED_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                disabled={!isHydrated}
                aria-pressed={speed === opt}
                onClick={() => onChangeSpeed(opt)}
                className={`min-h-9 rounded px-2 font-mono-code text-xs font-semibold disabled:cursor-wait disabled:opacity-60 ${
                  speed === opt
                    ? 'bg-[var(--blueprint)] text-[var(--blueprint-ink)]'
                    : 'text-[var(--ink)] hover:bg-[var(--paper-recessed)]'
                }`}
              >
                {opt}x
              </button>
            ))}
          </div>

          {onShare && (
            <button
              type="button"
              disabled={!isHydrated}
              onClick={handleShare}
              className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--paper)] px-3 py-2 font-display text-sm font-semibold text-[var(--ink)] hover:border-[var(--blueprint)] disabled:cursor-wait disabled:opacity-60"
            >
              <Share2 className="h-4 w-4" aria-hidden="true" />
              <span>Share link</span>
            </button>
          )}

          <button
            type="button"
            disabled={!isHydrated}
            aria-expanded={showTranscript}
            onClick={() => setShowTranscript((v) => !v)}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--paper)] px-3 py-2 font-display text-sm font-semibold text-[var(--ink)] hover:border-[var(--blueprint)] disabled:cursor-wait disabled:opacity-60"
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            <span>{showTranscript ? 'Hide transcript' : 'Transcript'}</span>
          </button>
        </div>
      </div>

      {/* Share confirmation & keyboard hints */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
        <p className="m-0 font-mono-code">
          Shortcuts: <kbd className="rounded border border-[var(--border)] px-1">Space</kbd>{' '}
          play/pause ·{' '}
          {onStepBack ? (
            <>
              <kbd className="rounded border border-[var(--border)] px-1">←</kbd>/
              <kbd className="rounded border border-[var(--border)] px-1">→</kbd> step ·{' '}
            </>
          ) : (
            <>
              <kbd className="rounded border border-[var(--border)] px-1">→</kbd> step ·{' '}
            </>
          )}
          <kbd className="rounded border border-[var(--border)] px-1">R</kbd> reset
        </p>
        <output aria-live="polite" className="font-mono-code font-semibold text-[var(--ok)]">
          {!isHydrated ? (
            <span className="text-[var(--ink-muted)]">Loading interactive controls…</span>
          ) : (
            shareStatus
          )}
        </output>
      </div>

      {/* Interactive parameter controls & failure injection */}
      {controls && <div className="space-y-3">{controls}</div>}

      {/* Metrics & sparklines */}
      {metrics && <div className="space-y-3">{metrics}</div>}

      {/* Accessible text transcript */}
      {showTranscript && (
        <div className="rounded-md border border-[var(--border)] bg-[var(--paper)] p-3">
          <h4 className="mb-2 mt-0 font-display text-sm font-bold text-[var(--ink)]">
            {transcriptTitle}
          </h4>
          {transcriptEntries.length === 0 ? (
            <p className="m-0 font-mono-code text-xs text-[var(--ink-muted)]">No events yet.</p>
          ) : (
            <ol className="m-0 max-h-52 space-y-1.5 overflow-y-auto pl-5 font-mono-code text-xs text-[var(--ink)]">
              {transcriptEntries.map((entry) => (
                <li key={entry.id}>
                  <span className="font-bold">{entry.label}:</span> {entry.detail}
                </li>
              ))}
            </ol>
          )}
        </div>
      )}

      {/* Model simplifications disclosure */}
      {simplifies && (
        <details className="rounded-md border border-[var(--border)] bg-[var(--paper)] px-3.5 py-2.5 text-sm">
          <summary className="cursor-pointer font-display font-semibold text-[var(--ink)]">
            What this model simplifies
          </summary>
          <p className="mb-0 mt-2 text-[var(--ink-muted)]">{simplifies}</p>
        </details>
      )}
    </section>
  );
}
