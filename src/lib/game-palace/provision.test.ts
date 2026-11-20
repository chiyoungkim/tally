import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createTestDb, hasTestDb, makePerson, resetDb } from "@/test/db";
import { handleProvisionRequest } from "./endpoint";
import { linkPersonToGp, type AuditFn } from "./provision";
import { ReplayCache, signRequest } from "./sign";

const SECRET = "test-link-secret-0123456789abcdef";
const PATH = "/api/integrations/game-palace/people";

describe.skipIf(!hasTestDb)("POST /api/integrations/game-palace/people (real Postgres)", () => {
  let db: PrismaClient;
  let audits: { personId: string; action: string; changes: unknown }[];
  const audit: AuditFn = async (personId, action, changes) => {
    audits.push({ personId, action, changes });
  };
  const saved = process.env.GAME_PALACE_LINK_SECRET;

  beforeEach(async () => {
    db ??= createTestDb();
    await db.auditLog.deleteMany();
    await resetDb(db);
    audits = [];
    process.env.GAME_PALACE_LINK_SECRET = SECRET;
  });
  afterEach(() => {
    if (saved === undefined) delete process.env.GAME_PALACE_LINK_SECRET;
    else process.env.GAME_PALACE_LINK_SECRET = saved;
  });
  afterAll(async () => {
    await db?.$disconnect();
  });

  let tick = 0;
  async function call(body: unknown, over: { signed?: boolean; secret?: string; signedAt?: number; raw?: string } = {}) {
    const rawBody = over.raw ?? JSON.stringify(body);
    // Distinct timestamps keep identical bodies from tripping replay protection across calls.
    const now = Date.now() + tick++ * 1000;
    return handleProvisionRequest({
      db,
      audit,
      method: "POST",
      pathWithQuery: PATH,
      rawBody,
      signatureHeader:
        over.signed === false ? null : signRequest({ secret: over.secret ?? SECRET, method: "POST", pathWithQuery: PATH, body: rawBody, now: over.signedAt ?? now }),
      now,
      replayCache: new ReplayCache(),
    });
  }

  it("404s when the secret is not configured (never 500)", async () => {
    delete process.env.GAME_PALACE_LINK_SECRET;
    const r = await call({ gpUserId: "g1", name: "A", email: null });
    expect(r.status).toBe(404);
  });

  it("401s with no detail for missing/bad/stale/replayed signatures", async () => {
    const body = { gpUserId: "g1", name: "Alex", email: "a@x.com" };
    expect((await call(body, { signed: false })).status).toBe(401);
    expect((await call(body, { secret: "wrong" }))).toEqual({ status: 401, body: {} });
    expect((await call(body, { signedAt: Date.now() - 600_000 })).status).toBe(401);
    // replay
    const raw = JSON.stringify(body);
    const now = Date.now();
    const cache = new ReplayCache();
    const header = signRequest({ secret: SECRET, method: "POST", pathWithQuery: PATH, body: raw, now });
    const mk = () => handleProvisionRequest({ db, audit, method: "POST", pathWithQuery: PATH, rawBody: raw, signatureHeader: header, now, replayCache: cache });
    expect((await mk()).status).toBe(200);
    expect((await mk()).status).toBe(401);
    expect(await db.person.count()).toBe(1);
  });

  it("400s on an invalid body (after a valid signature)", async () => {
    expect((await call({ name: "x" })).status).toBe(400);
    expect((await call({ gpUserId: "g", name: "x", email: "not-an-email" })).status).toBe(400);
    expect((await call(null, { raw: "{nope" })).status).toBe(400);
  });

  it("created: new MEMBER with lowercased email, no password, never admin", async () => {
    const r = await call({ gpUserId: "g1", name: "Alex Kim", email: "Alex@Example.COM" });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ status: "created", isGhost: false });
    const p = await db.person.findUniqueOrThrow({ where: { gamePalaceUserId: "g1" } });
    expect(p).toMatchObject({ email: "alex@example.com", role: "MEMBER", isGhost: false, passwordHash: null });
    expect((r.body as { tallyPersonId: string }).tallyPersonId).toBe(p.id);
  });

  it("created_ghost: no email -> ghost with the gp id", async () => {
    const r = await call({ gpUserId: "g2", name: "Guest Gus", email: null });
    expect(r.body).toMatchObject({ status: "created_ghost", isGhost: true });
    const p = await db.person.findUniqueOrThrow({ where: { gamePalaceUserId: "g2" } });
    expect(p).toMatchObject({ isGhost: true, email: null, passwordHash: null, role: "MEMBER" });
  });

  it("exists: idempotent, changes nothing, creates no duplicate or audit", async () => {
    await call({ gpUserId: "g1", name: "Alex", email: "a@x.com" });
    audits = [];
    const r = await call({ gpUserId: "g1", name: "Renamed", email: "other@x.com" });
    expect(r.body).toMatchObject({ status: "exists" });
    expect(await db.person.count()).toBe(1);
    expect((await db.person.findFirstOrThrow()).name).toBe("Alex");
    expect(audits).toHaveLength(0);
  });

  it("linked: matches an existing person by email case-insensitively and never touches their role", async () => {
    const admin = await makePerson(db, { email: "Boss@Example.com", role: "ADMIN" });
    const r = await call({ gpUserId: "g9", name: "Boss", email: "boss@example.com" });
    expect(r.body).toMatchObject({ status: "linked", tallyPersonId: admin.id });
    const after = await db.person.findUniqueOrThrow({ where: { id: admin.id } });
    expect(after).toMatchObject({ gamePalaceUserId: "g9", role: "ADMIN", passwordHash: "x" });
    const member = await makePerson(db, { email: "m@example.com" });
    await call({ gpUserId: "g10", name: "M", email: "M@example.com" });
    expect((await db.person.findUniqueOrThrow({ where: { id: member.id } })).role).toBe("MEMBER");
  });

  it("409 linked_elsewhere when the person is linked to a different gp user", async () => {
    await makePerson(db, { email: "a@example.com", gamePalaceUserId: "other-gp" });
    const r = await call({ gpUserId: "g-new", name: "A", email: "a@example.com" });
    expect(r).toEqual({ status: 409, body: { error: "linked_elsewhere" } });
    expect(await db.person.count()).toBe(1);
    expect((await db.person.findFirstOrThrow()).gamePalaceUserId).toBe("other-gp");
  });

  it("409 ambiguous_email when two people differ only by email case", async () => {
    await makePerson(db, { email: "dup@example.com" });
    await makePerson(db, { email: "DUP@example.com" });
    const r = await call({ gpUserId: "g1", name: "D", email: "dup@example.com" });
    expect(r.status).toBe(409);
  });

  it("records an AuditLog entry for create and link (not for exists)", async () => {
    await call({ gpUserId: "g1", name: "A", email: "a@x.com" });
    const m = await makePerson(db, { email: "m@x.com" });
    await call({ gpUserId: "g2", name: "M", email: "m@x.com" });
    await call({ gpUserId: "g1", name: "A", email: "a@x.com" });
    expect(audits.map((a) => a.action)).toEqual(["CREATE", "UPDATE"]);
    expect(audits[1].personId).toBe(m.id);
  });

  it("a Google sign-in for the provisioned email finds the account (no password to retire)", async () => {
    await call({ gpUserId: "g1", name: "A", email: "a@x.com" });
    const { signInWithGoogle } = await import("../google-auth");
    const r = await signInWithGoogle(db, { providerAccountId: "s", email: "A@x.com", emailVerified: true });
    expect(r.ok).toBe(true);
  });
});

describe.skipIf(!hasTestDb)("linkPersonToGp (admin manual link)", () => {
  let db: PrismaClient;
  beforeEach(async () => {
    db ??= createTestDb();
    await resetDb(db);
  });
  afterAll(async () => {
    await db?.$disconnect();
  });

  it("links a ghost, is idempotent, refuses a gp id used by another person, refuses re-pointing", async () => {
    const ghost = await makePerson(db, { isGhost: true, email: null, passwordHash: null });
    const other = await makePerson(db, { gamePalaceUserId: "g-used", name: "Taken Tia" });
    expect(await linkPersonToGp(db, ghost.id, "g1")).toEqual({ ok: true });
    expect(await linkPersonToGp(db, ghost.id, "g1")).toEqual({ ok: true });
    const used = await linkPersonToGp(db, ghost.id, "g-used");
    expect(used.ok).toBe(false);
    expect(await linkPersonToGp(db, ghost.id, "g2")).toMatchObject({ ok: false });
    const r = await linkPersonToGp(db, (await makePerson(db)).id, "g-used");
    expect(r).toMatchObject({ ok: false });
    expect((r as { error: string }).error).toContain(other.name);
  });
});
