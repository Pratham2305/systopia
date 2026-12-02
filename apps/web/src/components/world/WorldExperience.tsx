import { useStore } from '@nanostores/react';
import type {
  BuildingProgressState,
  PlacedBuilding,
  WorldController,
  WorldDistrictId,
  WorldLayout,
  WorldTheme,
} from '@systopia/world/data';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Compass,
  DoorOpen,
  Gauge,
  List,
  Minus,
  Plus,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { $progressMap, initProgressStore } from '../../stores/progress.ts';
import {
  readWorldState,
  resolveInitialLiteMode,
  writeStoredSettings,
  writeWorldState,
} from '../../stores/world-state.ts';

interface WorldExperienceProps {
  layout: WorldLayout;
}

const TOUR_STEPS = [
  {
    title: 'Walk Systopia',
    body: 'Move with Arrow keys or WASD, click anywhere on a path to walk there automatically, or tap the D-pad buttons.',
  },
  {
    title: 'Enter Buildings',
    body: 'Step onto any colored doorway to preview a topic, then press E, Enter, or "Open topic" to read. Dimmed buildings are Coming soon.',
  },
  {
    title: 'Fast-Travel & Tools',
    body: 'Press Ctrl/Cmd+K to teleport straight to any building, use the Minimap to jump between 16 districts, or switch to List view anytime.',
  },
] as const;

const MINIMAP_PROGRESS_FILL: Record<BuildingProgressState, string> = {
  unseen: '#2f7fd1',
  visited: '#f0b429',
  learned: '#38c98d',
  placeholder: '#8a99ad',
};

function readDocumentTheme(): WorldTheme {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}

function readReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function WorldExperience({ layout }: WorldExperienceProps) {
  const progressRecords = useStore($progressMap);

  const viewportRef = useRef<HTMLDivElement>(null);
  const listViewLinkRef = useRef<HTMLAnchorElement>(null);
  const controllerRef = useRef<WorldController | null>(null);
  const persistTimerRef = useRef<number>(0);

  const [ready, setReady] = useState(false);
  const [rendererKind, setRendererKind] = useState<'webgl' | 'canvas' | 'fallback'>('canvas');
  const [fatalError, setFatalError] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const [theme, setTheme] = useState<WorldTheme>(readDocumentTheme);
  const [reducedMotion, setReducedMotion] = useState<boolean>(readReducedMotion);
  const [liteMode, setLiteMode] = useState<boolean>(resolveInitialLiteMode);

  const [playerTile, setPlayerTile] = useState<{ x: number; y: number }>(() => {
    const saved = readWorldState(layout.spawn);
    return { x: saved.x, y: saved.y };
  });
  const [activeDistrictId, setActiveDistrictId] = useState<WorldDistrictId>('foundations');
  const [zoom, setZoom] = useState<number>(() => readWorldState(layout.spawn).zoom);
  const [hoveredBuilding, setHoveredBuilding] = useState<PlacedBuilding | null>(null);
  const [nearbyBuilding, setNearbyBuilding] = useState<PlacedBuilding | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [tourStep, setTourStep] = useState<number | null>(() => {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(window.location.search);
    if (params.get('focus')) return null;
    const saved = readWorldState(layout.spawn);
    return saved.toured ? null : 0;
  });

  const buildingProgressMap = useMemo<Record<string, BuildingProgressState>>(() => {
    const out: Record<string, BuildingProgressState> = {};
    for (const [id, entry] of Object.entries(progressRecords)) {
      out[id] = entry.state;
    }
    return out;
  }, [progressRecords]);

  const progressMapRef = useRef(buildingProgressMap);
  progressMapRef.current = buildingProgressMap;

  const activeDistrict = useMemo(
    () => layout.districts.find((d) => d.id === activeDistrictId) ?? layout.districts[0],
    [layout.districts, activeDistrictId],
  );

  // Sync theme, reduced-motion, and IndexedDB progress store
  useEffect(() => {
    void initProgressStore();

    const observer = new MutationObserver(() => {
      setTheme(readDocumentTheme());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });

    const mql =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)')
        : null;
    const onMotionChange = () => setReducedMotion(readReducedMotion());
    mql?.addEventListener('change', onMotionChange);

    return () => {
      observer.disconnect();
      mql?.removeEventListener('change', onMotionChange);
    };
  }, []);

  // Dynamically import Phaser world on mount and clean up strictly on unmount
  useEffect(() => {
    const container = viewportRef.current;
    if (!container) return;

    let cancelled = false;
    let ctrl: WorldController | null = null;

    const params = new URLSearchParams(window.location.search);
    const focusId = params.get('focus');
    const focusedBuilding = focusId ? layout.buildings.find((b) => b.id === focusId) : undefined;

    const saved = readWorldState(layout.spawn);
    const savedWalkable =
      saved.x >= 0 &&
      saved.y >= 0 &&
      saved.x < layout.width &&
      saved.y < layout.height &&
      layout.collision[saved.y * layout.width + saved.x] === 0;

    const initialTile = focusedBuilding
      ? focusedBuilding.door
      : savedWalkable
        ? { x: saved.x, y: saved.y }
        : layout.spawn;

    const rafId = window.requestAnimationFrame(() => {
      if (cancelled) return;
      void import('@systopia/world')
        .then((mod) => {
          if (cancelled) return;
          ctrl = mod.mountSystopiaWorld({
            container,
            layout,
            initialTile,
            initialZoom: saved.zoom,
            theme: readDocumentTheme(),
            reducedMotion: readReducedMotion(),
            liteMode: resolveInitialLiteMode(),
            progressMap: progressMapRef.current,
            onReady: (renderer) => {
              if (cancelled) return;
              setRendererKind(renderer);
              setReady(true);
              if (focusedBuilding) {
                setAnnouncement(`Focused on ${focusedBuilding.title} door.`);
              } else {
                setAnnouncement('World map ready.');
              }
            },
            onHoverBuilding: (b) => {
              if (!cancelled) setHoveredBuilding(b);
            },
            onNearbyBuilding: (b) => {
              if (cancelled) return;
              setNearbyBuilding(b);
              if (b) {
                setAnnouncement(
                  b.enterable
                    ? `At door: ${b.title} in ${b.districtName}. Press E or Enter to open.`
                    : `At ${b.title} in ${b.districtName}. Coming soon.`,
                );
              }
            },
            onEnterBuilding: (b) => {
              if (cancelled || !b.href) return;
              writeWorldState({ x: b.door.x, y: b.door.y }, layout.spawn);
              setAnnouncement(`Opening ${b.title}.`);
              window.location.href = b.href;
            },
            onPlayerMove: (tile, distId) => {
              if (cancelled) return;
              setPlayerTile(tile);
              if (distId) {
                setActiveDistrictId(distId);
              }
              window.clearTimeout(persistTimerRef.current);
              persistTimerRef.current = window.setTimeout(() => {
                writeWorldState({ x: tile.x, y: tile.y }, layout.spawn);
              }, 180);
            },
            onZoomChange: (nextZoom) => {
              if (cancelled) return;
              setZoom(nextZoom);
              writeWorldState({ zoom: nextZoom }, layout.spawn);
            },
            onEscapeFocus: () => {
              if (cancelled) return;
              listViewLinkRef.current?.focus();
              setAnnouncement('Map controls released. Focus moved to List view link.');
            },
            onContextLost: () => {
              if (!cancelled) setContextLost(true);
            },
            onContextRestored: () => {
              if (!cancelled) setContextLost(false);
            },
            onFatalError: () => {
              if (!cancelled) {
                setRendererKind('fallback');
                setFatalError(true);
                setReady(true);
              }
            },
          });
          controllerRef.current = ctrl;
        })
        .catch(() => {
          if (!cancelled) {
            setRendererKind('fallback');
            setFatalError(true);
            setReady(true);
          }
        });
    });

    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(persistTimerRef.current);
      if (ctrl) {
        ctrl.destroy();
        ctrl = null;
      }
      controllerRef.current = null;
      setReady(false);
    };
  }, [layout]);

  useEffect(() => {
    controllerRef.current?.setTheme(theme);
  }, [theme]);

  useEffect(() => {
    controllerRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);

  useEffect(() => {
    controllerRef.current?.setLiteMode(liteMode);
  }, [liteMode]);

  useEffect(() => {
    controllerRef.current?.setProgressMap(buildingProgressMap);
  }, [buildingProgressMap]);

  // Listen for Ctrl/Cmd+K fast-travel requests while already on /world
  useEffect(() => {
    const onTeleport = (event: Event) => {
      const detail = (event as CustomEvent<{ id?: string; title?: string }>).detail;
      if (!detail?.id || !controllerRef.current) return;
      const ok = controllerRef.current.teleportToTopic(detail.id);
      if (ok) {
        viewportRef.current?.focus();
        setAnnouncement(`Fast-traveled to ${detail.title ?? detail.id} door.`);
      }
    };
    window.addEventListener('systopia:world-teleport', onTeleport);
    return () => window.removeEventListener('systopia:world-teleport', onTeleport);
  }, []);

  const handleToggleLiteMode = useCallback(() => {
    setLiteMode((prev) => {
      const next = !prev;
      writeStoredSettings({ lite: next ? 'on' : 'off' });
      setAnnouncement(next ? 'Lite mode enabled.' : 'Lite mode disabled.');
      return next;
    });
  }, []);

  const completeTour = useCallback(() => {
    writeWorldState({ toured: true }, layout.spawn);
    setTourStep(null);
    viewportRef.current?.focus();
    setAnnouncement('Tour closed. Use arrow keys or WASD to explore.');
  }, [layout.spawn]);

  const advanceTour = useCallback(() => {
    setTourStep((prev) => {
      if (prev === null) return null;
      if (prev >= TOUR_STEPS.length - 1) {
        writeWorldState({ toured: true }, layout.spawn);
        viewportRef.current?.focus();
        setAnnouncement('Tour completed.');
        return null;
      }
      return prev + 1;
    });
  }, [layout.spawn]);

  const stepMove = useCallback((dx: -1 | 0 | 1, dy: -1 | 0 | 1) => {
    controllerRef.current?.stepMove(dx, dy);
  }, []);

  const liveCount = useMemo(
    () => layout.buildings.filter((b) => b.enterable).length,
    [layout.buildings],
  );

  const activeTourStep = tourStep !== null ? TOUR_STEPS[tourStep] : undefined;

  return (
    <section
      aria-label="Systopia Interactive World Map"
      data-testid="world-root"
      data-ready={ready ? 'true' : 'false'}
      data-renderer={rendererKind}
      data-nearby-topic={nearbyBuilding?.id ?? ''}
      data-player-tile={`${playerTile.x},${playerTile.y}`}
      data-lite-mode={liteMode ? 'true' : 'false'}
      className="space-y-4"
    >
      {/* Polite live region for proximity, enter, and keyboard announcements */}
      <p className="sr-only" aria-live="polite" data-testid="world-live-announcer">
        {announcement}
      </p>

      {/* Top HUD Toolbar */}
      <div className="surface-card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <span
            className="inline-flex h-3 w-3 rounded-full"
            style={{
              backgroundColor: `var(${activeDistrict?.accentVar ?? '--district-foundations'})`,
            }}
            aria-hidden="true"
          />
          <div>
            <h1 className="m-0 font-display text-lg font-bold text-[var(--ink)] sm:text-xl">
              {activeDistrict?.name ?? 'Foundations Village'}
            </h1>
            <p className="m-0 font-mono-code text-xs text-[var(--ink-muted)]">
              Tile ({playerTile.x}, {playerTile.y}) · {liveCount} interactive topics ·{' '}
              {layout.buildings.length - liveCount} planned
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => controllerRef.current?.setZoom(zoom - 0.15)}
            aria-label="Zoom out map"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--border-strong)]"
          >
            <Minus className="h-4 w-4" aria-hidden="true" />
          </button>
          <span className="min-w-12 text-center font-mono-code text-xs text-[var(--ink-muted)]">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => controllerRef.current?.setZoom(zoom + 0.15)}
            aria-label="Zoom in map"
            className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--border-strong)]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-pressed={liteMode}
            data-testid="world-lite-toggle"
            onClick={handleToggleLiteMode}
            className={`inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 font-mono-code text-xs font-semibold ${
              liteMode
                ? 'border-[var(--blueprint)] bg-[var(--blueprint)] text-[var(--blueprint-ink)]'
                : 'border-[var(--border)] bg-[var(--paper)] text-[var(--ink)]'
            }`}
          >
            <Gauge className="h-4 w-4" aria-hidden="true" />
            Lite {liteMode ? 'On' : 'Off'}
          </button>

          <a
            ref={listViewLinkRef}
            id="world-exit-focus"
            href="/learn"
            data-testid="world-list-view-link"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--border-strong)] bg-[var(--paper)] px-3 font-display text-sm font-semibold text-[var(--ink)] no-underline hover:bg-[var(--paper-recessed)]"
          >
            <List className="h-4 w-4" aria-hidden="true" />
            List view
          </a>
        </div>
      </div>

      {/* Main Split: Phaser Viewport + Minimap / Controls Sidebar */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_280px]">
        <div className="surface-card relative overflow-hidden">
          {fatalError ? (
            <div className="flex min-h-[420px] flex-col items-center justify-center p-6 text-center">
              <h2 className="font-display text-xl font-bold text-[var(--ink)]">
                Interactive World Unavailable
              </h2>
              <p className="mt-2 max-w-md text-sm text-[var(--ink-muted)]">
                Your browser could not initialize a 2D/WebGL map canvas. Every topic and simulation
                is available directly in the Topic Index.
              </p>
              <a
                href="/learn"
                className="mt-4 inline-flex min-h-11 items-center rounded-md bg-[var(--blueprint)] px-4 py-2 font-display text-sm font-semibold text-[var(--blueprint-ink)] no-underline"
              >
                Open Topic Index
              </a>
            </div>
          ) : (
            <div
              ref={viewportRef}
              role="application"
              // biome-ignore lint/a11y/noNoninteractiveTabindex: Focusable role="application" container required for keyboard overworld controls.
              tabIndex={0}
              data-testid="world-canvas-region"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  listViewLinkRef.current?.focus();
                  setAnnouncement('Map controls released. Focus moved to List view link.');
                } else if (e.key === 'e' || e.key === 'E' || e.key === 'Enter') {
                  e.preventDefault();
                  controllerRef.current?.enterNearbyBuilding();
                }
              }}
              aria-label="Systopia walkable overworld map. Use Arrow keys or WASD to move, E or Enter at a building door to open a topic, or Escape to exit to the List view link."
              className="relative h-[460px] w-full cursor-crosshair touch-none select-none bg-[var(--paper-recessed)] focus:outline-none focus-visible:ring-3 focus-visible:ring-[var(--focus-ring)] sm:h-[540px]"
            />
          )}

          {contextLost && (
            <div
              role="status"
              className="absolute inset-x-3 top-3 z-20 rounded-md border border-[var(--warn)] bg-[var(--paper-elevated)] px-3 py-2 text-xs text-[var(--ink)] shadow"
            >
              Graphics context paused by browser — waiting to restore. You can still use the{' '}
              <a href="/learn">List view</a>.
            </div>
          )}

          {hoveredBuilding && (
            <aside
              aria-label="Hovered building details"
              data-testid="world-hover-tooltip"
              className="pointer-events-none absolute top-3 left-3 z-10 max-w-xs rounded-md border border-[var(--border-strong)] bg-[var(--paper-elevated)]/95 p-3 shadow-md"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-display text-sm font-bold text-[var(--ink)]">
                  {hoveredBuilding.title}
                </span>
                <span className="rounded bg-[var(--paper-recessed)] px-1.5 py-0.5 font-mono-code text-[11px] text-[var(--ink-muted)]">
                  {hoveredBuilding.placeholder ? 'Coming soon' : `Tier ${hoveredBuilding.tier}`}
                </span>
              </div>
              <p className="mt-1 mb-0 text-xs text-[var(--ink-muted)]">
                {hoveredBuilding.placeholder
                  ? `Planned in ${hoveredBuilding.districtName}. Coming soon.`
                  : hoveredBuilding.tldr}
              </p>
            </aside>
          )}

          {activeTourStep && tourStep !== null && (
            <aside
              aria-label="Guided tour"
              data-testid="world-guided-tour"
              className="absolute right-3 bottom-16 left-3 z-20 mx-auto max-w-md rounded-lg border-2 border-[var(--blueprint)] bg-[var(--paper-elevated)] p-4 shadow-xl sm:right-auto"
            >
              <p className="m-0 font-mono-code text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                Guide · Step {tourStep + 1} of {TOUR_STEPS.length}
              </p>
              <h2 className="mt-1 font-display text-base font-bold text-[var(--ink)]">
                {activeTourStep.title}
              </h2>
              <p className="mt-1 mb-0 text-sm text-[var(--ink-muted)]">{activeTourStep.body}</p>
              <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                <button
                  type="button"
                  data-testid="tour-skip"
                  onClick={completeTour}
                  className="inline-flex min-h-11 items-center rounded-md border border-[var(--border)] bg-[var(--paper)] px-3 text-xs font-semibold text-[var(--ink)]"
                >
                  Skip tour
                </button>
                <button
                  type="button"
                  data-testid="tour-next"
                  onClick={advanceTour}
                  className="inline-flex min-h-11 items-center rounded-md bg-[var(--blueprint)] px-3 text-xs font-semibold text-[var(--blueprint-ink)]"
                >
                  {tourStep >= TOUR_STEPS.length - 1 ? 'Done' : 'Next'}
                </button>
              </div>
            </aside>
          )}

          <div
            data-testid="world-proximity"
            className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--paper-elevated)] px-4 py-2.5"
          >
            {nearbyBuilding ? (
              nearbyBuilding.enterable && nearbyBuilding.href ? (
                <>
                  <div className="text-sm text-[var(--ink)]">
                    <span className="font-semibold">At door: {nearbyBuilding.title}</span>
                    <span className="ml-2 font-mono-code text-xs text-[var(--ink-muted)]">
                      {nearbyBuilding.districtName} · Press E or Enter
                    </span>
                  </div>
                  <a
                    href={nearbyBuilding.href}
                    data-testid="world-enter-link"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-md bg-[var(--blueprint)] px-3.5 py-2 font-display text-sm font-semibold text-[var(--blueprint-ink)] no-underline"
                  >
                    <DoorOpen className="h-4 w-4" aria-hidden="true" />
                    Open topic
                  </a>
                </>
              ) : (
                <div className="text-sm text-[var(--ink-muted)]">
                  <span className="font-semibold text-[var(--ink)]">{nearbyBuilding.title}</span> ·
                  Planned building (Coming soon — not yet enterable)
                </div>
              )
            ) : (
              <p className="m-0 font-mono-code text-xs text-[var(--ink-muted)]">
                Walk onto a glowing doorway with Arrow keys, WASD, or click a tile. Press Esc to
                exit map controls.
              </p>
            )}
          </div>
        </div>

        {/* Live Minimap & Controls Rail */}
        <aside aria-label="District minimap and movement controls" className="space-y-4">
          <div className="surface-card p-3">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="m-0 flex items-center gap-1.5 font-display text-sm font-bold text-[var(--ink)]">
                <Compass className="h-4 w-4" aria-hidden="true" />
                Minimap
              </h2>
              <span className="font-mono-code text-[11px] text-[var(--ink-muted)]">
                16 districts
              </span>
            </div>

            <svg
              aria-hidden="true"
              viewBox={`0 0 ${layout.width} ${layout.height}`}
              className="mb-2.5 h-36 w-full rounded border border-[var(--border)] bg-[var(--paper-recessed)]"
            >
              {layout.districts.map((dist) => (
                <rect
                  key={dist.id}
                  x={dist.bounds.x}
                  y={dist.bounds.y}
                  width={dist.bounds.w}
                  height={dist.bounds.h}
                  fill={dist.accentHex}
                  fillOpacity={dist.id === activeDistrictId ? 0.25 : 0.11}
                  stroke={dist.accentHex}
                  strokeWidth={0.5}
                />
              ))}
              {layout.buildings.map((b) => {
                const progState: BuildingProgressState = b.placeholder
                  ? 'placeholder'
                  : (buildingProgressMap[b.id] ?? 'unseen');
                return (
                  <rect
                    key={b.id}
                    x={b.rect.x}
                    y={b.rect.y}
                    width={b.rect.w}
                    height={b.rect.h}
                    fill={MINIMAP_PROGRESS_FILL[progState]}
                    opacity={b.placeholder ? 0.55 : 1}
                  />
                );
              })}
              <circle
                cx={playerTile.x + 0.5}
                cy={playerTile.y + 0.5}
                r={1.7}
                fill="#ffffff"
                stroke="#123a5c"
                strokeWidth={0.9}
              />
            </svg>

            <fieldset className="m-0 grid grid-cols-4 gap-1.5 border-0 p-0">
              <legend className="sr-only">Fast jump by district</legend>
              {layout.districts.map((dist) => {
                const isCurrent = dist.id === activeDistrictId;
                const distBuildings = layout.buildings.filter((b) => b.district === dist.id);
                const liveInDist = distBuildings.filter((b) => b.enterable).length;
                return (
                  <button
                    key={dist.id}
                    type="button"
                    onClick={() => {
                      controllerRef.current?.teleportToDistrict(dist.id);
                      viewportRef.current?.focus();
                      setAnnouncement(`Jumped to ${dist.name} gate.`);
                    }}
                    title={`${dist.name} (${liveInDist} live, ${distBuildings.length - liveInDist} planned)`}
                    className={`flex min-h-11 flex-col items-start justify-between rounded border p-1.5 text-left transition-none ${
                      isCurrent
                        ? 'border-[var(--blueprint)] bg-[var(--paper-recessed)]'
                        : 'border-[var(--border)] bg-[var(--paper)] hover:border-[var(--border-strong)]'
                    }`}
                    style={{ borderTop: `3px solid ${dist.accentHex}` }}
                  >
                    <span className="line-clamp-1 font-mono-code text-[10px] font-bold text-[var(--ink)]">
                      {dist.name.split(' ')[0]}
                    </span>
                    <span className="font-mono-code text-[9px] text-[var(--ink-muted)]">
                      {liveInDist}/{distBuildings.length}
                    </span>
                  </button>
                );
              })}
            </fieldset>

            <div className="mt-3 flex flex-wrap gap-2 font-mono-code text-[10px] text-[var(--ink-muted)]">
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#2f7fd1]" />
                New
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#f0b429]" />
                Visited
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#38c98d]" />
                Learned
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#8a99ad]" />
                Coming soon
              </span>
            </div>
          </div>

          <div className="surface-card p-3">
            <h2 className="m-0 font-display text-sm font-bold text-[var(--ink)]">D-Pad Controls</h2>
            <p className="mt-0.5 mb-2 font-mono-code text-[11px] text-[var(--ink-muted)]">
              Ctrl/Cmd+K fast-travels to any topic.
            </p>
            <div className="mx-auto grid w-36 grid-cols-3 gap-1.5">
              <span />
              <button
                type="button"
                aria-label="Move north"
                data-testid="dpad-up"
                onClick={() => stepMove(0, -1)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--border-strong)]"
              >
                <ArrowUp className="h-4 w-4" aria-hidden="true" />
              </button>
              <span />
              <button
                type="button"
                aria-label="Move west"
                data-testid="dpad-left"
                onClick={() => stepMove(-1, 0)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--border-strong)]"
              >
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Enter nearby building"
                data-testid="dpad-enter"
                disabled={!nearbyBuilding?.enterable}
                onClick={() => controllerRef.current?.enterNearbyBuilding()}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--blueprint)] text-[var(--blueprint-ink)] disabled:opacity-40"
              >
                <DoorOpen className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-label="Move east"
                data-testid="dpad-right"
                onClick={() => stepMove(1, 0)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--border-strong)]"
              >
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <span />
              <button
                type="button"
                aria-label="Move south"
                data-testid="dpad-down"
                onClick={() => stepMove(0, 1)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--paper)] text-[var(--ink)] hover:border-[var(--border-strong)]"
              >
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </button>
              <span />
            </div>
          </div>
        </aside>
      </div>

      {/* Visually-hidden full DOM mirror for screen readers & list-view parity */}
      <nav
        aria-label="All buildings on the world map"
        className="sr-only"
        data-testid="world-sr-list"
      >
        <ul>
          {layout.buildings.map((b) => (
            <li key={b.id}>
              {b.enterable && b.href ? (
                <a href={b.href}>
                  {b.title} — {b.districtName} ({b.landmark})
                </a>
              ) : (
                <span>
                  {b.title} — {b.districtName} (Coming soon)
                </span>
              )}
            </li>
          ))}
        </ul>
      </nav>
    </section>
  );
}
