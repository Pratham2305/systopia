export function getCappedDevicePixelRatio(rawDpr: number | undefined, liteMode: boolean): number {
  const safe = typeof rawDpr === 'number' && Number.isFinite(rawDpr) && rawDpr > 0 ? rawDpr : 1;
  return Math.min(safe, liteMode ? 1 : 2);
}

export function detectAutoLiteMode(nav?: {
  hardwareConcurrency?: number;
  deviceMemory?: number;
}): boolean {
  const target =
    nav ??
    (typeof navigator !== 'undefined'
      ? (navigator as { hardwareConcurrency?: number; deviceMemory?: number })
      : undefined);
  if (!target) return false;
  if (
    typeof target.hardwareConcurrency === 'number' &&
    target.hardwareConcurrency > 0 &&
    target.hardwareConcurrency <= 2
  ) {
    return true;
  }
  if (
    typeof target.deviceMemory === 'number' &&
    target.deviceMemory > 0 &&
    target.deviceMemory <= 2
  ) {
    return true;
  }
  return false;
}
