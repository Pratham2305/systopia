import { Search, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TopicSummary } from '../../lib/topics.ts';

interface SearchIndexPayload {
  schema: number;
  items: TopicSummary[];
}

export function CommandPalette() {
  const [hydrated, setHydrated] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<TopicSummary[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [activeIdx, setActiveIdx] = useState(0);

  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setHydrated(true);
  }, []);

  const loadIndex = useCallback(async () => {
    if (loaded) return;
    try {
      const res = await fetch('/search-index.json');
      if (!res.ok) return;
      const data = (await res.json()) as SearchIndexPayload;
      if (Array.isArray(data.items)) {
        setItems(data.items);
        setLoaded(true);
      }
    } catch {
      // Ignore offline/fetch failure; index remains empty.
    }
  }, [loaded]);

  const openPalette = useCallback(() => {
    setOpen(true);
    setActiveIdx(0);
    void loadIndex();
  }, [loadIndex]);

  const closePalette = useCallback(() => {
    setOpen(false);
    setQuery('');
    window.requestAnimationFrame(() => {
      triggerRef.current?.focus();
    });
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (open) {
          closePalette();
        } else {
          openPalette();
        }
      } else if (event.key === 'Escape' && open) {
        event.preventDefault();
        closePalette();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, openPalette, closePalette]);

  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.tldr.toLowerCase().includes(q) ||
        item.districtName.toLowerCase().includes(q) ||
        item.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [items, query]);

  const safeActiveIdx = filtered.length === 0 ? -1 : Math.min(activeIdx, filtered.length - 1);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={!hydrated}
        data-testid="command-palette-trigger"
        data-hydrated={hydrated ? 'true' : 'false'}
        onClick={openPalette}
        title="Search topics (Ctrl+K)"
        className="inline-flex h-11 min-w-11 items-center gap-2 rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 text-sm text-[var(--ink)] hover:border-[var(--border-strong)] disabled:cursor-wait disabled:opacity-60"
      >
        <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Search</span>
        <span className="sr-only"> topics</span>
        <kbd className="hidden rounded border border-[var(--border)] bg-[var(--paper-elevated)] px-1.5 py-0.5 font-mono-code text-[11px] text-[var(--ink-muted)] md:inline">
          ⌘K
        </kbd>
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-16 sm:pt-24">
          <button
            type="button"
            tabIndex={-1}
            aria-label="Close search backdrop"
            onClick={closePalette}
            className="fixed inset-0 bg-black/50"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Search topics"
            className="surface-card relative z-10 w-full max-w-xl overflow-hidden shadow-xl"
          >
            <div className="flex items-center gap-2 border-b border-[var(--border)] px-3 py-2">
              <Search className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
              <label htmlFor="palette-search-input" className="sr-only">
                Search topics, tags, or districts
              </label>
              <input
                ref={inputRef}
                id="palette-search-input"
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown' && filtered.length > 0) {
                    e.preventDefault();
                    setActiveIdx((i) => (i + 1) % filtered.length);
                  } else if (e.key === 'ArrowUp' && filtered.length > 0) {
                    e.preventDefault();
                    setActiveIdx((i) => (i - 1 + filtered.length) % filtered.length);
                  } else if (e.key === 'Enter' && safeActiveIdx >= 0) {
                    const target = filtered[safeActiveIdx];
                    if (target) {
                      window.location.href = target.href;
                    }
                  }
                }}
                placeholder="Search topics, tags, or districts..."
                className="h-10 w-full bg-transparent text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-none"
              />
              <button
                type="button"
                onClick={closePalette}
                aria-label="Close search"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-[var(--ink-muted)] hover:bg-[var(--paper-recessed)] hover:text-[var(--ink)]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <ul aria-label="Matching topics" className="m-0 max-h-80 list-none overflow-y-auto p-2">
              {!loaded && (
                <li className="px-3 py-4 text-center text-sm text-[var(--ink-muted)]">
                  Loading topic index...
                </li>
              )}

              {loaded && filtered.length === 0 && (
                <li className="px-3 py-4 text-center text-sm text-[var(--ink-muted)]">
                  No topics matched "{query}". Try "load balancing", "cache", or "CAP".
                </li>
              )}

              {filtered.map((item, idx) => {
                const isSelected = idx === safeActiveIdx;
                return (
                  <li key={item.id}>
                    <a
                      href={item.href}
                      onMouseEnter={() => setActiveIdx(idx)}
                      className={`block rounded-md px-3 py-2.5 no-underline ${
                        isSelected
                          ? 'bg-[var(--paper-recessed)] text-[var(--ink)]'
                          : 'text-[var(--ink)] hover:bg-[var(--paper-recessed)]'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-display text-sm font-bold">{item.title}</span>
                        <span className="font-mono-code text-xs text-[var(--ink-muted)]">
                          {item.districtName} · Tier {item.tier}
                        </span>
                      </div>
                      <p className="mt-0.5 mb-0 text-xs text-[var(--ink-muted)]">{item.tldr}</p>
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
