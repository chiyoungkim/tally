import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createTestDb, hasTestDb, makePerson, resetDb } from "@/test/db";
import { matchTripPeople } from "./match";
import { buildGpInitial, cleanAmount, isoDay, planGroup, tripDate, type GroupLite } from "./prefill";
import { parseGpRef } from "./deeplink-parse";

describe.skipIf(!hasTestDb)("matchTripPeople", () => {
  let db: PrismaClient;
  beforeEach(async () => {
    db ??= createTestDb();
    await resetDb(db);
  });
  afterAll(async () => {
    await db?.$disconnect();
  });

  it("1) by gamePalaceUserId, 2) by email case-insensitively (and records the link), 3) unmatched; never by name", async () => {
    const a = await makePerson(db, { name: "Alex", gamePalaceUserId: "g1", email: "different@x.com" });
    const b = await makePerson(db, { name: "Bea", email: "Bea@Example.com" });
    await makePerson(db, { name: "Cal Same Name" });
    const r = await matchTripPeople(db, [
      { gpUserId: "g1", name: "Alex", email: "alex@x.com" },
      { gpUserId: "g2", name: "Bea", email: "bea@example.com" },
      { gpUserId: "g3", name: "Cal Same Name", email: null },
      { gpUserId: null, name: "Guest Name Only", email: null },
    ]);
    expect(r.map((x) => [x.personId, x.matchedBy])).toEqual([[a.id, "gpUserId"], [b.id, "email"], [null, null], [null, null]]);
    expect((await db.person.findUniqueOrThrow({ where: { id: b.id } })).gamePalaceUserId).toBe("g2");
  });

  it("an email match linked to a DIFFERENT gp user is unmatched and left alone", async () => {
    const p = await makePerson(db, { email: "a@x.com", gamePalaceUserId: "other" });
    const r = await matchTripPeople(db, [{ gpUserId: "g1", name: "A", email: "a@x.com" }]);
    expect(r[0].personId).toBeNull();
    expect((await db.person.findUniqueOrThrow({ where: { id: p.id } })).gamePalaceUserId).toBe("other");
  });

  it("email match without a gp id matches but records no link; the same person twice appears once", async () => {
    const p = await makePerson(db, { email: "a@x.com" });
    const r = await matchTripPeople(db, [
      { gpUserId: null, name: "A", email: "a@x.com" },
      { gpUserId: "g1", name: "A again", email: "a@x.com" },
    ]);
    expect(r).toHaveLength(1);
    expect(r[0].personId).toBe(p.id);
  });
});

const grp = (id: string, memberIds: string[], extra: Partial<GroupLite> = {}): GroupLite => ({
  id,
  name: id,
  memberIds,
  defaultSplitType: "EQUAL",
  defaultSplitValues: {},
  ...extra,
});

describe("planGroup / buildGpInitial", () => {
  it("keeps the preferred group if it covers everyone, else the smallest covering group", () => {
    const groups = [grp("big", ["me", "a", "b", "c"]), grp("small", ["me", "a", "b"])];
    expect(planGroup(["me", "a", "b"], groups, "big")).toMatchObject({ kind: "keep", groupId: "big" });
    expect(planGroup(["me", "a", "b"], groups)).toMatchObject({ kind: "covering", groupId: "small" });
  });
  it("two people not in a shared group -> direct; solo -> none; 3+ uncovered -> needs_group", () => {
    expect(planGroup(["me", "a"], [grp("g", ["me", "b"])])).toEqual({ kind: "direct", groupId: null });
    expect(planGroup(["me"], [])).toEqual({ kind: "solo", groupId: null });
    expect(planGroup(["me", "a", "b"], [grp("g", ["me", "a"])])).toEqual({ kind: "needs_group", groupId: null });
  });
  it("fills occasion, date, participants (you first), payer, amount; EQUAL split for a subset of a group", () => {
    const groups = [grp("g", ["me", "a", "b", "c"], { defaultSplitType: "SHARES", defaultSplitValues: { me: "1", a: "2" } })];
    const { initial, plan } = buildGpInitial({
      title: "Vegas",
      date: "2026-12-01",
      amount: "120.50",
      participantIds: ["a", "me", "b"],
      groups,
      currentUserId: "me",
      homeCurrency: "USD",
    });
    expect(plan).toMatchObject({ kind: "covering", groupId: "g" });
    expect(initial).toMatchObject({
      occasion: "Vegas",
      date: "2026-12-01",
      amount: "120.50",
      groupId: "g",
      participantIds: ["me", "a", "b"],
      payers: [{ personId: "me", amount: "120.50" }],
      splitType: "EQUAL",
    });
  });
  it("uses the group's default split only when the split is exactly its members", () => {
    const groups = [grp("g", ["me", "a"], { defaultSplitType: "PERCENTAGE", defaultSplitValues: { me: "60", a: "40" } })];
    const { initial } = buildGpInitial({ title: "T", date: null, participantIds: ["a"], groups, currentUserId: "me", homeCurrency: "USD" });
    expect(initial).toMatchObject({ splitType: "PERCENTAGE", percentages: { me: "60", a: "40" } });
  });
  it("tripDate prefers GP's localDate, else the UTC day of start", () => {
    const start = "2026-11-21T02:00:00.000Z"; // 6pm on the 20th in US Pacific
    expect(tripDate({ start, localDate: "2026-11-20" })).toBe("2026-11-20");
    expect(tripDate({ start })).toBe("2026-11-21");
    expect(tripDate({ start, localDate: "bogus" })).toBe("2026-11-21");
    expect(tripDate({ start, localDate: null })).toBe("2026-11-21");
  });
  it("helpers", () => {
    expect(isoDay("2026-11-21T02:00:00.000Z")).toBe("2026-11-21");
    expect(isoDay("nope")).toBeNull();
    expect(cleanAmount("12.5")).toBe("12.5");
    expect(cleanAmount("-5")).toBe("");
    expect(cleanAmount("1e9")).toBe("");
    expect(cleanAmount(undefined)).toBe("");
    expect(parseGpRef("event:12-2026-11-21T02:00:00.000Z")).toEqual({ kind: "event", id: "12-2026-11-21T02:00:00.000Z" });
    expect(parseGpRef("stay:7")).toEqual({ kind: "stay", id: "7" });
    expect(parseGpRef("bogus:1")).toBeNull();
    expect(parseGpRef("stay:")).toBeNull();
    expect(parseGpRef(undefined)).toBeNull();
  });
});
