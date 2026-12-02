(() => {
  const STORAGE_KEY = 'systopia.v1.settings';
  let preferred = 'system';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (
        parsed &&
        (parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system')
      ) {
        preferred = parsed.theme;
      }
    }
  } catch {
    // Storage unavailable (private mode or blocked); fall back to OS preference.
  }

  const resolved =
    preferred === 'system'
      ? window.matchMedia?.('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light'
      : preferred;

  document.documentElement.setAttribute('data-theme', resolved);
  document.documentElement.style.colorScheme = resolved;
})();
