import { Prisma, type Person, type PrismaClient } from "@prisma/client";
import { verifyLinkState } from "./link-state";

/**
 * Google sign-in / linking rules. Google sign-in NEVER creates a Person: it can only attach a
 * Google identity (an `accounts` row, provider "google") to an existing, active Person.
 *
 * Linking Google RETIRES the password: the account row is created and the Person's passwordHash is
 * set to null in one transaction. Unlinking requires choosing a new password in the same step.
 */

export type GoogleDb = Pick<PrismaClient, "person" | "account" | "$transaction">;

export type GoogleIdentity = {
  /** Google's stable user id (`sub`), i.e. providerAccountId. */
  providerAccountId: string;
  email?: string | null;
  emailVerified?: boolean | null;
  picture?: string | null;
  idToken?: string | null;
};

export type GoogleErrorCode =
  | "google_unverified"
  | "google_no_account"
  | "google_inactive"
  | "google_ambiguous"
  | "google_already_linked_elsewhere"
  | "google_person_has_other"
  | "google_link_expired";

type Result = { ok: true; person: Person } | { ok: false; code: GoogleErrorCode };

const fail = (code: GoogleErrorCode): Result => ({ ok: false, code });
const isInactive = (p: Person) => p.isGhost || p.archivedAt !== null;

/** Fill in missing profile fields and keep the stored id_token (used to show the linked email) fresh. */
async function touch(db: GoogleDb, person: Person, g: GoogleIdentity): Promise<Person> {
  const data: Prisma.PersonUpdateInput = {};
  if (!person.emailVerified) data.emailVerified = new Date();
  // Accounts linked before passwords were retired: finish the job on their next Google sign-in.
  if (person.passwordHash) data.passwordHash = null;
  if (!person.image && g.picture) data.image = g.picture;
  await db.account.updateMany({
    where: { provider: "google", providerAccountId: g.providerAccountId },
    data: { id_token: g.idToken ?? null },
  });
  if (Object.keys(data).length === 0) return person;
  return db.person.update({ where: { id: person.id }, data });
}

async function createLink(db: GoogleDb, personId: string, g: GoogleIdentity): Promise<boolean> {
  try {
    // One transaction: link the Google account AND retire the password.
    await db.$transaction([
      db.account.create({
        data: {
          userId: personId,
          type: "oidc",
          provider: "google",
          providerAccountId: g.providerAccountId,
          id_token: g.idToken ?? null,
        },
      }),
      db.person.update({ where: { id: personId }, data: { passwordHash: null } }),
    ]);
    return true;
  } catch (e) {
    // Unique (provider, providerAccountId): lost a race with another link of the same Google account.
    // The transaction rolled back, so the password is untouched.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") return false;
    throw e;
  }
}

/** Normal "Continue with Google" sign-in (no signed-in user). */
export async function signInWithGoogle(db: GoogleDb, g: GoogleIdentity): Promise<Result> {
  if (g.emailVerified !== true) return fail("google_unverified");

  // 1. A Google account that is already linked always signs in its Person, whatever the emails say.
  const linked = await db.account.findUnique({
    where: {
      provider_providerAccountId: { provider: "google", providerAccountId: g.providerAccountId },
    },
    include: { person: true },
  });
  if (linked) {
    if (isInactive(linked.person)) return fail("google_inactive");
    return { ok: true, person: await touch(db, linked.person, g) };
  }

  // 2. Otherwise match by verified email, case-insensitively. Never create a Person.
  const email = g.email?.trim().toLowerCase();
  if (!email) return fail("google_no_account");
  const matches = await db.person.findMany({
    where: { email: { equals: email, mode: "insensitive" } },
    take: 2,
  });
  if (matches.length === 0) return fail("google_no_account");
  if (matches.length > 1) return fail("google_ambiguous");
  const person = matches[0];
  if (isInactive(person)) return fail("google_inactive");

  // 3. Never silently swap which Google account a Person uses.
  const existing = await db.account.findFirst({ where: { userId: person.id, provider: "google" } });
  if (existing) return fail("google_person_has_other");

  if (!(await createLink(db, person.id, g))) return fail("google_already_linked_elsewhere");
  return { ok: true, person: await touch(db, person, g) };
}

/** Link a Google account to the CURRENTLY signed-in person (emails may differ). */
export async function linkGoogleToPerson(
  db: GoogleDb,
  personId: string,
  g: GoogleIdentity,
): Promise<Result> {
  if (g.emailVerified !== true) return fail("google_unverified");

  const person = await db.person.findUnique({ where: { id: personId } });
  if (!person || isInactive(person)) return fail("google_inactive");

  const linked = await db.account.findUnique({
    where: {
      provider_providerAccountId: { provider: "google", providerAccountId: g.providerAccountId },
    },
  });
  if (linked) {
    if (linked.userId !== personId) return fail("google_already_linked_elsewhere");
    return { ok: true, person: await touch(db, person, g) }; // already linked to you: idempotent
  }

  const existing = await db.account.findFirst({ where: { userId: personId, provider: "google" } });
  if (existing) return fail("google_person_has_other");

  if (!(await createLink(db, personId, g))) return fail("google_already_linked_elsewhere");
  return { ok: true, person: await touch(db, person, g) };
}

/**
 * Unlinking requires a new password (already hashed by the caller), set in the same transaction,
 * so the person always keeps a way in.
 */
export async function unlinkGoogle(
  db: GoogleDb,
  personId: string,
  newPasswordHash: string,
): Promise<{ ok: true } | { ok: false; code: "not_linked" }> {
  const existing = await db.account.findFirst({ where: { userId: personId, provider: "google" } });
  if (!existing) return { ok: false, code: "not_linked" };
  await db.$transaction([
    db.account.deleteMany({ where: { userId: personId, provider: "google" } }),
    db.person.update({ where: { id: personId }, data: { passwordHash: newPasswordHash } }),
  ]);
  return { ok: true };
}

type AuthUser = { id?: string; name?: string | null; email?: string | null; image?: string | null; role?: unknown };

/** Put the Person's identity on Auth.js's user object so the jwt callback treats it exactly like Credentials. */
function adopt(user: AuthUser, person: Person) {
  user.id = person.id;
  user.name = person.name;
  user.email = person.email;
  user.image = person.image;
  user.role = person.role;
}

/**
 * Body of the Auth.js `signIn` callback for provider "google". Returns `true` to continue
 * sign-in, or a relative URL to redirect to (errors and completed links).
 *
 * `linkCookie` is the raw signed link-intent cookie, if present; `sessionUserId` is the id of the
 * currently signed-in person (from the session JWT), if any.
 */
export async function handleGoogleCallback(opts: {
  db: GoogleDb;
  user: AuthUser;
  google: GoogleIdentity;
  linkCookie?: string | null;
  sessionUserId?: string | null;
  secret?: string;
  now?: number;
}): Promise<true | string> {
  const { db, user, google, linkCookie, sessionUserId, secret, now } = opts;

  if (linkCookie) {
    const intendedId = verifyLinkState(linkCookie, secret, now);
    if (!intendedId || !sessionUserId || intendedId !== sessionUserId) {
      return "/account?google_error=google_link_expired";
    }
    const r = await linkGoogleToPerson(db, intendedId, google);
    if (!r.ok) return `/account?google_error=${r.code}`;
    // Continue (return true) so Auth.js re-issues the session cookie for THIS person with
    // method "google": the old "credentials" session would otherwise be retired by the refresh.
    adopt(user, r.person);
    return true;
  }

  const r = await signInWithGoogle(db, google);
  if (!r.ok) return `/login?error=${r.code}`;
  adopt(user, r.person);
  return true;
}

/** Email claim of a stored Google id_token, for display only (never used for auth decisions). */
export function emailFromIdToken(idToken: string | null | undefined): string | null {
  try {
    const payload = idToken?.split(".")[1];
    if (!payload) return null;
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return typeof claims.email === "string" ? claims.email : null;
  } catch {
    return null;
  }
}
