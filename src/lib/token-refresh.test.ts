import { describe, expect, it, vi } from "vitest";
import {
  REFRESH_INTERVAL_MS,
  refreshToken,
  type PersonSnapshot,
  type SnapshotCache,
} from "./token-refresh";

const snap = (o: Partial<PersonSnapshot> = {}): PersonSnapshot => ({
  id: "p1",
  name: "Ann",
  email: "a@example.com",
  role: "MEMBER",
  archivedAt: null,
  isGhost: false,
  passwordRetired: false,
  ...o,
});
const T0 = 1_000_000;

describe("refreshToken", () => {
  it("does not hit the DB within 5 minutes", async () => {
    const fetchPerson = vi.fn();
    const token = { id: "p1", role: "MEMBER", checkedAt: T0 };
    const out = await refreshToken(token, { now: T0 + REFRESH_INTERVAL_MS - 1, fetchPerson });
    expect(out).toBe(token);
    expect(fetchPerson).not.toHaveBeenCalled();
  });

  it("updates a stale role/name after 5 minutes and stamps checkedAt", async () => {
    const fetchPerson = vi.fn().mockResolvedValue(snap({ role: "ADMIN", name: "Ann B" }));
    const token = { id: "p1", role: "MEMBER", name: "Ann", checkedAt: T0 };
    const now = T0 + REFRESH_INTERVAL_MS;
    const out = await refreshToken(token, { now, fetchPerson });
    expect(out).toMatchObject({ id: "p1", role: "ADMIN", name: "Ann B", checkedAt: now });
  });

  it("demotions take effect too", async () => {
    const fetchPerson = vi.fn().mockResolvedValue(snap({ role: "MEMBER" }));
    const out = await refreshToken(
      { id: "p1", role: "ADMIN", checkedAt: T0 },
      { now: T0 + REFRESH_INTERVAL_MS, fetchPerson },
    );
    expect(out?.role).toBe("MEMBER");
  });

  it("invalidates the session (null) when the person is archived, a ghost, or gone", async () => {
    const stale = { id: "p1", role: "ADMIN", checkedAt: T0 };
    const now = T0 + REFRESH_INTERVAL_MS;
    for (const result of [snap({ archivedAt: new Date() }), snap({ isGhost: true }), null]) {
      const out = await refreshToken(stale, { now, fetchPerson: async () => result });
      expect(out).toBeNull();
    }
  });

  it("treats tokens minted before this change (no checkedAt) as stale", async () => {
    const fetchPerson = vi.fn().mockResolvedValue(snap({ role: "ADMIN" }));
    const out = await refreshToken({ id: "p1", role: "MEMBER" }, { now: T0, fetchPerson });
    expect(fetchPerson).toHaveBeenCalledTimes(1);
    expect(out?.role).toBe("ADMIN");
  });

  it("rejects a token with no id", async () => {
    expect(await refreshToken({ checkedAt: T0 }, { now: T0, fetchPerson: vi.fn() })).toBeNull();
  });

  it("keeps the session when the DB read fails", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const token = { id: "p1", role: "MEMBER", checkedAt: T0 };
    const out = await refreshToken(token, {
      now: T0 + REFRESH_INTERVAL_MS,
      fetchPerson: async () => {
        throw new Error("db down");
      },
    });
    expect(out).toBe(token);
    err.mockRestore();
  });

  it("the shared cache bounds DB reads when the token timestamp can't be persisted", async () => {
    const cache: SnapshotCache = new Map();
    const fetchPerson = vi.fn().mockResolvedValue(snap({ role: "ADMIN" }));
    const stale = { id: "p1", role: "MEMBER", checkedAt: T0 };
    const t1 = T0 + REFRESH_INTERVAL_MS;
    await refreshToken(stale, { now: t1, fetchPerson, cache });
    const again = await refreshToken(stale, { now: t1 + 60_000, fetchPerson, cache });
    expect(fetchPerson).toHaveBeenCalledTimes(1);
    expect(again).toMatchObject({ role: "ADMIN", checkedAt: t1 });
    // ...and the cache itself expires after 5 minutes, so an archive is noticed.
    fetchPerson.mockResolvedValue(snap({ archivedAt: new Date() }));
    expect(await refreshToken(stale, { now: t1 + REFRESH_INTERVAL_MS, fetchPerson, cache })).toBeNull();
    expect(fetchPerson).toHaveBeenCalledTimes(2);
  });

  it("invalidates a credentials session once the password is retired, but keeps google sessions", async () => {
    const now = T0 + REFRESH_INTERVAL_MS;
    const fetchPerson = async () => snap({ passwordRetired: true });
    expect(await refreshToken({ id: "p1", method: "credentials", checkedAt: T0 }, { now, fetchPerson })).toBeNull();
    expect(await refreshToken({ id: "p1", checkedAt: T0 }, { now, fetchPerson })).toBeNull();
    expect(await refreshToken({ id: "p1", method: "google", checkedAt: T0 }, { now, fetchPerson })).toMatchObject({
      method: "google",
    });
  });

  it("keeps credentials sessions while the password is not retired", async () => {
    const out = await refreshToken(
      { id: "p1", method: "credentials", checkedAt: T0 },
      { now: T0 + REFRESH_INTERVAL_MS, fetchPerson: async () => snap() },
    );
    expect(out).not.toBeNull();
  });
});
