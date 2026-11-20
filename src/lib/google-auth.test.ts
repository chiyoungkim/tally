import { afterAll, beforeEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import {
  emailFromIdToken,
  handleGoogleCallback,
  linkGoogleToPerson,
  signInWithGoogle,
  unlinkGoogle,
} from "./google-auth";
import { signLinkState } from "./link-state";
import { createTestDb, hasTestDb, makePerson, resetDb } from "@/test/db";

const SECRET = "test-secret";
const g = (sub: string, email: string, extra: Record<string, unknown> = {}) => ({
  providerAccountId: sub,
  email,
  emailVerified: true,
  picture: "https://img.example/p.png",
  idToken: "a.b.c",
  ...extra,
});

describe.skipIf(!hasTestDb)("Google auth rules (real Postgres)", () => {
  let db: PrismaClient;
  beforeEach(async () => {
    db ??= createTestDb();
    await resetDb(db);
  });
  afterAll(async () => {
    await db?.$disconnect();
  });

  describe("signInWithGoogle", () => {
    it("requires a verified Google email", async () => {
      await makePerson(db, { email: "a@example.com" });
      const r = await signInWithGoogle(db, g("s1", "a@example.com", { emailVerified: false }));
      expect(r).toEqual({ ok: false, code: "google_unverified" });
      expect(await db.account.count()).toBe(0);
    });

    it("treats a missing email_verified claim as unverified", async () => {
      await makePerson(db, { email: "a@example.com" });
      const r = await signInWithGoogle(db, g("s1", "a@example.com", { emailVerified: undefined }));
      expect(r).toMatchObject({ ok: false, code: "google_unverified" });
    });

    it("matches the email case-insensitively and links on first sign-in", async () => {
      const p = await makePerson(db, { email: "Alice.Smith@Example.com" });
      const r = await signInWithGoogle(db, g("s1", "alice.smith@example.COM"));
      expect(r.ok && r.person.id).toBe(p.id);
      const acct = await db.account.findFirstOrThrow({ where: { userId: p.id } });
      expect(acct).toMatchObject({ provider: "google", providerAccountId: "s1", type: "oidc" });
    });

    it("refuses an unknown email and creates nothing", async () => {
      const r = await signInWithGoogle(db, g("s1", "nobody@example.com"));
      expect(r).toEqual({ ok: false, code: "google_no_account" });
      expect(await db.person.count()).toBe(0);
      expect(await db.account.count()).toBe(0);
    });

    it("refuses ghost people", async () => {
      await makePerson(db, { email: "ghost@example.com", isGhost: true, passwordHash: null });
      const r = await signInWithGoogle(db, g("s1", "ghost@example.com"));
      expect(r).toEqual({ ok: false, code: "google_inactive" });
      expect(await db.account.count()).toBe(0);
    });

    it("refuses archived people", async () => {
      await makePerson(db, { email: "old@example.com", archivedAt: new Date() });
      const r = await signInWithGoogle(db, g("s1", "old@example.com"));
      expect(r).toEqual({ ok: false, code: "google_inactive" });
      expect(await db.account.count()).toBe(0);
    });

    it("refuses an archived person even via an existing link", async () => {
      const p = await makePerson(db, { email: "old@example.com" });
      await signInWithGoogle(db, g("s1", "old@example.com"));
      await db.person.update({ where: { id: p.id }, data: { archivedAt: new Date() } });
      const r = await signInWithGoogle(db, g("s1", "old@example.com"));
      expect(r).toEqual({ ok: false, code: "google_inactive" });
    });

    it("refuses when two people differ only by email case (ambiguous)", async () => {
      await makePerson(db, { email: "dup@example.com" });
      await makePerson(db, { email: "DUP@example.com" });
      const r = await signInWithGoogle(db, g("s1", "dup@example.com"));
      expect(r).toEqual({ ok: false, code: "google_ambiguous" });
    });

    it("an existing link wins even if the Tally email later differs", async () => {
      const p = await makePerson(db, { email: "old@example.com" });
      await signInWithGoogle(db, g("s1", "old@example.com"));
      await db.person.update({ where: { id: p.id }, data: { email: "new@example.com" } });
      // Someone else now owns the Google email in Tally; the linked sub must still resolve to p.
      await makePerson(db, { email: "old@example.com" });
      const r = await signInWithGoogle(db, g("s1", "old@example.com"));
      expect(r.ok && r.person.id).toBe(p.id);
    });

    it("an existing link signs in even when the Google email matches no Tally email", async () => {
      const p = await makePerson(db, { email: "tally@example.com" });
      await db.account.create({
        data: { userId: p.id, type: "oidc", provider: "google", providerAccountId: "s9" },
      });
      const r = await signInWithGoogle(db, g("s9", "different@gmail.com"));
      expect(r.ok && r.person.id).toBe(p.id);
    });

    it("one Google account cannot end up linked to two people", async () => {
      const a = await makePerson(db, { email: "a@example.com" });
      const b = await makePerson(db, { email: "b@example.com" });
      await signInWithGoogle(db, g("s1", "a@example.com"));
      // Same Google sub now presents b's email: it still resolves to a, never to b.
      const r = await signInWithGoogle(db, g("s1", "b@example.com"));
      expect(r.ok && r.person.id).toBe(a.id);
      expect(await db.account.count({ where: { userId: b.id } })).toBe(0);
      expect(await db.account.count({ where: { providerAccountId: "s1" } })).toBe(1);
    });

    it("a second Google account cannot silently replace an existing link", async () => {
      const p = await makePerson(db, { email: "a@example.com" });
      await signInWithGoogle(db, g("s1", "a@example.com"));
      const r = await signInWithGoogle(db, g("s2", "a@example.com"));
      expect(r).toEqual({ ok: false, code: "google_person_has_other" });
      const accts = await db.account.findMany({ where: { userId: p.id } });
      expect(accts.map((x) => x.providerAccountId)).toEqual(["s1"]);
    });

    it("fills emailVerified and image only when empty", async () => {
      const p = await makePerson(db, { email: "a@example.com", image: "https://keep.me/x.png" });
      const r = await signInWithGoogle(db, g("s1", "a@example.com"));
      expect(r.ok).toBe(true);
      const after = await db.person.findUniqueOrThrow({ where: { id: p.id } });
      expect(after.emailVerified).toBeInstanceOf(Date);
      expect(after.image).toBe("https://keep.me/x.png");
    });
  });

  describe("linkGoogleToPerson (link mode)", () => {
    it("links to the current person even when emails differ", async () => {
      const me = await makePerson(db, { email: "tally@example.com" });
      const r = await linkGoogleToPerson(db, me.id, g("s1", "personal@gmail.com"));
      expect(r.ok && r.person.id).toBe(me.id);
      expect(await db.account.count({ where: { userId: me.id, provider: "google" } })).toBe(1);
    });

    it("never matches by email: a person with that Google email is untouched", async () => {
      const me = await makePerson(db, { email: "me@example.com" });
      const other = await makePerson(db, { email: "personal@gmail.com" });
      await linkGoogleToPerson(db, me.id, g("s1", "personal@gmail.com"));
      expect(await db.account.count({ where: { userId: other.id } })).toBe(0);
    });

    it("refuses a Google account already linked to someone else", async () => {
      const a = await makePerson(db);
      const b = await makePerson(db);
      await linkGoogleToPerson(db, a.id, g("s1", "x@gmail.com"));
      const r = await linkGoogleToPerson(db, b.id, g("s1", "x@gmail.com"));
      expect(r).toEqual({ ok: false, code: "google_already_linked_elsewhere" });
      expect(await db.account.count({ where: { userId: b.id } })).toBe(0);
    });

    it("refuses a second Google account for the same person", async () => {
      const a = await makePerson(db);
      await linkGoogleToPerson(db, a.id, g("s1", "x@gmail.com"));
      const r = await linkGoogleToPerson(db, a.id, g("s2", "y@gmail.com"));
      expect(r).toEqual({ ok: false, code: "google_person_has_other" });
    });

    it("is idempotent for the same Google account", async () => {
      const a = await makePerson(db);
      await linkGoogleToPerson(db, a.id, g("s1", "x@gmail.com"));
      const r = await linkGoogleToPerson(db, a.id, g("s1", "x@gmail.com"));
      expect(r.ok).toBe(true);
      expect(await db.account.count()).toBe(1);
    });

    it("requires a verified Google email", async () => {
      const a = await makePerson(db);
      const r = await linkGoogleToPerson(db, a.id, g("s1", "x@gmail.com", { emailVerified: false }));
      expect(r).toMatchObject({ ok: false, code: "google_unverified" });
    });

    it("refuses an archived current person", async () => {
      const a = await makePerson(db, { archivedAt: new Date() });
      const r = await linkGoogleToPerson(db, a.id, g("s1", "x@gmail.com"));
      expect(r).toMatchObject({ ok: false, code: "google_inactive" });
    });
  });

  describe("unlinkGoogle", () => {
    it("unlinks when the person has a password", async () => {
      const a = await makePerson(db);
      await linkGoogleToPerson(db, a.id, g("s1", "x@gmail.com"));
      expect(await unlinkGoogle(db, a.id)).toEqual({ ok: true });
      expect(await db.account.count()).toBe(0);
    });

    it("is refused without a password and keeps the link", async () => {
      const a = await makePerson(db, { passwordHash: null });
      await linkGoogleToPerson(db, a.id, g("s1", "x@gmail.com"));
      expect(await unlinkGoogle(db, a.id)).toEqual({ ok: false, code: "no_password" });
      expect(await db.account.count()).toBe(1);
    });

    it("reports not_linked when there is nothing to unlink", async () => {
      const a = await makePerson(db);
      expect(await unlinkGoogle(db, a.id)).toEqual({ ok: false, code: "not_linked" });
    });
  });

  describe("handleGoogleCallback (the signIn callback body)", () => {
    const base = () => ({ db, secret: SECRET });

    it("sign-in mode: adopts the Person onto the Auth.js user (id/name/email/role) and continues", async () => {
      const p = await makePerson(db, { email: "a@example.com", name: "Ann", role: "ADMIN" });
      const user: Record<string, unknown> = { id: "google-sub", name: "Ann G", email: "a@example.com" };
      const out = await handleGoogleCallback({ ...base(), user, google: g("s1", "a@example.com") });
      expect(out).toBe(true);
      expect(user).toMatchObject({ id: p.id, name: "Ann", email: "a@example.com", role: "ADMIN" });
    });

    it("sign-in mode: refusals redirect to /login with a code", async () => {
      const out = await handleGoogleCallback({ ...base(), user: {}, google: g("s1", "no@example.com") });
      expect(out).toBe("/login?error=google_no_account");
    });

    it("link mode: links to the signed-in person (different email) and redirects to /account", async () => {
      const me = await makePerson(db, { email: "tally@example.com" });
      const user: Record<string, unknown> = { id: "google-sub" };
      const out = await handleGoogleCallback({
        ...base(),
        user,
        google: g("s1", "personal@gmail.com"),
        linkCookie: signLinkState(me.id, SECRET),
        sessionUserId: me.id,
      });
      expect(out).toBe("/account?google=linked");
      expect(user.id).toBe(me.id);
      expect(await db.account.count({ where: { userId: me.id } })).toBe(1);
    });

    it("link mode: refuses a Google account linked to someone else", async () => {
      const a = await makePerson(db);
      const b = await makePerson(db);
      await linkGoogleToPerson(db, a.id, g("s1", "x@gmail.com"));
      const out = await handleGoogleCallback({
        ...base(),
        user: {},
        google: g("s1", "x@gmail.com"),
        linkCookie: signLinkState(b.id, SECRET),
        sessionUserId: b.id,
      });
      expect(out).toBe("/account?google_error=google_already_linked_elsewhere");
    });

    it("link mode: requires a valid state (forged, wrong secret, expired)", async () => {
      const me = await makePerson(db);
      for (const cookie of [
        "garbage",
        signLinkState(me.id, "other-secret"),
        signLinkState(me.id, SECRET, Date.now() - 11 * 60 * 1000),
      ]) {
        const out = await handleGoogleCallback({
          ...base(),
          user: {},
          google: g("s1", "x@gmail.com"),
          linkCookie: cookie,
          sessionUserId: me.id,
        });
        expect(out).toBe("/account?google_error=google_link_expired");
      }
      expect(await db.account.count()).toBe(0);
    });

    it("link mode: state must belong to the same signed-in person (and a session must exist)", async () => {
      const a = await makePerson(db);
      const b = await makePerson(db);
      const cookie = signLinkState(a.id, SECRET);
      const mismatched = await handleGoogleCallback({
        ...base(),
        user: {},
        google: g("s1", "x@gmail.com"),
        linkCookie: cookie,
        sessionUserId: b.id,
      });
      const noSession = await handleGoogleCallback({
        ...base(),
        user: {},
        google: g("s1", "x@gmail.com"),
        linkCookie: cookie,
        sessionUserId: null,
      });
      expect(mismatched).toBe("/account?google_error=google_link_expired");
      expect(noSession).toBe("/account?google_error=google_link_expired");
      expect(await db.account.count()).toBe(0);
    });
  });
});

describe("emailFromIdToken", () => {
  it("reads the email claim and tolerates junk", () => {
    const payload = Buffer.from(JSON.stringify({ email: "x@gmail.com" })).toString("base64url");
    expect(emailFromIdToken(`h.${payload}.s`)).toBe("x@gmail.com");
    expect(emailFromIdToken("nope")).toBeNull();
    expect(emailFromIdToken(null)).toBeNull();
    expect(emailFromIdToken("a.!!!.c")).toBeNull();
  });
});
