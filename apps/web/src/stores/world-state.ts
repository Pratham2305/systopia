import { detectAutoLiteMode, type WorldPersistenceState } from '@systopia/world/data';

const SETTINGS_KEY = 'systopia.v1.settings';
const WORLD_KEY = 'systopia.v1.world';

export interface StoredSettings {
  theme?: 'light' | 'dark' | 'system';
  reducedMotion?: 'system' | 'on' | 'off';
  lite?: 'auto' | 'on' | 'off';
  sound?: boolean;
  fogOfWar?: boolean;
  showStreak?: boolean;
}

export function readStoredSettings(): StoredSettings {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return typeof parsed === 'object' && parsed !== null ? (parsed as StoredSettings) : {};
  } catch {
    return {};
  }
}

export function writeStoredSettings(patch: Partial<StoredSettings>): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = readStoredSettings();
    window.localStorage.setItem(
      SETTINGS_KEY,
      JSON.stringify({
        reducedMotion: 'system',
        lite: 'auto',
        sound: false,
        fogOfWar: false,
        showStreak: true,
        ...existing,
        ...patch,
      }),
    );
  } catch {
    // Storage unavailable; keep transient session state.
  }
}

export function resolveInitialLiteMode(): boolean {
  const settings = readStoredSettings();
  if (settings.lite === 'on') return true;
  if (settings.lite === 'off') return false;
  return detectAutoLiteMode();
}

export function readWorldState(fallbackSpawn: { x: number; y: number }): WorldPersistenceState {
  const fallback: WorldPersistenceState = {
    schema: 1,
    x: fallbackSpawn.x,
    y: fallbackSpawn.y,
    zoom: 1,
    toured: false,
  };
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(WORLD_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<WorldPersistenceState> | null;
    if (!parsed || parsed.schema !== 1) return fallback;
    return {
      schema: 1,
      x: typeof parsed.x === 'number' && Number.isFinite(parsed.x) ? parsed.x : fallbackSpawn.x,
      y: typeof parsed.y === 'number' && Number.isFinite(parsed.y) ? parsed.y : fallbackSpawn.y,
      zoom:
        typeof parsed.zoom === 'number' && parsed.zoom >= 0.65 && parsed.zoom <= 2
          ? parsed.zoom
          : 1,
      toured: Boolean(parsed.toured),
    };
  } catch {
    return fallback;
  }
}

export function writeWorldState(
  patch: Partial<WorldPersistenceState>,
  fallbackSpawn: { x: number; y: number },
): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readWorldState(fallbackSpawn);
    window.localStorage.setItem(
      WORLD_KEY,
      JSON.stringify({
        ...current,
        ...patch,
        schema: 1,
      }),
    );
  } catch {
    // Storage blocked or full; ignore cleanly.
  }
}
