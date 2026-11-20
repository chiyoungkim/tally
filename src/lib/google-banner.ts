export const BANNER_STORAGE_KEY = "tally.google-banner-dismissed-at";
export const BANNER_DISMISS_MS = 14 * 24 * 60 * 60 * 1000;

/** `eligible` = has a password, no Google linked, Google configured. Never shown unless eligible. */
export function shouldShowGoogleBanner(opts: {
  eligible: boolean;
  dismissedAt: number | null;
  now: number;
}): boolean {
  if (!opts.eligible) return false;
  if (opts.dismissedAt === null || !Number.isFinite(opts.dismissedAt)) return true;
  // A timestamp from the future (clock change / tampering) shouldn't hide the banner forever.
  if (opts.dismissedAt > opts.now) return true;
  return opts.now - opts.dismissedAt >= BANNER_DISMISS_MS;
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;

export function readDismissedAt(storage?: StorageLike): number | null {
  try {
    const s = storage ?? window.localStorage;
    const raw = s.getItem(BANNER_STORAGE_KEY);
    if (raw === null) return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

export function writeDismissedAt(now: number, storage?: StorageLike): void {
  try {
    (storage ?? window.localStorage).setItem(BANNER_STORAGE_KEY, String(now));
  } catch {
    // storage unavailable (private mode etc.): dismissal just won't be remembered
  }
}
