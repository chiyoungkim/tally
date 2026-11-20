import { describe, expect, it } from "vitest";
import {
  BANNER_DISMISS_MS,
  BANNER_STORAGE_KEY,
  readDismissedAt,
  shouldShowGoogleBanner,
  writeDismissedAt,
} from "./google-banner";

const now = 1_800_000_000_000;

describe("shouldShowGoogleBanner", () => {
  it("shows for eligible people who never dismissed it", () => {
    expect(shouldShowGoogleBanner({ eligible: true, dismissedAt: null, now })).toBe(true);
  });
  it("never shows when not eligible (Google already linked, no password, or not configured)", () => {
    expect(shouldShowGoogleBanner({ eligible: false, dismissedAt: null, now })).toBe(false);
    expect(shouldShowGoogleBanner({ eligible: false, dismissedAt: now - 10 * BANNER_DISMISS_MS, now })).toBe(false);
  });
  it("stays hidden for 14 days after dismissal, then returns", () => {
    expect(shouldShowGoogleBanner({ eligible: true, dismissedAt: now - BANNER_DISMISS_MS + 1, now })).toBe(false);
    expect(shouldShowGoogleBanner({ eligible: true, dismissedAt: now - BANNER_DISMISS_MS, now })).toBe(true);
  });
  it("ignores garbage and future timestamps", () => {
    expect(shouldShowGoogleBanner({ eligible: true, dismissedAt: NaN, now })).toBe(true);
    expect(shouldShowGoogleBanner({ eligible: true, dismissedAt: now + 5000, now })).toBe(true);
  });
});

describe("dismissal storage", () => {
  const mem = () => {
    const m = new Map<string, string>();
    return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
  };
  it("round-trips", () => {
    const s = mem();
    writeDismissedAt(now, s);
    expect(s.getItem(BANNER_STORAGE_KEY)).toBe(String(now));
    expect(readDismissedAt(s)).toBe(now);
  });
  it("tolerates throwing or junk storage", () => {
    const boom = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readDismissedAt(boom)).toBeNull();
    expect(() => writeDismissedAt(now, boom)).not.toThrow();
    expect(readDismissedAt({ getItem: () => "abc", setItem: () => {} })).toBeNull();
  });
});
