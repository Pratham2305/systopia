import { encodeShareState } from '@systopia/viz-core';

export async function persistAndCopyShareState<T extends Record<string, unknown>>(
  state: T,
): Promise<boolean> {
  const fragment = encodeShareState(state);
  if (typeof window !== 'undefined') {
    window.history.replaceState(null, '', `#${fragment}`);
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(window.location.href);
        return true;
      } catch {
        return false;
      }
    }
  }
  return false;
}
