import { describe, expect, it } from "vitest";
import { gameSourceUrl, parseGameSource, pickGameSource, splitEventId } from "./source";
import { parseGpRef } from "./deeplink-parse";

describe("game source references", () => {
  it("accepts every kind GP sends, splitting at the first colon", () => {
    expect(parseGameSource("stay:45")).toEqual({ kind: "stay", id: "45" });
    expect(parseGameSource("event:12-2026-11-20T23:00:00.000Z")).toEqual({ kind: "event", id: "12-2026-11-20T23:00:00.000Z" });
    expect(parseGameSource("grocery:2026-11-17")).toEqual({ kind: "grocery", id: "2026-11-17" });
    expect(parseGameSource("restock:sup_9-2026-11-18")).toEqual({ kind: "restock", id: "sup_9-2026-11-18" });
    expect(parseGameSource("chore:cmx123abc")).toEqual({ kind: "chore", id: "cmx123abc" });
    expect(parseGpRef("chore:c1")).toEqual({ kind: "chore", id: "c1" });
  });
  it("rejects unknown kinds, empty ids, junk characters and oversize ids", () => {
    for (const bad of ["poll:1", "stay:", ":1", "stay", "", "stay:a b", "stay:<script>", `stay:${"x".repeat(151)}`, "stay:../etc"]) {
      expect(parseGameSource(bad)).toBeNull();
    }
    expect(parseGameSource(null)).toBeNull();
  });
  it("splits event ids into eventId and occurrence", () => {
    expect(splitEventId("12-2026-11-20T23:00:00.000Z")).toEqual({ eventId: "12", occurrence: "2026-11-20T23:00:00.000Z" });
    expect(splitEventId("ev-abc-2026-11-20T23:00:00.000Z")).toEqual({ eventId: "ev-abc", occurrence: "2026-11-20T23:00:00.000Z" });
    expect(splitEventId("99")).toEqual({ eventId: "99", occurrence: null });
  });
  it("builds back-link URLs: stays and events only", () => {
    const base = "https://game-palace.chiyoung.kim/";
    expect(gameSourceUrl(base, "stay:45")).toBe("https://game-palace.chiyoung.kim/my-stays/45");
    expect(gameSourceUrl(base, "event:12-2026-11-20T23:00:00.000Z")).toBe(
      "https://game-palace.chiyoung.kim/welcome/events/12?o=2026-11-20T23%3A00%3A00.000Z",
    );
    expect(gameSourceUrl(undefined, "stay:1")).toBe("https://game-palace.chiyoung.kim/my-stays/1");
    expect(gameSourceUrl(base, "grocery:2026-11-17")).toBeNull();
    expect(gameSourceUrl(base, "restock:s-2026-11-18")).toBeNull();
    expect(gameSourceUrl(base, "chore:c")).toBeNull();
    expect(gameSourceUrl(base, "junk")).toBeNull();
    expect(gameSourceUrl(base, null)).toBeNull();
  });
  it("persists a source only for valid values on new expenses, never on edits", () => {
    expect(pickGameSource("stay:45", false)).toBe("stay:45");
    expect(pickGameSource("stay:45", true)).toBeNull();
    expect(pickGameSource("evil:1", false)).toBeNull();
    expect(pickGameSource(null, false)).toBeNull();
    expect(pickGameSource(undefined, false)).toBeNull();
  });
});
