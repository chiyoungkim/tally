import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startMockGp, type MockGp } from "@/test/mock-gp";
import { getGpTrip, listGpPeople, listGpTrips } from "./client";
import type { GpTrip } from "./types";

const SECRET = "mock-gp-secret-0123456789abcdef";
const trip = (over: Partial<GpTrip> = {}): GpTrip => ({
  kind: "event",
  id: "12-2026-11-21T02:00:00.000Z",
  title: "D&D night",
  start: "2026-11-21T02:00:00.000Z",
  end: "2026-11-21T06:00:00.000Z",
  place: "Game Palace",
  people: [{ gpUserId: "g1", name: "Alex", email: "alex@example.com" }],
  ...over,
});

describe("Game Palace client (against a signature-verifying mock)", () => {
  let gp: MockGp;
  const env = { ...process.env };
  beforeAll(async () => {
    gp = await startMockGp(SECRET);
  });
  afterAll(async () => {
    await gp.close();
  });
  beforeEach(() => {
    process.env.GAME_PALACE_BASE_URL = gp.url;
    process.env.GAME_PALACE_LINK_SECRET = SECRET;
    process.env.GAME_PALACE_TIMEOUT_MS = "300";
    gp.requests.length = 0;
    gp.setDelayMs(0);
    gp.setTrips([trip(), trip({ kind: "stay", id: "7", title: "Alex & Sam", start: "2026-12-01T00:00:00.000Z" }), trip({ id: "x", people: [{ gpUserId: "z", name: "Zed", email: "z@example.com" }] })]);
    gp.setPeople([
      { gpUserId: "g1", name: "Alex Kim", email: "alex@example.com", disabled: false },
      { gpUserId: "g2", name: "Sam Lee", email: null, disabled: true },
    ]);
  });
  afterEach(() => {
    process.env = { ...env };
  });

  it("every request carries a valid signature; trips come back newest first, filtered by requester", async () => {
    const r = await listGpTrips("Alex@Example.com");
    expect(r.ok && r.data.map((t) => t.id)).toEqual(["7", "12-2026-11-21T02:00:00.000Z"]);
    expect(gp.requests.every((q) => q.signatureOk)).toBe(true);
    expect(gp.requests[0].email).toBe("alex@example.com"); // lowercased
  });

  it("single trip: ids with colons survive encoding and the signature still verifies", async () => {
    const r = await getGpTrip("event", "12-2026-11-21T02:00:00.000Z", "alex@example.com");
    expect(r.ok && r.data.title).toBe("D&D night");
    expect(gp.requests.at(-1)).toMatchObject({ signatureOk: true });
    expect(gp.requests.at(-1)!.path).toContain("12-2026-11-21T02%3A00%3A00.000Z");
  });

  it("parses the optional localDate and ignores a malformed one", async () => {
    gp.setTrips([trip({ localDate: "2026-11-20" }), trip({ id: "b", localDate: "11/20" as string })]);
    const r = await listGpTrips("alex@example.com");
    expect(r.ok && r.data.map((t) => t.localDate)).toEqual(expect.arrayContaining(["2026-11-20", undefined]));
  });

  it("a trip the requester can't see is a friendly not-found", async () => {
    const r = await getGpTrip("event", "x", "alex@example.com");
    expect(r).toEqual({ ok: false, message: expect.stringMatching(/Not found/) });
  });

  it("lists GP people with q", async () => {
    const r = await listGpPeople("sam");
    expect(r.ok && r.data).toEqual([{ gpUserId: "g2", name: "Sam Lee", email: null, disabled: true }]);
    expect(gp.requests.at(-1)!.path).toBe("/api/integrations/tally/people?q=sam");
  });

  it("a wrong secret surfaces a clear message, not an exception", async () => {
    process.env.GAME_PALACE_LINK_SECRET = "different";
    const r = await listGpTrips("alex@example.com");
    expect(r).toEqual({ ok: false, message: expect.stringMatching(/secret mismatch/) });
  });

  it("identical requests in the same second are never mistaken for replays", async () => {
    const results = await Promise.all([1, 2, 3].map(() => listGpTrips("alex@example.com")));
    expect(results.every((r) => r.ok)).toBe(true);
  });

  it("times out with a friendly message", async () => {
    gp.setDelayMs(1500);
    const r = await listGpTrips("alex@example.com");
    expect(r).toEqual({ ok: false, message: expect.stringMatching(/Couldn't reach the Game Palace/) });
  });

  it("an unreachable server is a friendly message", async () => {
    process.env.GAME_PALACE_BASE_URL = "http://127.0.0.1:1";
    expect(await listGpPeople()).toMatchObject({ ok: false, message: expect.stringMatching(/Couldn't reach/) });
  });

  it("when not configured nothing is sent", async () => {
    delete process.env.GAME_PALACE_LINK_SECRET;
    const r = await listGpTrips("alex@example.com");
    expect(r.ok).toBe(false);
    expect(gp.requests).toHaveLength(0);
  });

  it("tolerates junk in responses", async () => {
    gp.setTrips([trip({ title: "" }), trip({ people: [{ gpUserId: null, name: "  ", email: null }, { gpUserId: null, name: "Guest", email: "alex@example.com" }] })]);
    const r = await listGpTrips("alex@example.com");
    expect(r.ok && r.data).toHaveLength(1);
    expect(r.ok && r.data[0].people).toEqual([{ gpUserId: null, name: "Guest", email: "alex@example.com" }]);
  });
});
