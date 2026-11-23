import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createTestDb, hasTestDb, makePerson, resetDb } from "@/test/db";
import { startMockGp, type MockGp } from "@/test/mock-gp";
import { buildDeepLink } from "./deeplink";
import type { GpTrip } from "./types";

const SECRET = "deeplink-secret-0123456789abcdef";
const EVENT_ID = "12-2026-11-20T23:00:00.000Z";

describe.skipIf(!hasTestDb)("deep link (contract section 4), receiving side", () => {
  let db: PrismaClient;
  let gp: MockGp;
  let me: { id: string };
  const env = { ...process.env };

  beforeAll(async () => {
    db = createTestDb();
    gp = await startMockGp(SECRET);
  });
  afterAll(async () => {
    await gp.close();
    await db.$disconnect();
  });
  beforeEach(async () => {
    await db.expense.deleteMany();
    await resetDb(db);
    me = await makePerson(db, { email: "me@example.com", name: "Me" });
    process.env.GAME_PALACE_BASE_URL = gp.url;
    process.env.GAME_PALACE_LINK_SECRET = SECRET;
    gp.requests.length = 0;
    const trip = (kind: "stay" | "event", id: string): GpTrip => ({
      kind,
      id,
      title: kind === "stay" ? "Alex & Sam" : "D&D night",
      start: "2026-11-20T23:00:00.000Z",
      localDate: "2026-11-20",
      end: "2026-11-21T03:00:00.000Z",
      place: "Game Palace",
      people: [
        { gpUserId: "g_me", name: "Me", email: "me@example.com" },
        { gpUserId: "g_z", name: "Zed", email: "zed@example.com" },
      ],
    });
    gp.setTrips([trip("stay", "45"), trip("event", EVENT_ID)]);
    gp.setPeople([
      { gpUserId: "g_a", name: "Ann From GP", email: "ann@example.com", disabled: false },
      { gpUserId: "g_b", name: "Ben From GP", email: null, disabled: false },
    ]);
  });
  afterEach(() => {
    process.env = { ...env };
  });

  const tripRequests = () => gp.requests.filter((r) => r.path.includes("/trips"));

  it("stay: fetches the trip from GP and matches people", async () => {
    const r = await buildDeepLink({ gp: "stay:45", amount: "30" }, me.id, { db });
    expect(r).toMatchObject({ amount: "30", usedFallback: false, trip: { source: "stay:45", title: "Alex & Sam", date: "2026-11-20" } });
    expect(tripRequests()).toHaveLength(1);
  });

  it("event: ids containing ':' and '-' round-trip to GP; the link's title/date win", async () => {
    const r = await buildDeepLink({ gp: `event:${EVENT_ID}`, occasion: "Game night", date: "2026-11-21" }, me.id, { db });
    expect(r).toMatchObject({ usedFallback: false, trip: { source: `event:${EVENT_ID}`, title: "Game night", date: "2026-11-21" } });
    expect(tripRequests()[0]).toMatchObject({ signatureOk: true });
  });

  it("an event GP can't describe falls back to the link params and says so", async () => {
    const r = await buildDeepLink({ gp: "event:999-2026-01-01T00:00:00.000Z", occasion: "Mystery", people: "g_a" }, me.id, { db });
    expect(r).toMatchObject({ usedFallback: true, trip: { title: "Mystery" } });
  });

  for (const [gpRef, title] of [
    ["grocery:2026-11-17", "Grocery run"],
    ["restock:sup_9-2026-11-18", "Restock"],
    ["chore:cmx123abc", "Chore"],
  ] as const) {
    it(`${gpRef.split(":")[0]}: no trip call, prefilled from the link only, no error`, async () => {
      const ann = await makePerson(db, { name: "Ann Local", email: "ANN@example.com" });
      const r = await buildDeepLink(
        { gp: gpRef, date: "2026-11-17", amount: "84.20", people: "g_a,g_b", names: `${encodeURIComponent("Pat, Plus One")},Cal` },
        me.id,
        { db },
      );
      expect(tripRequests()).toHaveLength(0); // never asks GP for a trip
      expect(r).toBeDefined();
      expect(r).toMatchObject({ amount: "84.20", usedFallback: false, trip: { source: gpRef, title, date: "2026-11-17" } });
      const byName = Object.fromEntries(r!.trip.people.map((p) => [p.name, p]));
      expect(byName["Ann From GP"].personId).toBe(ann.id); // names/emails enriched from GP's people list -> email match
      expect(byName["Ben From GP"].personId).toBeNull();
      expect(byName["Pat, Plus One"]).toMatchObject({ gpUserId: null, personId: null }); // decoded name
      expect(byName["Cal"].personId).toBeNull();
      expect((await db.person.findUniqueOrThrow({ where: { id: ann.id } })).gamePalaceUserId).toBe("g_a");
    });
  }

  it("non-trip kinds still work when GP is unreachable (placeholder names, no error)", async () => {
    process.env.GAME_PALACE_BASE_URL = "http://127.0.0.1:1";
    const r = await buildDeepLink({ gp: "grocery:2026-11-17", people: "g_a", occasion: "Costco" }, me.id, { db });
    expect(r).toMatchObject({ usedFallback: false, trip: { title: "Costco" } });
    expect(r!.trip.people[0].personId).toBeNull();
  });

  it("ignores junk: bad amount, bad date, unknown kind, unconfigured", async () => {
    const r = await buildDeepLink({ gp: "chore:c1", amount: "-5", date: "tomorrow" }, me.id, { db });
    expect(r!.amount).toBe("");
    expect(r!.trip.date).not.toBe("tomorrow");
    expect(await buildDeepLink({ gp: "poll:1" }, me.id, { db })).toBeUndefined();
    expect(await buildDeepLink({}, me.id, { db })).toBeUndefined();
    delete process.env.GAME_PALACE_LINK_SECRET;
    expect(await buildDeepLink({ gp: "chore:c1" }, me.id, { db })).toBeUndefined();
  });
});

describe.skipIf(!hasTestDb)("Expense.gameSource column (migration applied)", () => {
  it("is nullable, plaintext, and round-trips", async () => {
    const db = createTestDb();
    await db.expense.deleteMany();
    await resetDb(db);
    const p = await makePerson(db);
    const g = await db.group.create({ data: { name: "G" } });
    const base = { date: new Date(), groupId: g.id, createdById: p.id, descriptionEnc: "x", amountEnc: "y" };
    const a = await db.expense.create({ data: { ...base, gameSource: "event:12-2026-11-20T23:00:00.000Z" } });
    const b = await db.expense.create({ data: base });
    expect((await db.expense.findUniqueOrThrow({ where: { id: a.id } })).gameSource).toBe("event:12-2026-11-20T23:00:00.000Z");
    expect((await db.expense.findUniqueOrThrow({ where: { id: b.id } })).gameSource).toBeNull();
    await db.expense.deleteMany();
    await db.group.deleteMany({ where: { id: g.id } });
    await resetDb(db);
    await db.$disconnect();
  });
});
